-- Retry only the confirmation of an already successful, stopped Apply. Never
-- reuse an Apply ticket or create another native Plan/Apply under this approval.
CREATE FUNCTION lzc_auth.retry_application_retirement_confirmation(p_session uuid,p_retirement uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE candidate record;
BEGIN
 PERFORM lzc_auth.retirement_authorize(p_session); PERFORM lzc_auth.retirement_lock();
 SELECT e.id,a.id AS automation,j.id AS job,r.id AS retirement,e.operator_id INTO candidate
 FROM lzc.application_expiry_authorities e JOIN lzc.retirement_automations a ON a.id=e.automation_id AND a.tenant_id=e.tenant_id
 JOIN lzc.platform_retirements r ON r.id=e.retirement_id AND r.id=a.retirement_id AND r.generation=a.generation
 JOIN lzc.retirement_jobs j ON j.id=a.current_job_id AND j.automation_id=a.id AND j.retirement_id=r.id AND j.generation=r.generation
 JOIN lzc.retirement_execution_scopes s ON s.id=j.scope_id AND s.application_expiry_authority_id=e.id AND s.instance_id=e.instance_id
 JOIN lzc.application_retirement_custody c ON c.retirement_id=r.id AND c.instance_id=e.instance_id
 WHERE r.id=p_retirement AND r.tenant_id=lzc.current_tenant_id() AND a.operator_id=lzc.current_user_id()
  AND e.status='needs-attention' AND a.status='failed' AND a.expires_at>clock_timestamp() AND r.phase IN ('TEARING_DOWN','NEEDS_ATTENTION')
  AND j.phase='remove_application' AND j.operation='apply' AND j.native_status='succeeded' AND j.stopped_at IS NOT NULL AND j.status='recovery_required'
  AND j.recovery_ciphertext IS NULL AND j.result->>'errorCode' IS NULL
  AND j.result->>'stateSha256'=s.current_state_sha256 AND s.lock_run_id IS NULL
  AND j.control_grant_id=a.control_grant_id AND j.operator_id=e.operator_id AND a.operator_id=e.operator_id
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes extra WHERE extra.retirement_id=r.id AND extra.id<>s.id)
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_jobs newer WHERE newer.retirement_id=r.id AND (newer.created_at,newer.id)>(j.created_at,j.id))
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_automations other WHERE other.retirement_id=r.id AND other.id<>a.id AND other.approved_at>=a.approved_at)
 FOR UPDATE OF e,a;
 IF NOT FOUND THEN RAISE EXCEPTION 'retirement_completion_retry_unavailable' USING ERRCODE='55000'; END IF;
 UPDATE lzc.application_expiry_authorities SET status='handed-off',error_code=NULL WHERE id=candidate.id;
 IF NOT lzc_auth.application_expiry_current(candidate.id) THEN RAISE EXCEPTION 'retirement_completion_retry_unavailable' USING ERRCODE='55000'; END IF;
 UPDATE lzc.platform_retirements SET phase='TEARING_DOWN' WHERE id=candidate.retirement;
 UPDATE lzc.retirement_automations SET status='applying',next_attempt_at=clock_timestamp(),lease_hash=NULL,lease_until=NULL,error_code=NULL WHERE id=candidate.automation;
 INSERT INTO lzc.retirement_events(retirement_id,actor_id,generation,action)
  SELECT id,candidate.operator_id,generation,'retry-project-confirmation:'||candidate.job::text FROM lzc.platform_retirements WHERE id=candidate.retirement;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.retry_application_retirement_confirmation(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.retry_application_retirement_confirmation(uuid,uuid) TO configurator_app;
