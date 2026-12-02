-- The latest completed Apply determines which order State can contain the project.
CREATE FUNCTION lzc.application_portal_job(p_instance uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN NOT (last_apply.purpose='destroy' AND last_apply.status='succeeded')
   THEN last_apply.id END
 FROM lzc.application_instances i
 JOIN LATERAL (
   SELECT j.id,coalesce(j.inputs->>'purpose','standard') AS purpose,d.status
   FROM lzc.application_jobs j JOIN lzc.application_dispatches d ON d.job_id=j.id AND d.tenant_id=j.tenant_id
   WHERE j.tenant_id=i.tenant_id AND j.instance_id=i.id AND j.operation='apply' AND d.finished_at IS NOT NULL
   ORDER BY j.created_at DESC,j.id DESC LIMIT 1
 ) last_apply ON true
 WHERE i.id=p_instance AND i.tenant_id=lzc.current_tenant_id()
 AND (lzc.application_role('platform-engineer') OR
   (i.requested_by=lzc.current_user_id() AND lzc.application_role('application-owner')))
 AND NOT EXISTS(SELECT 1 FROM lzc.application_order_deletions deleted WHERE deleted.instance_id=i.id)
$$;
REVOKE ALL ON FUNCTION lzc.application_portal_job(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc.application_portal_job(uuid) TO configurator_app;

CREATE FUNCTION lzc_auth.application_portal_state(p_session uuid,p_instance uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE context jsonb;
BEGIN
 PERFORM lzc_auth.application_governance_authorize(p_session,p_instance);
 SELECT jsonb_build_object('backendId',backend.id,'descriptor',binding.descriptor,
   'ciphertext',encode(backend.credentials_ciphertext,'hex')) INTO context
 FROM lzc.application_job_backends binding JOIN lzc.state_backends backend
   ON backend.id=binding.backend_id AND backend.tenant_id=binding.tenant_id
 LEFT JOIN lzc.application_job_delegations jd ON jd.job_id=binding.job_id
 LEFT JOIN lzc.application_execution_delegations delegation ON delegation.id=jd.delegation_id
 WHERE binding.job_id=lzc.application_portal_job(p_instance) AND binding.tenant_id=lzc.current_tenant_id()
 AND binding.descriptor->>'key'='applications/'||binding.tenant_id::text||'/'||p_instance::text||'/terraform.tfstate'
 AND (jd.job_id IS NULL OR (delegation.revoked_at IS NULL AND delegation.backend_id=backend.id
   AND delegation.backend_identity=backend.identity_sha256 AND delegation.backend_credentials_hash=md5(encode(backend.credentials_ciphertext,'hex'))));
 RETURN context;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_portal_state(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_portal_state(uuid,uuid) TO configurator_app;
