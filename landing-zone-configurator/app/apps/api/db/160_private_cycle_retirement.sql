-- Only the platform reference and outstanding work flag are indexed.
-- State, plans and binding details remain inside the encrypted payload.
ALTER TABLE lzc.private_cycles
 ADD COLUMN platform_apply uuid REFERENCES lzc.plan_runs(id) ON DELETE CASCADE,
 ADD COLUMN cleanup_required boolean NOT NULL DEFAULT false;
CREATE INDEX private_cycle_cleanup ON lzc.private_cycles (tenant_id,platform_apply)
 WHERE cleanup_required;

-- Serialize private admission with retirement_start before checking currency.
CREATE FUNCTION lzc_auth.private_cycle_admit(p_apply uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM lzc_auth.retirement_lock();
 RETURN lzc_auth.private_cycle_current(p_apply);
END
$$;
REVOKE ALL ON FUNCTION lzc_auth.private_cycle_admit(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.private_cycle_admit(uuid) TO configurator_app;

CREATE FUNCTION lzc.guard_private_cycle_retirement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM lzc_auth.retirement_lock();
 IF EXISTS (
   SELECT 1 FROM lzc.private_cycles c JOIN lzc.plan_runs r
   ON r.id=c.platform_apply AND r.tenant_id=c.tenant_id
   WHERE c.tenant_id=NEW.tenant_id AND r.state_key=NEW.state_key AND c.cleanup_required
 ) THEN
   RAISE EXCEPTION 'retirement_private_cleanup_required' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION lzc.guard_private_cycle_retirement() FROM PUBLIC;
CREATE TRIGGER private_cycle_retirement BEFORE INSERT ON lzc.platform_retirements
 FOR EACH ROW EXECUTE FUNCTION lzc.guard_private_cycle_retirement();

CREATE FUNCTION lzc_auth.private_cycle_pending(p_session uuid)
RETURNS TABLE(state_key text,apply_id uuid,target uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM lzc_auth.retirement_authorize(p_session);
 RETURN QUERY SELECT r.state_key,c.platform_apply,c.target
 FROM lzc.private_cycles c JOIN lzc.plan_runs r ON r.id=c.platform_apply AND r.tenant_id=c.tenant_id
 WHERE c.tenant_id=lzc.current_tenant_id() AND c.cleanup_required;
END
$$;
REVOKE ALL ON FUNCTION lzc_auth.private_cycle_pending(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.private_cycle_pending(uuid) TO configurator_app;
