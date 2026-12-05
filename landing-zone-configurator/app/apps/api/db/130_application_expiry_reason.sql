-- Only retry the preparation of the same, already authorized project.
CREATE OR REPLACE FUNCTION lzc_auth.application_expiry_retryable(p_session uuid,p_instance uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM lzc_auth.application_governance_authorize(p_session,p_instance);
 RETURN lzc.application_role('platform-engineer') AND EXISTS (
  SELECT 1 FROM lzc.application_expiry_authorities a
  JOIN lzc.application_governance g ON g.instance_id=a.instance_id
  JOIN lzc.platform_retirements r ON r.id=a.retirement_id AND r.tenant_id=a.tenant_id
  WHERE a.instance_id=p_instance AND a.tenant_id=lzc.current_tenant_id() AND a.status='needs-attention'
   AND a.error_code IN ('writers-unresolved','preparation-failed','preparation-window-exhausted','scope-changed','credentials-unavailable')
   AND a.automation_id IS NULL AND (a.lease_until IS NULL OR a.lease_until<=clock_timestamp())
   AND a.expires_at>clock_timestamp() AND g.deadline<=clock_timestamp() AND g.retirement_started_at IS NULL
   AND r.phase IN ('RETIRING','DRAINING') AND r.generation=1 AND r.destructive_started_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes s WHERE s.retirement_id=r.id)
   AND NOT EXISTS(SELECT 1 FROM lzc.retirement_jobs j WHERE j.retirement_id=r.id));
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_expiry_retryable(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_expiry_retryable(uuid,uuid) TO configurator_app;

-- Return only the bounded reason for the visible application. Older API
-- versions keep consuming the unchanged application_governance JSON.
CREATE FUNCTION lzc_auth.application_expiry_reason(p_session uuid,p_instance uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM lzc_auth.application_governance_authorize(p_session,p_instance);
 RETURN (SELECT error_code FROM lzc.application_expiry_authorities WHERE tenant_id=lzc.current_tenant_id() AND instance_id=p_instance
  AND status IN ('preparing','needs-attention') AND error_code IN ('writers-unresolved','scope-changed','credentials-unavailable','authority-changed','preparation-window-exhausted'));
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_expiry_reason(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_expiry_reason(uuid,uuid) TO configurator_app;
