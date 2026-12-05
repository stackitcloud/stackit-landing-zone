-- Only the isolated runner that claimed this job can renew its assertion.
CREATE FUNCTION lzc_auth.retirement_workload_identity(p_job uuid)
RETURNS TABLE(profile_id uuid,service_account text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job lzc.retirement_jobs;
BEGIN
 PERFORM lzc_auth.retirement_lock();
 SELECT * INTO job FROM lzc.retirement_jobs j
 WHERE j.id=p_job AND j.tenant_id=lzc.current_tenant_id() AND j.operator_id=lzc.current_user_id()
   AND j.ticket_hash=nullif(current_setting('lzc.retirement_runner_ticket',true),'')
   AND j.expires_at>clock_timestamp() AND j.input_claimed_at IS NOT NULL AND j.stopped_at IS NULL
   AND j.runner_app_id IS NOT NULL AND j.runner_package_id IS NOT NULL
   AND j.status IN ('initializing','validating','planning','applying') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'invalid_runner_ticket' USING ERRCODE='42501'; END IF;
 PERFORM lzc_auth.retirement_execution_authorize(coalesce(job.automation_id,job.issuer_session_id),job.retirement_id,job.scope_id,job.id);
 RETURN QUERY SELECT p.id,p.service_account FROM lzc.credential_profiles p
 JOIN lzc.retirement_control_grants g ON g.credential_profile_id=p.id
 JOIN lzc.platform_retirements r ON r.id=g.retirement_id AND r.tenant_id=p.tenant_id
 JOIN lzc.tenants t ON t.id=p.tenant_id
 JOIN lzc.retirement_execution_scopes s ON s.id=job.scope_id AND s.retirement_id=r.id
 WHERE p.tenant_id=job.tenant_id AND r.id=job.retirement_id AND r.generation=job.generation AND g.generation=job.generation
   AND r.phase NOT IN ('PAUSED','CANCELLED','COMPLETE') AND s.stage=job.phase AND (s.lock_run_id IS NULL OR s.lock_run_id=job.id)
   AND t.organization_verified AND t.archived_at IS NULL AND t.organization_id=r.organization_id AND t.credential_migration_hold
   AND s.instance_id IS NOT NULL AND job.phase='remove_application'
   AND lzc_auth.application_retirement_federated_binding(r.id,p.id,g.credential_version,g.credential_key_id)
   AND g.id=job.control_grant_id AND g.operator_id=job.operator_id
   AND p.state='federation_pending' AND p.key_id IS NULL AND g.credential_version=1 AND g.credential_key_id='wif:'||p.id::text
 FOR SHARE OF p,t;
 IF NOT FOUND THEN RAISE EXCEPTION 'retirement_cleanup_identity_unverified' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.retirement_workload_identity(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.retirement_workload_identity(uuid) TO configurator_app;
