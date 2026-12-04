-- Only the single-use job public key and the browser's encrypted response are stored.
ALTER TABLE lzc.plan_runs
 ADD COLUMN firewall_challenge jsonb,
 ADD COLUMN firewall_envelope text CHECK (octet_length(firewall_envelope) BETWEEN 1 AND 16384),
 ADD COLUMN firewall_handoff_consumed boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT firewall_envelope_requires_challenge CHECK (
   firewall_envelope IS NULL OR (firewall_challenge IS NOT NULL AND NOT firewall_handoff_consumed)
 );
GRANT UPDATE(firewall_challenge,firewall_envelope,firewall_handoff_consumed) ON lzc.plan_runs TO configurator_app;

CREATE FUNCTION lzc.clear_finished_firewall_handoff() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.status <> 'initializing' THEN
   NEW.firewall_challenge := NULL;
   NEW.firewall_envelope := NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clear_finished_firewall_handoff BEFORE UPDATE OF status ON lzc.plan_runs
 FOR EACH ROW EXECUTE FUNCTION lzc.clear_finished_firewall_handoff();
