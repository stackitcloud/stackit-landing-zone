-- Only the one-shot worker holds the private decryption key. The relay stores
-- authenticated public challenges and browser-sealed ciphertext, never plaintext.
CREATE TABLE lzc.plan_ephemeral_firewall_inputs (
 run_id uuid NOT NULL REFERENCES lzc.plan_runs(id) ON DELETE CASCADE,
 scope_key text NOT NULL DEFAULT '' CHECK(octet_length(scope_key)<=512),
 purpose text NOT NULL DEFAULT 'credentials' CHECK(purpose IN ('credentials','certificates')),
 PRIMARY KEY(run_id,scope_key),
 CHECK((purpose='credentials' AND scope_key='') OR (purpose='certificates' AND scope_key LIKE 'https://%')),
 tenant_id uuid NOT NULL REFERENCES lzc.tenants(id),
 owner_user_id uuid NOT NULL,
 challenge_id uuid NOT NULL UNIQUE,
 public_key text NOT NULL CHECK(octet_length(public_key)<=1400),
 hint_ciphertext bytea CHECK(octet_length(hint_ciphertext)<=32768),
 sealed_payload bytea CHECK(octet_length(sealed_payload)<=850000),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes',
 consumed_at timestamptz,
 CHECK(expires_at<=created_at+interval '5 minutes')
);
ALTER TABLE lzc.plan_ephemeral_firewall_inputs ENABLE ROW LEVEL SECURITY;
CREATE POLICY scoped_live_firewall_relay ON lzc.plan_ephemeral_firewall_inputs
 USING(tenant_id=lzc.current_tenant_id() AND owner_user_id=lzc.current_user_id()
  AND lzc.deployment_role() AND expires_at>now() AND EXISTS(
   SELECT 1 FROM lzc.plan_runs run WHERE run.id=lzc.plan_ephemeral_firewall_inputs.run_id AND run.tenant_id=lzc.plan_ephemeral_firewall_inputs.tenant_id
    AND run.owner_user_id=lzc.plan_ephemeral_firewall_inputs.owner_user_id AND run.input_claimed AND run.expires_at>now()
    AND run.status IN ('initializing','validating','planning','applying')))
 WITH CHECK(tenant_id=lzc.current_tenant_id() AND owner_user_id=lzc.current_user_id()
  AND lzc.deployment_role() AND EXISTS(
   SELECT 1 FROM lzc.plan_runs run WHERE run.id=lzc.plan_ephemeral_firewall_inputs.run_id AND run.tenant_id=lzc.plan_ephemeral_firewall_inputs.tenant_id
    AND run.owner_user_id=lzc.plan_ephemeral_firewall_inputs.owner_user_id AND run.input_claimed AND run.expires_at>now()
    AND run.status IN ('initializing','validating','planning','applying')));
GRANT SELECT,INSERT,UPDATE ON lzc.plan_ephemeral_firewall_inputs TO configurator_app;

CREATE FUNCTION lzc_auth.cleanup_ephemeral_firewall_inputs() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 DELETE FROM lzc.plan_ephemeral_firewall_inputs relay WHERE relay.expires_at<=now()
 OR NOT EXISTS(SELECT 1 FROM lzc.plan_runs run WHERE run.id=relay.run_id
  AND run.tenant_id=relay.tenant_id AND run.expires_at>now()
  AND run.status IN ('initializing','validating','planning','applying'))
$$;
REVOKE ALL ON FUNCTION lzc_auth.cleanup_ephemeral_firewall_inputs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.cleanup_ephemeral_firewall_inputs() TO configurator_app;

-- Public certificate pins are shared only within their configuration/workspace.
-- Their encrypted contents are independent of one-time password delivery.
CREATE TABLE lzc.firewall_certificate_pins (
 tenant_id uuid NOT NULL REFERENCES lzc.tenants(id),
 configuration_id uuid NOT NULL REFERENCES lzc.configurations(id) ON DELETE CASCADE,
 endpoint text NOT NULL CHECK(octet_length(endpoint)<=512),
 ciphertext bytea NOT NULL CHECK(octet_length(ciphertext)<=20000),
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),
 approved_by uuid NOT NULL REFERENCES lzc_auth.users(id),
 approved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,configuration_id,endpoint)
);
ALTER TABLE lzc.firewall_certificate_pins ENABLE ROW LEVEL SECURITY;
CREATE POLICY configuration_firewall_pins ON lzc.firewall_certificate_pins
 USING(tenant_id=lzc.current_tenant_id() AND lzc.deployment_role() AND EXISTS(
  SELECT 1 FROM lzc.configurations c WHERE c.id=configuration_id AND c.tenant_id=lzc.current_tenant_id()))
 WITH CHECK(tenant_id=lzc.current_tenant_id() AND lzc.deployment_role() AND approved_by=lzc.current_user_id() AND EXISTS(
  SELECT 1 FROM lzc.configurations c WHERE c.id=configuration_id AND c.tenant_id=lzc.current_tenant_id()));
GRANT SELECT,INSERT,UPDATE ON lzc.firewall_certificate_pins TO configurator_app;
