-- Qualify a new job against the exact platform delegation that was migrated.
-- Historical tickets can never acquire the new credential capability.
CREATE FUNCTION lzc_auth.application_federated_delegation(p_tenant uuid,p_instance uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT d.id FROM lzc.application_execution_delegations d
 JOIN lzc.application_instances i ON i.id=p_instance AND i.tenant_id=d.tenant_id
 JOIN lzc.application_platform_contracts c ON c.tenant_id=d.tenant_id AND c.revision=d.platform_revision
  AND c.approved_by=d.delegated_by AND c.credential_profile_id=d.credential_profile_id AND c.credential_version=d.credential_version AND c.credential_key_id=d.credential_key_id
 JOIN lzc.credential_profiles p ON p.tenant_id=d.tenant_id AND p.id=d.credential_profile_id
  AND p.owner_user_id=d.delegated_by AND p.state='federation_pending' AND p.key_id IS NULL
 JOIN lzc.credential_federation_origins o ON o.profile_id=p.id AND o.tenant_id=p.tenant_id
  AND o.binding_sha256=sha256(convert_to(jsonb_build_array(p.tenant_id,p.id,p.service_account,d.credential_key_id)::text,'UTF8'))
 JOIN lzc.state_backends b ON b.id=d.backend_id AND b.tenant_id=d.tenant_id AND b.identity_sha256=d.backend_identity
 JOIN lzc.tenants t ON t.id=d.tenant_id AND t.organization_verified AND t.archived_at IS NULL AND t.organization_id=c.organization_id
 JOIN lzc.memberships m ON m.tenant_id=d.tenant_id AND m.user_id=d.delegated_by AND 'platform-engineer'=ANY(m.product_roles)
 WHERE d.tenant_id=p_tenant AND d.revoked_at IS NULL AND d.platform_revision=lzc_auth.effective_application_platform_revision(i.id)
$$;
REVOKE ALL ON FUNCTION lzc_auth.application_federated_delegation(uuid,uuid) FROM PUBLIC,configurator_app;

-- Record federation at job creation. A later migration cannot convert an
-- already issued ticket or a saved key-based plan into a federated grant.
CREATE TABLE lzc.application_federated_jobs (
 job_id uuid PRIMARY KEY REFERENCES lzc.application_jobs(id),
 delegation_id uuid NOT NULL REFERENCES lzc.application_execution_delegations(id)
);
ALTER TABLE lzc.application_federated_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE lzc.application_federated_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY migration ON lzc.application_federated_jobs TO configurator_migration USING(true) WITH CHECK(true);
REVOKE ALL ON lzc.application_federated_jobs FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.record_application_job_federation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE delegated uuid;
BEGIN
 IF NEW.inputs->>'acceleratorRevision' IS DISTINCT FROM '5de44ce892fe7fb2900b9adf5d51f522eff12059' THEN RETURN NEW; END IF;
 delegated:=lzc_auth.application_federated_delegation(NEW.tenant_id,NEW.instance_id);
 IF delegated IS NULL THEN RETURN NEW; END IF;
 IF NEW.operation='apply' AND NOT EXISTS(SELECT 1 FROM lzc.application_federated_jobs WHERE job_id=NEW.plan_id AND delegation_id=delegated)
 THEN RAISE EXCEPTION 'application_federated_plan_required' USING ERRCODE='42501'; END IF;
 INSERT INTO lzc.application_federated_jobs VALUES(NEW.id,delegated);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.record_application_job_federation() FROM PUBLIC,configurator_app;
CREATE TRIGGER a_record_application_job_federation AFTER INSERT ON lzc.application_jobs FOR EACH ROW EXECUTE FUNCTION lzc_auth.record_application_job_federation();

CREATE FUNCTION lzc_auth.guard_application_federation_cutover() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job lzc.application_jobs; instance uuid; revision text;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('lzc:credential-cutover:'||NEW.tenant_id::text,0));
 IF NOT (SELECT credential_migration_hold FROM lzc.tenants WHERE id=NEW.tenant_id) THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='application_jobs' THEN
  instance:=NEW.instance_id; revision:=NEW.inputs->>'acceleratorRevision';
 ELSE
  SELECT * INTO STRICT job FROM lzc.application_jobs WHERE id=NEW.job_id AND tenant_id=NEW.tenant_id;
  instance:=job.instance_id; revision:=job.inputs->>'acceleratorRevision';
 END IF;
 IF revision IS DISTINCT FROM '5de44ce892fe7fb2900b9adf5d51f522eff12059' OR lzc_auth.application_federated_delegation(NEW.tenant_id,instance) IS NULL
 THEN RAISE EXCEPTION 'credential_migration_required' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.guard_application_federation_cutover() FROM PUBLIC,configurator_app;
