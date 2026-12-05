ALTER TABLE lzc.retirement_jobs ADD COLUMN output_ciphertext bytea
 CHECK (output_ciphertext IS NULL OR (octet_length(output_ciphertext) BETWEEN 28 AND 2097180 AND output_text=''));

CREATE FUNCTION lzc_auth.retirement_store_customer_output(p_job uuid,p_cipher bytea,p_truncated boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_cipher IS NULL THEN RAISE EXCEPTION 'retirement_output_invalid' USING ERRCODE='22023'; END IF;
 PERFORM lzc_auth.retirement_workload_identity(p_job);
 PERFORM lzc_auth.retirement_store_output(p_job,'',p_truncated);
 UPDATE lzc.retirement_jobs SET output_ciphertext=p_cipher WHERE id=p_job;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.retirement_store_customer_output(uuid,bytea,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.retirement_store_customer_output(uuid,bytea,boolean) TO configurator_app;

CREATE FUNCTION lzc.guard_customer_retirement_output() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.output_text<>'' AND EXISTS(SELECT 1 FROM lzc.application_retirement_custody WHERE retirement_id=NEW.retirement_id)
 THEN RAISE EXCEPTION 'retirement_output_requires_customer_cipher' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.guard_customer_retirement_output() FROM PUBLIC,configurator_app;
CREATE TRIGGER retirement_output_custody BEFORE INSERT OR UPDATE OF output_text ON lzc.retirement_jobs
 FOR EACH ROW EXECUTE FUNCTION lzc.guard_customer_retirement_output();
