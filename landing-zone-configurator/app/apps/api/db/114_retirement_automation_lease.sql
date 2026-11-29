-- SQL UNKNOWN is not evidence of a scheduler lease. An approval awaiting its
-- first claim, or between claims, intentionally has NULL lease columns.
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('lzc_auth.retirement_execution_authorize(uuid,uuid,uuid,uuid)'::regprocedure);
 IF strpos(definition,'OR NOT ((lease IS NOT NULL')=0 OR strpos(definition,'job.expires_at>clock_timestamp()))')=0 THEN
  RAISE EXCEPTION 'retirement_automation_lease_anchor_missing'; END IF;
 definition:=replace(definition,'OR NOT ((lease IS NOT NULL','OR NOT coalesce((lease IS NOT NULL');
 definition:=replace(definition,'job.expires_at>clock_timestamp()))','job.expires_at>clock_timestamp()),false)');
 EXECUTE definition;
 definition:=pg_get_functiondef('lzc_auth.retirement_automation_progress(uuid,text,timestamp with time zone,text)'::regprocedure);
 IF strpos(definition,'IF a.id IS NULL OR a.lease_hash IS DISTINCT FROM')=0 THEN
  RAISE EXCEPTION 'retirement_automation_progress_lease_anchor_missing'; END IF;
 definition:=replace(definition,'IF a.id IS NULL OR a.lease_hash IS DISTINCT FROM',
  'IF a.id IS NULL OR a.lease_hash IS NULL OR a.lease_until IS NULL OR a.lease_hash IS DISTINCT FROM');
 EXECUTE definition;
END $$;
