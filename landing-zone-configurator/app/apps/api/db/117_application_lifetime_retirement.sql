-- A standing, published lifetime policy is separate from the existing snapshot
-- approval. At expiry it may prepare exactly one application project; only the
-- resulting fresh inventory can become an ordinary bounded automation approval.
CREATE TABLE lzc.application_expiry_authorities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), instance_id uuid NOT NULL UNIQUE REFERENCES lzc.application_governance(instance_id),
 tenant_id uuid NOT NULL REFERENCES lzc.tenants(id), version_id uuid NOT NULL REFERENCES lzc.application_template_versions(id),
 publisher_id uuid NOT NULL REFERENCES lzc_auth.users(id), operator_id uuid NOT NULL REFERENCES lzc_auth.users(id),
 delegation_id uuid NOT NULL REFERENCES lzc.application_execution_delegations(id),
 revision integer NOT NULL, policy_sha256 text NOT NULL,
 retirement_id uuid REFERENCES lzc.platform_retirements(id), automation_id uuid REFERENCES lzc.retirement_automations(id),
 status text NOT NULL DEFAULT 'armed' CHECK(status IN ('armed','preparing','handed-off','needs-attention','completed','paused')),
 lease_hash text, lease_until timestamptz, next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 20),
 error_code text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz
);
REVOKE ALL ON lzc.application_expiry_authorities FROM PUBLIC,configurator_app;
ALTER TABLE lzc.retirement_execution_scopes ADD COLUMN application_expiry_authority_id uuid REFERENCES lzc.application_expiry_authorities(id);
-- Parent-platform retirement and lifetime expiry must never own two independent
-- copies of the same application State, even when both were requested together.
CREATE UNIQUE INDEX retirement_one_application_custody ON lzc.retirement_execution_scopes(instance_id) WHERE instance_id IS NOT NULL;
ALTER TABLE lzc.retirement_automations ADD COLUMN application_deletion_checks integer NOT NULL DEFAULT 0 CHECK(application_deletion_checks BETWEEN 0 AND 16);
CREATE TABLE lzc.application_project_deletion_receipts (
 job_id uuid PRIMARY KEY REFERENCES lzc.retirement_jobs(id),
 authority_id uuid NOT NULL REFERENCES lzc.application_expiry_authorities(id),
 project_id uuid NOT NULL, organization_id uuid NOT NULL, parent_folder_id uuid NOT NULL,
 checked_at timestamptz NOT NULL,
 lifecycle_state text NOT NULL CHECK(lifecycle_state='DELETED'),
 proof_kind text NOT NULL CHECK(proof_kind IN ('project-marker','owner-parent-absence'))
);
REVOKE ALL ON lzc.application_project_deletion_receipts FROM PUBLIC,configurator_app;
CREATE TRIGGER immutable_application_project_deletion BEFORE UPDATE OR DELETE ON lzc.application_project_deletion_receipts
 FOR EACH ROW EXECUTE FUNCTION lzc.immutable_application_version();

CREATE FUNCTION lzc.create_application_expiry_authority() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ordered lzc.application_instances; published lzc.application_template_versions; delegation lzc.application_execution_delegations;
BEGIN
 IF NEW.policy#>>'{lifetime,action}' IS DISTINCT FROM 'retire-project' THEN RETURN NEW; END IF;
 SELECT * INTO ordered FROM lzc.application_instances WHERE id=NEW.instance_id;
 SELECT * INTO published FROM lzc.application_template_versions WHERE id=ordered.version_id;
 SELECT * INTO delegation FROM lzc.application_execution_delegations WHERE tenant_id=ordered.tenant_id AND platform_revision=published.platform_revision AND revoked_at IS NULL;
 IF NOT ordered.lifetime_deletion_accepted OR delegation.id IS NULL OR NOT EXISTS(SELECT 1 FROM lzc.memberships
  WHERE tenant_id=ordered.tenant_id AND user_id=published.published_by AND 'platform-engineer'=ANY(product_roles)) THEN
  RAISE EXCEPTION 'application_lifetime_automation_not_configured' USING ERRCODE='42501'; END IF;
 INSERT INTO lzc.application_expiry_authorities(instance_id,tenant_id,version_id,publisher_id,operator_id,delegation_id,revision,policy_sha256)
 VALUES(ordered.id,ordered.tenant_id,published.id,published.published_by,delegation.delegated_by,delegation.id,NEW.revision,encode(sha256(convert_to(NEW.policy::text,'UTF8')),'hex'));
 RETURN NEW;
END $$;

