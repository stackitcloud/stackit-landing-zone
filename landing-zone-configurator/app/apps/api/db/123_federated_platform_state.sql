-- Existing states keep their original authentication and backend semantics.
-- The application may set the mode at insertion and has no UPDATE grant on it.
ALTER TABLE lzc.platform_states
 ADD COLUMN federated_http boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT federated_http_state_location CHECK (
  NOT federated_http OR (
   stable_aad AND backend_id IS NULL AND pending_backend_id IS NULL AND
   remote_identity IS NULL AND migration_run_id IS NULL AND
   migration_version IS NULL AND migration_sha256 IS NULL AND runner_key_ciphertext IS NULL
  )
 );
