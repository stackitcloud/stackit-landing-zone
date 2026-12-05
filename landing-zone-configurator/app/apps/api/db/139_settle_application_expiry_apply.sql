-- A native failure can include a verified partial State. The existing worker
-- must still prove that the writer stopped and close that exact job.
DO $$ DECLARE definition text; anchor text;
BEGIN
 definition:=pg_get_functiondef('lzc.application_expiry_completion_notice()'::regprocedure);
 anchor:='SELECT * INTO ordered FROM lzc.application_instances WHERE id=authority.instance_id;';
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'expiry_notification_anchor_missing'; END IF;
 EXECUTE replace(definition,anchor,$settle$
 IF NEW.phase='NEEDS_ATTENTION' AND authority.status='handed-off' AND EXISTS(
  SELECT 1 FROM lzc.retirement_automations a JOIN lzc.retirement_jobs j ON j.id=a.current_job_id
  WHERE a.id=authority.automation_id AND a.retirement_id=NEW.id AND a.status IN ('applying','scheduled')
   AND j.automation_id=a.id AND j.retirement_id=NEW.id AND j.generation=NEW.generation
   AND j.phase='remove_application' AND j.operation='apply' AND j.native_status='failed'
   AND j.status='recovery_required' AND j.recovery_ciphertext IS NULL
   AND j.result->>'errorCode'='retirement_native_apply_failed' AND j.result->>'stateSha256' IS NOT NULL
 ) THEN RETURN NEW; END IF;
 $settle$||anchor);

 definition:=pg_get_functiondef('lzc.retirement_automation_job()'::regprocedure);
 anchor:='PERFORM lzc_auth.retirement_execution_authorize(a.id,NEW.retirement_id,NEW.scope_id);';
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'expiry_job_anchor_missing'; END IF;
 EXECUTE replace(definition,anchor,$fence$
 IF EXISTS(SELECT 1 FROM lzc.application_expiry_authorities e JOIN lzc.retirement_jobs j ON j.automation_id=e.automation_id
  WHERE e.automation_id=a.id AND j.operation='apply' AND j.native_status='failed') THEN
  RAISE EXCEPTION 'retirement_new_approval_required' USING ERRCODE='40001';
 END IF;
 $fence$||anchor);
END $$;

-- Reconcile interrupted inspections once at upgrade. The insert fence above
-- prevents the resumed automation from issuing any new Plan or Apply.
CREATE FUNCTION lzc_auth.resume_failed_expiry_inspections() RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$ DECLARE candidate record;
BEGIN
 PERFORM lzc_auth.retirement_lock();
 FOR candidate IN SELECT e.id,a.id AS automation,j.id AS job,r.id AS retirement,e.operator_id
 FROM lzc.application_expiry_authorities e JOIN lzc.retirement_automations a ON a.id=e.automation_id AND a.tenant_id=e.tenant_id
 JOIN lzc.platform_retirements r ON r.id=e.retirement_id AND r.id=a.retirement_id AND r.generation=a.generation
 JOIN lzc.retirement_jobs j ON j.id=a.current_job_id AND j.automation_id=a.id AND j.retirement_id=r.id AND j.generation=r.generation
 JOIN lzc.retirement_execution_scopes s ON s.id=j.scope_id AND s.application_expiry_authority_id=e.id AND s.instance_id=e.instance_id
 JOIN lzc.application_retirement_custody c ON c.retirement_id=r.id AND c.instance_id=e.instance_id
 WHERE e.status='needs-attention' AND e.error_code='retirement-needs-attention' AND a.status='failed'
  AND a.error_code='retirement_automation_review_required' AND a.expires_at>clock_timestamp() AND r.phase='NEEDS_ATTENTION'
  AND j.phase='remove_application' AND j.operation='apply' AND j.native_status='failed' AND j.status='recovery_required'
  AND j.recovery_ciphertext IS NULL AND j.result->>'errorCode'='retirement_native_apply_failed'
  AND j.result->>'stateSha256'=s.current_state_sha256 AND s.lock_run_id IS NULL
  AND j.control_grant_id=a.control_grant_id AND j.operator_id=e.operator_id AND a.operator_id=e.operator_id
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_jobs newer WHERE newer.retirement_id=r.id AND newer.created_at>j.created_at)
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_automations other WHERE other.retirement_id=r.id AND other.id<>a.id AND other.approved_at>=a.approved_at)
 FOR UPDATE OF e,a LOOP
  BEGIN
   UPDATE lzc.application_expiry_authorities SET status='handed-off',error_code=NULL WHERE id=candidate.id;
   IF NOT lzc_auth.application_expiry_current(candidate.id) THEN RAISE EXCEPTION USING ERRCODE='P7101'; END IF;
   UPDATE lzc.retirement_automations SET status='applying',next_attempt_at=clock_timestamp(),lease_hash=NULL,lease_until=NULL,error_code=NULL WHERE id=candidate.automation;
   INSERT INTO lzc.retirement_events(retirement_id,actor_id,generation,action)
    SELECT id,candidate.operator_id,generation,'resume-failed-apply-inspection:'||candidate.job::text FROM lzc.platform_retirements WHERE id=candidate.retirement;
  EXCEPTION WHEN SQLSTATE 'P7101' THEN NULL;
  END;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.resume_failed_expiry_inspections() FROM PUBLIC,configurator_app;
SELECT lzc_auth.resume_failed_expiry_inspections();
