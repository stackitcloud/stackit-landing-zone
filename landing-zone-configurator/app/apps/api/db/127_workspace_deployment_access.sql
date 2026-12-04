-- A federated identity belongs to its workspace. Its creator remains recorded.
CREATE POLICY workspace_federated_profile_read ON lzc.credential_profiles FOR SELECT TO configurator_app
 USING (tenant_id=lzc.current_tenant_id() AND lzc.deployment_role() AND key_id IS NULL AND state='federation_pending');
CREATE POLICY workspace_federated_profile_update ON lzc.credential_profiles FOR UPDATE TO configurator_app
 USING (tenant_id=lzc.current_tenant_id() AND lzc.deployment_role() AND key_id IS NULL AND state='federation_pending')
 WITH CHECK (tenant_id=lzc.current_tenant_id() AND lzc.deployment_role() AND key_id IS NULL AND state='federation_pending');

CREATE POLICY workspace_preparation_read ON lzc.deployment_preparations FOR SELECT TO configurator_app
 USING (tenant_id=lzc.current_tenant_id() AND lzc.deployment_role());
CREATE POLICY workspace_preparation_insert ON lzc.deployment_preparations FOR INSERT TO configurator_app
 WITH CHECK (tenant_id=lzc.current_tenant_id() AND owner_user_id=lzc.current_user_id() AND lzc.deployment_role()
 AND EXISTS (SELECT 1 FROM lzc.credential_profiles p WHERE p.id=credential_id AND p.tenant_id=lzc.current_tenant_id()
 AND p.key_id IS NULL AND p.state='federation_pending'));
CREATE POLICY workspace_plan_read ON lzc.plan_runs FOR SELECT TO configurator_app
 USING (tenant_id=lzc.current_tenant_id() AND lzc.deployment_role());

CREATE OR REPLACE FUNCTION lzc_auth.read_execution_configuration(p_id uuid)
 RETURNS TABLE(revision integer,document jsonb)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
 BEGIN
 IF NOT lzc.deployment_role() THEN RETURN; END IF;
 RETURN QUERY SELECT c.revision,c.document FROM lzc.configurations c
 WHERE c.id=p_id AND c.tenant_id=lzc.current_tenant_id() FOR SHARE;
 END $$;

ALTER POLICY own_plan ON lzc.plan_runs
 WITH CHECK (tenant_id=lzc.current_tenant_id() AND owner_user_id=lzc.current_user_id() AND lzc.deployment_role()
 AND EXISTS (SELECT 1 FROM lzc.deployment_preparations p WHERE p.id=preparation_id AND p.tenant_id=lzc.current_tenant_id()
 AND (p.owner_user_id=lzc.current_user_id() OR EXISTS (
 SELECT 1 FROM lzc.credential_profiles c WHERE c.id=p.credential_id AND c.tenant_id=p.tenant_id
 AND c.key_id IS NULL AND c.state='federation_pending' AND p.manifest#>>'{credential,keyId}'='wif:' || c.id::text))));

CREATE OR REPLACE FUNCTION lzc.guard_plan_credential_grant() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'immutable_credential_grant' USING ERRCODE='55000';
 END IF;
 IF TG_OP='INSERT' THEN
    IF NOT EXISTS(SELECT 1 FROM lzc.plan_runs run
     JOIN lzc.deployment_preparations preparation ON preparation.id=run.preparation_id
     WHERE run.id=NEW.run_id
   AND run.tenant_id=NEW.tenant_id AND run.owner_user_id=NEW.owner_user_id
   AND run.preparation_id=NEW.preparation_id AND run.operation=NEW.operation
     AND preparation.tenant_id=NEW.tenant_id AND (preparation.owner_user_id=NEW.owner_user_id OR EXISTS (
       SELECT 1 FROM lzc.credential_profiles profile
       WHERE profile.id=preparation.credential_id AND profile.id=NEW.credential_profile_id
         AND profile.tenant_id=NEW.tenant_id AND profile.key_id IS NULL
         AND profile.state='federation_pending' AND NEW.credential_key_id='wif:' || profile.id::text))
     AND (preparation.manifest#>>'{organization,id}')::uuid=NEW.organization_id
     AND (preparation.manifest#>>'{credential,id}')::uuid=NEW.credential_profile_id
     AND (preparation.manifest#>>'{credential,secretVersion}')::integer=NEW.credential_version
     AND preparation.manifest#>>'{credential,keyId}'=NEW.credential_key_id
   AND run.status='starting' AND NOT run.input_claimed
    AND NEW.expires_at<=run.expires_at
     AND NEW.revoked_at IS NULL AND NEW.consumed_at IS NULL) THEN
   RAISE EXCEPTION 'invalid_credential_grant' USING ERRCODE='42501';
  END IF;
 ELSE
  IF (to_jsonb(NEW)-'revoked_at'-'consumed_at') IS DISTINCT FROM (to_jsonb(OLD)-'revoked_at'-'consumed_at')
   OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
   OR (OLD.consumed_at IS NOT NULL AND NEW.consumed_at IS DISTINCT FROM OLD.consumed_at) THEN
   RAISE EXCEPTION 'immutable_credential_grant' USING ERRCODE='55000';
  END IF;
  IF NEW.consumed_at IS DISTINCT FROM OLD.consumed_at AND (
   NEW.revoked_at IS NOT NULL OR NEW.expires_at<=now() OR NOT EXISTS(
    SELECT 1 FROM lzc.plan_runs run WHERE run.id=NEW.run_id AND run.status='initializing'
    AND run.input_claimed AND run.expires_at>now())) THEN
   RAISE EXCEPTION 'credential_grant_unavailable' USING ERRCODE='42501';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
