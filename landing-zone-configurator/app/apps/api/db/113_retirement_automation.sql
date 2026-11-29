-- Opt-in delegation after verified State handover. No existing retirement opts in.
CREATE TABLE lzc.retirement_automations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), retirement_id uuid NOT NULL REFERENCES lzc.platform_retirements(id),
 tenant_id uuid NOT NULL REFERENCES lzc.tenants(id), organization_id uuid NOT NULL, generation bigint NOT NULL,
 operator_id uuid NOT NULL REFERENCES lzc_auth.users(id), approval_session_id uuid NOT NULL,
 control_grant_id uuid NOT NULL REFERENCES lzc.retirement_control_grants(id),
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object' AND octet_length(snapshot::text)<=16777216),
 snapshot_sha256 text NOT NULL CHECK(snapshot_sha256 ~ '^[a-f0-9]{64}$'),
 status text NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','planning','applying','waiting','completed','failed','revoked')),
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '30 days',
 next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(), purge_attempts integer NOT NULL DEFAULT 0 CHECK(purge_attempts BETWEEN 0 AND 8),
 current_job_id uuid REFERENCES lzc.retirement_jobs(id), error_code text,
 lease_hash text, lease_until timestamptz
);
CREATE UNIQUE INDEX retirement_one_automation ON lzc.retirement_automations(retirement_id) WHERE status IN ('scheduled','planning','applying','waiting');
ALTER TABLE lzc.retirement_automations ENABLE ROW LEVEL SECURITY;
ALTER TABLE lzc.retirement_automations FORCE ROW LEVEL SECURITY;
CREATE POLICY retirement_automations_migration ON lzc.retirement_automations TO configurator_migration USING(true) WITH CHECK(true);
ALTER TABLE lzc.retirement_jobs ADD COLUMN automation_id uuid REFERENCES lzc.retirement_automations(id);

-- Browser/session authentication remains unchanged. Only this execution-specific
-- authority accepts a durable approval, accompanied by a short scheduler lease
-- or the capability of an already-bound job. Neither can authorize other APIs.
CREATE FUNCTION lzc_auth.retirement_execution_authorize(p_authority uuid,p_retirement uuid DEFAULT NULL,p_scope uuid DEFAULT NULL,p_job uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a lzc.retirement_automations; job lzc.retirement_jobs; lease text; ticket text;
BEGIN
 SELECT * INTO a FROM lzc.retirement_automations WHERE id=p_authority;
 IF NOT FOUND THEN PERFORM lzc_auth.retirement_authorize(p_authority); RETURN; END IF;
 lease:=nullif(current_setting('lzc.retirement_auto_lease',true),'');
 ticket:=nullif(current_setting('lzc.retirement_runner_ticket',true),'');
 IF p_job IS NOT NULL THEN SELECT * INTO job FROM lzc.retirement_jobs WHERE id=p_job; END IF;
 IF a.tenant_id IS DISTINCT FROM lzc.current_tenant_id() OR a.operator_id IS DISTINCT FROM lzc.current_user_id()
  OR a.status NOT IN ('scheduled','planning','applying','waiting') OR a.expires_at<=clock_timestamp()
  OR NOT lzc.application_role('platform-engineer')
  OR (p_retirement IS NOT NULL AND p_retirement<>a.retirement_id)
  OR (p_scope IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(a.snapshot->'scopes') s WHERE s->>'id'=p_scope::text))
  OR (p_job IS NOT NULL AND (job.id IS NULL OR job.automation_id IS DISTINCT FROM a.id OR job.retirement_id<>a.retirement_id))
  OR NOT ((lease IS NOT NULL AND a.lease_until>clock_timestamp() AND a.lease_hash=lease)
    OR (p_job IS NOT NULL AND ticket IS NOT NULL AND job.ticket_hash=ticket AND job.expires_at>clock_timestamp()))
  OR NOT EXISTS(SELECT 1 FROM lzc.platform_retirements r JOIN lzc.tenants t ON t.id=r.tenant_id
    JOIN lzc.retirement_control_grants g ON g.id=a.control_grant_id
    JOIN lzc.credential_profiles p ON p.id=g.credential_profile_id
    WHERE r.id=a.retirement_id AND r.generation=a.generation AND r.organization_id=a.organization_id
     AND r.phase NOT IN ('PAUSED','CANCELLED') AND t.organization_verified AND t.organization_id=a.organization_id AND t.archived_at IS NULL
     AND g.retirement_id=r.id AND g.generation=r.generation AND g.operator_id=a.operator_id
     AND p.tenant_id=a.tenant_id AND p.owner_user_id=a.operator_id AND p.state='stored' AND p.key_id=g.credential_key_id)
 THEN RAISE EXCEPTION 'retirement_automation_authority_changed' USING ERRCODE='42501'; END IF;
