ALTER TABLE lzc.credential_profiles ADD COLUMN firewall_secret_instance uuid;
GRANT UPDATE(firewall_secret_instance) ON lzc.credential_profiles TO configurator_app;

CREATE OR REPLACE FUNCTION lzc_auth.finish_federated_profile(p_profile uuid, p_old_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT lzc.deployment_role() THEN RETURN false; END IF;
 UPDATE lzc.credential_profiles
 SET firewall_administration_configured=false, key_id=NULL, state='federation_pending', last_check=NULL
 WHERE id=p_profile AND tenant_id=lzc.current_tenant_id()
   AND owner_user_id=lzc.current_user_id()
   AND key_id=p_old_key AND state='stored' AND (NOT firewall_administration_configured OR firewall_secret_instance IS NOT NULL);
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.finish_federated_profile(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.finish_federated_profile(uuid,text) TO configurator_app;

-- Return only bucket names from the profile's successfully applied management
-- backend. Its state and credentials stay behind the migration hold.
CREATE FUNCTION lzc_auth.firewall_management_buckets(p_profile uuid)
RETURNS TABLE(bucket text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT DISTINCT backend.descriptor->>'bucket'
 FROM lzc.platform_states state
 JOIN lzc.plan_runs applied ON applied.id=state.migration_run_id AND applied.tenant_id=state.tenant_id
 JOIN lzc.deployment_preparations prep ON prep.id=applied.preparation_id AND prep.tenant_id=state.tenant_id
 JOIN lzc.state_backends backend ON backend.id=state.backend_id AND backend.tenant_id=state.tenant_id
 JOIN lzc.tenants tenant ON tenant.id=state.tenant_id
 WHERE lzc.deployment_role() AND state.tenant_id=lzc.current_tenant_id()
   AND state.owner_user_id=lzc.current_user_id() AND prep.credential_id=p_profile
   AND tenant.organization_verified AND tenant.archived_at IS NULL
   AND tenant.organization_id::text=prep.manifest->'organization'->>'id'
   AND state.lock_run_id IS NULL AND lzc_auth.platform_state_backend_settled(state)
   AND backend.descriptor->>'region'='eu01';
$$;
REVOKE ALL ON FUNCTION lzc_auth.firewall_management_buckets(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.firewall_management_buckets(uuid) TO configurator_app;
