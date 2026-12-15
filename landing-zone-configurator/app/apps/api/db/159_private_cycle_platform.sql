-- Only the current successful, settled Apply can admit private test jobs.
CREATE FUNCTION lzc_auth.private_cycle_current(p_apply uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS (
   SELECT 1 FROM lzc.plan_runs r
   JOIN lzc.platform_states s ON s.state_key=r.state_key AND s.tenant_id=r.tenant_id
   WHERE r.tenant_id=lzc.current_tenant_id() AND r.id=p_apply
   AND lzc_auth.retirement_applied_state(s,r.id)
   AND NOT lzc_auth.platform_run_retired(r.id)
 )
$$;
REVOKE ALL ON FUNCTION lzc_auth.private_cycle_current(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.private_cycle_current(uuid) TO configurator_app;