DO $$ DECLARE definition text; anchor text:='UPDATE lzc.retirement_automations SET status=p_status,next_attempt_at=p_next'; BEGIN
 definition:=pg_get_functiondef('lzc_auth.retirement_automation_progress(uuid,text,timestamptz,text)'::regprocedure);
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'application_expiry_poll_anchor_missing'; END IF;
 EXECUTE replace(definition,anchor,'UPDATE lzc.retirement_automations SET application_deletion_checks=application_deletion_checks+CASE WHEN p_status=''scheduled'' AND p_error=''application_lifetime_deletion_pending'' THEN 1 ELSE 0 END,status=p_status,next_attempt_at=p_next');
 definition:=pg_get_functiondef('lzc_auth.retirement_close_job(uuid,uuid,text,boolean)'::regprocedure);
 anchor:='IF p_next_stage IS NOT NULL THEN';
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'application_expiry_close_anchor_missing'; END IF;
 EXECUTE replace(definition,anchor,$receipt$
  IF p_next_stage='complete' AND scope.application_expiry_authority_id IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM lzc.application_project_deletion_receipts receipt JOIN lzc.application_governance governed ON governed.project_id=receipt.project_id
    WHERE receipt.job_id=job.id AND receipt.authority_id=scope.application_expiry_authority_id AND governed.instance_id=scope.instance_id
     AND receipt.organization_id=r.organization_id AND receipt.lifecycle_state='DELETED') THEN
   RAISE EXCEPTION 'application_lifetime_deletion_unverified' USING ERRCODE='42501'; END IF;
  IF p_next_stage IS NOT NULL THEN
 $receipt$);
END $$;

CREATE FUNCTION lzc.application_expiry_automation_failed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE authority lzc.application_expiry_authorities; ordered lzc.application_instances; recipient uuid;
BEGIN
 IF NEW.status IS NOT DISTINCT FROM OLD.status OR NEW.status NOT IN ('failed','revoked') THEN RETURN NEW; END IF;
 SELECT * INTO authority FROM lzc.application_expiry_authorities WHERE automation_id=NEW.id;
 IF NOT FOUND OR authority.status IN ('completed','paused') OR EXISTS(SELECT 1 FROM lzc.platform_retirements r WHERE r.id=authority.retirement_id AND r.phase IN ('PAUSED','CANCELLED')) THEN RETURN NEW; END IF;
 SELECT * INTO ordered FROM lzc.application_instances WHERE id=authority.instance_id;
 UPDATE lzc.application_expiry_authorities SET status='needs-attention',error_code='retirement-needs-attention' WHERE id=authority.id;
 FOR recipient IN SELECT DISTINCT member.user_id FROM lzc.memberships member WHERE member.tenant_id=authority.tenant_id
  AND (member.user_id=ordered.requested_by OR 'platform-engineer'=ANY(member.product_roles)) LOOP
  PERFORM lzc_auth.enqueue_notification(authority.tenant_id,recipient,authority.id::text||':automation-needs-attention','lifetime','retirement-automation-failed','retirement',authority.retirement_id);
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.application_expiry_automation_failed() FROM PUBLIC,configurator_app;
CREATE TRIGGER application_expiry_automation_failed AFTER UPDATE OF status ON lzc.retirement_automations FOR EACH ROW EXECUTE FUNCTION lzc.application_expiry_automation_failed();

