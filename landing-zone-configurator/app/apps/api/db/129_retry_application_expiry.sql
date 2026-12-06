-- Only retry the preparation of the same, already authorized project.
CREATE FUNCTION lzc_auth.application_expiry_retryable(p_session uuid,p_instance uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM lzc_auth.application_governance_authorize(p_session,p_instance);
 RETURN lzc.application_role('platform-engineer') AND EXISTS (
  SELECT 1 FROM lzc.application_expiry_authorities a
  JOIN lzc.application_governance g ON g.instance_id=a.instance_id
  JOIN lzc.platform_retirements r ON r.id=a.retirement_id AND r.tenant_id=a.tenant_id
  WHERE a.instance_id=p_instance AND a.tenant_id=lzc.current_tenant_id() AND a.status='needs-attention'
   AND a.error_code IN ('writers-unresolved','preparation-failed','preparation-window-exhausted')
   AND a.automation_id IS NULL AND (a.lease_until IS NULL OR a.lease_until<=clock_timestamp())
   AND a.expires_at>clock_timestamp() AND g.deadline<=clock_timestamp() AND g.retirement_started_at IS NULL
   AND r.phase IN ('RETIRING','DRAINING') AND r.generation=1 AND r.destructive_started_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes s WHERE s.retirement_id=r.id)
   AND NOT EXISTS(SELECT 1 FROM lzc.retirement_jobs j WHERE j.retirement_id=r.id));
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_expiry_retryable(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_expiry_retryable(uuid,uuid) TO configurator_app;

CREATE FUNCTION lzc_auth.retry_application_expiry(p_session uuid,p_instance uuid,p_retirement uuid,p_revision integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a lzc.application_expiry_authorities;
BEGIN
 PERFORM lzc_auth.application_governance_authorize(p_session,p_instance,true);
 PERFORM lzc_auth.retirement_lock();
 SELECT * INTO a FROM lzc.application_expiry_authorities WHERE instance_id=p_instance AND tenant_id=lzc.current_tenant_id() FOR UPDATE;
 IF a.retirement_id IS DISTINCT FROM p_retirement OR a.revision IS DISTINCT FROM p_revision
  OR NOT lzc_auth.application_expiry_retryable(p_session,p_instance) THEN
  RAISE EXCEPTION 'application_expiry_retry_unavailable' USING ERRCODE='55000'; END IF;
 UPDATE lzc.application_expiry_authorities SET status='preparing',attempts=0,error_code=NULL,
  lease_hash=NULL,lease_until=NULL,next_attempt_at=clock_timestamp() WHERE id=a.id;
 IF NOT lzc_auth.application_expiry_current(a.id) THEN
  RAISE EXCEPTION 'application_expiry_retry_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO lzc.retirement_events(retirement_id,actor_id,generation,action)
 VALUES(a.retirement_id,lzc.current_user_id(),1,'application-expiry-preparation-retried');
END $$;
REVOKE ALL ON FUNCTION lzc_auth.retry_application_expiry(uuid,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.retry_application_expiry(uuid,uuid,uuid,integer) TO configurator_app;
