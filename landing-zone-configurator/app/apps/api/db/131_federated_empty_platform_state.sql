-- Adopt the existing local state slot on the first new federated plan, including
-- for profiles switched before this migration. Never adopt applied or remote state here.
CREATE FUNCTION lzc_auth.adopt_unused_platform_state(p_profile uuid,p_configuration text,p_state text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid := lzc.current_tenant_id();
BEGIN
 IF NOT lzc.deployment_role() OR NOT EXISTS (
   SELECT 1 FROM lzc.credential_profiles p WHERE p.id=p_profile AND p.tenant_id=tenant
    AND p.state='federation_pending' AND p.key_id IS NULL
 ) THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('managed-platform-state:'||p_state,0));
 UPDATE lzc.platform_states s SET federated_http=true
 WHERE s.tenant_id=tenant AND s.state_key=p_state AND s.configuration_id=p_configuration
  AND s.stable_aad AND NOT s.federated_http AND s.version=0 AND s.ciphertext IS NULL
  AND s.backend_id IS NULL AND s.pending_backend_id IS NULL AND s.remote_identity IS NULL
  AND s.runner_key_ciphertext IS NULL AND s.migration_run_id IS NULL
  AND s.migration_version IS NULL AND s.migration_sha256 IS NULL AND s.lock_run_id IS NULL
  AND EXISTS (SELECT 1 FROM lzc.plan_runs r JOIN lzc.deployment_preparations d ON r.preparation_id=d.id AND r.tenant_id=d.tenant_id
   WHERE r.tenant_id=tenant AND r.state_key=p_state AND d.credential_id=p_profile AND d.manifest#>>'{source,configurationId}'=p_configuration)
  AND NOT EXISTS (SELECT 1 FROM lzc.plan_runs r JOIN lzc.deployment_preparations d ON d.id=r.preparation_id
   WHERE r.state_key=p_state AND (r.operation='apply' OR r.status NOT IN ('succeeded','failed','cancelled')
    OR d.credential_id IS DISTINCT FROM p_profile OR (r.input_claimed AND NOT r.cleaned AND NOT EXISTS (
     SELECT 1 FROM lzc.runner_cleanup_receipts receipt WHERE receipt.runner_id=r.id AND receipt.app_id=r.runner_app_id))))
  AND NOT EXISTS (SELECT 1 FROM lzc.state_recoveries recovery WHERE recovery.state_key=p_state)
  AND NOT EXISTS (SELECT 1 FROM lzc.platform_retirements retirement WHERE retirement.tenant_id=tenant AND retirement.state_key=p_state AND retirement.phase<>'CANCELLED');
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.adopt_unused_platform_state(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.adopt_unused_platform_state(uuid,text,text) TO configurator_app;

CREATE FUNCTION lzc_auth.adopt_profile_platform_states() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE candidate record;
BEGIN
 FOR candidate IN SELECT DISTINCT s.configuration_id,s.state_key
  FROM lzc.deployment_preparations d JOIN lzc.plan_runs r ON r.preparation_id=d.id AND r.tenant_id=d.tenant_id
  JOIN lzc.platform_states s ON s.state_key=r.state_key AND s.tenant_id=r.tenant_id
  WHERE d.credential_id=NEW.id AND d.tenant_id=NEW.tenant_id AND s.stable_aad AND NOT s.federated_http
    AND s.version=0 AND s.backend_id IS NULL ORDER BY s.state_key
 LOOP
  PERFORM lzc_auth.adopt_unused_platform_state(NEW.id,candidate.configuration_id,candidate.state_key);
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.adopt_profile_platform_states() FROM PUBLIC,configurator_app;
CREATE TRIGGER adopt_unused_platform_states AFTER UPDATE OF state ON lzc.credential_profiles
 FOR EACH ROW WHEN (OLD.state='stored' AND NEW.state='federation_pending' AND NEW.key_id IS NULL)
 EXECUTE FUNCTION lzc_auth.adopt_profile_platform_states();
