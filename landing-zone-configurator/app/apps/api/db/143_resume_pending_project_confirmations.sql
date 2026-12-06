-- The new scheduler restores only the pending confirmation for a single
-- completed native Apply, after checking the original authority is still valid.
-- Fence further execution under the same approval, even after a restart.
DO $$ DECLARE definition text; anchor text := 'PERFORM lzc_auth.retirement_execution_authorize(a.id,NEW.retirement_id,NEW.scope_id);'; BEGIN
 definition:=pg_get_functiondef('lzc.retirement_automation_job()'::regprocedure);
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'missing retirement authorization'; END IF;
 EXECUTE replace(definition,anchor,$fence$
 IF EXISTS(SELECT 1 FROM lzc.application_expiry_authorities e JOIN lzc.retirement_jobs j ON j.automation_id=e.automation_id
  WHERE e.automation_id=a.id AND j.operation='apply' AND j.phase='remove_application' AND j.native_status='succeeded') THEN
  RAISE EXCEPTION 'retirement_new_approval_required' USING ERRCODE='40001';
 END IF;
 $fence$||anchor);
END $$;

CREATE FUNCTION lzc_auth.resume_pending_project_confirmations() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$ DECLARE candidate record;
BEGIN
 PERFORM lzc_auth.retirement_lock();
 FOR candidate IN SELECT e.id,a.id AS automation,j.id AS job,r.id AS retirement,e.operator_id
 FROM lzc.application_expiry_authorities e JOIN lzc.retirement_automations a ON a.id=e.automation_id AND a.tenant_id=e.tenant_id
 JOIN lzc.platform_retirements r ON r.id=e.retirement_id AND r.id=a.retirement_id AND r.generation=a.generation
 JOIN lzc.retirement_jobs j ON j.id=a.current_job_id AND j.automation_id=a.id AND j.retirement_id=r.id AND j.generation=r.generation
 JOIN lzc.retirement_execution_scopes s ON s.id=j.scope_id AND s.application_expiry_authority_id=e.id AND s.instance_id=e.instance_id
 JOIN lzc.application_retirement_custody c ON c.retirement_id=r.id AND c.instance_id=e.instance_id
 WHERE e.status='needs-attention' AND e.error_code='retirement-needs-attention' AND a.status='failed'
  AND a.error_code IN ('retirement_automation_review_required','application_lifetime_deletion_pending') AND a.application_deletion_checks>0 AND a.expires_at>clock_timestamp() AND r.phase='TEARING_DOWN'
  AND j.phase='remove_application' AND j.operation='apply' AND j.native_status='succeeded' AND j.stopped_at IS NOT NULL AND j.status='recovery_required'
  AND j.recovery_ciphertext IS NULL AND j.result->>'errorCode' IS NULL
  AND j.result->>'stateSha256'=s.current_state_sha256 AND s.lock_run_id IS NULL
  AND j.control_grant_id=a.control_grant_id AND j.operator_id=e.operator_id AND a.operator_id=e.operator_id
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes extra WHERE extra.retirement_id=r.id AND extra.id<>s.id)
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_events log WHERE log.retirement_id=r.id AND log.action='resume-project-confirmation:'||j.id::text)
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_jobs newer WHERE newer.retirement_id=r.id AND newer.created_at>j.created_at)
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_automations other WHERE other.retirement_id=r.id AND other.id<>a.id AND other.approved_at>=a.approved_at)
 FOR UPDATE OF e,a LOOP
  BEGIN
   UPDATE lzc.application_expiry_authorities SET status='handed-off',error_code=NULL WHERE id=candidate.id;
   IF NOT lzc_auth.application_expiry_current(candidate.id) THEN RAISE EXCEPTION USING ERRCODE='P7101'; END IF;
   UPDATE lzc.retirement_automations SET status='applying',next_attempt_at=clock_timestamp(),lease_hash=NULL,lease_until=NULL,error_code=NULL WHERE id=candidate.automation;
   INSERT INTO lzc.retirement_events(retirement_id,actor_id,generation,action)
    SELECT id,candidate.operator_id,generation,'resume-project-confirmation:'||candidate.job::text FROM lzc.platform_retirements WHERE id=candidate.retirement;
  EXCEPTION WHEN SQLSTATE 'P7101' THEN NULL;
  END;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.resume_pending_project_confirmations() FROM PUBLIC,configurator_app;
GRANT EXECUTE ON FUNCTION lzc_auth.resume_pending_project_confirmations() TO configurator_app;
