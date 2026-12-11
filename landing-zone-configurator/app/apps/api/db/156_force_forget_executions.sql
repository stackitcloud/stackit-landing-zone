-- Force-forget is local administrative deletion, including unresolved executions.
-- Keep only technical runner identifiers for asynchronous shutdown. No credentials,
-- State, names, tickets, output or configuration contents enter this queue.
CREATE TABLE lzc.configuration_forget_runner_cleanup (
 kind text NOT NULL CHECK(kind IN ('plan','warm','recovery')),
 runner_id uuid NOT NULL, app_id uuid, configuration_id uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 last_attempt_at timestamptz, confirmed_at timestamptz,
 PRIMARY KEY(kind,runner_id)
);
ALTER TABLE lzc.configuration_forget_runner_cleanup ENABLE ROW LEVEL SECURITY;
ALTER TABLE lzc.configuration_forget_runner_cleanup FORCE ROW LEVEL SECURITY;
CREATE POLICY forget_runner_migration ON lzc.configuration_forget_runner_cleanup TO configurator_migration USING(true) WITH CHECK(true);
REVOKE ALL ON lzc.configuration_forget_runner_cleanup FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.configuration_forget_identity(p_scope jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_object_agg(key,(SELECT jsonb_agg(row-'version' ORDER BY row-'version') FROM jsonb_array_elements(value) row)) FROM jsonb_each(p_scope);
$$;
REVOKE ALL ON FUNCTION lzc_auth.configuration_forget_identity(jsonb) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.configuration_forget_enqueue_runners(p_configuration uuid,p_scope jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 -- This helper is private to the authorized transaction after exact scope locks.
 INSERT INTO lzc.configuration_forget_runner_cleanup(kind,runner_id,app_id,configuration_id)
 SELECT 'plan',r.id,r.runner_app_id,p_configuration FROM lzc.plan_runs r
 WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_scope->'lzc.plan_runs','[]')) x WHERE x->'key'->>'id'=r.id::text)
 UNION ALL
 SELECT 'plan',j.id,j.runner_app_id,p_configuration FROM lzc.retirement_jobs j
 WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_scope->'lzc.retirement_jobs','[]')) x WHERE x->'key'->>'id'=j.id::text)
 UNION ALL
 SELECT 'plan',j.id,d.runner_app_id,p_configuration FROM lzc.application_jobs j LEFT JOIN lzc.application_dispatches d ON d.job_id=j.id
 WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_scope->'lzc.application_jobs','[]')) x WHERE x->'key'->>'id'=j.id::text)
 UNION ALL
 SELECT 'recovery',t.id,t.runner_app_id,p_configuration FROM lzc.application_state_recovery_tasks t
 WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_scope->'lzc.application_state_recovery_tasks','[]')) x WHERE x->'key'->>'id'=t.id::text)
 ON CONFLICT(kind,runner_id) DO NOTHING;
 -- A platform recovery runner has the original run ID but a distinct name.
 INSERT INTO lzc.configuration_forget_runner_cleanup(kind,runner_id,configuration_id)
 SELECT 'recovery',r.id,p_configuration FROM lzc.plan_runs r
 WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_scope->'lzc.plan_runs','[]')) x WHERE x->'key'->>'id'=r.id::text)
 ON CONFLICT(kind,runner_id) DO NOTHING;
 INSERT INTO lzc.configuration_forget_runner_cleanup(kind,runner_id,app_id,configuration_id)
 SELECT 'warm',slot.id,slot.app_id,p_configuration FROM lzc.runner_pool_slots slot
 WHERE EXISTS(SELECT 1 FROM lzc.configuration_forget_runner_cleanup q WHERE q.configuration_id=p_configuration AND q.kind='plan' AND q.runner_id=slot.job_id)
 ON CONFLICT(kind,runner_id) DO NOTHING;
 -- Revoke assignments atomically with deletion, even if a pool worker is mid-poll.
 UPDATE lzc.runner_pool_slots slot SET status='retiring',assignment=NULL,token_hash=NULL
 WHERE EXISTS(SELECT 1 FROM lzc.configuration_forget_runner_cleanup q WHERE q.configuration_id=p_configuration AND q.kind='warm' AND q.runner_id=slot.id);
END $$;
REVOKE ALL ON FUNCTION lzc_auth.configuration_forget_enqueue_runners(uuid,jsonb) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.pending_configuration_forget_runners()
RETURNS TABLE(kind text,runner_id uuid,app_id uuid) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH chosen AS (
  SELECT q.kind,q.runner_id FROM lzc.configuration_forget_runner_cleanup q
  WHERE q.confirmed_at IS NULL AND (q.last_attempt_at IS NULL OR q.last_attempt_at<clock_timestamp()-interval '1 minute')
  ORDER BY q.last_attempt_at NULLS FIRST,q.requested_at,q.kind,q.runner_id LIMIT 50 FOR UPDATE SKIP LOCKED
 ) UPDATE lzc.configuration_forget_runner_cleanup q SET last_attempt_at=clock_timestamp()
 FROM chosen c WHERE q.kind=c.kind AND q.runner_id=c.runner_id RETURNING q.kind,q.runner_id,q.app_id;
$$;
CREATE FUNCTION lzc_auth.confirm_configuration_forget_runner(p_kind text,p_runner uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 -- Repeat the deterministic-name sweep for one hour, including apps whose CF
 -- creation raced deletion before the app GUID could be saved. Deletion receipts
 -- never authorize redispatch; this queue grants no Runner capabilities.
 UPDATE lzc.configuration_forget_runner_cleanup SET confirmed_at=clock_timestamp()
 WHERE kind=p_kind AND runner_id=p_runner AND requested_at<clock_timestamp()-interval '1 hour';
$$;
REVOKE ALL ON FUNCTION lzc_auth.pending_configuration_forget_runners(),lzc_auth.confirm_configuration_forget_runner(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.pending_configuration_forget_runners(),lzc_auth.confirm_configuration_forget_runner(text,uuid) TO configurator_app;

CREATE OR REPLACE FUNCTION lzc_auth.configuration_forget_preview(p_session uuid,p_configuration uuid,p_revision integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE scope jsonb; counts jsonb;
BEGIN
 PERFORM lzc_auth.configuration_forget_authorize(p_session); PERFORM lzc_auth.retirement_lock();
 IF NOT EXISTS(SELECT 1 FROM lzc.configurations WHERE id=p_configuration AND tenant_id=lzc.current_tenant_id() AND revision=p_revision) THEN RAISE EXCEPTION 'configuration_changed' USING ERRCODE='40001'; END IF;
 scope:=lzc_auth.configuration_forget_scope(lzc.current_tenant_id(),p_configuration);
 SELECT jsonb_object_agg(key,jsonb_array_length(value)) INTO counts FROM jsonb_each(scope) WHERE jsonb_array_length(value)>0;
 RETURN jsonb_build_object('configurationId',p_configuration,'revision',p_revision,'counts',counts,'sha256',encode(sha256(convert_to(lzc_auth.configuration_forget_identity(scope)::text,'UTF8')),'hex'));
END $$;
REVOKE ALL ON FUNCTION lzc_auth.configuration_forget_preview(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.configuration_forget_preview(uuid,uuid,integer) TO configurator_app;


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
