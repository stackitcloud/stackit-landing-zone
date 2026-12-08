-- Bind the one-shot relay to the same applied platform federation profile as retirement execution.
-- Keep the existing stored-key branch and all tenant/operator/job/ticket/approval checks.
CREATE OR REPLACE FUNCTION lzc_auth.retirement_firewall_live(p_actor uuid,p_job uuid) RETURNS boolean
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
     AND g.operator_id=job.operator_id AND p.tenant_id=job.tenant_id
     AND ((p.state='stored' AND p.key_id=g.credential_key_id) OR
       (p.state='federation_pending' AND p.key_id IS NULL AND g.credential_version=1
        AND g.credential_key_id='wif:'||p.id::text AND scope.scope_key=r.state_key
        AND p.id=lzc_auth.retirement_platform_profile(r.id))))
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
