-- A keyless registration is never eligible for an existing key-based grant.
ALTER TABLE lzc.credential_profiles ALTER COLUMN key_id DROP NOT NULL;
ALTER TABLE lzc.credential_profiles DROP CONSTRAINT credential_profiles_state_check;
ALTER TABLE lzc.credential_profiles ADD CONSTRAINT credential_profile_identity CHECK (
 (state IN ('pending','stored') AND key_id IS NOT NULL)
 OR (state='federation_pending' AND key_id IS NULL AND NOT firewall_administration_configured)
);
DROP TRIGGER a_credential_migration_hold ON lzc.credential_profiles;
CREATE TRIGGER a_credential_migration_hold BEFORE INSERT ON lzc.credential_profiles
 FOR EACH ROW WHEN (NEW.key_id IS NOT NULL) EXECUTE FUNCTION lzc_auth.guard_legacy_execution();