DO $$ DECLARE tab text; definition text; original text; replacement text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['application_jobs','application_job_grants','application_dispatches','application_job_claims','application_runner_tickets'] LOOP
  EXECUTE format('DROP TRIGGER a_credential_migration_hold ON lzc.%I',tab);
  EXECUTE format('CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.%I FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_application_federation_cutover()',tab);
 END LOOP;
 original:='profile.state<>''stored'' OR profile.key_id<>binding.credential_key_id';
 replacement:='((profile.state<>''stored'' OR profile.key_id IS DISTINCT FROM binding.credential_key_id) AND NOT (grant_row.accelerator_revision=''5de44ce892fe7fb2900b9adf5d51f522eff12059'' AND EXISTS(SELECT 1 FROM lzc.application_federated_jobs fj WHERE fj.job_id=p_job AND fj.delegation_id=binding.id) AND binding.id IS NOT DISTINCT FROM lzc_auth.application_federated_delegation(grant_row.tenant_id,grant_row.instance_id)))';
 definition:=pg_get_functiondef('lzc_auth.delegated_application_plan_context(uuid,uuid)'::regprocedure);
 IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'application_federation_context_missing'; END IF;
 EXECUTE replace(definition,original,replacement);
END $$;

-- Do not project legacy S3 credentials into federated runner inputs.
DO $$ DECLARE signature text; definition text; original text:='''backendCiphertext'',encode(backend.credentials_ciphertext,''hex'')'; replacement text;
BEGIN
 replacement:='''backendCiphertext'',CASE WHEN lzc_auth.application_federated_delegation(grant_row.tenant_id,grant_row.instance_id) IS NULL THEN encode(backend.credentials_ciphertext,''hex'') END';
 FOREACH signature IN ARRAY ARRAY['lzc_auth.delegated_application_plan_operation(uuid,uuid,text,jsonb)','lzc_auth.delegated_application_operation(uuid,uuid,text,jsonb)'] LOOP
  definition:=pg_get_functiondef(signature::regprocedure);
  IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'application_backend_projection_missing: %',signature; END IF;
  EXECUTE replace(definition,original,replacement);
 END LOOP;
END $$;

