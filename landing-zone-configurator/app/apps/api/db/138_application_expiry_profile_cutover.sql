-- Workspace hold fences old credentials. An order inherits federation from its
-- own migrated profile even if other profiles in that workspace still use keys.
CREATE FUNCTION lzc_auth.application_profile_migrated(p_tenant uuid,p_profile uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM lzc.credential_profiles p
 JOIN lzc.credential_federation_origins o ON o.profile_id=p.id AND o.tenant_id=p.tenant_id
 WHERE p.tenant_id=p_tenant AND p.id=p_profile AND p.state='federation_pending' AND p.key_id IS NULL)
$$;
REVOKE ALL ON FUNCTION lzc_auth.application_profile_migrated(uuid,uuid) FROM PUBLIC,configurator_app;

DO $$ DECLARE item record; definition text;
BEGIN
 FOR item IN SELECT * FROM (VALUES
 ('lzc_auth.retirement_workload_identity(uuid)','AND t.credential_migration_hold','AND lzc_auth.application_profile_migrated(t.id,p.id)'),
 ('lzc_auth.application_retirement_custody(uuid,uuid,uuid)',' AND t.credential_migration_hold',''),
 ('lzc_auth.application_retirement_federated_binding(uuid,uuid,integer,text)','AND t.credential_migration_hold','AND lzc_auth.application_profile_migrated(t.id,p.id)'),
 ('lzc_auth.application_expiry_current(uuid)','tenant.credential_migration_hold AND profile.state','lzc_auth.application_profile_migrated(tenant.id,profile.id) AND profile.state'),
 ('lzc_auth.resume_migrated_application_expiry()','AND t.credential_migration_hold','AND lzc_auth.application_profile_migrated(t.id,p.id)'),
 ('lzc_auth.federated_application_expiry_claim(text)','AND t.credential_migration_hold','AND lzc_auth.application_profile_migrated(t.id,d.credential_profile_id)'),
 ('lzc_auth.guard_retirement_credentials()','AND (SELECT credential_migration_hold FROM lzc.tenants WHERE id=NEW.tenant_id)',
  'AND ((SELECT credential_migration_hold FROM lzc.tenants WHERE id=NEW.tenant_id) OR EXISTS(SELECT 1 FROM lzc.retirement_control_grants bound WHERE bound.id=NEW.control_grant_id AND lzc_auth.application_profile_migrated(NEW.tenant_id,bound.credential_profile_id)))')
 ) AS updates(signature,original,replacement)
 LOOP
  definition:=pg_get_functiondef(item.signature::regprocedure);
  IF strpos(definition,item.original)=0 THEN RAISE EXCEPTION 'Missing profile cutover condition in %',item.signature; END IF;
  EXECUTE replace(definition,item.original,item.replacement);
 END LOOP;
END $$;
