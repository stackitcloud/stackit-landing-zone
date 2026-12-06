-- A network preflight or partial NIC cleanup changes no OpenTofu-managed
-- resource. A worker reporting a verified unchanged State can be settled.
DO $$ DECLARE signature text; definition text; anchor text := '=''retirement_native_apply_failed''';
BEGIN
 FOREACH signature IN ARRAY ARRAY['lzc.application_expiry_completion_notice()','lzc_auth.application_expiry_settled(uuid)'] LOOP
  definition:=pg_get_functiondef(signature::regprocedure);
  IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'missing settlement check'; END IF;
  EXECUTE replace(definition,anchor,' IN (''retirement_native_apply_failed'',''retirement_network_cleanup_failed'')');
 END LOOP;
END $$;
