-- A fresh migrated grant is usable only for the existing order with customer-held custody.
CREATE FUNCTION lzc_auth.application_retirement_federated_binding(p_retirement uuid,p_profile uuid,p_version integer,p_kid text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_version=1 AND p_kid='wif:'||p_profile::text AND EXISTS(
 SELECT 1 FROM lzc.application_retirement_custody c JOIN lzc.application_expiry_authorities a ON a.retirement_id=c.retirement_id AND a.instance_id=c.instance_id
 JOIN lzc.credential_profiles p ON p.id=c.profile_id AND p.tenant_id=a.tenant_id AND p.state='federation_pending' AND p.key_id IS NULL
 JOIN lzc.application_execution_delegations d ON d.id=a.delegation_id AND d.tenant_id=a.tenant_id AND d.credential_profile_id=p.id AND d.revoked_at IS NULL
 JOIN lzc.tenants t ON t.id=a.tenant_id AND t.credential_migration_hold AND t.archived_at IS NULL
 WHERE c.retirement_id=p_retirement AND c.profile_id=p_profile AND c.backend_id=d.backend_id)
$$;
REVOKE ALL ON FUNCTION lzc_auth.application_retirement_federated_binding(uuid,uuid,integer,text) FROM PUBLIC,configurator_app;

DO $$ DECLARE item record; definition text;
BEGIN
 FOR item IN SELECT * FROM (VALUES
 ('application_expiry_approve_snapshot','grant_row.credential_version<>delegation.credential_version OR grant_row.credential_key_id<>delegation.credential_key_id',
  '((grant_row.credential_version<>delegation.credential_version OR grant_row.credential_key_id<>delegation.credential_key_id) AND NOT lzc_auth.application_retirement_federated_binding(retirement.id,grant_row.credential_profile_id,grant_row.credential_version,grant_row.credential_key_id))'),
 ('retirement_prepare_control','delegation.credential_version=p_version AND delegation.credential_key_id=p_kid',
  '(delegation.credential_version=p_version AND delegation.credential_key_id=p_kid OR lzc_auth.application_retirement_federated_binding(p_id,p_profile,p_version,p_kid))'),
 ('retirement_prepare_control','profile.state=''stored'' AND profile.key_id=p_kid',
  '(profile.state=''stored'' AND profile.key_id=p_kid OR lzc_auth.application_retirement_federated_binding(p_id,profile.id,p_version,p_kid))'),
 ('retirement_start_job','profile.key_id=grant_row.credential_key_id AND profile.state=''stored''',
  '(profile.key_id=grant_row.credential_key_id AND profile.state=''stored'' OR lzc_auth.application_retirement_federated_binding(r.id,profile.id,grant_row.credential_version,grant_row.credential_key_id))'),
 ('retirement_execution_snapshot_authorize','p.state=''stored'' AND p.key_id=g.credential_key_id',
  '(p.state=''stored'' AND p.key_id=g.credential_key_id OR lzc_auth.application_retirement_federated_binding(r.id,p.id,g.credential_version,g.credential_key_id))')
 ) AS v(name,original,replacement) LOOP
 SELECT pg_get_functiondef(p.oid) INTO STRICT definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='lzc_auth' AND p.proname=item.name;
 IF strpos(definition,item.original)=0 THEN RAISE EXCEPTION 'retirement_migration_anchor_missing:%',item.name; END IF;
 EXECUTE replace(definition,item.original,item.replacement);
 END LOOP;
END $$;

CREATE FUNCTION lzc_auth.guard_retirement_credentials() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('lzc:credential-cutover:' || NEW.tenant_id::text,0));
 IF NOT EXISTS(SELECT 1 FROM lzc.retirement_control_grants g
 JOIN lzc.retirement_execution_scopes s ON s.id=NEW.scope_id AND s.retirement_id=g.retirement_id
 JOIN lzc.application_expiry_authorities a ON a.id=s.application_expiry_authority_id AND a.retirement_id=g.retirement_id AND a.instance_id=s.instance_id
 WHERE g.id=NEW.control_grant_id AND g.retirement_id=NEW.retirement_id AND a.tenant_id=NEW.tenant_id AND g.generation=NEW.generation
 AND NEW.phase='remove_application' AND lzc_auth.application_expiry_current(a.id)
 AND lzc_auth.application_retirement_federated_binding(g.retirement_id,g.credential_profile_id,g.credential_version,g.credential_key_id))
 AND (SELECT credential_migration_hold FROM lzc.tenants WHERE id=NEW.tenant_id)
 THEN RAISE EXCEPTION 'credential_migration_required' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.guard_retirement_credentials() FROM PUBLIC,configurator_app;
DROP TRIGGER a_credential_migration_hold ON lzc.retirement_jobs;
DROP TRIGGER a_credential_migration_hold_release ON lzc.retirement_jobs;
CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.retirement_jobs FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_retirement_credentials();
CREATE TRIGGER a_credential_migration_hold_release BEFORE UPDATE OF input_claimed_at ON lzc.retirement_jobs FOR EACH ROW WHEN(OLD.input_claimed_at IS NULL AND NEW.input_claimed_at IS NOT NULL) EXECUTE FUNCTION lzc_auth.guard_retirement_credentials();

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
      AND contract.tenant_id=authority.tenant_id AND contract.credential_profile_id=profile.id
      AND contract.credential_key_id=delegation.credential_key_id AND contract.credential_version=delegation.credential_version
      AND EXISTS(SELECT 1 FROM lzc.credential_federation_origins origin
         WHERE origin.profile_id=profile.id AND origin.tenant_id=tenant.id
           AND origin.binding_sha256=sha256(convert_to(jsonb_build_array(tenant.id,profile.id,profile.service_account,delegation.credential_key_id)::text,'UTF8')))
      AND ((authority.status='preparing' AND authority.automation_id IS NULL AND NOT EXISTS(SELECT 1 FROM lzc.retirement_control_grants existing WHERE existing.retirement_id=authority.retirement_id)
      AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes existing WHERE existing.retirement_id=authority.retirement_id)
      AND NOT EXISTS(SELECT 1 FROM lzc.retirement_jobs existing WHERE existing.retirement_id=authority.retirement_id))
      OR EXISTS(SELECT 1 FROM lzc.retirement_control_grants current_grant JOIN lzc.platform_retirements r ON r.id=current_grant.retirement_id
       WHERE r.id=authority.retirement_id AND r.tenant_id=authority.tenant_id AND r.generation=current_grant.generation
        AND current_grant.operator_id=authority.operator_id AND current_grant.credential_profile_id=profile.id
        AND lzc_auth.application_retirement_federated_binding(r.id,profile.id,current_grant.credential_version,current_grant.credential_key_id)
        AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes s WHERE s.retirement_id=r.id AND s.instance_id IS DISTINCT FROM authority.instance_id)
        AND NOT EXISTS(SELECT 1 FROM lzc.retirement_jobs j WHERE j.retirement_id=r.id AND j.control_grant_id<>current_grant.id))))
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
