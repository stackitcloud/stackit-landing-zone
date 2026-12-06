-- Long-running native deletions only need observation. Keep the existing counter
-- bounded while permitting further reads for the lifetime of the approval.
DO $$ DECLARE definition text; anchor text := 'application_deletion_checks=application_deletion_checks+CASE'; BEGIN
 definition:=pg_get_functiondef('lzc_auth.retirement_automation_progress(uuid,text,timestamptz,text)'::regprocedure);
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'missing deletion progress update'; END IF;
 EXECUTE replace(definition,anchor,'application_deletion_checks=application_deletion_checks+CASE WHEN application_deletion_checks>=16 THEN 0');
END $$;

CREATE FUNCTION lzc.project_retirement_lock_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE expiry lzc.application_expiry_authorities;
BEGIN
 IF NEW.error_code='retirement_project_compliance_locked' AND OLD.error_code IS DISTINCT FROM NEW.error_code THEN
  SELECT * INTO expiry FROM lzc.application_expiry_authorities WHERE automation_id=NEW.id;
  IF FOUND THEN
   PERFORM lzc_auth.application_governance_notice(expiry.instance_id,NEW.id::text||':compliance-lock','lifetime','retirement-automation-failed');
  ELSE
   PERFORM lzc_auth.enqueue_notification(NEW.tenant_id,NEW.operator_id,NEW.id::text||':compliance-lock','retirement','retirement-automation-failed','retirement',NEW.retirement_id);
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.project_retirement_lock_notice() FROM PUBLIC,configurator_app;
CREATE TRIGGER project_retirement_lock_notice AFTER UPDATE OF error_code ON lzc.retirement_automations FOR EACH ROW EXECUTE FUNCTION lzc.project_retirement_lock_notice();

CREATE OR REPLACE FUNCTION lzc_auth.application_expiry_reason(p_session uuid,p_instance uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM lzc_auth.application_governance_authorize(p_session,p_instance);
 RETURN (SELECT CASE WHEN b.error_code='retirement_project_compliance_locked' THEN 'project-compliance-lock'
  WHEN b.error_code='application_lifetime_deletion_pending' THEN 'project-deleting'
  WHEN a.status IN ('preparing','needs-attention') AND a.error_code IN ('writers-unresolved','scope-changed','credentials-unavailable','authority-changed','preparation-window-exhausted')
  THEN a.error_code END FROM lzc.application_expiry_authorities a LEFT JOIN lzc.retirement_automations b ON b.id=a.automation_id AND b.tenant_id=a.tenant_id
  WHERE a.tenant_id=lzc.current_tenant_id() AND a.instance_id=p_instance);
END $$;

DO $$ DECLARE definition text; anchor text := $a$change#>'{change,actions}'='["delete"]'::jsonb$a$; BEGIN
 definition:=pg_get_functiondef('lzc.retirement_automation_job()'::regprocedure);
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'missing approved resource check'; END IF;
 EXECUTE replace(definition,anchor,$a$change#>'{change,actions}' IN ('["delete"]'::jsonb,'["forget"]'::jsonb)$a$);
END $$;
