-- Only public object references and hashes belong here. The random share is held by the customer's bucket.
CREATE TABLE lzc.application_retirement_custody (
 retirement_id uuid PRIMARY KEY REFERENCES lzc.platform_retirements(id),
 instance_id uuid NOT NULL REFERENCES lzc.application_instances(id),
 applied_job_id uuid NOT NULL REFERENCES lzc.application_jobs(id),
 backend_id uuid NOT NULL REFERENCES lzc.state_backends(id),
 profile_id uuid NOT NULL REFERENCES lzc.credential_profiles(id),
 share_id uuid NOT NULL UNIQUE,
 share_sha256 text NOT NULL CHECK(share_sha256 ~ '^[0-9a-f]{64}$')
);
ALTER TABLE lzc.application_retirement_custody ENABLE ROW LEVEL SECURITY;
ALTER TABLE lzc.application_retirement_custody FORCE ROW LEVEL SECURITY;
CREATE POLICY custody_migration ON lzc.application_retirement_custody TO configurator_migration USING(true) WITH CHECK(true);
REVOKE ALL ON lzc.application_retirement_custody FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.application_retirement_custody(p_actor uuid,p_job uuid,p_retirement uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; job lzc.retirement_jobs;
BEGIN
 IF p_job IS NOT NULL THEN
  SELECT * INTO job FROM lzc.retirement_jobs j WHERE j.id=p_job AND j.tenant_id=lzc.current_tenant_id() AND j.operator_id=lzc.current_user_id()
   AND j.retirement_id=p_retirement AND j.ticket_hash=nullif(current_setting('lzc.retirement_runner_ticket',true),'')
   AND j.stopped_at IS NULL AND (j.expires_at>clock_timestamp() OR (j.operation='apply' AND j.input_claimed_at IS NOT NULL AND j.status IN ('applying','recovery_required')));
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid_runner_ticket' USING ERRCODE='42501'; END IF;
  PERFORM lzc_auth.retirement_execution_authorize(coalesce(job.automation_id,job.issuer_session_id),p_retirement,job.scope_id,p_job);
 ELSE
  PERFORM lzc_auth.retirement_execution_authorize(p_actor,p_retirement,NULL,NULL);
 END IF;
 SELECT jsonb_build_object('organizationId',r.organization_id,'instanceId',a.instance_id,'projectId',g.project_id,
  'profileId',p.id,'appliedJobId',applied.id,'backendId',backend.id,'descriptor',b.descriptor,
  'share',CASE WHEN c.retirement_id IS NULL THEN NULL ELSE jsonb_build_object('id',c.share_id,'sha256',c.share_sha256) END)
 INTO result
 FROM lzc.platform_retirements r JOIN lzc.application_expiry_authorities a ON a.retirement_id=r.id AND a.tenant_id=r.tenant_id
 JOIN lzc.application_governance g ON g.instance_id=a.instance_id
 JOIN lzc.tenants t ON t.id=r.tenant_id AND t.organization_verified AND t.archived_at IS NULL AND t.organization_id=r.organization_id AND t.credential_migration_hold
 JOIN lzc.application_execution_delegations d ON d.id=a.delegation_id AND d.tenant_id=r.tenant_id AND d.revoked_at IS NULL
 JOIN lzc.application_platform_contracts contract ON contract.revision=d.platform_revision AND contract.tenant_id=r.tenant_id
  AND contract.organization_id=r.organization_id AND contract.credential_profile_id=d.credential_profile_id
  AND contract.credential_key_id=d.credential_key_id AND contract.credential_version=d.credential_version
 JOIN lzc.credential_profiles p ON p.tenant_id=r.tenant_id AND p.id=d.credential_profile_id AND p.state='federation_pending' AND p.key_id IS NULL
 JOIN lzc.credential_federation_origins origin ON origin.profile_id=p.id AND origin.tenant_id=r.tenant_id
  AND origin.binding_sha256=sha256(convert_to(jsonb_build_array(p.tenant_id,p.id,p.service_account,d.credential_key_id)::text,'UTF8'))
 JOIN lzc.state_backends backend ON backend.id=d.backend_id AND backend.tenant_id=r.tenant_id AND backend.identity_sha256=d.backend_identity
 JOIN LATERAL (SELECT j.id FROM lzc.application_jobs j JOIN lzc.application_dispatches dispatch ON dispatch.job_id=j.id
   WHERE j.instance_id=a.instance_id AND j.tenant_id=r.tenant_id AND j.operation='apply'
    AND coalesce(j.inputs->>'purpose','standard')<>'destroy' AND dispatch.status IN ('succeeded','failed')
    ORDER BY j.created_at DESC,j.id DESC LIMIT 1) applied ON true
 JOIN lzc.application_job_backends b ON b.job_id=applied.id AND b.backend_id=backend.id
 LEFT JOIN lzc.application_retirement_custody c ON c.retirement_id=r.id
 WHERE r.id=p_retirement AND r.tenant_id=lzc.current_tenant_id()
  AND r.state_key='applications/'||r.tenant_id::text||'/'||a.instance_id::text||'/terraform.tfstate'
  AND b.descriptor->>'key'=r.state_key AND b.descriptor-'key'=backend.descriptor-'key'
  AND (c.retirement_id IS NULL OR (c.instance_id=a.instance_id AND c.applied_job_id=applied.id AND c.backend_id=backend.id AND c.profile_id=p.id));
 IF result IS NULL THEN RAISE EXCEPTION 'retirement_customer_state_unverified' USING ERRCODE='42501'; END IF;
 RETURN result;
END $$;
CREATE FUNCTION lzc_auth.bind_application_retirement_custody(p_actor uuid,p_retirement uuid,p_context jsonb,p_share uuid,p_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE binding jsonb;
BEGIN
 PERFORM lzc_auth.retirement_lock();
 PERFORM lzc_auth.application_expiry_preparation_authorize(p_actor,p_retirement);
 binding:=lzc_auth.application_retirement_custody(p_actor,NULL,p_retirement);
 IF binding IS DISTINCT FROM p_context OR binding->'share'<>'null'::jsonb OR
  EXISTS(SELECT 1 FROM lzc.retirement_inventories i WHERE i.retirement_id=p_retirement) OR
  EXISTS(SELECT 1 FROM lzc.retirement_jobs j WHERE j.retirement_id=p_retirement)
 THEN RAISE EXCEPTION 'retirement_customer_state_changed' USING ERRCODE='40001'; END IF;
 INSERT INTO lzc.application_retirement_custody VALUES (p_retirement,(binding->>'instanceId')::uuid,(binding->>'appliedJobId')::uuid,
 (binding->>'backendId')::uuid,(binding->>'profileId')::uuid,p_share,p_hash);
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_retirement_custody(uuid,uuid,uuid),lzc_auth.bind_application_retirement_custody(uuid,uuid,jsonb,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_retirement_custody(uuid,uuid,uuid),lzc_auth.bind_application_retirement_custody(uuid,uuid,jsonb,uuid,text) TO configurator_app;
