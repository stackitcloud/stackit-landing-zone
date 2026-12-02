-- A successful Apply establishes an active Landing Zone until confirmed destruction.
CREATE FUNCTION lzc.application_deployed(p_instance uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS (
 SELECT 1 FROM lzc.application_instances i
 JOIN LATERAL (
   SELECT coalesce(j.inputs->>'purpose','standard') AS purpose
   FROM lzc.application_jobs j JOIN lzc.application_dispatches d ON d.job_id=j.id AND d.tenant_id=j.tenant_id
   WHERE j.tenant_id=i.tenant_id AND j.instance_id=i.id AND j.operation='apply'
     AND d.finished_at IS NOT NULL AND d.status='succeeded'
   ORDER BY j.created_at DESC,j.id DESC LIMIT 1
 ) last_success ON last_success.purpose <> 'destroy'
 WHERE i.id=p_instance AND i.tenant_id=lzc.current_tenant_id()
 AND (lzc.application_role('platform-engineer') OR
   (i.requested_by=lzc.current_user_id() AND lzc.application_role('application-owner')))
 AND NOT EXISTS(SELECT 1 FROM lzc.application_order_deletions deleted WHERE deleted.instance_id=i.id)
 )
$$;
REVOKE ALL ON FUNCTION lzc.application_deployed(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc.application_deployed(uuid) TO configurator_app;
