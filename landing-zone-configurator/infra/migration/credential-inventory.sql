-- Run with psql and the existing Configurator migration role.
-- Counts indicate where to investigate. They do not prove a key is live or revoked.
-- This inventory covers the database. Vault versions, remote state and backups
-- must be reconciled separately before signing off a workspace.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL ROLE configurator_migration;

SELECT tenant_id, state AS profile_state, count(*) AS profile_count,
       count(*) FILTER (WHERE firewall_administration_configured) AS with_firewall_login
FROM lzc.credential_profiles
GROUP BY tenant_id, state
ORDER BY tenant_id, state;

SELECT tenant_id, count(*) FILTER (WHERE runner_key_ciphertext IS NOT NULL) AS stored_runner_keys,
       count(*) FILTER (WHERE ciphertext IS NOT NULL) AS hosted_platform_states,
       count(*) FILTER (WHERE backend_id IS NOT NULL) AS remote_platform_states,
       count(*) FILTER (WHERE pending_backend_id IS NOT NULL) AS pending_state_migrations
FROM lzc.platform_states
GROUP BY tenant_id
ORDER BY tenant_id;

SELECT tenant_id, count(*) AS stored_backend_credentials
FROM lzc.state_backends
GROUP BY tenant_id
ORDER BY tenant_id;

-- Report additional encrypted columns without selecting their contents. Include
-- new migrations by inspecting catalogued columns rather than hard-coding a
-- list of artifact, recovery, retirement and execution-output tables.
SELECT format('SELECT %L AS location, count(*) AS populated_rows FROM %I.%I WHERE %I IS NOT NULL',
              table_name || '.' || column_name, table_schema, table_name, column_name)
FROM information_schema.columns
WHERE table_schema = 'lzc' AND data_type = 'bytea' AND column_name LIKE '%ciphertext%'
ORDER BY table_name, ordinal_position
\gexec
COMMIT;
