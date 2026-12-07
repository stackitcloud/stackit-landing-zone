-- Derive the package from the parent artifact or the last admitted writer of
-- this order. A prepared Plan alone cannot establish or change the runtime.
CREATE FUNCTION lzc_auth.required_application_runtime(p_job uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job lzc.application_jobs; previous_package uuid; previous_revision text; previous_upgrade text;
BEGIN
 SELECT * INTO STRICT job FROM lzc.application_jobs WHERE id=p_job;
 IF job.operation='apply' THEN
   SELECT r.runner_package_id INTO STRICT previous_package
   FROM lzc.application_runner_records r JOIN lzc.application_jobs plan ON plan.id=r.job_id
   WHERE plan.id=job.plan_id AND plan.tenant_id=job.tenant_id AND plan.instance_id=job.instance_id
     AND plan.operation='plan' AND r.kind='artifact' AND r.sha256=job.artifact_sha256;
   RETURN previous_package;
 END IF;
 SELECT t.runner_package_id,t.accelerator_revision,j.inputs->>'applicationUpgradeId'
 INTO previous_package,previous_revision,previous_upgrade
 FROM lzc.application_jobs j JOIN lzc.application_runner_tickets t ON t.job_id=j.id AND t.tenant_id=j.tenant_id
 WHERE j.tenant_id=job.tenant_id AND j.instance_id=job.instance_id
   AND j.operation='apply' AND t.consumed_at IS NOT NULL
 ORDER BY t.consumed_at DESC,j.id DESC LIMIT 1;
 IF job.inputs->>'applicationUpgradeId' IS NOT NULL AND job.inputs->>'applicationUpgradeId' IS DISTINCT FROM previous_upgrade
   AND coalesce(job.inputs->>'purpose','standard')='standard' AND previous_revision IS DISTINCT FROM job.inputs->>'acceleratorRevision'
   AND EXISTS(SELECT 1 FROM lzc.application_upgrade_candidates c WHERE c.id::text=job.inputs->>'applicationUpgradeId'
     AND c.instance_id=job.instance_id AND c.tenant_id=job.tenant_id) THEN
   RETURN NULL;
 END IF;
 RETURN previous_package;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.required_application_runtime(uuid) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.application_dispatch_runtime(p_session uuid,p_job uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ordered uuid;
BEGIN
 SELECT instance_id INTO STRICT ordered FROM lzc.application_jobs WHERE id=p_job AND tenant_id=lzc.current_tenant_id();
 PERFORM lzc_auth.application_governance_authorize(p_session,ordered);
 RETURN lzc_auth.required_application_runtime(p_job);
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_dispatch_runtime(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_dispatch_runtime(uuid,uuid) TO configurator_app;

CREATE FUNCTION lzc.guard_application_runtime() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE required uuid;
BEGIN
 required:=lzc_auth.required_application_runtime(NEW.job_id);
 IF required IS NOT NULL AND NEW.runner_package_id IS DISTINCT FROM required THEN
   RAISE EXCEPTION 'application_apply_package_changed' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.guard_application_runtime() FROM PUBLIC,configurator_app;
CREATE TRIGGER application_runtime_binding BEFORE INSERT OR UPDATE OF consumed_at ON lzc.application_runner_tickets
 FOR EACH ROW EXECUTE FUNCTION lzc.guard_application_runtime();

-- Attach immutable runner evidence only to the scopes already authorized by the
-- existing capture function (including delegated lifetime retirement).
CREATE FUNCTION lzc_auth.retirement_runtime_context(p_session uuid,p_id uuid,p_generation bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE captured jsonb; platform_package uuid; apps jsonb;
BEGIN
 captured:=lzc_auth.retirement_capture_context(p_session,p_id,p_generation);
 SELECT r.runner_droplet_id INTO platform_package FROM lzc.plan_runs r
 WHERE r.id=(captured#>>'{root,appliedRunId}')::uuid AND r.tenant_id=lzc.current_tenant_id() AND r.operation='apply';
 IF platform_package IS NOT NULL THEN
   captured:=jsonb_set(captured,'{root,runnerPackageId}',to_jsonb(platform_package));
 END IF;
 SELECT coalesce(jsonb_agg(item || jsonb_strip_nulls(jsonb_build_object('runnerPackageId',d.runner_package_id)) ORDER BY position),'[]'::jsonb)
 INTO apps FROM jsonb_array_elements(captured->'applications') WITH ORDINALITY AS scoped(item,position)
 LEFT JOIN lzc.application_dispatches d ON d.job_id=(item->>'appliedRunId')::uuid
   AND d.tenant_id=lzc.current_tenant_id() AND d.instance_id=(item->>'instanceId')::uuid;
 RETURN jsonb_set(captured,'{applications}',apps);
END $$;
REVOKE ALL ON FUNCTION lzc_auth.retirement_runtime_context(uuid,uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.retirement_runtime_context(uuid,uuid,bigint) TO configurator_app;
