-- New federated platform Applies have no former key or S3 credentials.
-- Keep legacy enrollment and the origin evidence for migrated jobs intact.
DROP TRIGGER a_credential_migration_hold ON lzc.state_backends;
CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.state_backends
 FOR EACH ROW WHEN (current_user <> 'configurator_migration' OR octet_length(NEW.credentials_ciphertext) <> 0)
 EXECUTE FUNCTION lzc_auth.guard_legacy_execution();

CREATE FUNCTION lzc_auth.native_application_source(p_tenant uuid,p_revision uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS (
 SELECT 1 FROM lzc.application_platform_sources s
 JOIN lzc.application_platform_contracts c USING(tenant_id,revision)
 JOIN lzc.plan_runs r ON r.tenant_id=s.tenant_id AND r.id=s.apply_run_id
 JOIN lzc.platform_states st ON st.tenant_id=r.tenant_id AND st.state_key=r.state_key
 JOIN lzc.deployment_preparations prep ON prep.tenant_id=r.tenant_id AND prep.id=r.preparation_id
 JOIN lzc.credential_profiles p ON p.tenant_id=r.tenant_id AND p.id=prep.credential_id
 WHERE s.tenant_id=p_tenant AND s.revision=p_revision AND st.federated_http
 AND r.status='succeeded' AND r.operation='apply' AND r.state_key=s.state_key
 AND r.applied_state_version=s.state_version AND r.owner_user_id=c.approved_by
 AND p.state='federation_pending' AND p.key_id IS NULL AND p.id=c.credential_profile_id
 AND c.credential_version=1 AND c.credential_key_id='wif:'||p.id::text
 AND s.credential_profile_id=p.id AND s.credential_version=1 AND s.credential_key_id=c.credential_key_id)
$$;
REVOKE ALL ON FUNCTION lzc_auth.native_application_source(uuid,uuid) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.configure_native_application(p_session uuid,p_revision uuid,p_descriptor jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c lzc.application_platform_contracts; b lzc.state_backends; d lzc.application_execution_delegations; fingerprint text;
BEGIN
 PERFORM lzc_auth.authorize_application(p_session,lzc.current_tenant_id(),'publish');
 PERFORM lzc_auth.retirement_lock();
 SELECT * INTO STRICT c FROM lzc.application_platform_contracts WHERE tenant_id=lzc.current_tenant_id()
 AND revision=p_revision AND approved_by=lzc.current_user_id() FOR UPDATE;
 IF NOT lzc_auth.native_application_source(c.tenant_id,p_revision) OR NOT EXISTS(
  SELECT 1 FROM lzc.application_platform_sources s WHERE s.revision=p_revision AND s.tenant_id=c.tenant_id AND lzc_auth.private_cycle_current(s.apply_run_id))
 OR (p_descriptor->>'bucket' ~ '^[a-z0-9.-]+-[0-9a-f-]{36}-tfstate$' AND p_descriptor=jsonb_build_object(
 'bucket',p_descriptor->>'bucket','endpoint','https://object.storage.eu01.onstackit.cloud','region','eu01','key','terraform.tfstate','useLockfile',true)) IS NOT TRUE
 THEN RAISE EXCEPTION 'application_execution_resources_unavailable' USING ERRCODE='42501'; END IF;
 fingerprint:=encode(sha256(convert_to('wif:'||p_descriptor::text,'UTF8')),'hex');
 INSERT INTO lzc.state_backends(id,tenant_id,descriptor,identity_sha256,credentials_ciphertext)
 VALUES(gen_random_uuid(),c.tenant_id,p_descriptor,fingerprint,''::bytea) ON CONFLICT DO NOTHING;
 SELECT * INTO STRICT b FROM lzc.state_backends WHERE tenant_id=c.tenant_id AND identity_sha256=fingerprint
 AND descriptor=p_descriptor AND octet_length(credentials_ciphertext)=0;
 SELECT * INTO d FROM lzc.application_execution_delegations WHERE tenant_id=c.tenant_id AND platform_revision=p_revision AND revoked_at IS NULL FOR UPDATE;
 IF FOUND THEN
  IF d.backend_id<>b.id THEN RAISE EXCEPTION 'application_execution_binding_conflict' USING ERRCODE='40001'; END IF;
  RETURN d.id;
 END IF;
 INSERT INTO lzc.application_execution_delegations(id,tenant_id,platform_revision,delegated_by,credential_profile_id,credential_version,credential_key_id,backend_id,backend_identity,backend_credentials_hash)
 VALUES(gen_random_uuid(),c.tenant_id,p_revision,c.approved_by,c.credential_profile_id,1,c.credential_key_id,b.id,fingerprint,md5('')) RETURNING id INTO d.id;
 RETURN d.id;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.configure_native_application(uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.configure_native_application(uuid,uuid,jsonb) TO configurator_app;

CREATE OR REPLACE FUNCTION lzc_auth.application_federated_delegation(p_tenant uuid,p_instance uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT d.id FROM lzc.application_execution_delegations d
 JOIN lzc.application_instances i ON i.id=p_instance AND i.tenant_id=d.tenant_id
 JOIN lzc.application_platform_contracts c ON c.tenant_id=d.tenant_id AND c.revision=d.platform_revision
  AND c.approved_by=d.delegated_by AND c.credential_profile_id=d.credential_profile_id AND c.credential_version=d.credential_version AND c.credential_key_id=d.credential_key_id
 JOIN lzc.credential_profiles p ON p.tenant_id=d.tenant_id AND p.id=d.credential_profile_id
  AND p.state='federation_pending' AND p.key_id IS NULL
 LEFT JOIN lzc.credential_federation_origins o ON o.profile_id=p.id AND o.tenant_id=p.tenant_id
  AND o.binding_sha256=sha256(convert_to(jsonb_build_array(p.tenant_id,p.id,p.service_account,d.credential_key_id)::text,'UTF8'))
 JOIN lzc.state_backends b ON b.id=d.backend_id AND b.tenant_id=d.tenant_id AND b.identity_sha256=d.backend_identity
 JOIN lzc.tenants t ON t.id=d.tenant_id AND t.organization_verified AND t.archived_at IS NULL AND t.organization_id=c.organization_id
 JOIN lzc.memberships m ON m.tenant_id=d.tenant_id AND m.user_id=d.delegated_by AND 'platform-engineer'=ANY(m.product_roles)
 WHERE ((o.profile_id IS NOT NULL AND p.owner_user_id=d.delegated_by)
 OR (octet_length(b.credentials_ciphertext)=0 AND lzc_auth.native_application_source(d.tenant_id,d.platform_revision)))
 AND d.tenant_id=p_tenant AND d.revoked_at IS NULL AND d.platform_revision=lzc_auth.effective_application_platform_revision(i.id)
$$;

-- Only an exact native binding can use a workspace profile created by a
-- different platform engineer. Migrated profiles retain the owner check.
DO $$ DECLARE definition text; original text:='AND owner_user_id=binding.delegated_by;';
BEGIN
 definition:=pg_get_functiondef('lzc_auth.delegated_application_plan_context(uuid,uuid)'::regprocedure);
 IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'missing_delegation_owner_check'; END IF;
 EXECUTE replace(definition,original,'AND (owner_user_id=binding.delegated_by OR
 (binding.credential_key_id=''wif:''||binding.credential_profile_id::text AND
 lzc_auth.native_application_source(binding.tenant_id,binding.platform_revision)));');
END $$;
