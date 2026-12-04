-- Preserve the profile identity and its historical preparations. Their old
-- key ID no longer matches, so prior plan approvals cannot be reused.
CREATE FUNCTION lzc_auth.finish_federated_profile(p_profile uuid, p_old_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT lzc.deployment_role() THEN RETURN false; END IF;
 UPDATE lzc.credential_profiles
 SET key_id=NULL, state='federation_pending', last_check=NULL
 WHERE id=p_profile AND tenant_id=lzc.current_tenant_id()
   AND owner_user_id=lzc.current_user_id()
   AND key_id=p_old_key AND state='stored' AND NOT firewall_administration_configured;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.finish_federated_profile(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.finish_federated_profile(uuid,text) TO configurator_app;
