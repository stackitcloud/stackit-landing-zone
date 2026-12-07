-- A standalone platform can reuse only the federation identity of its verified writer.
CREATE FUNCTION lzc_auth.retirement_has_pending_orders(p_tenant uuid,p_orders jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(p_orders) item WHERE NOT EXISTS(
  SELECT 1 FROM lzc.application_expiry_authorities a JOIN lzc.platform_retirements r ON r.id=a.retirement_id
  JOIN lzc.retirement_execution_scopes s ON s.retirement_id=r.id AND s.instance_id=a.instance_id
  WHERE a.tenant_id=p_tenant AND r.tenant_id=p_tenant AND a.instance_id=(item->>'id')::uuid
   AND a.status='completed' AND r.phase='COMPLETE' AND s.stage='complete'))
$$;
REVOKE ALL ON FUNCTION lzc_auth.retirement_has_pending_orders(uuid,jsonb) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.retirement_platform_profile(p_retirement uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.id FROM lzc.platform_retirements r
 JOIN lzc.platform_states s ON s.tenant_id=r.tenant_id AND s.state_key=r.state_key
 JOIN lzc.tenants t ON t.id=r.tenant_id AND t.organization_id=r.organization_id AND t.organization_verified AND t.archived_at IS NULL
 JOIN LATERAL (SELECT run.preparation_id FROM lzc.plan_runs run WHERE run.tenant_id=s.tenant_id
  AND run.state_key=s.state_key AND lzc_auth.retirement_applied_state(s,run.id)
  ORDER BY run.finished_at DESC,run.id DESC LIMIT 1) writer ON true
 JOIN lzc.deployment_preparations prep ON prep.id=writer.preparation_id AND prep.tenant_id=s.tenant_id
 JOIN lzc.credential_profiles p ON p.tenant_id=r.tenant_id AND p.id::text=prep.manifest#>>'{credential,id}'
  AND prep.manifest#>>'{credential,keyId}'='wif:'||p.id::text AND p.state='federation_pending' AND p.key_id IS NULL
 WHERE r.id=p_retirement AND r.tenant_id=lzc.current_tenant_id() AND NOT lzc_auth.retirement_has_pending_orders(r.tenant_id,r.applications)
  AND s.federated_http AND s.backend_id IS NULL AND s.pending_backend_id IS NULL AND s.migration_run_id IS NULL
  AND s.runner_key_ciphertext IS NULL AND s.ciphertext IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM lzc.application_expiry_authorities a WHERE a.retirement_id=r.id)
  AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes scope WHERE scope.retirement_id=r.id
       AND (scope.instance_id IS NOT NULL OR scope.scope_key<>r.state_key))
$$;
REVOKE ALL ON FUNCTION lzc_auth.retirement_platform_profile(uuid) FROM PUBLIC,configurator_app;

