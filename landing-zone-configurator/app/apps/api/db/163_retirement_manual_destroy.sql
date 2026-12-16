-- Keep the order in the retirement fence and history. Only skip state capture
-- after the last Apply definitively destroyed the order and its namespace.
CREATE FUNCTION lzc_auth.retirement_order_destroyed(p_tenant uuid,p_instance uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(
  SELECT 1 FROM lzc.application_jobs j JOIN lzc.application_dispatches d
   ON d.job_id=j.id AND d.tenant_id=j.tenant_id AND d.instance_id=j.instance_id
  WHERE j.tenant_id=p_tenant AND j.instance_id=p_instance AND j.operation='apply'
   AND j.inputs->>'purpose'='destroy' AND d.status='succeeded' AND d.finished_at IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM lzc.application_jobs newer
    WHERE newer.instance_id=p_instance AND newer.operation='apply'
     AND (newer.created_at,newer.id)>(j.created_at,j.id))
   AND NOT EXISTS(SELECT 1 FROM lzc.application_namespaces n
    WHERE n.instance_id=p_instance AND (n.tenant_id<>p_tenant OR n.phase<>'removed' OR n.failed OR n.lease IS NOT NULL))
 )
$$;
REVOKE ALL ON FUNCTION lzc_auth.retirement_order_destroyed(uuid,uuid) FROM PUBLIC,configurator_app;

CREATE OR REPLACE FUNCTION lzc_auth.retirement_has_pending_orders(p_tenant uuid,p_orders jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(p_orders) item
 WHERE NOT lzc_auth.retirement_order_destroyed(p_tenant,(item->>'id')::uuid)
 AND NOT EXISTS(
  SELECT 1 FROM lzc.application_expiry_authorities a JOIN lzc.platform_retirements r ON r.id=a.retirement_id
  JOIN lzc.retirement_execution_scopes s ON s.retirement_id=r.id AND s.instance_id=a.instance_id
  WHERE a.tenant_id=p_tenant AND r.tenant_id=p_tenant AND a.instance_id=(item->>'id')::uuid
   AND a.status='completed' AND r.phase='COMPLETE' AND s.stage='complete'))
$$;

-- Federated orders have no legacy backend credential to hand over.
DO $$
DECLARE definition text; anchor text := 'LEFT JOIN lzc.application_job_backends b ON b.job_id=j.id';
BEGIN
 definition:=pg_get_functiondef('lzc_auth.retirement_capture_platform_context(uuid,uuid,bigint)'::regprocedure);
 IF array_length(string_to_array(definition,anchor),1)<>2 THEN RAISE EXCEPTION 'Missing application capture join'; END IF;
 EXECUTE replace(definition,anchor,anchor||'
  WHERE NOT (root.federated_http IS TRUE AND lzc_auth.retirement_order_destroyed(r.tenant_id,j.instance_id))');
END $$;
