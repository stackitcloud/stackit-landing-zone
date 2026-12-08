-- One-shot encrypted input for the existing, separately authorized retirement job.
CREATE TABLE lzc.retirement_ephemeral_firewall_inputs (
 run_id uuid NOT NULL REFERENCES lzc.retirement_jobs(id) ON DELETE CASCADE,
 scope_key text NOT NULL CHECK(octet_length(scope_key)<=512),
 purpose text NOT NULL CHECK(purpose IN ('credentials','certificates')),
 PRIMARY KEY(run_id,scope_key),
 tenant_id uuid NOT NULL REFERENCES lzc.tenants(id), owner_user_id uuid NOT NULL,
 challenge_id uuid NOT NULL UNIQUE, public_key text NOT NULL CHECK(octet_length(public_key)<=1400),
 hint_ciphertext bytea CHECK(octet_length(hint_ciphertext)<=32768),
 sealed_payload bytea CHECK(octet_length(sealed_payload)<=850000),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 consumed_at timestamptz,
 CHECK(expires_at<=created_at+interval '5 minutes'),
 CHECK((purpose='credentials' AND scope_key='') OR (purpose='certificates' AND scope_key LIKE 'https://%'))
);
CREATE FUNCTION lzc_auth.retirement_firewall_live(p_actor uuid,p_job uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job lzc.retirement_jobs; ticket text;
BEGIN
 SELECT * INTO job FROM lzc.retirement_jobs WHERE id=p_job AND tenant_id=lzc.current_tenant_id() AND operator_id=lzc.current_user_id();
 IF job.id IS NULL OR job.phase<>'private_workloads' OR job.input_claimed_at IS NULL OR job.stopped_at IS NOT NULL
  OR job.status NOT IN ('initializing','validating','planning','applying') OR job.expires_at<=clock_timestamp()
  OR NOT EXISTS(SELECT 1 FROM lzc.platform_retirements r JOIN lzc.retirement_control_grants g ON g.id=job.control_grant_id
    JOIN lzc.credential_profiles p ON p.id=g.credential_profile_id
    JOIN lzc.retirement_execution_scopes scope ON scope.id=job.scope_id AND scope.retirement_id=r.id AND scope.instance_id IS NULL AND scope.stage='private_workloads'
    WHERE r.id=job.retirement_id AND r.tenant_id=job.tenant_id AND r.generation=job.generation
     AND r.phase NOT IN ('PAUSED','CANCELLED','COMPLETE') AND g.retirement_id=r.id AND g.generation=r.generation
     AND g.operator_id=job.operator_id AND p.tenant_id=job.tenant_id AND p.state='stored' AND p.key_id=g.credential_key_id)
 THEN RETURN false; END IF;
 ticket:=nullif(current_setting('lzc.retirement_runner_ticket',true),'');
 IF ticket IS NOT NULL THEN
  IF ticket IS DISTINCT FROM job.ticket_hash THEN RETURN false; END IF;
  PERFORM lzc_auth.retirement_execution_authorize(job.issuer_session_id,job.retirement_id,job.scope_id,job.id);
 ELSE
  PERFORM lzc_auth.retirement_authorize(p_actor);
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.retirement_firewall_live(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.retirement_firewall_live(uuid,uuid) TO configurator_app;
ALTER TABLE lzc.retirement_ephemeral_firewall_inputs ENABLE ROW LEVEL SECURITY;
CREATE POLICY retirement_firewall_scope ON lzc.retirement_ephemeral_firewall_inputs
 USING(tenant_id=lzc.current_tenant_id() AND owner_user_id=lzc.current_user_id() AND expires_at>now()
  AND lzc_auth.retirement_firewall_live(nullif(current_setting('lzc.firewall_actor',true),'')::uuid,run_id))
 WITH CHECK(tenant_id=lzc.current_tenant_id() AND owner_user_id=lzc.current_user_id() AND expires_at>now()
  AND lzc_auth.retirement_firewall_live(nullif(current_setting('lzc.firewall_actor',true),'')::uuid,run_id));
GRANT SELECT,INSERT,UPDATE ON lzc.retirement_ephemeral_firewall_inputs TO configurator_app;
CREATE OR REPLACE FUNCTION lzc_auth.cleanup_ephemeral_firewall_inputs() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 DELETE FROM lzc.plan_ephemeral_firewall_inputs relay WHERE relay.expires_at<=now()
 OR NOT EXISTS(SELECT 1 FROM lzc.plan_runs run WHERE run.id=relay.run_id AND run.tenant_id=relay.tenant_id
  AND run.expires_at>now() AND run.status IN ('initializing','validating','planning','applying'));
 DELETE FROM lzc.retirement_ephemeral_firewall_inputs relay WHERE relay.expires_at<=now()
 OR NOT EXISTS(SELECT 1 FROM lzc.retirement_jobs run WHERE run.id=relay.run_id AND run.tenant_id=relay.tenant_id
  AND run.expires_at>now() AND run.stopped_at IS NULL AND run.status IN ('initializing','validating','planning','applying'));
$$;
