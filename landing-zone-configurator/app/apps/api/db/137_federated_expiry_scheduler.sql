-- A migrated profile can resume an overdue, previously accepted order once per policy revision.
CREATE TABLE lzc.application_expiry_migration_retries (
 authority_id uuid NOT NULL REFERENCES lzc.application_expiry_authorities(id), revision integer NOT NULL,
 profile_id uuid NOT NULL REFERENCES lzc.credential_profiles(id), recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(authority_id,revision,profile_id)
);
ALTER TABLE lzc.application_expiry_migration_retries ENABLE ROW LEVEL SECURITY;
ALTER TABLE lzc.application_expiry_migration_retries FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_retry_owner ON lzc.application_expiry_migration_retries TO configurator_migration USING(true) WITH CHECK(true);
REVOKE ALL ON lzc.application_expiry_migration_retries FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.resume_migrated_application_expiry() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE candidate record;
BEGIN
 PERFORM lzc_auth.retirement_lock();
 FOR candidate IN SELECT a.id,a.revision,a.retirement_id,p.id AS profile
 FROM lzc.application_expiry_authorities a JOIN lzc.application_execution_delegations d ON d.id=a.delegation_id AND d.tenant_id=a.tenant_id AND d.revoked_at IS NULL
 JOIN lzc.credential_profiles p ON p.id=d.credential_profile_id AND p.tenant_id=a.tenant_id AND p.state='federation_pending' AND p.key_id IS NULL
 JOIN lzc.credential_federation_origins o ON o.profile_id=p.id AND o.tenant_id=a.tenant_id
  AND o.binding_sha256=sha256(convert_to(jsonb_build_array(a.tenant_id,p.id,p.service_account,d.credential_key_id)::text,'UTF8'))
 JOIN lzc.tenants t ON t.id=a.tenant_id AND t.credential_migration_hold
 LEFT JOIN lzc.platform_retirements r ON r.id=a.retirement_id
 WHERE a.status='needs-attention' AND a.automation_id IS NULL AND (a.lease_until IS NULL OR a.lease_until<=clock_timestamp())
  AND a.expires_at>clock_timestamp() AND a.error_code IN ('authority-changed','credentials-unavailable','preparation-failed','scope-changed','writers-unresolved','preparation-window-exhausted')
  AND (a.retirement_id IS NULL OR (r.tenant_id=a.tenant_id AND r.phase IN ('DRAINING','RETIRING') AND r.generation=1 AND r.destructive_started_at IS NULL))
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_inventories i WHERE i.retirement_id=r.id)
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes s WHERE s.retirement_id=r.id)
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_jobs j WHERE j.retirement_id=r.id)
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_control_grants g WHERE g.retirement_id=r.id)
  AND NOT EXISTS(SELECT 1 FROM lzc.application_expiry_migration_retries m WHERE m.authority_id=a.id AND m.revision=a.revision AND m.profile_id=p.id)
 ORDER BY a.id LIMIT 16 FOR UPDATE OF a SKIP LOCKED LOOP
  INSERT INTO lzc.application_expiry_migration_retries(authority_id,revision,profile_id) VALUES(candidate.id,candidate.revision,candidate.profile);
  BEGIN
   UPDATE lzc.application_expiry_authorities SET status='preparing',attempts=0,error_code=NULL,lease_hash=NULL,lease_until=NULL,next_attempt_at=clock_timestamp() WHERE id=candidate.id;
   IF NOT lzc_auth.application_expiry_current(candidate.id) THEN RAISE EXCEPTION USING ERRCODE='P7101',MESSAGE='expiry_authority_changed'; END IF;
  EXCEPTION WHEN SQLSTATE 'P7101' THEN NULL; -- Roll back this candidate's status change.
  END;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.resume_migrated_application_expiry() FROM PUBLIC,configurator_app;

DO $$ DECLARE definition text; anchor text;
BEGIN
 definition:=pg_get_functiondef('lzc_auth.application_expiry_claim(text)'::regprocedure);
 definition:=replace(definition,'application_expiry_claim(','federated_application_expiry_claim(');
 anchor:='PERFORM lzc_auth.retirement_lock();';
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'claim_lock_anchor_missing'; END IF;
 definition:=replace(definition,anchor,'PERFORM lzc_auth.resume_migrated_application_expiry();');
 anchor:='WHERE a.status IN (''armed'',''preparing'')';
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'claim_phase_anchor_missing'; END IF;
 EXECUTE replace(definition,anchor,anchor||' AND EXISTS (SELECT 1 FROM lzc.application_execution_delegations d JOIN lzc.credential_federation_origins o ON o.profile_id=d.credential_profile_id AND o.tenant_id=d.tenant_id JOIN lzc.tenants t ON t.id=d.tenant_id AND t.credential_migration_hold WHERE d.id=a.delegation_id AND d.tenant_id=a.tenant_id)');
 definition:=replace(pg_get_functiondef('lzc_auth.retirement_automation_claim(text)'::regprocedure),'retirement_automation_claim(','federated_retirement_automation_claim(');
 anchor:='WHERE status IN';
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'automation_claim_anchor_missing'; END IF;
 EXECUTE replace(definition,anchor,'WHERE EXISTS(SELECT 1 FROM lzc.application_retirement_custody c JOIN lzc.application_expiry_authorities e ON e.retirement_id=c.retirement_id AND e.instance_id=c.instance_id WHERE e.automation_id=retirement_automations.id AND e.tenant_id=retirement_automations.tenant_id) AND status IN');
END $$;
REVOKE ALL ON FUNCTION lzc_auth.federated_application_expiry_claim(text),lzc_auth.federated_retirement_automation_claim(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.federated_application_expiry_claim(text),lzc_auth.federated_retirement_automation_claim(text) TO configurator_app;
