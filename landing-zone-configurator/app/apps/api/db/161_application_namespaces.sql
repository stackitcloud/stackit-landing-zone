-- Only a successful application Apply queues work. No Kubernetes credentials.
CREATE TABLE lzc.application_namespaces (
 tenant_id uuid NOT NULL REFERENCES lzc.tenants(id),
 instance_id uuid PRIMARY KEY REFERENCES lzc.application_instances(id) ON DELETE CASCADE,
 platform_apply uuid NOT NULL REFERENCES lzc.plan_runs(id) ON DELETE CASCADE,
 binding uuid NOT NULL, fingerprint text NOT NULL,
 principal bytea NOT NULL,
 phase text NOT NULL DEFAULT 'waiting' CHECK(phase IN ('waiting','pending','ready','unmapped','removing','removed')),
 namespace_uid uuid, lease uuid, deadline timestamptz, retry_at timestamptz DEFAULT now(),
 failed boolean NOT NULL DEFAULT false,
 CHECK ((lease IS NULL)=(deadline IS NULL))
);
ALTER TABLE lzc.application_namespaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE lzc.application_namespaces FORCE ROW LEVEL SECURITY;
CREATE POLICY namespace_workspace ON lzc.application_namespaces USING (tenant_id=lzc.current_tenant_id())
 WITH CHECK(tenant_id=lzc.current_tenant_id());
CREATE POLICY namespace_events ON lzc.application_namespaces TO configurator_migration USING(true) WITH CHECK(true);
GRANT SELECT, INSERT, UPDATE ON lzc.application_namespaces TO configurator_app;
CREATE INDEX namespace_pending ON lzc.application_namespaces(binding,retry_at) WHERE phase IN ('pending','removing');

CREATE FUNCTION lzc_auth.namespace_after_apply() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE purpose text;
BEGIN
 IF NEW.status='succeeded' AND NEW.finished_at IS NOT NULL THEN
  SELECT coalesce(j.inputs->>'purpose','standard') INTO purpose FROM lzc.application_jobs j
   WHERE j.id=NEW.job_id AND j.tenant_id=NEW.tenant_id AND j.instance_id=NEW.instance_id AND j.operation='apply';
  IF purpose IS NOT NULL THEN
   UPDATE lzc.application_namespaces SET phase=CASE WHEN purpose='destroy' THEN 'removing' ELSE 'pending' END,
    failed=false,retry_at=now()
    WHERE tenant_id=NEW.tenant_id AND instance_id=NEW.instance_id AND
    ((purpose='destroy' AND phase NOT IN ('removed','removing')) OR (purpose<>'destroy' AND phase='waiting'));
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.namespace_after_apply() FROM PUBLIC;
CREATE TRIGGER namespace_after_apply AFTER INSERT OR UPDATE OF status,finished_at ON lzc.application_dispatches
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.namespace_after_apply();

-- The same completion event is used for automatic expiry and parent retirement.
CREATE FUNCTION lzc_auth.namespace_after_retirement() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 UPDATE lzc.application_namespaces SET phase='removing',failed=false,retry_at=now()
 WHERE tenant_id=(SELECT tenant_id FROM lzc.platform_retirements WHERE id=NEW.retirement_id) AND instance_id=NEW.instance_id AND phase NOT IN ('removed','removing');
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.namespace_after_retirement() FROM PUBLIC;
CREATE TRIGGER namespace_after_retirement AFTER UPDATE OF stage ON lzc.retirement_execution_scopes
 FOR EACH ROW WHEN (NEW.instance_id IS NOT NULL AND NEW.stage='complete' AND OLD.stage<>'complete')
 EXECUTE FUNCTION lzc_auth.namespace_after_retirement();

-- Allow the announcement and dependent application clean-up. The platform
-- cluster must survive until its namespaces have actually disappeared.
CREATE FUNCTION lzc_auth.guard_namespace_retirement() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM lzc.application_namespaces n JOIN lzc.plan_runs r ON r.id=n.platform_apply
 JOIN lzc.platform_retirements retirement ON retirement.state_key=r.state_key
 WHERE n.tenant_id=NEW.tenant_id AND retirement.id=NEW.retirement_id AND n.phase NOT IN ('waiting','removed')) THEN
 RAISE EXCEPTION 'retirement_namespace_cleanup_required' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.guard_namespace_retirement() FROM PUBLIC;
CREATE TRIGGER guard_namespace_retirement BEFORE INSERT ON lzc.retirement_jobs
 FOR EACH ROW WHEN (NEW.phase IN ('private_workloads','remove_projects'))
 EXECUTE FUNCTION lzc_auth.guard_namespace_retirement();

CREATE TABLE lzc.namespace_workers (
 tenant_id uuid NOT NULL REFERENCES lzc.tenants(id) ON DELETE CASCADE,
 binding uuid NOT NULL, fingerprint text NOT NULL, checked_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id,binding)
);
ALTER TABLE lzc.namespace_workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE lzc.namespace_workers FORCE ROW LEVEL SECURITY;
CREATE POLICY namespace_worker_workspace ON lzc.namespace_workers USING (tenant_id=lzc.current_tenant_id())
 WITH CHECK(tenant_id=lzc.current_tenant_id());
GRANT SELECT, INSERT, UPDATE ON lzc.namespace_workers TO configurator_app;
