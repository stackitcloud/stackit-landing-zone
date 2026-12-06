INSERT INTO lzc.application_execution_sources(revision,provider_lock_sha256,tofu_version,contract_version,status)
 SELECT '5de44ce892fe7fb2900b9adf5d51f522eff12059',provider_lock_sha256,tofu_version,contract_version,'supported'
 FROM lzc.application_execution_sources WHERE revision='2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a';
UPDATE lzc.application_execution_sources SET replacement_revision='5de44ce892fe7fb2900b9adf5d51f522eff12059' WHERE revision<>'5de44ce892fe7fb2900b9adf5d51f522eff12059';

DO $$
DECLARE table_name text; constraint_name text; definition text; signature text;
 old_source text := '''2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a'''; new_source text := '''5de44ce892fe7fb2900b9adf5d51f522eff12059''';
BEGIN
 FOREACH table_name IN ARRAY ARRAY['application_job_grants','application_runner_tickets'] LOOP
  constraint_name:=table_name||'_accelerator_revision_check';
  SELECT pg_get_constraintdef(oid) INTO definition FROM pg_constraint WHERE conrelid=('lzc.'||table_name)::regclass AND conname=constraint_name;
  IF definition IS NULL OR strpos(definition,old_source)=0 THEN RAISE EXCEPTION 'application_federation_source_constraint_missing'; END IF;
  EXECUTE format('ALTER TABLE lzc.%I DROP CONSTRAINT %I',table_name,constraint_name);
  EXECUTE format('ALTER TABLE lzc.%I ADD CONSTRAINT %I %s',table_name,constraint_name,replace(definition,old_source,old_source||','||new_source));
 END LOOP;
 FOREACH signature IN ARRAY ARRAY['lzc.issue_application_job_grant()','lzc_auth.reserve_application_dispatch(uuid,uuid)','lzc_auth.delegated_application_plan_operation(uuid,uuid,text,jsonb)','lzc_auth.application_execution_compatibility_valid(uuid,jsonb)','lzc.validate_application_access_inputs()'] LOOP
  definition:=pg_get_functiondef(signature::regprocedure);
  IF strpos(definition,old_source)=0 THEN RAISE EXCEPTION 'application_federation_source_guard_missing: %',signature; END IF;
  EXECUTE replace(definition,old_source,old_source||','||new_source);
 END LOOP;

 FOREACH signature IN ARRAY ARRAY['lzc.validate_application_audit_inputs()', 'lzc.validate_application_git_inputs()', 'lzc_auth.request_application_upgrade(uuid,uuid,uuid,uuid,uuid,jsonb,boolean)', 'lzc_auth.request_application_platform_upgrade(uuid,uuid,uuid,uuid,uuid,boolean)'] LOOP
  definition:=pg_get_functiondef(signature::regprocedure);
  IF strpos(definition,old_source)=0 THEN RAISE EXCEPTION 'application_source_guard_missing: %',signature; END IF;
  IF signature='lzc.validate_application_git_inputs()' THEN
   IF strpos(definition,'IS DISTINCT FROM '||old_source)=0 THEN RAISE EXCEPTION 'application_git_guard_missing'; END IF;
   definition:=replace(definition,'NEW.inputs->>''acceleratorRevision'' IS DISTINCT FROM '||old_source,'coalesce(NEW.inputs->>''acceleratorRevision'','''') NOT IN ('||old_source||','||new_source||')');
  ELSE
   definition:=replace(definition,old_source||')',old_source||','||new_source||')');
   definition:=replace(definition,'upgrade_application_execution(p_session,p_instance,'||old_source||','||new_source,'upgrade_application_execution(p_session,p_instance,'||new_source);
   definition:=replace(definition,'upgrade_application_execution(p_session,p_instance,'||old_source,'upgrade_application_execution(p_session,p_instance,'||new_source);
  END IF;
  EXECUTE definition;
 END LOOP;
END $$;
