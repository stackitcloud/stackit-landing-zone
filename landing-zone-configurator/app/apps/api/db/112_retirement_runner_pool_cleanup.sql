-- A stopped, durably reconciled Retirement no longer needs its one-shot process.
-- Unresolved State recovery and mismatched app/source bindings remain protected.
CREATE FUNCTION lzc_auth.retire_completed_retirement_runners(p_space uuid,p_origin text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE retired integer;
BEGIN
 UPDATE lzc.runner_pool_slots slot SET status='retiring',assignment=NULL,token_hash=NULL
 FROM lzc.retirement_jobs job
 WHERE slot.space_id=p_space AND slot.origin=p_origin AND slot.status='consumed'
  AND NOT slot.is_probe AND slot.job_id=job.id
  AND slot.app_id=job.runner_app_id AND slot.source_droplet_id=job.runner_package_id
  AND job.status IN ('succeeded','failed') AND job.stopped_at IS NOT NULL
  AND job.finished_at IS NOT NULL
  AND (job.recovery_adopted_at IS NOT NULL OR (
   job.recovery_ciphertext IS NULL AND NOT coalesce((job.result->>'recoveryRequired')::boolean,false)
  ))
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes scope WHERE scope.lock_run_id=job.id);
 GET DIAGNOSTICS retired=ROW_COUNT;
 RETURN retired;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.retire_completed_retirement_runners(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.retire_completed_retirement_runners(uuid,text) TO configurator_app;
