-- Only the public identifier is retained for the later STACKIT inventory check.
ALTER TABLE lzc.credential_profiles ADD COLUMN pending_revocation_key_id text,
 ADD COLUMN revocation_verified_at timestamptz,
 ADD CONSTRAINT pending_revocation_requires_federation CHECK (
 pending_revocation_key_id IS NULL OR (key_id IS NULL AND state='federation_pending'));

CREATE FUNCTION lzc_auth.switch_profile_to_federation(p_profile uuid, p_old_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT lzc_auth.finish_federated_profile(p_profile,p_old_key) THEN RETURN false; END IF;
 UPDATE lzc.credential_profiles SET pending_revocation_key_id=p_old_key WHERE id=p_profile;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.switch_profile_to_federation(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.switch_profile_to_federation(uuid,text) TO configurator_app;

CREATE FUNCTION lzc_auth.confirm_profile_key_revocation(p_profile uuid, p_old_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT lzc.deployment_role() THEN RETURN false; END IF;
 UPDATE lzc.credential_profiles SET pending_revocation_key_id=NULL, revocation_verified_at=now()
 WHERE tenant_id=lzc.current_tenant_id() AND id=p_profile AND state='federation_pending'
 AND key_id IS NULL AND pending_revocation_key_id=p_old_key;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.confirm_profile_key_revocation(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.confirm_profile_key_revocation(uuid,text) TO configurator_app;
