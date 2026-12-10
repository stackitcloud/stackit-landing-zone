-- Explicit, local-only deletion. No cloud lookup, inferred deletion, or Cloud API
-- mutation. A missing organisation proof must not strand a local workspace owner.
CREATE TABLE lzc.configuration_forget_receipts (
 configuration_id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES lzc.tenants(id),
 actor_id uuid NOT NULL REFERENCES lzc_auth.users(id), deleted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 counts jsonb NOT NULL, preview_sha256 text NOT NULL
);
CREATE TABLE lzc.configuration_forget_authorizations (
 transaction_id xid8 PRIMARY KEY, tenant_id uuid NOT NULL, actor_id uuid NOT NULL,
 configuration_id uuid NOT NULL, rows jsonb NOT NULL
);
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['configuration_forget_receipts','configuration_forget_authorizations'] LOOP
  EXECUTE format('ALTER TABLE lzc.%I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE lzc.%I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('CREATE POLICY forget_migration ON lzc.%I TO configurator_migration USING(true) WITH CHECK(true)',tab);
  EXECUTE format('REVOKE ALL ON lzc.%I FROM PUBLIC,configurator_app',tab);
 END LOOP;
END $$;

CREATE FUNCTION lzc_auth.configuration_forget_authorize(p_session uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM lzc_auth.authorize_application(p_session,lzc.current_tenant_id(),'publish');
 IF NOT EXISTS(SELECT 1 FROM lzc.memberships WHERE tenant_id=lzc.current_tenant_id() AND user_id=lzc.current_user_id()
  AND manage_members AND 'platform-engineer'=ANY(product_roles))
 THEN RAISE EXCEPTION 'configuration_forget_access_denied' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.configuration_forget_authorize(uuid) FROM PUBLIC,configurator_app;

-- Identifiers come exclusively from pg_catalog, never from browser input.
CREATE FUNCTION lzc_auth.configuration_forget_key(p_table oid,p_alias text) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE expression text;
BEGIN
 SELECT 'jsonb_build_object('||string_agg(format('%L,%I.%I',a.attname,p_alias,a.attname),',' ORDER BY k.ordinality)||')' INTO expression
 FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(num,ordinality)
 JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.num WHERE i.indrelid=p_table AND i.indisprimary;
 IF expression IS NULL THEN RAISE EXCEPTION 'configuration_forget_scope_unsupported' USING ERRCODE='55000'; END IF;
 RETURN expression;
END $$;
CREATE FUNCTION lzc_auth.configuration_forget_rows(p_table regclass,p_filter text,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; tenant text;
BEGIN
 tenant:=CASE WHEN EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=p_table AND attname='tenant_id' AND NOT attisdropped) THEN 'r.tenant_id::text' ELSE 'NULL::text' END;
 EXECUTE format('SELECT coalesce(jsonb_agg(v ORDER BY v),''[]''::jsonb) FROM (SELECT jsonb_build_object(''key'',%s,''version'',r.xmin::text,''tenantId'',%s) v FROM %s r WHERE %s) selected',
  lzc_auth.configuration_forget_key(p_table,'r'),tenant,p_table,p_filter) INTO result USING p_args;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.configuration_forget_key(oid,text),lzc_auth.configuration_forget_rows(regclass,text,jsonb) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.configuration_forget_scope(p_tenant uuid,p_configuration uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE selected jsonb:='{}'; args jsonb; state_keys jsonb; revisions jsonb; instances jsonb; fk record; rows jsonb; merged jsonb;
 previous jsonb; join_expression text; parent_expression text; rounds integer:=0; entry record; count_rows bigint; backend record; shared boolean;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM lzc.configurations WHERE id=p_configuration AND tenant_id=p_tenant) THEN
  RAISE EXCEPTION 'configuration_not_found' USING ERRCODE='55000'; END IF;
 SELECT coalesce(jsonb_agg(s.state_key ORDER BY s.state_key),'[]'::jsonb) INTO state_keys FROM lzc.platform_states s
 WHERE s.tenant_id=p_tenant AND (s.configuration_id=p_configuration::text OR EXISTS(SELECT 1 FROM lzc.state_configuration_aliases a WHERE a.tenant_id=p_tenant AND a.state_key=s.state_key AND a.configuration_id=p_configuration::text)
  OR EXISTS(SELECT 1 FROM lzc.plan_runs run JOIN lzc.deployment_preparations p ON p.id=run.preparation_id WHERE run.tenant_id=p_tenant AND run.state_key=s.state_key AND p.manifest#>>'{source,configurationId}'=p_configuration::text));
 SELECT coalesce(jsonb_agg(DISTINCT key ORDER BY key),'[]'::jsonb) INTO state_keys FROM (
  SELECT jsonb_array_elements_text(state_keys) AS key UNION
  SELECT run.state_key FROM lzc.plan_runs run JOIN lzc.deployment_preparations p ON p.id=run.preparation_id
  WHERE run.tenant_id=p_tenant AND run.state_key IS NOT NULL AND p.manifest#>>'{source,configurationId}'=p_configuration::text
 ) keys;
 IF EXISTS(SELECT 1 FROM lzc.state_configuration_aliases a JOIN lzc.configurations c ON c.id::text=a.configuration_id AND c.tenant_id=a.tenant_id WHERE a.tenant_id=p_tenant AND a.state_key IN(SELECT jsonb_array_elements_text(state_keys)) AND c.id<>p_configuration) OR
 EXISTS(SELECT 1 FROM lzc.platform_states s JOIN lzc.configurations c ON c.id::text=s.configuration_id AND c.tenant_id=s.tenant_id WHERE s.state_key IN(SELECT jsonb_array_elements_text(state_keys)) AND c.id<>p_configuration) OR
 EXISTS(SELECT 1 FROM lzc.plan_runs run JOIN lzc.deployment_preparations p ON p.id=run.preparation_id JOIN lzc.configurations c ON c.id::text=p.manifest#>>'{source,configurationId}' AND c.tenant_id=run.tenant_id
  WHERE run.tenant_id=p_tenant AND run.state_key IN(SELECT jsonb_array_elements_text(state_keys)) AND c.id<>p_configuration) THEN
  RAISE EXCEPTION 'configuration_forget_shared_state' USING ERRCODE='55000'; END IF;
 SELECT coalesce(jsonb_agg(s.revision::text ORDER BY s.revision),'[]'::jsonb) INTO revisions FROM lzc.application_platform_sources s WHERE s.tenant_id=p_tenant AND s.state_key IN(SELECT jsonb_array_elements_text(state_keys));
 SELECT coalesce(jsonb_agg(i.id::text ORDER BY i.id),'[]'::jsonb) INTO instances FROM lzc.application_instances i JOIN lzc.application_template_versions v ON v.id=i.version_id
 WHERE i.tenant_id=p_tenant AND v.platform_revision::text IN(SELECT jsonb_array_elements_text(revisions));
 args:=jsonb_build_object('tenant',p_tenant,'configuration',p_configuration,'states',state_keys,'revisions',revisions,'instances',instances);
 selected:=jsonb_build_object(
  'lzc.configurations',lzc_auth.configuration_forget_rows('lzc.configurations','r.id=($1->>''configuration'')::uuid',args),
  'lzc.platform_states',lzc_auth.configuration_forget_rows('lzc.platform_states','r.tenant_id=($1->>''tenant'')::uuid AND r.state_key IN(SELECT jsonb_array_elements_text($1->''states''))',args),
  'lzc.deployment_preparations',lzc_auth.configuration_forget_rows('lzc.deployment_preparations','r.tenant_id=($1->>''tenant'')::uuid AND (r.manifest#>>''{source,configurationId}''=$1->>''configuration'' OR EXISTS(SELECT 1 FROM lzc.plan_runs run WHERE run.preparation_id=r.id AND run.state_key IN(SELECT jsonb_array_elements_text($1->''states''))))',args),
  'lzc.application_platform_contracts',lzc_auth.configuration_forget_rows('lzc.application_platform_contracts','r.tenant_id=($1->>''tenant'')::uuid AND r.revision::text IN(SELECT jsonb_array_elements_text($1->''revisions''))',args),
  'lzc.platform_retirements',lzc_auth.configuration_forget_rows('lzc.platform_retirements','r.tenant_id=($1->>''tenant'')::uuid AND (r.state_key IN(SELECT jsonb_array_elements_text($1->''states'')) OR EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes s WHERE s.retirement_id=r.id AND s.instance_id::text IN(SELECT jsonb_array_elements_text($1->''instances''))))',args));
 args:=args||jsonb_build_object('retirements',(SELECT coalesce(jsonb_agg(value->'key'->>'id'),'[]'::jsonb) FROM jsonb_array_elements(selected->'lzc.platform_retirements')));
 selected:=selected||jsonb_build_object('lzc_auth.notifications',lzc_auth.configuration_forget_rows('lzc_auth.notifications',
  'r.tenant_id=($1->>''tenant'')::uuid AND ((r.resource_type=''application'' AND r.resource_id::text IN(SELECT jsonb_array_elements_text($1->''instances''))) OR (r.resource_type=''retirement'' AND r.resource_id::text IN(SELECT jsonb_array_elements_text($1->''retirements''))) OR (r.resource_type=''platform'' AND EXISTS(SELECT 1 FROM lzc.plan_runs run JOIN lzc.deployment_preparations p ON p.id=run.preparation_id WHERE run.id=r.resource_id AND (run.state_key IN(SELECT jsonb_array_elements_text($1->''states'')) OR p.manifest#>>''{source,configurationId}''=$1->>''configuration''))))',args));
 IF EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes s JOIN lzc.platform_retirements r ON r.id=s.retirement_id
  WHERE r.tenant_id=p_tenant AND EXISTS(SELECT 1 FROM jsonb_array_elements(selected->'lzc.platform_retirements') x WHERE x->'key'->>'id'=r.id::text)
  AND ((s.instance_id IS NOT NULL AND s.instance_id::text NOT IN(SELECT jsonb_array_elements_text(instances))) OR
   (s.instance_id IS NULL AND r.state_key NOT IN(SELECT jsonb_array_elements_text(state_keys))))) THEN
  RAISE EXCEPTION 'configuration_forget_shared_state' USING ERRCODE='55000'; END IF;
 -- Incoming foreign keys define ownership descendants, never shared parents
 -- such as workspace credentials, backend registrations, users or memberships.
 LOOP
  previous:=selected; rounds:=rounds+1;
  FOR fk IN SELECT c.*,c.conrelid::regclass::text AS child,c.confrelid::regclass::text AS parent FROM pg_constraint c
   JOIN pg_class cl ON cl.oid=c.conrelid JOIN pg_namespace n ON n.oid=cl.relnamespace
   WHERE c.contype='f' AND n.nspname IN('lzc','lzc_auth') ORDER BY c.oid LOOP
   IF NOT selected ? fk.parent OR jsonb_array_length(selected->fk.parent)=0 THEN CONTINUE; END IF;
   SELECT string_agg(format('r.%I=p.%I',child.attname,parent.attname),' AND ' ORDER BY k.ordinality) INTO join_expression
   FROM unnest(fk.conkey,fk.confkey) WITH ORDINALITY k(cnum,pnum,ordinality)
   JOIN pg_attribute child ON child.attrelid=fk.conrelid AND child.attnum=k.cnum
   JOIN pg_attribute parent ON parent.attrelid=fk.confrelid AND parent.attnum=k.pnum;
   parent_expression:=lzc_auth.configuration_forget_key(fk.confrelid,'p');
   rows:=lzc_auth.configuration_forget_rows(fk.conrelid,format('EXISTS(SELECT 1 FROM %s p WHERE %s AND EXISTS(SELECT 1 FROM jsonb_array_elements($1) chosen WHERE %s=chosen->''key''))',fk.confrelid::regclass,join_expression,parent_expression),selected->fk.parent);
   SELECT coalesce(jsonb_agg(DISTINCT value ORDER BY value),'[]'::jsonb) INTO merged FROM jsonb_array_elements(coalesce(selected->fk.child,'[]'::jsonb)||rows);
   IF jsonb_array_length(merged)>0 THEN selected:=jsonb_set(selected,ARRAY[fk.child],merged); END IF;
  END LOOP;
  IF selected=previous THEN EXIT; END IF;
  IF rounds>128 OR octet_length(selected::text)>16777216 THEN RAISE EXCEPTION 'configuration_forget_scope_unsupported' USING ERRCODE='55000'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(selected->'lzc.platform_states','[]')) x WHERE x->'key'->>'state_key' NOT IN(SELECT jsonb_array_elements_text(state_keys))) OR
 EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(selected->'lzc.configurations','[]')) x WHERE x->'key'->>'id'<>p_configuration::text) OR
 EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(selected->'lzc.application_instances','[]')) x WHERE x->'key'->>'id' NOT IN(SELECT jsonb_array_elements_text(instances))) OR
 EXISTS(SELECT 1 FROM lzc.application_platform_sources s WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(selected->'lzc.application_platform_sources','[]')) x WHERE x->'key'->>'revision'=s.revision::text) AND s.state_key NOT IN(SELECT jsonb_array_elements_text(state_keys))) OR
 EXISTS(SELECT 1 FROM lzc.application_jobs j WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(selected->'lzc.application_jobs','[]')) x WHERE x->'key'->>'id'=j.id::text) AND j.instance_id::text NOT IN(SELECT jsonb_array_elements_text(instances))) OR
 EXISTS(SELECT 1 FROM lzc.retirement_jobs j WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(selected->'lzc.retirement_jobs','[]')) x WHERE x->'key'->>'id'=j.id::text) AND j.retirement_id::text NOT IN(SELECT jsonb_array_elements_text(args->'retirements'))) OR
 EXISTS(SELECT 1 FROM lzc.plan_runs run JOIN lzc.deployment_preparations p ON p.id=run.preparation_id
  WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(selected->'lzc.plan_runs','[]')) x WHERE x->'key'->>'id'=run.id::text) AND
   ((run.state_key IS NOT NULL AND run.state_key NOT IN(SELECT jsonb_array_elements_text(state_keys))) OR EXISTS(SELECT 1 FROM lzc.configurations c WHERE c.tenant_id=p_tenant AND c.id<>p_configuration AND c.id::text=p.manifest#>>'{source,configurationId}'))) THEN
  RAISE EXCEPTION 'configuration_forget_shared_state' USING ERRCODE='55000'; END IF;
 -- Backend registrations are removable parents only when every reference is
 -- already in this deletion. Shared registries and credential profiles survive.
 FOR backend IN SELECT DISTINCT b.id FROM lzc.state_backends b JOIN lzc.platform_states s ON s.backend_id=b.id
  WHERE b.tenant_id=p_tenant AND s.state_key IN(SELECT jsonb_array_elements_text(state_keys)) LOOP
  shared:=false;
  FOR fk IN SELECT c.*,c.conrelid::regclass::text AS child FROM pg_constraint c WHERE c.contype='f' AND c.confrelid='lzc.state_backends'::regclass LOOP
   SELECT string_agg(format('r.%I=p.%I',child.attname,parent.attname),' AND ' ORDER BY k.ordinality) INTO join_expression
   FROM unnest(fk.conkey,fk.confkey) WITH ORDINALITY k(cnum,pnum,ordinality)
   JOIN pg_attribute child ON child.attrelid=fk.conrelid AND child.attnum=k.cnum JOIN pg_attribute parent ON parent.attrelid=fk.confrelid AND parent.attnum=k.pnum;
   rows:=lzc_auth.configuration_forget_rows(fk.conrelid,format('EXISTS(SELECT 1 FROM lzc.state_backends p WHERE p.id=($1->>''id'')::uuid AND %s)',join_expression),jsonb_build_object('id',backend.id));
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(rows) candidate WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(selected->fk.child,'[]'::jsonb)) chosen WHERE chosen->'key'=candidate->'key')) THEN shared:=true; EXIT; END IF;
  END LOOP;
  IF NOT shared THEN
   rows:=lzc_auth.configuration_forget_rows('lzc.state_backends','r.id=($1->>''id'')::uuid',jsonb_build_object('id',backend.id));
   SELECT coalesce(jsonb_agg(DISTINCT value ORDER BY value),'[]'::jsonb) INTO merged FROM jsonb_array_elements(coalesce(selected->'lzc.state_backends','[]'::jsonb)||rows);
   selected:=jsonb_set(selected,ARRAY['lzc.state_backends'],merged);
  END IF;
 END LOOP;
 FOR entry IN SELECT * FROM jsonb_each(selected) LOOP
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(entry.value) row WHERE row->>'tenantId' IS NOT NULL AND row->>'tenantId'<>p_tenant::text) THEN
   RAISE EXCEPTION 'configuration_forget_shared_state' USING ERRCODE='55000'; END IF;
 END LOOP;
 SELECT coalesce(sum(jsonb_array_length(value)),0) INTO count_rows FROM jsonb_each(selected);
 IF count_rows>100000 THEN RAISE EXCEPTION 'configuration_forget_scope_unsupported' USING ERRCODE='55000'; END IF;
 RETURN selected;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.configuration_forget_scope(uuid,uuid) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.configuration_forget_idle(p_tenant uuid,p_configuration uuid,p_scope jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF lzc_auth.deletion_blocker(p_tenant,p_configuration)='execution_active' OR EXISTS(
  SELECT 1 FROM lzc.retirement_jobs j WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_scope->'lzc.retirement_jobs','[]')) x WHERE x->'key'->>'id'=j.id::text)
  AND (j.status IN('starting','initializing','validating','planning','applying','recovery_required') OR (j.input_claimed_at IS NOT NULL AND j.stopped_at IS NULL))) OR EXISTS(
  SELECT 1 FROM lzc.retirement_automations a WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_scope->'lzc.retirement_automations','[]')) x WHERE x->'key'->>'id'=a.id::text) AND a.lease_until>clock_timestamp()) OR EXISTS(
  SELECT 1 FROM lzc.application_expiry_authorities a WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_scope->'lzc.application_expiry_authorities','[]')) x WHERE x->'key'->>'id'=a.id::text) AND a.lease_until>clock_timestamp()) OR EXISTS(
  SELECT 1 FROM lzc_auth.notifications n WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_scope->'lzc_auth.notifications','[]')) x WHERE x->'key'->>'id'=n.id::text) AND n.email_status='sending') THEN
  RAISE EXCEPTION 'configuration_execution_active' USING ERRCODE='55000'; END IF;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.configuration_forget_idle(uuid,uuid,jsonb) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.configuration_forget_preview(p_session uuid,p_configuration uuid,p_revision integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE scope jsonb; counts jsonb;
BEGIN
 PERFORM lzc_auth.configuration_forget_authorize(p_session); PERFORM lzc_auth.retirement_lock();
 IF NOT EXISTS(SELECT 1 FROM lzc.configurations WHERE id=p_configuration AND tenant_id=lzc.current_tenant_id() AND revision=p_revision) THEN RAISE EXCEPTION 'configuration_changed' USING ERRCODE='40001'; END IF;
 scope:=lzc_auth.configuration_forget_scope(lzc.current_tenant_id(),p_configuration);
 PERFORM lzc_auth.configuration_forget_idle(lzc.current_tenant_id(),p_configuration,scope);
 SELECT jsonb_object_agg(key,jsonb_array_length(value)) INTO counts FROM jsonb_each(scope) WHERE jsonb_array_length(value)>0;
 RETURN jsonb_build_object('configurationId',p_configuration,'revision',p_revision,'counts',counts,'sha256',encode(sha256(convert_to(scope::text,'UTF8')),'hex'));
END $$;
REVOKE ALL ON FUNCTION lzc_auth.configuration_forget_preview(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.configuration_forget_preview(uuid,uuid,integer) TO configurator_app;

-- A transaction-local, row-specific capability, not a caller-controlled flag.
CREATE FUNCTION lzc_auth.configuration_forget_allowed(p_table oid,p_row jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE keys text[];
BEGIN
 SELECT array_agg(a.attname) INTO keys FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) k(num)
 JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.num WHERE i.indrelid=p_table AND i.indisprimary;
 RETURN EXISTS(SELECT 1 FROM lzc.configuration_forget_authorizations auth CROSS JOIN LATERAL jsonb_array_elements(auth.rows->(p_table::regclass::text)) chosen
  WHERE auth.transaction_id=pg_current_xact_id() AND auth.tenant_id=lzc.current_tenant_id() AND auth.actor_id=lzc.current_user_id()
   AND chosen->'key'=(SELECT jsonb_object_agg(key,value) FROM jsonb_each(p_row) WHERE key=ANY(keys)));
END $$;
REVOKE ALL ON FUNCTION lzc_auth.configuration_forget_allowed(oid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.configuration_forget_allowed(oid,jsonb) TO configurator_app;

-- Preserve every ordinary immutability rule. Only rows of the atomically
-- reviewed deletion may pass through these existing guards.
DO $$ DECLARE signature regprocedure; definition text; BEGIN
 FOR signature IN SELECT DISTINCT p.oid::regprocedure FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
 JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE NOT t.tgisinternal AND n.nspname='lzc' AND (t.tgtype::integer & 8)>0 LOOP
  definition:=pg_get_functiondef(signature);
  IF strpos(definition,'BEGIN')=0 THEN RAISE EXCEPTION 'configuration forget trigger changed'; END IF;
  definition:=overlay(definition placing 'BEGIN
 IF TG_OP IN (''DELETE'',''UPDATE'') AND lzc_auth.configuration_forget_allowed(TG_RELID,to_jsonb(OLD)) THEN
  IF TG_OP=''DELETE'' THEN RETURN OLD; ELSE RETURN NEW; END IF;
 END IF;' from strpos(definition,'BEGIN') for 5);
  EXECUTE definition;
 END LOOP;
END $$;

CREATE FUNCTION lzc_auth.configuration_forget(p_session uuid,p_configuration uuid,p_revision integer,p_sha256 text,p_name text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE scope jsonb; preview jsonb; remaining jsonb; entry record; fk record; nullable_column text; blocked boolean; has_reference boolean;
 expression text; joins text; changed boolean; rounds integer:=0;
BEGIN
 PERFORM lzc_auth.configuration_forget_authorize(p_session); PERFORM lzc_auth.retirement_lock();
 IF EXISTS(SELECT 1 FROM lzc.configuration_forget_receipts WHERE configuration_id=p_configuration AND tenant_id=lzc.current_tenant_id() AND preview_sha256=p_sha256) THEN RETURN; END IF;
 PERFORM 1 FROM lzc.configurations WHERE id=p_configuration AND tenant_id=lzc.current_tenant_id() AND revision=p_revision AND name=p_name FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'configuration_changed' USING ERRCODE='40001'; END IF;
 preview:=lzc_auth.configuration_forget_preview(p_session,p_configuration,p_revision);
 IF p_sha256 IS DISTINCT FROM preview->>'sha256' THEN RAISE EXCEPTION 'configuration_changed' USING ERRCODE='40001'; END IF;
 scope:=lzc_auth.configuration_forget_scope(lzc.current_tenant_id(),p_configuration);
 FOR entry IN SELECT * FROM jsonb_each(scope) LOOP
  expression:=lzc_auth.configuration_forget_key(entry.key::regclass,'r');
  EXECUTE format('SELECT 1 FROM %s r WHERE EXISTS(SELECT 1 FROM jsonb_array_elements($1) chosen WHERE %s=chosen->''key'') FOR UPDATE',entry.key::regclass,expression) USING entry.value;
 END LOOP;
 IF scope IS DISTINCT FROM lzc_auth.configuration_forget_scope(lzc.current_tenant_id(),p_configuration) THEN RAISE EXCEPTION 'configuration_changed' USING ERRCODE='40001'; END IF;
 PERFORM lzc_auth.configuration_forget_idle(lzc.current_tenant_id(),p_configuration,scope);
 INSERT INTO lzc.configuration_forget_authorizations VALUES(pg_current_xact_id(),lzc.current_tenant_id(),lzc.current_user_id(),p_configuration,scope);
 -- Break nullable back-references inside the selected set, without changing
 -- keys, external parents, any other tenant, or constraint enforcement.
 FOR fk IN SELECT c.*,c.conrelid::regclass::text AS child,c.confrelid::regclass::text AS parent FROM pg_constraint c
  WHERE c.contype='f' ORDER BY c.oid LOOP
  IF NOT scope ? fk.child OR NOT scope ? fk.parent THEN CONTINUE; END IF;
  IF NOT EXISTS(WITH RECURSIVE reachable(id) AS (
   SELECT fk.confrelid UNION SELECT c.confrelid FROM pg_constraint c JOIN reachable path ON c.conrelid=path.id
   WHERE c.contype='f' AND scope ? (c.conrelid::regclass::text) AND scope ? (c.confrelid::regclass::text)
  ) SELECT 1 FROM reachable WHERE id=fk.conrelid) THEN CONTINUE; END IF;
  SELECT a.attname INTO nullable_column FROM unnest(fk.conkey) k(num) JOIN pg_attribute a ON a.attrelid=fk.conrelid AND a.attnum=k.num WHERE NOT a.attnotnull ORDER BY a.attnum LIMIT 1;
  IF nullable_column IS NULL THEN CONTINUE; END IF;
  expression:=lzc_auth.configuration_forget_key(fk.conrelid,'r');
  EXECUTE format('UPDATE %s r SET %I=NULL WHERE EXISTS(SELECT 1 FROM jsonb_array_elements($1) chosen WHERE %s=chosen->''key'')',fk.conrelid::regclass,nullable_column,expression) USING scope->fk.child;
 END LOOP;
 remaining:=scope;
 LOOP
  changed:=false; rounds:=rounds+1;
  FOR entry IN SELECT * FROM jsonb_each(remaining) LOOP
   IF jsonb_array_length(entry.value)=0 THEN remaining:=remaining-entry.key; changed:=true; CONTINUE; END IF;
   blocked:=false;
   FOR fk IN SELECT c.*,c.conrelid::regclass::text AS child FROM pg_constraint c WHERE c.contype='f' AND c.confrelid=entry.key::regclass AND c.conrelid<>c.confrelid LOOP
    SELECT string_agg(format('c.%I=r.%I',child.attname,parent.attname),' AND ' ORDER BY k.ordinality) INTO joins
    FROM unnest(fk.conkey,fk.confkey) WITH ORDINALITY k(cnum,pnum,ordinality)
    JOIN pg_attribute child ON child.attrelid=fk.conrelid AND child.attnum=k.cnum JOIN pg_attribute parent ON parent.attrelid=fk.confrelid AND parent.attnum=k.pnum;
    expression:=lzc_auth.configuration_forget_key(fk.confrelid,'r');
    EXECUTE format('SELECT EXISTS(SELECT 1 FROM %s r JOIN %s c ON %s WHERE EXISTS(SELECT 1 FROM jsonb_array_elements($1) chosen WHERE %s=chosen->''key''))',entry.key::regclass,fk.conrelid::regclass,joins,expression) INTO has_reference USING entry.value;
    IF has_reference THEN blocked:=true; EXIT; END IF;
   END LOOP;
   IF NOT blocked THEN
    expression:=lzc_auth.configuration_forget_key(entry.key::regclass,'r');
    EXECUTE format('DELETE FROM %s r WHERE EXISTS(SELECT 1 FROM jsonb_array_elements($1) chosen WHERE %s=chosen->''key'')',entry.key::regclass,expression) USING entry.value;
    remaining:=remaining-entry.key; changed:=true;
   END IF;
  END LOOP;
  EXIT WHEN remaining='{}'::jsonb;
  IF NOT changed OR rounds>128 THEN RAISE EXCEPTION 'configuration_forget_scope_unsupported' USING ERRCODE='55000'; END IF;
 END LOOP;
 DELETE FROM lzc.configuration_forget_authorizations WHERE transaction_id=pg_current_xact_id();
 INSERT INTO lzc.configuration_forget_receipts(configuration_id,tenant_id,actor_id,counts,preview_sha256)
 VALUES(p_configuration,lzc.current_tenant_id(),lzc.current_user_id(),preview->'counts',p_sha256);
END $$;
REVOKE ALL ON FUNCTION lzc_auth.configuration_forget(uuid,uuid,integer,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.configuration_forget(uuid,uuid,integer,text,text) TO configurator_app;