END $$;

CREATE FUNCTION lzc_auth.retirement_automation_view(p_id uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',id,'status',status,'approvedAt',approved_at,'expiresAt',expires_at,
  'nextAttemptAt',next_attempt_at,'purgeAttempts',purge_attempts,'errorCode',error_code,'currentJobId',current_job_id)
 FROM lzc.retirement_automations WHERE id=p_id AND tenant_id=lzc.current_tenant_id();
$$;
CREATE FUNCTION lzc_auth.retirement_automation_review(p_session uuid,p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a lzc.retirement_automations;
BEGIN
 PERFORM lzc_auth.retirement_authorize(p_session);
 IF NOT EXISTS(SELECT 1 FROM lzc.platform_retirements WHERE id=p_id AND tenant_id=lzc.current_tenant_id()) THEN RAISE EXCEPTION 'retirement_access_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM lzc.retirement_automations WHERE retirement_id=p_id ORDER BY approved_at DESC LIMIT 1;
 RETURN CASE WHEN a.id IS NULL THEN NULL ELSE lzc_auth.retirement_automation_view(a.id) END;
END $$;
CREATE FUNCTION lzc_auth.retirement_automation_approve(p_session uuid,p_id uuid,p_generation bigint,p_snapshot jsonb,p_sha text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r lzc.platform_retirements; g lzc.retirement_control_grants; a uuid; s jsonb;
BEGIN
 PERFORM lzc_auth.retirement_authorize(p_session); PERFORM lzc_auth.retirement_lock();
 SELECT * INTO r FROM lzc.platform_retirements WHERE id=p_id AND tenant_id=lzc.current_tenant_id() FOR UPDATE;
 SELECT * INTO g FROM lzc.retirement_control_grants WHERE retirement_id=r.id AND generation=r.generation AND operator_id=lzc.current_user_id();
 IF r.id IS NULL OR r.generation<>p_generation OR r.phase NOT IN ('PREPARED','TEARING_DOWN','WAITING_FOR_PURGE','FINALIZING','NEEDS_ATTENTION')
  OR r.not_before>clock_timestamp() OR g.id IS NULL OR jsonb_array_length(lzc_auth.retirement_blockers(r.id))>0
  OR p_snapshot->>'retirementId' IS DISTINCT FROM r.id::text OR p_snapshot->>'generation' IS DISTINCT FROM r.generation::text
  OR p_snapshot->>'organizationId' IS DISTINCT FROM r.organization_id::text OR p_snapshot->>'controlGrantId' IS DISTINCT FROM g.id::text
  OR jsonb_array_length(p_snapshot->'scopes')=0
  OR EXISTS(SELECT 1 FROM lzc.retirement_jobs j WHERE j.retirement_id=r.id AND (j.status IN ('starting','initializing','validating','planning','applying','recovery_required') OR (j.input_claimed_at IS NOT NULL AND j.stopped_at IS NULL)))
 THEN RAISE EXCEPTION 'retirement_automation_not_ready' USING ERRCODE='40001'; END IF;
 IF (SELECT count(*) FROM lzc.retirement_execution_scopes WHERE retirement_id=r.id AND stage<>'complete')<>jsonb_array_length(p_snapshot->'scopes') THEN RAISE EXCEPTION 'retirement_state_changed' USING ERRCODE='40001'; END IF;
 FOR s IN SELECT * FROM jsonb_array_elements(p_snapshot->'scopes') LOOP
  IF NOT EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes scope WHERE scope.retirement_id=r.id AND scope.id=(s->>'id')::uuid
   AND scope.stage<>'complete' AND scope.lock_run_id IS NULL AND scope.state_version::text=s->>'stateVersion' AND scope.current_state_sha256=s->>'stateSha256')
  THEN RAISE EXCEPTION 'retirement_state_changed' USING ERRCODE='40001'; END IF;
 END LOOP;
 INSERT INTO lzc.retirement_automations(retirement_id,tenant_id,organization_id,generation,operator_id,approval_session_id,control_grant_id,snapshot,snapshot_sha256)
 VALUES(r.id,r.tenant_id,r.organization_id,r.generation,lzc.current_user_id(),p_session,g.id,p_snapshot,p_sha) RETURNING id INTO a;
 INSERT INTO lzc.retirement_events(retirement_id,actor_id,generation,action) VALUES(r.id,lzc.current_user_id(),r.generation,'automation-approved:'||a::text||':'||p_sha);
 RETURN a;
END $$;
CREATE FUNCTION lzc_auth.retirement_automation_revoke(p_session uuid,p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a lzc.retirement_automations;
BEGIN
 PERFORM lzc_auth.retirement_authorize(p_session); PERFORM lzc_auth.retirement_lock();
 UPDATE lzc.retirement_automations SET status='revoked',lease_hash=NULL,lease_until=NULL
 WHERE retirement_id=p_id AND tenant_id=lzc.current_tenant_id() AND status IN ('scheduled','planning','applying','waiting') RETURNING * INTO a;
 IF FOUND THEN INSERT INTO lzc.retirement_events(retirement_id,actor_id,generation,action) VALUES(a.retirement_id,lzc.current_user_id(),a.generation,'automation-revoked:'||a.id::text); END IF;
END $$;
-- Cross-replica lease has no user-session privileges; scoped execution checks
-- the approving user's current membership and bound credential on every use.
CREATE FUNCTION lzc_auth.retirement_automation_claim(p_lease text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a lzc.retirement_automations;
BEGIN
 IF p_lease !~ '^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'invalid_lease'; END IF;
 SELECT * INTO a FROM lzc.retirement_automations WHERE status IN ('scheduled','planning','applying','waiting')
  AND next_attempt_at<=clock_timestamp() AND (lease_until IS NULL OR lease_until<clock_timestamp())
 ORDER BY next_attempt_at FOR UPDATE SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE lzc.retirement_automations SET lease_hash=p_lease,lease_until=clock_timestamp()+interval '5 minutes' WHERE id=a.id;
 RETURN to_jsonb(a);
END $$;
CREATE FUNCTION lzc_auth.retirement_automation_progress(p_id uuid,p_status text,p_next timestamptz,p_error text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a lzc.retirement_automations;
BEGIN
 SELECT * INTO a FROM lzc.retirement_automations WHERE id=p_id AND tenant_id=lzc.current_tenant_id() AND operator_id=lzc.current_user_id() FOR UPDATE;
 -- Failure/settlement still works after authority expired or was revoked. It
 -- cannot grant execution, alter the snapshot, or resurrect a revoked approval.
 IF a.id IS NULL OR a.lease_hash IS DISTINCT FROM nullif(current_setting('lzc.retirement_auto_lease',true),'') OR a.lease_until<=clock_timestamp()
  OR p_status NOT IN ('scheduled','waiting','completed','failed') OR p_next>clock_timestamp()+interval '8 days' THEN RAISE EXCEPTION 'retirement_automation_authority_changed' USING ERRCODE='42501'; END IF;
 IF a.status NOT IN ('scheduled','planning','applying','waiting') THEN RETURN; END IF;
 IF p_status='completed' AND (EXISTS(SELECT 1 FROM lzc.retirement_execution_scopes WHERE retirement_id=a.retirement_id AND stage<>'complete') OR NOT EXISTS(SELECT 1 FROM lzc.platform_retirements WHERE id=a.retirement_id AND phase='COMPLETE')) THEN RAISE EXCEPTION 'retirement_reconciliation_required' USING ERRCODE='40001'; END IF;
 UPDATE lzc.retirement_automations SET status=p_status,next_attempt_at=p_next,error_code=p_error,lease_hash=NULL,lease_until=NULL,
  current_job_id=CASE WHEN p_status='waiting' AND EXISTS(SELECT 1 FROM lzc.retirement_jobs j WHERE j.id=a.current_job_id AND j.status='failed' AND j.stopped_at IS NOT NULL AND j.result->>'errorCode'='retirement_folder_purge_pending') THEN NULL ELSE current_job_id END WHERE id=a.id;
 IF p_status IN ('completed','failed') THEN
  INSERT INTO lzc.retirement_events(retirement_id,actor_id,generation,action) VALUES(a.retirement_id,a.operator_id,a.generation,'automation-'||p_status||':'||a.id::text);
  PERFORM lzc_auth.enqueue_notification(a.tenant_id,a.operator_id,CASE WHEN p_status='completed' THEN a.retirement_id::text||':retirement-completed' ELSE a.id::text||':failed' END,'retirement',CASE WHEN p_status='completed' THEN 'retirement-completed' ELSE 'retirement-automation-failed' END,'retirement',a.retirement_id);
 END IF;
END $$;
CREATE FUNCTION lzc_auth.retirement_automation_context(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a lzc.retirement_automations; result jsonb;
BEGIN
 PERFORM lzc_auth.retirement_execution_authorize(p_id);
 SELECT * INTO a FROM lzc.retirement_automations WHERE id=p_id;
 SELECT jsonb_build_object('approval',to_jsonb(a),'review',lzc_auth.retirement_execution_review(a.id,a.retirement_id),
  'lastProjectRemoval',(SELECT max(finished_at) FROM lzc.retirement_jobs WHERE retirement_id=a.retirement_id AND operation='apply' AND phase='remove_projects' AND status='succeeded' AND stopped_at IS NOT NULL),
  'job',CASE WHEN a.current_job_id IS NULL THEN NULL ELSE (SELECT jsonb_build_object('id',j.id,'scope_id',j.scope_id,'automation_id',j.automation_id,'status',j.status,'native_status',j.native_status,'operation',j.operation,'phase',j.phase,'artifact_sha256',j.artifact_sha256,'expires_at',j.expires_at,'stopped_at',j.stopped_at,'result',j.result) FROM lzc.retirement_jobs j WHERE j.id=a.current_job_id) END) INTO result;
 RETURN result;
END $$;
CREATE FUNCTION lzc.retirement_automation_job() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a lzc.retirement_automations; s jsonb; saved lzc.retirement_jobs;
BEGIN
 SELECT * INTO a FROM lzc.retirement_automations WHERE id=NEW.issuer_session_id;
 IF NOT FOUND THEN
  IF EXISTS(SELECT 1 FROM lzc.retirement_automations WHERE retirement_id=NEW.retirement_id AND status IN ('scheduled','planning','applying','waiting')) THEN RAISE EXCEPTION 'retirement_automation_active' USING ERRCODE='40001'; END IF;
  IF NEW.plan_id IS NOT NULL AND EXISTS(SELECT 1 FROM lzc.retirement_jobs WHERE id=NEW.plan_id AND automation_id IS NOT NULL) THEN RAISE EXCEPTION 'retirement_plan_not_approvable' USING ERRCODE='40001'; END IF;
  RETURN NEW;
 END IF;
 PERFORM lzc_auth.retirement_execution_authorize(a.id,NEW.retirement_id,NEW.scope_id);
 SELECT item INTO s FROM jsonb_array_elements(a.snapshot->'scopes') item WHERE item->>'id'=NEW.scope_id::text;
 IF NEW.control_grant_id<>a.control_grant_id OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s->'phases') p WHERE p->>'phase'=NEW.phase
  AND p->>'sourceRevision'=NEW.source_revision AND p->>'providerLockSha256'=NEW.provider_lock_sha256 AND p->>'variablesSha256'=NEW.variables_sha256)
 THEN RAISE EXCEPTION 'retirement_automation_scope_changed' USING ERRCODE='40001'; END IF;
 IF NEW.operation='apply' THEN
  SELECT * INTO saved FROM lzc.retirement_jobs WHERE id=NEW.plan_id;
  IF saved.automation_id IS DISTINCT FROM a.id OR EXISTS(SELECT 1 FROM jsonb_array_elements(saved.projection->'resource_changes') change
   WHERE change#>'{change,actions}'='["delete"]'::jsonb AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s->'resources') resource
    WHERE resource->>'address'=change->>'address' AND resource->>'type'=change->>'type'))
  THEN RAISE EXCEPTION 'retirement_automation_scope_changed' USING ERRCODE='40001'; END IF;
 END IF;
 NEW.automation_id:=a.id;
 UPDATE lzc.retirement_automations SET current_job_id=NEW.id,status=CASE WHEN NEW.operation='plan' THEN 'planning' ELSE 'applying' END,
  purge_attempts=purge_attempts+CASE WHEN NEW.operation='apply' AND NEW.phase='finalize_folders' THEN 1 ELSE 0 END WHERE id=a.id;
 RETURN NEW;
END $$;
-- The current-job FK is checked after this statement inserts the referenced job.
ALTER TABLE lzc.retirement_automations DROP CONSTRAINT retirement_automations_current_job_id_fkey;
ALTER TABLE lzc.retirement_automations ADD FOREIGN KEY(current_job_id) REFERENCES lzc.retirement_jobs(id) DEFERRABLE INITIALLY DEFERRED;
CREATE TRIGGER retirement_automation_job BEFORE INSERT ON lzc.retirement_jobs FOR EACH ROW EXECUTE FUNCTION lzc.retirement_automation_job();

-- Replace only execution-local authorizers. All account, lifecycle, capture and
-- Recovery State adoption endpoints still require a live interactive session.
DO $$ DECLARE item record; definition text; old text; replacement text; BEGIN
 FOR item IN SELECT * FROM (VALUES
 ('retirement_scope_context','p_session','p_id,p_scope,NULL'),
 ('retirement_start_job','p_session','p_id,p_scope,NULL'),
 ('retirement_record_dispatch','p_session','NULL,NULL,p_job'),
 ('retirement_claim_input','job.issuer_session_id','NULL,NULL,p_job'),
 ('retirement_assert_release','job.issuer_session_id','NULL,NULL,p_job'),
 ('retirement_confirm_stopped','p_session','NULL,NULL,p_job'),
 ('retirement_close_job','p_session','NULL,NULL,p_job'),
 ('retirement_close_inert_job','p_session','NULL,NULL,p_job'),
 ('retirement_job_for_review','p_session','p_id,NULL,p_job'),
 ('retirement_execution_review','p_session','p_id,NULL,NULL')
 ) entries(name,authority,scope_args) LOOP
  SELECT pg_get_functiondef(p.oid) INTO STRICT definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='lzc_auth' AND p.proname=item.name;
  old:='PERFORM lzc_auth.retirement_authorize('||item.authority||');';
  replacement:='PERFORM lzc_auth.retirement_execution_authorize('||item.authority||','||item.scope_args||');';
  IF strpos(definition,old)=0 THEN RAISE EXCEPTION 'retirement_automation_authorize_anchor_missing:%',item.name; END IF;
  EXECUTE replace(definition,old,replacement);
 END LOOP;
END $$;
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('lzc_auth.retirement_stage(uuid,text)'::regprocedure);
 IF strpos(definition,'UPDATE lzc.retirement_jobs SET status=p_stage')=0 THEN RAISE EXCEPTION 'retirement_automation_stage_anchor_missing'; END IF;
 EXECUTE replace(definition,'UPDATE lzc.retirement_jobs SET status=p_stage',
  'IF job.automation_id IS NOT NULL AND p_stage=''applying'' THEN PERFORM lzc_auth.retirement_execution_authorize(job.automation_id,NULL,NULL,job.id); END IF; UPDATE lzc.retirement_jobs SET status=p_stage');
END $$;

ALTER TABLE lzc_auth.notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE lzc_auth.notifications ADD CONSTRAINT notifications_kind_check CHECK(kind IN ('invitation','invitation-expiring','order-pending','order-approved','order-rejected','execution-succeeded','execution-failed','execution-cancelled','recovery-required','access-changed','action-overdue','upgrade-approved','retirement-announced','retirement-cancelled','retirement-completed','retirement-automation-failed'));
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE
 (n.nspname='lzc_auth' AND p.proname IN ('retirement_execution_authorize','retirement_automation_view','retirement_automation_review','retirement_automation_approve','retirement_automation_revoke','retirement_automation_claim','retirement_automation_progress','retirement_automation_context'))
 OR (n.nspname='lzc' AND p.proname='retirement_automation_job') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.signature);
  IF f.signature::text NOT LIKE 'lzc.retirement_automation_job%' AND f.signature::text NOT LIKE 'lzc_auth.retirement_automation_view%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO configurator_app',f.signature); END IF;
 END LOOP;
