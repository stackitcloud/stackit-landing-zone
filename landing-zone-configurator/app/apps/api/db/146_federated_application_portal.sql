-- Resolve the project from the latest completed Apply for this visible order.
CREATE FUNCTION lzc_auth.federated_application_portal_state(p_session uuid,p_instance uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM lzc_auth.application_governance_authorize(p_session,p_instance);
 SELECT jsonb_build_object('tenantId',d.tenant_id,'instanceId',p_instance,'organizationId',g.organization_id,
   'profileId',p.id,'userId',d.delegated_by,'serviceAccount',p.service_account,'descriptor',b.descriptor,'operation','plan')
 INTO result FROM lzc.application_federated_jobs fj
 JOIN lzc.application_execution_delegations d ON d.id=fj.delegation_id AND d.tenant_id=lzc.current_tenant_id()
 JOIN lzc.application_job_grants g ON g.job_id=fj.job_id AND g.tenant_id=d.tenant_id AND g.instance_id=p_instance
 JOIN lzc.credential_profiles p ON p.id=d.credential_profile_id AND p.tenant_id=d.tenant_id
 JOIN lzc.application_job_backends b ON b.job_id=fj.job_id AND b.tenant_id=d.tenant_id AND b.backend_id=d.backend_id
 WHERE fj.job_id=lzc.application_portal_job(p_instance)
 AND d.id=lzc_auth.application_federated_delegation(d.tenant_id,p_instance);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.federated_application_portal_state(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.federated_application_portal_state(uuid,uuid) TO configurator_app;
