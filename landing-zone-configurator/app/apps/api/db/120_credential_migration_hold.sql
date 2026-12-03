ALTER TABLE lzc.tenants ADD COLUMN credential_migration_hold boolean NOT NULL DEFAULT false;

-- Use a separate lock so active jobs do not block unrelated workspace updates.
CREATE FUNCTION lzc_auth.lock_credential_cutover() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('lzc:credential-cutover:' || NEW.id::text,0));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.lock_credential_cutover() FROM PUBLIC;
CREATE TRIGGER credential_cutover_lock BEFORE UPDATE OF credential_migration_hold ON lzc.tenants
 FOR EACH ROW WHEN (OLD.credential_migration_hold IS DISTINCT FROM NEW.credential_migration_hold)
 EXECUTE FUNCTION lzc_auth.lock_credential_cutover();

CREATE FUNCTION lzc_auth.guard_legacy_execution() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE held boolean;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('lzc:credential-cutover:' || NEW.tenant_id::text,0));
 SELECT credential_migration_hold INTO STRICT held FROM lzc.tenants
 WHERE id=NEW.tenant_id;
 IF held THEN
  RAISE EXCEPTION 'credential_migration_required' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.guard_legacy_execution() FROM PUBLIC;

CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.credential_profiles
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.state_backends
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.plan_runs
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.plan_credential_grants
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold_release BEFORE UPDATE OF consumed_at ON lzc.plan_credential_grants
 FOR EACH ROW WHEN (OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL)
 EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold_claim BEFORE UPDATE OF input_claimed ON lzc.plan_runs
 FOR EACH ROW WHEN (NOT OLD.input_claimed AND NEW.input_claimed)
 EXECUTE FUNCTION lzc_auth.guard_legacy_execution();

CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.application_jobs
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.application_job_grants
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.application_dispatches
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.application_job_claims
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.application_runner_tickets
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.application_state_recovery_tasks
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold_release BEFORE UPDATE OF input_released_at ON lzc.application_state_recovery_tasks
 FOR EACH ROW WHEN (OLD.input_released_at IS NULL AND NEW.input_released_at IS NOT NULL)
 EXECUTE FUNCTION lzc_auth.guard_legacy_execution();

CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.retirement_jobs
 FOR EACH ROW EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
CREATE TRIGGER a_credential_migration_hold_release BEFORE UPDATE OF input_claimed_at ON lzc.retirement_jobs
 FOR EACH ROW WHEN (OLD.input_claimed_at IS NULL AND NEW.input_claimed_at IS NOT NULL)
 EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
