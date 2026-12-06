-- Keep the public identity at cutover even after revocation is confirmed.
-- Historical grants and plan approvals continue to refer to their original key.
CREATE TABLE lzc.credential_federation_origins (
 profile_id uuid PRIMARY KEY REFERENCES lzc.credential_profiles(id) ON DELETE CASCADE,
 tenant_id uuid NOT NULL REFERENCES lzc.tenants(id),
 binding_sha256 bytea NOT NULL CHECK(octet_length(binding_sha256)=32)
);
ALTER TABLE lzc.credential_federation_origins ENABLE ROW LEVEL SECURITY;
ALTER TABLE lzc.credential_federation_origins FORCE ROW LEVEL SECURITY;
CREATE POLICY federation_origin_migration ON lzc.credential_federation_origins TO configurator_migration
 USING(true) WITH CHECK(true);
REVOKE ALL ON lzc.credential_federation_origins FROM PUBLIC,configurator_app;

INSERT INTO lzc.credential_federation_origins(profile_id,tenant_id,binding_sha256)
 SELECT id,tenant_id,sha256(convert_to(jsonb_build_array(tenant_id,id,service_account,pending_revocation_key_id)::text,'UTF8')) FROM lzc.credential_profiles
 WHERE state='federation_pending' AND key_id IS NULL AND pending_revocation_key_id IS NOT NULL;

CREATE FUNCTION lzc.record_credential_federation_origin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.service_account IS DISTINCT FROM OLD.service_account THEN
  RAISE EXCEPTION 'credential_changed' USING ERRCODE='42501';
 END IF;
 INSERT INTO lzc.credential_federation_origins(profile_id,tenant_id,binding_sha256)
 VALUES(NEW.id,NEW.tenant_id,sha256(convert_to(jsonb_build_array(NEW.tenant_id,NEW.id,OLD.service_account,OLD.key_id)::text,'UTF8')));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.record_credential_federation_origin() FROM PUBLIC,configurator_app;
CREATE TRIGGER record_credential_federation_origin AFTER UPDATE OF key_id ON lzc.credential_profiles
 FOR EACH ROW WHEN (OLD.state='stored' AND OLD.key_id IS NOT NULL AND NEW.state='federation_pending' AND NEW.key_id IS NULL)
 EXECUTE FUNCTION lzc.record_credential_federation_origin();

-- Only a fresh preparation can adopt an original binding. Existing tickets,
-- grants, plans and automations cannot become valid by this transition.
CREATE OR REPLACE FUNCTION lzc_auth.application_expiry_current(p_id uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM lzc.application_expiry_authorities authority JOIN lzc.application_governance governed ON governed.instance_id=authority.instance_id
  JOIN lzc.application_instances ordered ON ordered.id=authority.instance_id AND ordered.tenant_id=authority.tenant_id AND ordered.version_id=authority.version_id
  JOIN lzc.application_execution_delegations delegation ON delegation.id=authority.delegation_id AND delegation.tenant_id=authority.tenant_id AND delegation.revoked_at IS NULL
  JOIN lzc.credential_profiles profile ON profile.id=delegation.credential_profile_id AND profile.tenant_id=authority.tenant_id AND profile.owner_user_id=authority.operator_id
  JOIN lzc.application_platform_contracts contract ON contract.revision=delegation.platform_revision
  JOIN lzc.tenants tenant ON tenant.id=authority.tenant_id AND tenant.archived_at IS NULL AND tenant.organization_verified AND tenant.organization_id=contract.organization_id
  WHERE (
    (profile.state='stored' AND profile.key_id=delegation.credential_key_id)
    OR (tenant.credential_migration_hold AND profile.state='federation_pending' AND profile.key_id IS NULL
      AND authority.status='preparing' AND authority.automation_id IS NULL
      AND contract.tenant_id=authority.tenant_id AND contract.credential_profile_id=profile.id
      AND contract.credential_key_id=delegation.credential_key_id AND contract.credential_version=delegation.credential_version
      AND EXISTS(SELECT 1 FROM lzc.credential_federation_origins origin
         WHERE origin.profile_id=profile.id AND origin.tenant_id=tenant.id
           AND origin.binding_sha256=sha256(convert_to(jsonb_build_array(tenant.id,profile.id,profile.service_account,delegation.credential_key_id)::text,'UTF8')))
      AND NOT EXISTS(SELECT 1 FROM lzc.retirement_control_grants existing WHERE existing.retirement_id=authority.retirement_id)
      AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes existing WHERE existing.retirement_id=authority.retirement_id)
      AND NOT EXISTS(SELECT 1 FROM lzc.retirement_jobs existing WHERE existing.retirement_id=authority.retirement_id))
  )
  AND authority.id=p_id AND ordered.lifetime_deletion_accepted AND governed.project_id IS NOT NULL AND governed.started_at IS NOT NULL
   AND governed.revision=authority.revision AND encode(sha256(convert_to(governed.policy::text,'UTF8')),'hex')=authority.policy_sha256
   AND governed.policy#>>'{lifetime,action}'='retire-project' AND governed.deadline<=clock_timestamp()
   AND authority.expires_at>clock_timestamp() AND (authority.status IN ('preparing','handed-off') OR
    (authority.status='completed' AND EXISTS(SELECT 1 FROM lzc.platform_retirements finished WHERE finished.id=authority.retirement_id AND finished.phase='COMPLETE')
     AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes pending WHERE pending.retirement_id=authority.retirement_id AND pending.stage<>'complete')))
   AND EXISTS(SELECT 1 FROM lzc.memberships member WHERE member.tenant_id=authority.tenant_id AND member.user_id=authority.publisher_id AND 'platform-engineer'=ANY(member.product_roles))
   AND EXISTS(SELECT 1 FROM lzc.memberships member WHERE member.tenant_id=authority.tenant_id AND member.user_id=authority.operator_id AND 'platform-engineer'=ANY(member.product_roles)));
$$;