END $$;
-- Reflect the server-side manual fence in the normal execution review as well.
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('lzc_auth.retirement_execution_review(uuid,uuid)'::regprocedure);
 IF strpos(definition,'''canApply'',prepared AND idle')=0 OR strpos(definition,'''canPlan'',prepared AND idle')=0 THEN RAISE EXCEPTION 'retirement_automation_review_anchor_missing'; END IF;
 definition:=replace(definition,'''canApply'',prepared AND idle','''canApply'',job.automation_id IS NULL AND prepared AND idle');
 definition:=replace(definition,'''canPlan'',prepared AND idle','''canPlan'',NOT EXISTS(SELECT 1 FROM lzc.retirement_automations a WHERE a.retirement_id=r.id AND a.status IN (''scheduled'',''planning'',''applying'',''waiting'') AND a.id<>p_session) AND prepared AND idle');
 EXECUTE definition;
END $$;

CREATE FUNCTION lzc.guard_retirement_automation_evidence() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' OR ROW(NEW.id,NEW.retirement_id,NEW.tenant_id,NEW.organization_id,NEW.generation,NEW.operator_id,NEW.approval_session_id,NEW.control_grant_id,NEW.snapshot,NEW.snapshot_sha256,NEW.approved_at,NEW.expires_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.retirement_id,OLD.tenant_id,OLD.organization_id,OLD.generation,OLD.operator_id,OLD.approval_session_id,OLD.control_grant_id,OLD.snapshot,OLD.snapshot_sha256,OLD.approved_at,OLD.expires_at)
 THEN RAISE EXCEPTION 'retirement_automation_evidence_immutable' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.guard_retirement_automation_evidence() FROM PUBLIC;
CREATE TRIGGER retirement_automation_evidence BEFORE UPDATE OR DELETE ON lzc.retirement_automations FOR EACH ROW EXECUTE FUNCTION lzc.guard_retirement_automation_evidence();
CREATE FUNCTION lzc.revoke_retirement_automation_on_lifecycle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.generation<>OLD.generation OR NEW.phase IN ('PAUSED','CANCELLED') THEN
  UPDATE lzc.retirement_automations SET status='revoked',error_code='retirement_changed',lease_hash=NULL,lease_until=NULL
  WHERE retirement_id=NEW.id AND status IN ('scheduled','planning','applying','waiting');
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.revoke_retirement_automation_on_lifecycle() FROM PUBLIC;
CREATE TRIGGER retirement_automation_lifecycle AFTER UPDATE ON lzc.platform_retirements FOR EACH ROW EXECUTE FUNCTION lzc.revoke_retirement_automation_on_lifecycle();
