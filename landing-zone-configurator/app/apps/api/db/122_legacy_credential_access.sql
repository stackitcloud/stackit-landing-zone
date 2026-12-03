-- Keep admission and access to already stored credentials under the same transaction-scoped
-- lock. Finishing an already issued cloud request still requires a drain.
CREATE FUNCTION lzc_auth.require_legacy_credential_access(p_tenant uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE held boolean;
BEGIN
 IF p_tenant IS DISTINCT FROM lzc.current_tenant_id() THEN
  RAISE EXCEPTION 'credential_access_denied' USING ERRCODE='42501';
 END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('lzc:credential-cutover:' || p_tenant::text,0));
 SELECT credential_migration_hold INTO STRICT held FROM lzc.tenants
 WHERE id=p_tenant;
 IF held THEN
  RAISE EXCEPTION 'credential_migration_required' USING ERRCODE='55000';
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.require_legacy_credential_access(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.require_legacy_credential_access(uuid) TO configurator_app;