CREATE FUNCTION lzc_auth.federated_application_runner_context(p_session uuid,p_job uuid,p_ticket text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM lzc_auth.assert_retirement_job_release(p_job);
 PERFORM lzc_auth.delegated_application_operation(p_session,p_job,'assert','{}'::jsonb);
 SELECT jsonb_build_object('tenantId',g.tenant_id,'instanceId',g.instance_id,'organizationId',g.organization_id,
  'profileId',g.credential_profile_id,'userId',d.delegated_by,'serviceAccount',p.service_account,
  'descriptor',b.descriptor,'operation',j.operation)
 INTO result FROM lzc.application_job_grants g JOIN lzc.application_jobs j ON j.id=g.job_id AND j.tenant_id=g.tenant_id
 JOIN lzc.application_runner_tickets t ON t.job_id=j.id AND t.tenant_id=j.tenant_id AND t.consumed_at IS NOT NULL AND t.expires_at>clock_timestamp() AND t.approval_session_id=p_session AND t.ticket_hash=p_ticket
 JOIN lzc.application_job_delegations jd ON jd.job_id=j.id AND jd.tenant_id=j.tenant_id
 JOIN lzc.application_federated_jobs fj ON fj.job_id=j.id AND fj.delegation_id=jd.delegation_id
 JOIN lzc.application_execution_delegations d ON d.id=jd.delegation_id AND d.id=lzc_auth.application_federated_delegation(g.tenant_id,g.instance_id)
 JOIN lzc.credential_profiles p ON p.id=d.credential_profile_id AND p.tenant_id=d.tenant_id
 JOIN lzc.application_job_backends b ON b.job_id=j.id AND b.backend_id=d.backend_id AND b.tenant_id=d.tenant_id
 WHERE j.id=p_job AND g.tenant_id=lzc.current_tenant_id() AND g.owner_user_id=lzc.current_user_id()
 AND g.accelerator_revision='5de44ce892fe7fb2900b9adf5d51f522eff12059' AND t.accelerator_revision=g.accelerator_revision
 AND b.descriptor->>'key'='applications/'||g.tenant_id::text||'/'||g.instance_id::text||'/terraform.tfstate';
 IF result IS NULL THEN RAISE EXCEPTION 'application_execution_unavailable' USING ERRCODE='42501'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.federated_application_runner_context(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.federated_application_runner_context(uuid,uuid,text) TO configurator_app;

CREATE TABLE lzc.application_http_state_locks (
 instance_id uuid PRIMARY KEY REFERENCES lzc.application_instances(id),
 job_id uuid NOT NULL UNIQUE REFERENCES lzc.application_jobs(id),
 lock_id uuid NOT NULL
);
ALTER TABLE lzc.application_http_state_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE lzc.application_http_state_locks FORCE ROW LEVEL SECURITY;
CREATE POLICY migration ON lzc.application_http_state_locks TO configurator_migration USING(true) WITH CHECK(true);
REVOKE ALL ON lzc.application_http_state_locks FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.federated_application_state_action(p_session uuid,p_job uuid,p_ticket text,p_action text,p_lock uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE binding jsonb; instance uuid; held lzc.application_http_state_locks;
BEGIN
 binding:=lzc_auth.federated_application_runner_context(p_session,p_job,p_ticket);
 instance:=(binding->>'instanceId')::uuid;
 PERFORM pg_advisory_xact_lock(hashtextextended('application-http-state:'||instance::text,0));
 -- This job has passed dispatch admission. The per-instance transaction lock
 -- drains in-flight writes before releasing an abandoned terminal job's lock.
 IF p_action='lock' THEN
  DELETE FROM lzc.application_http_state_locks old USING lzc.application_dispatches finished
   WHERE old.instance_id=instance AND old.job_id<>p_job AND finished.job_id=old.job_id
   AND finished.tenant_id=lzc.current_tenant_id() AND finished.status IN ('failed','succeeded');
 END IF;
 SELECT * INTO held FROM lzc.application_http_state_locks WHERE instance_id=instance;
 IF p_action='read' THEN RETURN binding; END IF;
 IF p_lock IS NULL THEN RAISE EXCEPTION 'state_lock_required' USING ERRCODE='40001'; END IF;
 IF p_action='lock' AND held.job_id IS NULL THEN
  INSERT INTO lzc.application_http_state_locks VALUES(instance,p_job,p_lock);
 ELSIF held.job_id IS DISTINCT FROM p_job OR held.lock_id IS DISTINCT FROM p_lock THEN
  RAISE EXCEPTION 'state_locked' USING ERRCODE='40001';
 ELSIF p_action='unlock' THEN DELETE FROM lzc.application_http_state_locks WHERE instance_id=instance;
 ELSIF p_action='write' AND binding->>'operation'='apply' THEN NULL;
 ELSIF p_action<>'lock' THEN RAISE EXCEPTION 'state_write_denied' USING ERRCODE='42501'; END IF;
 RETURN binding;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.federated_application_state_action(uuid,uuid,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.federated_application_state_action(uuid,uuid,text,text,uuid) TO configurator_app;

-- Lifetime and billing observation follows the deployed job, including settled
-- partial Applies. Read its instance state through the same customer bucket.
DO $$ DECLARE definition text; original text;
BEGIN
 definition:=pg_get_functiondef('lzc_auth.application_governance_monitor_context(uuid)'::regprocedure);
 original:='profile.state=''stored'' AND profile.key_id=d.credential_key_id';
 IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'application_monitor_profile_missing'; END IF;
 definition:=replace(definition,original,'('||original||' OR (d.id=lzc_auth.application_federated_delegation(i.tenant_id,i.id) AND EXISTS (SELECT 1 FROM lzc.application_jobs fed JOIN lzc.application_job_delegations fd ON fd.job_id=fed.id AND fd.delegation_id=d.id WHERE fed.instance_id=i.id AND fed.tenant_id=i.tenant_id AND fed.operation=''apply'' AND fed.inputs->>''acceleratorRevision''=''5de44ce892fe7fb2900b9adf5d51f522eff12059'')))');
 original:='''backendCiphertext'',encode(backend.credentials_ciphertext,''hex'')';
 IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'application_monitor_backend_missing'; END IF;
 EXECUTE replace(definition,original,'''backendCiphertext'',CASE WHEN profile.state=''stored'' THEN encode(backend.credentials_ciphertext,''hex'') END');
 definition:=pg_get_functiondef('lzc_auth.application_governance_monitor_claim(text)'::regprocedure);
 definition:=replace(definition,'application_governance_monitor_claim(','federated_application_monitor_claim(');
 original:='WHERE poll_after<=clock_timestamp()';
 IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'application_monitor_candidate_missing'; END IF;
 EXECUTE replace(definition, original, original||' AND lzc_auth.application_federated_delegation(tenant_id,instance_id) IS NOT NULL AND EXISTS (SELECT 1 FROM lzc.application_jobs j WHERE j.tenant_id=application_governance.tenant_id AND j.instance_id=application_governance.instance_id AND j.operation=''apply'' AND j.inputs->>''acceleratorRevision''=''5de44ce892fe7fb2900b9adf5d51f522eff12059'')');
END $$;
REVOKE ALL ON FUNCTION lzc_auth.federated_application_monitor_claim(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.federated_application_monitor_claim(text) TO configurator_app;
