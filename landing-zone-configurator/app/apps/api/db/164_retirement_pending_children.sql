-- A successful manual Destroy can leave a visible project until STACKIT purges
-- it. Carry the original instance and parent as observation evidence only.
CREATE FUNCTION lzc_auth.retirement_destroyed_parents(p_tenant uuid,p_orders jsonb) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_object_agg(last_apply.instance_id,last_apply.parent_id),'{}')
 FROM jsonb_array_elements(p_orders) item
 CROSS JOIN LATERAL (
  SELECT j.instance_id,j.inputs#>>ARRAY['variables','platform_contract','targets',
    j.inputs#>>'{variables,application,target_key}','folder_id'] AS parent_id
  FROM lzc.application_jobs j WHERE j.tenant_id=p_tenant AND j.instance_id=(item->>'id')::uuid
   AND j.operation='apply' ORDER BY j.created_at DESC,j.id DESC LIMIT 1
 ) last_apply
 WHERE last_apply.parent_id IS NOT NULL AND lzc_auth.retirement_order_destroyed(p_tenant,last_apply.instance_id)
$$;
REVOKE ALL ON FUNCTION lzc_auth.retirement_destroyed_parents(uuid,jsonb) FROM PUBLIC,configurator_app;

DO $$
DECLARE definition text; anchor text := '''parentFolderIds'',coalesce';
BEGIN
 definition:=pg_get_functiondef('lzc_auth.retirement_execution_context(uuid,uuid,bigint)'::regprocedure);
 IF array_length(string_to_array(definition,anchor),1)<>2 THEN RAISE EXCEPTION 'Missing retirement parents'; END IF;
 EXECUTE replace(definition,anchor,'''destroyedParents'',lzc_auth.retirement_destroyed_parents(r.tenant_id,r.applications),'||anchor);
END $$;
