-- A workspace operator can explicitly request a fresh Plan on the surviving
-- custody State. No old artifact or execution ticket can be used again.
CREATE FUNCTION lzc_auth.application_expiry_settled(p_instance uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM lzc.application_expiry_authorities e
 JOIN lzc.application_governance g ON g.instance_id=e.instance_id
 JOIN lzc.retirement_automations a ON a.id=e.automation_id AND a.retirement_id=e.retirement_id AND a.tenant_id=e.tenant_id
 JOIN lzc.platform_retirements r ON r.id=a.retirement_id AND r.generation=a.generation AND r.organization_id=a.organization_id
 JOIN lzc.retirement_jobs j ON j.id=a.current_job_id AND j.automation_id=a.id AND j.generation=a.generation AND j.control_grant_id=a.control_grant_id
 JOIN lzc.retirement_execution_scopes s ON s.id=j.scope_id AND s.retirement_id=r.id AND s.instance_id=e.instance_id AND s.application_expiry_authority_id=e.id
 JOIN lzc.application_retirement_custody c ON c.instance_id=e.instance_id AND c.retirement_id=r.id
 WHERE e.instance_id=p_instance AND e.tenant_id=lzc.current_tenant_id() AND e.status='needs-attention'
 AND e.expires_at>clock_timestamp() AND g.deadline<=clock_timestamp() AND e.revision=g.revision
 AND r.phase='NEEDS_ATTENTION' AND a.status='failed' AND a.error_code='retirement_native_apply_failed'
 AND j.status='failed' AND j.native_status='failed' AND j.phase='remove_application' AND j.operation='apply'
 AND j.stopped_at IS NOT NULL AND j.recovery_ciphertext IS NULL AND s.lock_run_id IS NULL AND s.stage='remove_application'
 AND j.result->>'stateSha256'=s.current_state_sha256 AND j.result->>'errorCode'=a.error_code
 AND NOT EXISTS(SELECT 1 FROM lzc.retirement_jobs other WHERE other.retirement_id=r.id AND other.id<>j.id AND (other.created_at>=j.created_at OR other.stopped_at IS NULL))
 AND NOT EXISTS(SELECT 1 FROM lzc.retirement_automations other WHERE other.retirement_id=r.id AND other.id<>a.id AND other.approved_at>=a.approved_at))
$$;
REVOKE ALL ON FUNCTION lzc_auth.application_expiry_settled(uuid) FROM PUBLIC,configurator_app;

DO $$ DECLARE definition text; anchor text; signature text;
BEGIN
 definition:=pg_get_functiondef('lzc_auth.application_expiry_retryable(uuid,uuid)'::regprocedure);
 anchor:='AND EXISTS (';
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'missing retry check'; END IF;
 definition:=replace(definition,anchor,'AND (lzc_auth.application_expiry_settled(p_instance) OR EXISTS (');
 anchor:='j.retirement_id=r.id));';
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'missing retry predicate'; END IF;
 EXECUTE replace(definition,anchor,'j.retirement_id=r.id)));');

 definition:=pg_get_functiondef('lzc_auth.retry_application_expiry(uuid,uuid,uuid,integer)'::regprocedure);
 anchor:='UPDATE lzc.application_expiry_authorities SET status=';
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'missing retry transition'; END IF;
 EXECUTE replace(definition,anchor,$prepare$
 IF a.automation_id IS NOT NULL THEN
  UPDATE lzc.platform_retirements SET phase='PREPARED' WHERE id=a.retirement_id;
 END IF;
 $prepare$||anchor);

 FOREACH signature IN ARRAY ARRAY['lzc_auth.application_expiry_claim(text)','lzc_auth.federated_application_expiry_claim(text)'] LOOP
  definition:=pg_get_functiondef(signature::regprocedure);
  anchor:='RETURN jsonb_build_object(''id'',authority.id,';
  IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'missing claim payload'; END IF;
  EXECUTE replace(definition,anchor,anchor||'''existingCustody'',authority.automation_id IS NOT NULL,');
 END LOOP;

 definition:=pg_get_functiondef('lzc_auth.application_expiry_approve_snapshot(uuid,jsonb,text)'::regprocedure);
 anchor:='INSERT INTO lzc.retirement_automations';
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'missing snapshot check'; END IF;
 EXECUTE replace(definition,anchor,$subset$
 IF authority.automation_id IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM lzc.retirement_automations previous WHERE previous.id=authority.automation_id
   AND previous.retirement_id=retirement.id AND previous.generation=retirement.generation
   AND previous.status='failed' AND previous.control_grant_id=grant_row.id
   AND previous.snapshot#>>'{scopes,0,lineage}'=snapshot_scope->>'lineage'
   AND previous.snapshot#>'{scopes,0,phases}'=snapshot_scope->'phases'
   AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(snapshot_scope->'resources') item WHERE
     NOT EXISTS (SELECT 1 FROM jsonb_array_elements(previous.snapshot#>'{scopes,0,resources}') old WHERE old=item))
 ) THEN RAISE EXCEPTION 'application_expiry_snapshot_changed' USING ERRCODE='40001'; END IF;
 $subset$||anchor);
END $$;
