-- Plan/Apply and other self-references are removed together in one DELETE.
-- They are not inter-table cycles: nulling plan_id first violates execution_binding
-- (and application_saved_plan). Preserve all CHECK/FK and immutability rules.
CREATE OR REPLACE FUNCTION lzc_auth.configuration_forget(p_session uuid,p_configuration uuid,p_revision integer,p_sha256 text,p_name text) RETURNS void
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
 PERFORM lzc_auth.configuration_forget_enqueue_runners(p_configuration,scope);
 INSERT INTO lzc.configuration_forget_authorizations VALUES(pg_current_xact_id(),lzc.current_tenant_id(),lzc.current_user_id(),p_configuration,scope);
 -- Break nullable back-references inside the selected set, without changing
 -- keys, external parents, any other tenant, or constraint enforcement.
 FOR fk IN SELECT c.*,c.conrelid::regclass::text AS child,c.confrelid::regclass::text AS parent FROM pg_constraint c
  WHERE c.contype='f' AND c.conrelid<>c.confrelid ORDER BY c.oid LOOP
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
