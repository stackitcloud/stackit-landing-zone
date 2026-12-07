-- Scheduler selection runs without a browser session. Keep the same standalone
-- writer/profile proof while supplying the candidate's tenant explicitly.
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('lzc_auth.retirement_platform_profile(uuid)'::regprocedure);
 IF strpos(definition,'lzc.current_tenant_id()')=0 THEN RAISE EXCEPTION 'Missing platform retirement tenant proof'; END IF;
 definition:=replace(definition,'retirement_platform_profile(p_retirement uuid)','retirement_platform_profile_for_tenant(p_retirement uuid, p_tenant uuid)');
 IF strpos(definition,'retirement_platform_profile_for_tenant')=0 THEN RAISE EXCEPTION 'Missing platform retirement profile signature'; END IF;
 EXECUTE replace(definition,'lzc.current_tenant_id()','p_tenant');
END $$;
REVOKE ALL ON FUNCTION lzc_auth.retirement_platform_profile_for_tenant(uuid,uuid) FROM PUBLIC,configurator_app;

-- Lease selection grants no execution privileges. Existing job authorization
-- still verifies the approval, snapshot, current membership and credentials.
DO $$ DECLARE definition text; anchor text := 'WHERE status IN'; BEGIN
 definition:=replace(pg_get_functiondef('lzc_auth.retirement_automation_claim(text)'::regprocedure),'retirement_automation_claim(','federated_retirement_automation_claim(');
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'Missing retirement scheduler selection'; END IF;
 EXECUTE replace(definition,anchor,'WHERE (
  EXISTS(SELECT 1 FROM lzc.application_retirement_custody c JOIN lzc.application_expiry_authorities e ON e.retirement_id=c.retirement_id AND e.instance_id=c.instance_id WHERE e.automation_id=retirement_automations.id AND e.tenant_id=retirement_automations.tenant_id)
  OR EXISTS(SELECT 1 FROM lzc.platform_retirements r JOIN lzc.retirement_control_grants g ON g.id=retirement_automations.control_grant_id
   WHERE r.id=retirement_automations.retirement_id AND r.tenant_id=retirement_automations.tenant_id
    AND r.generation=retirement_automations.generation AND r.organization_id=retirement_automations.organization_id
    AND g.retirement_id=r.id AND g.generation=r.generation AND g.operator_id=retirement_automations.operator_id
    AND g.credential_version=1 AND g.credential_key_id=''wif:''||g.credential_profile_id::text
    AND g.credential_profile_id=lzc_auth.retirement_platform_profile_for_tenant(r.id,r.tenant_id))
 ) AND status IN');
END $$;
REVOKE ALL ON FUNCTION lzc_auth.federated_retirement_automation_claim(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.federated_retirement_automation_claim(text) TO configurator_app;