CREATE FUNCTION lzc_auth.application_expiry_record_deletion(p_actor uuid,p_job uuid,p_project uuid,p_org uuid,p_parent uuid,p_checked timestamptz,p_proof text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job lzc.retirement_jobs; authority lzc.application_expiry_authorities; governed lzc.application_governance; retirement lzc.platform_retirements;
BEGIN
 SELECT * INTO job FROM lzc.retirement_jobs WHERE id=p_job;
 PERFORM lzc_auth.retirement_execution_authorize(p_actor,job.retirement_id,job.scope_id,p_job);
 SELECT * INTO authority FROM lzc.application_expiry_authorities WHERE retirement_id=job.retirement_id;
 SELECT * INTO governed FROM lzc.application_governance WHERE instance_id=authority.instance_id;
 SELECT * INTO retirement FROM lzc.platform_retirements WHERE id=job.retirement_id;
 IF authority.id IS NULL OR job.operation<>'apply' OR job.phase<>'remove_application' OR job.native_status IS DISTINCT FROM 'succeeded'
  OR job.stopped_at IS NULL OR governed.project_id IS DISTINCT FROM p_project OR retirement.organization_id IS DISTINCT FROM p_org
  OR p_proof IS NULL OR p_proof NOT IN ('project-marker','owner-parent-absence') OR p_parent IS NULL OR p_checked IS NULL OR p_checked>clock_timestamp() OR p_checked<clock_timestamp()-interval '5 minutes' THEN
  RAISE EXCEPTION 'application_lifetime_deletion_unverified' USING ERRCODE='42501'; END IF;
 INSERT INTO lzc.application_project_deletion_receipts(job_id,authority_id,project_id,organization_id,parent_folder_id,checked_at,lifecycle_state,proof_kind)
  VALUES(p_job,authority.id,p_project,p_org,p_parent,p_checked,'DELETED',p_proof) ON CONFLICT(job_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_expiry_record_deletion(uuid,uuid,uuid,uuid,uuid,timestamptz,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_expiry_record_deletion(uuid,uuid,uuid,uuid,uuid,timestamptz,text) TO configurator_app;
REVOKE ALL ON FUNCTION lzc.create_application_expiry_authority() FROM PUBLIC,configurator_app;
CREATE TRIGGER application_expiry_authority AFTER INSERT ON lzc.application_governance FOR EACH ROW EXECUTE FUNCTION lzc.create_application_expiry_authority();

CREATE FUNCTION lzc_auth.application_expiry_current(p_id uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM lzc.application_expiry_authorities authority JOIN lzc.application_governance governed ON governed.instance_id=authority.instance_id
  JOIN lzc.application_instances ordered ON ordered.id=authority.instance_id AND ordered.tenant_id=authority.tenant_id AND ordered.version_id=authority.version_id
  JOIN lzc.application_execution_delegations delegation ON delegation.id=authority.delegation_id AND delegation.tenant_id=authority.tenant_id AND delegation.revoked_at IS NULL
  JOIN lzc.credential_profiles profile ON profile.id=delegation.credential_profile_id AND profile.tenant_id=authority.tenant_id AND profile.owner_user_id=authority.operator_id AND profile.state='stored' AND profile.key_id=delegation.credential_key_id
  JOIN lzc.application_platform_contracts contract ON contract.revision=delegation.platform_revision
  JOIN lzc.tenants tenant ON tenant.id=authority.tenant_id AND tenant.archived_at IS NULL AND tenant.organization_verified AND tenant.organization_id=contract.organization_id
  WHERE authority.id=p_id AND ordered.lifetime_deletion_accepted AND governed.project_id IS NOT NULL AND governed.started_at IS NOT NULL
   AND governed.revision=authority.revision AND encode(sha256(convert_to(governed.policy::text,'UTF8')),'hex')=authority.policy_sha256
   AND governed.policy#>>'{lifetime,action}'='retire-project' AND governed.deadline<=clock_timestamp()
   AND authority.expires_at>clock_timestamp() AND (authority.status IN ('preparing','handed-off') OR
    (authority.status='completed' AND EXISTS(SELECT 1 FROM lzc.platform_retirements finished WHERE finished.id=authority.retirement_id AND finished.phase='COMPLETE')
     AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes pending WHERE pending.retirement_id=authority.retirement_id AND pending.stage<>'complete')))
   AND EXISTS(SELECT 1 FROM lzc.memberships member WHERE member.tenant_id=authority.tenant_id AND member.user_id=authority.publisher_id AND 'platform-engineer'=ANY(member.product_roles))
   AND EXISTS(SELECT 1 FROM lzc.memberships member WHERE member.tenant_id=authority.tenant_id AND member.user_id=authority.operator_id AND 'platform-engineer'=ANY(member.product_roles)));
$$;
REVOKE ALL ON FUNCTION lzc_auth.application_expiry_current(uuid) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.application_expiry_preparation_authorize(p_actor uuid,p_retirement uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE authority lzc.application_expiry_authorities; lease text;
BEGIN
 SELECT * INTO authority FROM lzc.application_expiry_authorities WHERE id=p_actor;
 IF NOT FOUND THEN PERFORM lzc_auth.retirement_authorize(p_actor); RETURN; END IF;
 lease:=nullif(current_setting('lzc.application_expiry_lease',true),'');
 IF authority.tenant_id IS DISTINCT FROM lzc.current_tenant_id() OR authority.operator_id IS DISTINCT FROM lzc.current_user_id()
  OR authority.retirement_id IS DISTINCT FROM p_retirement OR authority.status<>'preparing'
  OR authority.lease_hash IS NULL OR lease IS NULL OR authority.lease_until IS NULL OR authority.lease_until<=clock_timestamp()
  OR authority.lease_hash<>encode(sha256(convert_to(lease,'UTF8')),'hex') OR NOT lzc_auth.application_expiry_current(authority.id) THEN
  RAISE EXCEPTION 'application_expiry_authority_changed' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_expiry_preparation_authorize(uuid,uuid) FROM PUBLIC,configurator_app;

-- The same global retirement lock serializes extension decisions with custody
-- transfer. No browser session is created for the scheduler.
DO $$ DECLARE definition text; anchor text:='SELECT * INTO governed FROM lzc.application_governance WHERE instance_id=p_instance FOR UPDATE;'; BEGIN
 definition:=pg_get_functiondef('lzc_auth.application_governance_validate_increase(uuid,jsonb)'::regprocedure);
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'application_expiry_extension_anchor_missing'; END IF;
 EXECUTE replace(definition,anchor,'PERFORM lzc_auth.retirement_lock(); '||anchor);
END $$;

CREATE FUNCTION lzc.update_application_expiry_authority() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE authority lzc.application_expiry_authorities;
BEGIN
 SELECT * INTO authority FROM lzc.application_expiry_authorities WHERE instance_id=NEW.instance_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF OLD.revision<>NEW.revision THEN
  IF OLD.retirement_started_at IS NOT NULL THEN RAISE EXCEPTION 'application_lifetime_retirement_started' USING ERRCODE='55000'; END IF;
  IF authority.retirement_id IS NOT NULL THEN
   IF EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes WHERE retirement_id=authority.retirement_id) THEN RAISE EXCEPTION 'application_lifetime_retirement_started' USING ERRCODE='55000'; END IF;
   UPDATE lzc.platform_retirements SET phase='CANCELLED',generation=generation+1 WHERE id=authority.retirement_id;
  END IF;
  UPDATE lzc.application_expiry_authorities SET revision=NEW.revision,policy_sha256=encode(sha256(convert_to(NEW.policy::text,'UTF8')),'hex'),
   retirement_id=NULL,status='armed',lease_hash=NULL,lease_until=NULL,attempts=0,error_code=NULL,next_attempt_at=clock_timestamp(),expires_at=NEW.deadline+interval '30 days'
   WHERE id=authority.id;
 ELSIF OLD.deadline IS DISTINCT FROM NEW.deadline THEN
  UPDATE lzc.application_expiry_authorities SET expires_at=NEW.deadline+interval '30 days' WHERE id=authority.id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.update_application_expiry_authority() FROM PUBLIC,configurator_app;
CREATE TRIGGER application_expiry_policy_changed AFTER UPDATE OF revision,deadline ON lzc.application_governance FOR EACH ROW EXECUTE FUNCTION lzc.update_application_expiry_authority();

CREATE FUNCTION lzc_auth.application_expiry_claim(p_lease text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE authority lzc.application_expiry_authorities; governed lzc.application_governance; ordered lzc.application_instances; delegation lzc.application_execution_delegations; contract lzc.application_platform_contracts; entry uuid;
BEGIN
 IF p_lease IS NULL OR p_lease!~'^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'invalid_governance_lease' USING ERRCODE='42501'; END IF;
 PERFORM lzc_auth.retirement_lock();
 FOR authority IN SELECT a.* FROM lzc.application_expiry_authorities a
  WHERE a.status IN ('armed','preparing') AND (a.expires_at<=clock_timestamp() OR a.attempts>=20)
   AND (a.lease_until IS NULL OR a.lease_until<clock_timestamp()) ORDER BY a.id FOR UPDATE SKIP LOCKED LIMIT 100 LOOP
  UPDATE lzc.application_expiry_authorities SET status='needs-attention',error_code='preparation-window-exhausted' WHERE id=authority.id;
  PERFORM lzc_auth.application_governance_notice(authority.instance_id,authority.id::text||':preparation-window-exhausted','lifetime','retirement-automation-failed');
 END LOOP;

 SELECT a.* INTO authority FROM lzc.application_expiry_authorities a JOIN lzc.application_governance g ON g.instance_id=a.instance_id
  WHERE a.status IN ('armed','preparing') AND g.project_id IS NOT NULL AND g.deadline<=clock_timestamp() AND a.expires_at>clock_timestamp()
   AND a.next_attempt_at<=clock_timestamp() AND a.attempts<20 AND (a.lease_until IS NULL OR a.lease_until<clock_timestamp())
  ORDER BY a.next_attempt_at,a.id FOR UPDATE OF g SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO governed FROM lzc.application_governance WHERE instance_id=authority.instance_id FOR UPDATE;
 SELECT * INTO ordered FROM lzc.application_instances WHERE id=authority.instance_id;
 SELECT * INTO delegation FROM lzc.application_execution_delegations WHERE id=authority.delegation_id;
 SELECT * INTO contract FROM lzc.application_platform_contracts WHERE revision=delegation.platform_revision;
 UPDATE lzc.application_expiry_authorities SET status='preparing' WHERE id=authority.id;
 IF NOT lzc_auth.application_expiry_current(authority.id) THEN
  UPDATE lzc.application_expiry_authorities SET status='needs-attention',error_code='authority-changed' WHERE id=authority.id;
  PERFORM lzc_auth.application_governance_notice(authority.instance_id,authority.id::text||':authority-changed','lifetime','retirement-automation-failed');
  RETURN NULL;
 END IF;
 IF authority.retirement_id IS NULL THEN
  INSERT INTO lzc.platform_retirements(tenant_id,state_key,organization_id,created_by,name,reason,not_before,applications)
   VALUES(ordered.tenant_id,'applications/'||ordered.tenant_id::text||'/'||ordered.id::text||'/terraform.tfstate',contract.organization_id,authority.operator_id,ordered.name,'Application lifetime expired',clock_timestamp(),
    jsonb_build_array(jsonb_build_object('id',ordered.id,'name',ordered.name,'requestedBy',ordered.requested_by))) RETURNING id INTO entry;
  UPDATE lzc.application_expiry_authorities SET retirement_id=entry WHERE id=authority.id;
 ELSE entry:=authority.retirement_id; END IF;
 UPDATE lzc.application_expiry_authorities SET lease_hash=encode(sha256(convert_to(p_lease,'UTF8')),'hex'),lease_until=clock_timestamp()+interval '10 minutes',attempts=attempts+1 WHERE id=authority.id;
 RETURN jsonb_build_object('id',authority.id,'retirementId',entry,'tenantId',authority.tenant_id,'operatorId',authority.operator_id,
  'instanceId',authority.instance_id,'projectId',governed.project_id,'revision',governed.revision,'credentialProfileId',delegation.credential_profile_id);
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_expiry_claim(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_expiry_claim(text) TO configurator_app;

-- Preparation functions accept a scoped lease only for their exact application
-- retirement. Normal Platform Owner operations keep their live-session checks.
DO $$ DECLARE item text; definition text; anchor text:='PERFORM lzc_auth.retirement_authorize(p_session);'; BEGIN
 FOREACH item IN ARRAY ARRAY['retirement_writers','retirement_record_writer_stop','retirement_read_inventories','retirement_execution_context','retirement_prepare_control'] LOOP
  SELECT pg_get_functiondef(p.oid) INTO STRICT definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='lzc_auth' AND p.proname=item;
  IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'application_expiry_preparation_anchor_missing:%',item; END IF;
  definition:=replace(definition,anchor,'PERFORM lzc_auth.application_expiry_preparation_authorize(p_session,p_id);');
  IF item='retirement_prepare_control' THEN
   definition:=replace(definition,'PERFORM lzc_auth.application_expiry_preparation_authorize(p_session,p_id);',$binding$
    PERFORM lzc_auth.application_expiry_preparation_authorize(p_session,p_id);
    IF EXISTS(SELECT 1 FROM lzc.application_expiry_authorities authority WHERE authority.id=p_session AND authority.retirement_id=p_id)
     AND NOT EXISTS(SELECT 1 FROM lzc.application_expiry_authorities authority JOIN lzc.application_execution_delegations delegation ON delegation.id=authority.delegation_id
      WHERE authority.id=p_session AND delegation.credential_profile_id=p_profile AND delegation.credential_version=p_version AND delegation.credential_key_id=p_kid) THEN
     RAISE EXCEPTION 'application_expiry_authority_changed' USING ERRCODE='42501'; END IF;
   $binding$);
   definition:=replace(definition,$old$jsonb_array_length(value->'applications')+1$old$,$new$jsonb_array_length(value->'applications')+CASE WHEN value->'root'='null'::jsonb THEN 0 ELSE 1 END$new$);
   definition:=replace(definition,$anchor$UPDATE lzc.platform_retirements SET phase='PREPARED'$anchor$,$handoff$
    UPDATE lzc.retirement_execution_scopes SET application_expiry_authority_id=(SELECT id FROM lzc.application_expiry_authorities WHERE retirement_id=p_id) WHERE retirement_id=p_id;
    UPDATE lzc.application_governance SET retirement_started_at=clock_timestamp() WHERE instance_id=(SELECT instance_id FROM lzc.application_expiry_authorities WHERE retirement_id=p_id);
    UPDATE lzc.platform_retirements SET phase='PREPARED'
   $handoff$);
  END IF;
  EXECUTE definition;
 END LOOP;
END $$;

ALTER FUNCTION lzc_auth.retirement_capture_context(uuid,uuid,bigint) RENAME TO retirement_capture_platform_context;
REVOKE ALL ON FUNCTION lzc_auth.retirement_capture_platform_context(uuid,uuid,bigint) FROM PUBLIC,configurator_app;
CREATE FUNCTION lzc_auth.retirement_capture_context(p_session uuid,p_id uuid,p_generation bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE authority lzc.application_expiry_authorities; retirement lzc.platform_retirements; governed lzc.application_governance; job lzc.application_jobs; backend lzc.application_job_backends; context jsonb; retired_ids jsonb; remaining jsonb;
BEGIN
 SELECT * INTO authority FROM lzc.application_expiry_authorities WHERE retirement_id=p_id;
 IF NOT FOUND THEN
  context:=lzc_auth.retirement_capture_platform_context(p_session,p_id,p_generation);
  -- The original S3 object stays frozen after controlled State handover. Never
  -- recreate a second controller from that obsolete object after expiry finished.
  SELECT coalesce(jsonb_agg(tracked.project_id),'[]'::jsonb) INTO retired_ids FROM lzc.application_governance tracked
   JOIN lzc.application_expiry_authorities expired ON expired.instance_id=tracked.instance_id AND expired.status='completed'
   JOIN lzc.platform_retirements finished ON finished.id=expired.retirement_id AND finished.phase='COMPLETE'
   JOIN lzc.retirement_execution_scopes scope ON scope.retirement_id=finished.id AND scope.instance_id=tracked.instance_id AND scope.stage='complete'
   WHERE tracked.tenant_id=lzc.current_tenant_id() AND EXISTS(SELECT 1 FROM jsonb_array_elements(context->'applications') item WHERE item->>'instanceId'=tracked.instance_id::text);
  SELECT coalesce(jsonb_agg(item),'[]'::jsonb) INTO remaining FROM jsonb_array_elements(context->'applications') item
   WHERE NOT EXISTS(SELECT 1 FROM lzc.application_expiry_authorities expired JOIN lzc.platform_retirements finished ON finished.id=expired.retirement_id
    WHERE expired.instance_id=(item->>'instanceId')::uuid AND expired.status='completed' AND finished.phase='COMPLETE');
  context:=jsonb_set(context,ARRAY['applications'],remaining);
  RETURN jsonb_set(context,ARRAY['root','retiredApplicationProjectIds'],retired_ids);
 END IF;
 PERFORM lzc_auth.application_expiry_preparation_authorize(p_session,p_id);
 PERFORM lzc_auth.retirement_lock();
 SELECT * INTO retirement FROM lzc.platform_retirements WHERE id=p_id AND tenant_id=lzc.current_tenant_id();
 SELECT * INTO governed FROM lzc.application_governance WHERE instance_id=authority.instance_id;
 IF retirement.id IS NULL OR retirement.generation<>p_generation OR retirement.phase NOT IN ('RETIRING','DRAINING','PREPARED') OR jsonb_array_length(lzc_auth.retirement_blockers(p_id))>0 THEN
  RAISE EXCEPTION 'retirement_writers_unresolved' USING ERRCODE='40001'; END IF;
 SELECT j.* INTO job FROM lzc.application_jobs j JOIN lzc.application_job_backends b ON b.job_id=j.id JOIN lzc.application_dispatches d ON d.job_id=j.id
  WHERE j.instance_id=authority.instance_id AND j.operation='apply' AND coalesce(j.inputs->>'purpose','standard')<>'destroy'
   AND d.status IN ('succeeded','failed') ORDER BY j.created_at DESC,j.id DESC LIMIT 1;
 SELECT * INTO backend FROM lzc.application_job_backends WHERE job_id=job.id;
 IF job.id IS NULL OR backend.job_id IS NULL THEN RAISE EXCEPTION 'retirement_application_state_unresolved' USING ERRCODE='40001'; END IF;
 RETURN jsonb_build_object('retirementId',p_id,'generation',p_generation,'organizationId',retirement.organization_id,'root',NULL,
  'applications',jsonb_build_array(jsonb_build_object('scopeKey',retirement.state_key,'instanceId',authority.instance_id,'projectId',governed.project_id,
   'requestedBy',job.owner_user_id,'backendId',backend.backend_id,'descriptor',backend.descriptor,'inputs',job.inputs-'tfvars','appliedRunId',job.id,'sourceRevision',job.inputs->>'acceleratorRevision')));
END $$;
REVOKE ALL ON FUNCTION lzc_auth.retirement_capture_context(uuid,uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.retirement_capture_context(uuid,uuid,bigint) TO configurator_app;

-- Preview may use the preparation lease, but it cannot create an execution job.
-- The final scope snapshot below becomes the standard automation authority.
ALTER FUNCTION lzc_auth.retirement_execution_authorize(uuid,uuid,uuid,uuid) RENAME TO retirement_execution_snapshot_authorize;
REVOKE ALL ON FUNCTION lzc_auth.retirement_execution_snapshot_authorize(uuid,uuid,uuid,uuid) FROM PUBLIC,configurator_app;
CREATE FUNCTION lzc_auth.retirement_execution_authorize(p_authority uuid,p_retirement uuid DEFAULT NULL,p_scope uuid DEFAULT NULL,p_job uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE authority lzc.application_expiry_authorities;
BEGIN
 SELECT * INTO authority FROM lzc.application_expiry_authorities WHERE id=p_authority;
 IF FOUND THEN
  PERFORM lzc_auth.application_expiry_preparation_authorize(p_authority,p_retirement);
  IF p_job IS NOT NULL OR (p_scope IS NOT NULL AND NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes WHERE id=p_scope AND retirement_id=authority.retirement_id)) THEN
   RAISE EXCEPTION 'application_expiry_authority_changed' USING ERRCODE='42501'; END IF;
  RETURN;
 END IF;
 PERFORM lzc_auth.retirement_execution_snapshot_authorize(p_authority,p_retirement,p_scope,p_job);
 SELECT * INTO authority FROM lzc.application_expiry_authorities WHERE automation_id=p_authority;
 IF FOUND AND NOT lzc_auth.application_expiry_current(authority.id) THEN RAISE EXCEPTION 'application_expiry_authority_changed' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.retirement_execution_authorize(uuid,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.retirement_execution_authorize(uuid,uuid,uuid,uuid) TO configurator_app;

CREATE FUNCTION lzc.guard_application_expiry_execution() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM lzc.application_expiry_authorities WHERE retirement_id=NEW.retirement_id AND id=NEW.issuer_session_id)
  AND NEW.automation_id IS NULL THEN RAISE EXCEPTION 'application_expiry_snapshot_required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.guard_application_expiry_execution() FROM PUBLIC,configurator_app;
CREATE TRIGGER z_application_expiry_execution BEFORE INSERT ON lzc.retirement_jobs FOR EACH ROW EXECUTE FUNCTION lzc.guard_application_expiry_execution();

CREATE FUNCTION lzc_auth.application_expiry_approve_snapshot(p_actor uuid,p_snapshot jsonb,p_sha text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE authority lzc.application_expiry_authorities; retirement lzc.platform_retirements; scope lzc.retirement_execution_scopes; grant_row lzc.retirement_control_grants; delegation lzc.application_execution_delegations; governed lzc.application_governance; approval uuid; snapshot_scope jsonb;
BEGIN
 SELECT * INTO authority FROM lzc.application_expiry_authorities WHERE id=p_actor;
 PERFORM lzc_auth.application_expiry_preparation_authorize(p_actor,authority.retirement_id);
 PERFORM lzc_auth.retirement_lock();
 SELECT * INTO retirement FROM lzc.platform_retirements WHERE id=authority.retirement_id FOR UPDATE;
 SELECT * INTO governed FROM lzc.application_governance WHERE instance_id=authority.instance_id FOR UPDATE;
 SELECT * INTO delegation FROM lzc.application_execution_delegations WHERE id=authority.delegation_id;
 SELECT * INTO grant_row FROM lzc.retirement_control_grants WHERE retirement_id=retirement.id AND generation=retirement.generation;
 SELECT * INTO scope FROM lzc.retirement_execution_scopes WHERE retirement_id=retirement.id AND instance_id=authority.instance_id;
 IF retirement.phase<>'PREPARED' OR grant_row.id IS NULL OR scope.id IS NULL OR scope.lock_run_id IS NOT NULL OR scope.stage<>'remove_application'
  OR grant_row.credential_profile_id<>delegation.credential_profile_id OR grant_row.credential_version<>delegation.credential_version OR grant_row.credential_key_id<>delegation.credential_key_id
  OR grant_row.cleanup_project_id=governed.project_id OR jsonb_array_length(lzc_auth.retirement_blockers(retirement.id))>0
  OR (SELECT count(*) FROM lzc.retirement_execution_scopes WHERE retirement_id=retirement.id)<>1
  OR p_snapshot->>'retirementId' IS DISTINCT FROM retirement.id::text OR p_snapshot->>'generation' IS DISTINCT FROM retirement.generation::text
  OR p_snapshot->>'organizationId' IS DISTINCT FROM retirement.organization_id::text OR p_snapshot->>'controlGrantId' IS DISTINCT FROM grant_row.id::text
  OR jsonb_typeof(p_snapshot->'scopes') IS DISTINCT FROM 'array' OR jsonb_array_length(p_snapshot->'scopes')<>1
  OR p_sha IS NULL OR p_sha!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'application_expiry_snapshot_changed' USING ERRCODE='40001'; END IF;
 snapshot_scope:=p_snapshot->'scopes'->0;
 IF snapshot_scope->>'id' IS DISTINCT FROM scope.id::text OR snapshot_scope->>'instanceId' IS DISTINCT FROM authority.instance_id::text
  OR snapshot_scope->>'stateVersion' IS DISTINCT FROM scope.state_version::text OR snapshot_scope->>'stateSha256' IS DISTINCT FROM scope.current_state_sha256
  OR jsonb_array_length(snapshot_scope->'phases')<>1 OR snapshot_scope#>>'{phases,0,phase}' IS DISTINCT FROM 'remove_application'
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(snapshot_scope->'resources') resource WHERE resource->>'type'='stackit_resourcemanager_folder'
   OR (resource->>'type'='stackit_resourcemanager_project' AND resource->>'id' IS DISTINCT FROM governed.project_id::text))
 THEN RAISE EXCEPTION 'application_expiry_snapshot_changed' USING ERRCODE='40001'; END IF;
 INSERT INTO lzc.retirement_automations(retirement_id,tenant_id,organization_id,generation,operator_id,approval_session_id,control_grant_id,snapshot,snapshot_sha256,expires_at)
 VALUES(retirement.id,retirement.tenant_id,retirement.organization_id,retirement.generation,authority.operator_id,authority.id,grant_row.id,p_snapshot,p_sha,authority.expires_at) RETURNING id INTO approval;
 UPDATE lzc.application_expiry_authorities SET status='handed-off',automation_id=approval,lease_hash=NULL,lease_until=NULL,error_code=NULL WHERE id=p_actor;
 INSERT INTO lzc.retirement_events(retirement_id,actor_id,generation,action) VALUES(retirement.id,authority.operator_id,retirement.generation,'application-expiry-snapshot-approved:'||approval::text);
 RETURN approval;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_expiry_approve_snapshot(uuid,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_expiry_approve_snapshot(uuid,jsonb,text) TO configurator_app;

CREATE FUNCTION lzc_auth.application_expiry_preparation_failed(p_actor uuid,p_code text,p_retry boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE authority lzc.application_expiry_authorities;
BEGIN
 SELECT * INTO authority FROM lzc.application_expiry_authorities WHERE id=p_actor;
 PERFORM lzc_auth.application_expiry_preparation_authorize(p_actor,authority.retirement_id);
 IF p_code NOT IN ('writers-unresolved','preparation-failed','scope-changed','credentials-unavailable') OR p_code IS NULL OR p_retry IS NULL THEN
  RAISE EXCEPTION 'invalid_application_expiry_result' USING ERRCODE='22023'; END IF;
 UPDATE lzc.application_expiry_authorities SET status=CASE WHEN p_retry AND attempts<20 THEN 'preparing' ELSE 'needs-attention' END,
  error_code=p_code,next_attempt_at=clock_timestamp()+interval '5 minutes',lease_hash=NULL,lease_until=NULL WHERE id=p_actor;
 IF NOT p_retry OR authority.attempts>=20 THEN
  PERFORM lzc_auth.application_governance_notice(authority.instance_id,authority.id::text||':preparation-failed','lifetime','retirement-automation-failed');
 END IF;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_expiry_preparation_failed(uuid,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_expiry_preparation_failed(uuid,text,boolean) TO configurator_app;

CREATE FUNCTION lzc.application_expiry_completion_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE authority lzc.application_expiry_authorities; ordered lzc.application_instances; recipient uuid;
BEGIN
 IF NEW.phase IS NOT DISTINCT FROM OLD.phase OR NEW.phase NOT IN ('COMPLETE','NEEDS_ATTENTION','PAUSED','CANCELLED') THEN RETURN NEW; END IF;
 SELECT * INTO authority FROM lzc.application_expiry_authorities WHERE retirement_id=NEW.id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 SELECT * INTO ordered FROM lzc.application_instances WHERE id=authority.instance_id;
 UPDATE lzc.application_expiry_authorities SET status=CASE NEW.phase WHEN 'COMPLETE' THEN 'completed' WHEN 'PAUSED' THEN 'paused' WHEN 'CANCELLED' THEN 'paused' ELSE 'needs-attention' END,
  error_code=CASE WHEN NEW.phase='COMPLETE' THEN NULL ELSE 'retirement-needs-attention' END WHERE id=authority.id;
 FOR recipient IN SELECT DISTINCT member.user_id FROM lzc.memberships member WHERE member.tenant_id=authority.tenant_id
  AND (member.user_id=ordered.requested_by OR 'platform-engineer'=ANY(member.product_roles)) LOOP
  PERFORM lzc_auth.enqueue_notification(authority.tenant_id,recipient,authority.id::text||':'||NEW.phase,'lifetime',
   CASE WHEN NEW.phase='COMPLETE' THEN 'lifetime-retired' ELSE 'retirement-automation-failed' END,'retirement',NEW.id);
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.application_expiry_completion_notice() FROM PUBLIC,configurator_app;
CREATE TRIGGER application_expiry_complete AFTER UPDATE OF phase ON lzc.platform_retirements FOR EACH ROW EXECUTE FUNCTION lzc.application_expiry_completion_notice();

DO $$ DECLARE definition text; anchor text:=$anchor$'canManage',lzc.application_role('platform-engineer'),$anchor$; BEGIN
 definition:=pg_get_functiondef('lzc_auth.application_governance(uuid,uuid)'::regprocedure);
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'application_expiry_view_anchor_missing'; END IF;
 EXECUTE replace(definition,anchor,$view$
  'retirement',(SELECT jsonb_build_object('id',retirement_id,'status',status) FROM lzc.application_expiry_authorities WHERE instance_id=p_instance),
  'canManage',lzc.application_role('platform-engineer'),
 $view$);
END $$;

DO $$ DECLARE definition text; anchor text:='PERFORM lzc_auth.enqueue_notification(a.tenant_id,a.operator_id,'; BEGIN
 definition:=pg_get_functiondef('lzc_auth.retirement_automation_progress(uuid,text,timestamptz,text)'::regprocedure);
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'application_expiry_notice_anchor_missing'; END IF;
 definition:=replace(definition,anchor,'IF NOT EXISTS(SELECT 1 FROM lzc.application_expiry_authorities WHERE automation_id=a.id) THEN '||anchor);
 definition:=replace(definition,$notice$'retirement',a.retirement_id);$notice$,$notice$'retirement',a.retirement_id); END IF;$notice$);
 EXECUTE definition;
END $$;
