-- Only the isolated migration identity installs operator-qualified native
-- successors. The application cannot create or change this global code registry.
CREATE TABLE lzc.native_runtime_successors (
 predecessor uuid PRIMARY KEY,
 successor uuid NOT NULL,
 platform_revision text NOT NULL CHECK(platform_revision ~ '^[a-f0-9]{40}$'),
 application_revisions text[] NOT NULL CHECK(cardinality(application_revisions)<=32),
 engine_version text NOT NULL CHECK(engine_version IN ('1.12.5','1.12.6')),
 provider_lock_sha256 text NOT NULL CHECK(provider_lock_sha256 ~ '^[a-f0-9]{64}$'),
 native_recipe_sha256 text NOT NULL CHECK(native_recipe_sha256 ~ '^[a-f0-9]{64}$'),
 original_inspection_id uuid NOT NULL,
 corrected_inspection_id uuid NOT NULL,
 installed_at timestamptz NOT NULL DEFAULT now(),
 CHECK(predecessor<>successor)
);
REVOKE ALL ON lzc.native_runtime_successors FROM PUBLIC,configurator_app;
GRANT SELECT ON lzc.native_runtime_successors TO configurator_app;

CREATE OR REPLACE FUNCTION lzc.guard_application_runtime() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE required uuid; job lzc.application_jobs;
BEGIN
 required:=lzc_auth.required_application_runtime(NEW.job_id);
 SELECT * INTO STRICT job FROM lzc.application_jobs WHERE id=NEW.job_id;
 IF EXISTS(SELECT 1 FROM lzc.native_runtime_successors WHERE predecessor=NEW.runner_package_id) THEN
   RAISE EXCEPTION 'application_apply_package_changed' USING ERRCODE='42501';
 END IF;
 -- An old approval never authorizes a different executable. Once its runtime
 -- is retired, even an exact replay needs a fresh Plan and approval.
 IF job.operation='apply' AND EXISTS(
   SELECT 1 FROM lzc.native_runtime_successors WHERE predecessor=required
 ) THEN
   RAISE EXCEPTION 'application_apply_package_changed' USING ERRCODE='42501';
 END IF;
 IF required IS NOT NULL AND NEW.runner_package_id IS DISTINCT FROM required THEN
   IF job.operation<>'plan' OR NOT EXISTS(
     SELECT 1 FROM lzc.native_runtime_successors s
     WHERE s.predecessor=required AND s.successor=NEW.runner_package_id
       AND NEW.accelerator_revision=ANY(s.application_revisions)
       AND NEW.accelerator_revision=job.inputs->>'acceleratorRevision'
   ) THEN
     RAISE EXCEPTION 'application_apply_package_changed' USING ERRCODE='42501';
   END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.guard_application_runtime() FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc.guard_native_plan_runtime() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.runner_droplet_id IS NOT NULL AND
   (TG_OP='INSERT' OR NEW.runner_droplet_id IS DISTINCT FROM OLD.runner_droplet_id) AND EXISTS(
     SELECT 1 FROM lzc.native_runtime_successors WHERE predecessor=NEW.runner_droplet_id
   ) THEN
   RAISE EXCEPTION 'runner_package_changed' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.guard_native_plan_runtime() FROM PUBLIC,configurator_app;
CREATE TRIGGER native_plan_runtime BEFORE INSERT OR UPDATE OF runner_droplet_id ON lzc.plan_runs
 FOR EACH ROW EXECUTE FUNCTION lzc.guard_native_plan_runtime();