-- Check dependent applications inside the same transaction that freezes new orders.
DO $$ DECLARE definition text; anchor text := 'INSERT INTO lzc.platform_retirements(tenant_id,state_key'; BEGIN
 definition:=pg_get_functiondef('lzc_auth.retirement_start(uuid,text,text,timestamptz,uuid,uuid[])'::regprocedure);
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'Missing retirement start insertion'; END IF;
 EXECUTE replace(definition,anchor,'IF state.federated_http AND lzc_auth.retirement_has_pending_orders(state.tenant_id,apps) THEN
   RAISE EXCEPTION ''retirement_dependent_applications_require_cleanup'' USING ERRCODE=''40001'';
 END IF;
 '||anchor);
END $$;

DO $$ DECLARE item record; definition text;
BEGIN
 FOR item IN SELECT * FROM (VALUES
 ('retirement_prepare_control','profile.owner_user_id=lzc.current_user_id()','(profile.owner_user_id=lzc.current_user_id() OR profile.id=lzc_auth.retirement_platform_profile(p_id))'),
 ('retirement_start_job','profile.owner_user_id=lzc.current_user_id()','(profile.owner_user_id=lzc.current_user_id() OR profile.id=lzc_auth.retirement_platform_profile(r.id))'),
 ('retirement_execution_snapshot_authorize','p.owner_user_id=a.operator_id','(p.owner_user_id=a.operator_id OR p.id=lzc_auth.retirement_platform_profile(r.id))'),
 ('application_retirement_custody',' SELECT jsonb_build_object(''organizationId''',
  ' IF lzc_auth.retirement_platform_profile(p_retirement) IS NOT NULL THEN RETURN jsonb_build_object(''platformProfileId'',lzc_auth.retirement_platform_profile(p_retirement)); END IF;
 SELECT jsonb_build_object(''organizationId'''),
 ('retirement_prepare_control','lzc_auth.application_retirement_federated_binding(p_id,profile.id,p_version,p_kid)',
  '(lzc_auth.application_retirement_federated_binding(p_id,profile.id,p_version,p_kid) OR
     (p_version=1 AND p_kid=''wif:''||profile.id::text AND profile.id=lzc_auth.retirement_platform_profile(p_id)))'),
 ('retirement_start_job','lzc_auth.application_retirement_federated_binding(r.id,profile.id,grant_row.credential_version,grant_row.credential_key_id)',
  '(lzc_auth.application_retirement_federated_binding(r.id,profile.id,grant_row.credential_version,grant_row.credential_key_id) OR
    (grant_row.credential_version=1 AND grant_row.credential_key_id=''wif:''||profile.id::text AND profile.id=lzc_auth.retirement_platform_profile(r.id)))'),
 ('retirement_execution_snapshot_authorize','lzc_auth.application_retirement_federated_binding(r.id,p.id,g.credential_version,g.credential_key_id)',
  '(lzc_auth.application_retirement_federated_binding(r.id,p.id,g.credential_version,g.credential_key_id) OR
    (g.credential_version=1 AND g.credential_key_id=''wif:''||p.id::text AND p.id=lzc_auth.retirement_platform_profile(r.id)))'),
 ('guard_retirement_credentials','IF NOT EXISTS(SELECT 1 FROM lzc.retirement_control_grants g',
  'IF NOT EXISTS(SELECT 1 FROM lzc.retirement_control_grants g JOIN lzc.platform_retirements r ON r.id=g.retirement_id
   JOIN lzc.retirement_execution_scopes s ON s.id=NEW.scope_id AND s.retirement_id=r.id AND s.instance_id IS NULL AND s.scope_key=r.state_key
   WHERE g.id=NEW.control_grant_id AND g.retirement_id=NEW.retirement_id AND g.generation=NEW.generation AND r.generation=g.generation
   AND r.tenant_id=NEW.tenant_id AND g.operator_id=NEW.operator_id AND s.stage=NEW.phase
   AND g.credential_version=1 AND g.credential_key_id=''wif:''||g.credential_profile_id::text
   AND g.credential_profile_id=lzc_auth.retirement_platform_profile(r.id))
 AND NOT EXISTS(SELECT 1 FROM lzc.retirement_control_grants g'),
 ('retirement_workload_identity','AND lzc_auth.application_profile_migrated(t.id,p.id)
   AND s.instance_id IS NOT NULL AND job.phase=''remove_application''
   AND lzc_auth.application_retirement_federated_binding(r.id,p.id,g.credential_version,g.credential_key_id)',
  'AND ((s.instance_id IS NULL AND s.scope_key=r.state_key AND p.id=lzc_auth.retirement_platform_profile(r.id)) OR
    (lzc_auth.application_profile_migrated(t.id,p.id) AND s.instance_id IS NOT NULL AND job.phase=''remove_application''
    AND lzc_auth.application_retirement_federated_binding(r.id,p.id,g.credential_version,g.credential_key_id)))')
 ) AS updates(name,original,replacement)
 LOOP
 SELECT pg_get_functiondef(p.oid) INTO STRICT definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='lzc_auth' AND p.proname=item.name;
 IF strpos(definition,item.original)=0 THEN RAISE EXCEPTION 'Missing platform retirement binding in %',item.name; END IF;
 EXECUTE replace(definition,item.original,item.replacement);
 END LOOP;
END $$;
