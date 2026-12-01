-- Configurator-only per-instance policy. Native Accelerator inputs and existing
-- orders are unchanged; limits are copied from the immutable published version.
ALTER TABLE lzc.application_instances ADD COLUMN lifetime_deletion_accepted boolean NOT NULL DEFAULT false;
CREATE TABLE lzc.application_governance (
 instance_id uuid PRIMARY KEY REFERENCES lzc.application_instances(id),
 tenant_id uuid NOT NULL REFERENCES lzc.tenants(id),
 policy jsonb NOT NULL,
 revision integer NOT NULL DEFAULT 0 CHECK(revision BETWEEN 0 AND 2147483646),
 project_id uuid,
 started_at timestamptz,
 deadline timestamptz,
 retirement_started_at timestamptz,
 state_lineage text,
 state_serial bigint,
 poll_after timestamptz NOT NULL DEFAULT clock_timestamp(),
 monitor_lease_hash text,
 monitor_lease_until timestamptz,
 monitor_status text,
 CHECK((project_id IS NULL)=(started_at IS NULL)),
 CHECK(deadline IS NULL OR deadline>started_at),
 UNIQUE(tenant_id,instance_id)
);
CREATE TABLE lzc.application_governance_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL,
 instance_id uuid NOT NULL,
 requested_by uuid NOT NULL REFERENCES lzc_auth.users(id),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 change jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn','superseded')),
 decided_at timestamptz,
 decided_by uuid REFERENCES lzc_auth.users(id),
 decision_reason text,
 FOREIGN KEY(tenant_id,instance_id) REFERENCES lzc.application_governance(tenant_id,instance_id),
 CHECK((status='pending')=(decided_at IS NULL))
);
CREATE UNIQUE INDEX application_governance_one_pending_request
 ON lzc.application_governance_requests(instance_id,requested_by) WHERE status='pending';
CREATE TABLE lzc.application_governance_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 instance_id uuid NOT NULL REFERENCES lzc.application_governance(instance_id),
 revision integer NOT NULL,
 actor_id uuid NOT NULL REFERENCES lzc_auth.users(id),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 kind text NOT NULL CHECK(kind IN ('requested','approved','rejected','increased','withdrawn')),
 detail jsonb NOT NULL
);
CREATE TRIGGER immutable_application_governance_event BEFORE UPDATE OR DELETE
 ON lzc.application_governance_events FOR EACH ROW EXECUTE FUNCTION lzc.immutable_application_version();
CREATE TABLE lzc.application_cost_observations (
 instance_id uuid NOT NULL REFERENCES lzc.application_governance(instance_id),
 period text NOT NULL CHECK(period IN ('monthly','yearly','total')),
 from_at timestamptz NOT NULL,
 to_at timestamptz NOT NULL,
 charge_cents numeric(30,12),
 coverage text NOT NULL CHECK(coverage IN ('complete','pending','unavailable')),
 observed_at timestamptz NOT NULL,
 PRIMARY KEY(instance_id,period),
 CHECK(to_at>=from_at),
 CHECK((coverage='complete')=(charge_cents IS NOT NULL))
);
CREATE TABLE lzc.application_cost_observation_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 instance_id uuid NOT NULL REFERENCES lzc.application_governance(instance_id),
 period text NOT NULL, from_at timestamptz NOT NULL, to_at timestamptz NOT NULL,
 charge_cents numeric(30,12), coverage text NOT NULL, observed_at timestamptz NOT NULL,
 UNIQUE(instance_id,period,observed_at)
);
REVOKE ALL ON lzc.application_cost_observation_history FROM PUBLIC,configurator_app;
CREATE TRIGGER immutable_application_cost_observation BEFORE UPDATE OR DELETE ON lzc.application_cost_observation_history
 FOR EACH ROW EXECUTE FUNCTION lzc.immutable_application_version();
CREATE FUNCTION lzc.record_application_cost_observation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO lzc.application_cost_observation_history(instance_id,period,from_at,to_at,charge_cents,coverage,observed_at)
  VALUES(NEW.instance_id,NEW.period,NEW.from_at,NEW.to_at,NEW.charge_cents,NEW.coverage,NEW.observed_at)
  ON CONFLICT(instance_id,period,observed_at) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.record_application_cost_observation() FROM PUBLIC,configurator_app;
CREATE TRIGGER application_cost_observation_history AFTER INSERT OR UPDATE ON lzc.application_cost_observations
 FOR EACH ROW EXECUTE FUNCTION lzc.record_application_cost_observation();
REVOKE ALL ON lzc.application_governance,lzc.application_governance_requests,
 lzc.application_governance_events,lzc.application_cost_observations FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc.valid_application_governance_policy(p_policy jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE period text; rule jsonb; amount numeric;
BEGIN
 IF jsonb_typeof(p_policy) IS DISTINCT FROM 'object' OR p_policy-'schemaVersion'-'currency'-'budgets'-'lifetime'<>'{}'::jsonb
  OR p_policy->'schemaVersion' IS DISTINCT FROM '1'::jsonb OR p_policy->>'currency' IS DISTINCT FROM 'EUR'
  OR jsonb_typeof(p_policy->'budgets') IS DISTINCT FROM 'object'
  OR (p_policy->'budgets')-'monthly'-'yearly'-'total'<>'{}'::jsonb THEN RETURN false; END IF;
 FOREACH period IN ARRAY ARRAY['monthly','yearly','total'] LOOP
  IF NOT p_policy->'budgets'?period THEN CONTINUE; END IF;
  rule:=p_policy->'budgets'->period;
  IF jsonb_typeof(rule) IS DISTINCT FROM 'object' OR rule-'limitCents'-'action'<>'{}'::jsonb
   OR jsonb_typeof(rule->'limitCents') IS DISTINCT FROM 'number'
   OR coalesce(rule->>'action','') NOT IN ('notify','restrict-growth') THEN RETURN false; END IF;
  amount:=(rule->>'limitCents')::numeric;
  IF amount<>trunc(amount) OR amount NOT BETWEEN 1 AND 1000000000000 THEN RETURN false; END IF;
 END LOOP;
 IF p_policy?'lifetime' THEN
  rule:=p_policy->'lifetime';
  IF jsonb_typeof(rule) IS DISTINCT FROM 'object' OR rule-'durationHours'-'action'<>'{}'::jsonb
   OR jsonb_typeof(rule->'durationHours') IS DISTINCT FROM 'number'
   OR coalesce(rule->>'action','') NOT IN ('notify','retire-project') THEN RETURN false; END IF;
  amount:=(rule->>'durationHours')::numeric;
  IF amount<>trunc(amount) OR amount NOT BETWEEN 1 AND 876000 THEN RETURN false; END IF;
 ELSIF p_policy->'budgets'='{}'::jsonb THEN RETURN false;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION lzc.valid_application_governance_policy(jsonb) FROM PUBLIC,configurator_app;
ALTER TABLE lzc.application_governance ADD CHECK(lzc.valid_application_governance_policy(policy));

-- No automatic backfill of limits or deletion authority onto existing orders.
CREATE FUNCTION lzc.snapshot_application_governance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE policy jsonb;
BEGIN
 SELECT document->'governancePolicy' INTO policy FROM lzc.application_template_versions WHERE id=NEW.version_id AND tenant_id=NEW.tenant_id;
 IF policy IS NULL THEN RETURN NEW; END IF;
 IF NOT lzc.valid_application_governance_policy(policy) THEN
  RAISE EXCEPTION 'invalid_application_governance_policy' USING ERRCODE='22023'; END IF;
 IF policy#>>'{lifetime,action}'='retire-project' AND NOT NEW.lifetime_deletion_accepted THEN
  RAISE EXCEPTION 'application_lifetime_deletion_consent_required' USING ERRCODE='42501'; END IF;
 INSERT INTO lzc.application_governance(instance_id,tenant_id,policy) VALUES(NEW.id,NEW.tenant_id,policy);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.snapshot_application_governance() FROM PUBLIC,configurator_app;
CREATE TRIGGER application_governance_snapshot AFTER INSERT ON lzc.application_instances
 FOR EACH ROW EXECUTE FUNCTION lzc.snapshot_application_governance();

-- Protected tables are accessible only through functions that authorize a live
-- session AND the current instance permission. Never trust a request tenant ID.
CREATE FUNCTION lzc_auth.application_governance_authorize(p_session uuid,p_instance uuid,p_manage boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ordered lzc.application_instances;
BEGIN
 PERFORM lzc_auth.authorize_application(p_session,lzc.current_tenant_id(),CASE WHEN p_manage THEN 'publish' ELSE 'read' END);
 SELECT * INTO ordered FROM lzc.application_instances WHERE id=p_instance AND tenant_id=lzc.current_tenant_id();
 IF NOT FOUND OR NOT (lzc.application_role('platform-engineer') OR
  (ordered.requested_by=lzc.current_user_id() AND lzc.application_role('application-owner')
   AND lzc_auth.application_template_group_access(ordered.tenant_id,ordered.requested_by,ordered.version_id))) THEN
  RAISE EXCEPTION 'application_access_denied' USING ERRCODE='42501';
 END IF;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_governance_authorize(uuid,uuid,boolean) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.application_governance(p_session uuid,p_instance uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE governed lzc.application_governance;
BEGIN
 PERFORM lzc_auth.application_governance_authorize(p_session,p_instance);
 SELECT * INTO governed FROM lzc.application_governance WHERE instance_id=p_instance;
 RETURN jsonb_build_object('instanceId',p_instance,'policy',governed.policy,'revision',coalesce(governed.revision,0),
  'startedAt',governed.started_at,'deadline',governed.deadline,
  'canManage',lzc.application_role('platform-engineer'),
  'canRequest',governed.instance_id IS NOT NULL AND governed.retirement_started_at IS NULL,
  'observations',coalesce((SELECT jsonb_agg(jsonb_build_object('period',period,'from',from_at,'to',to_at,
   'chargeCents',CASE WHEN governed.monitor_status IN ('observed','cost-unavailable') THEN charge_cents::text ELSE NULL END,
   'coverage',CASE WHEN governed.monitor_status IN ('observed','cost-unavailable') THEN coverage ELSE 'unavailable' END,'observedAt',observed_at) ORDER BY period)
   FROM lzc.application_cost_observations WHERE instance_id=p_instance),'[]'::jsonb),
  'requests',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'requestedBy',r.requested_by,'requestedAt',r.requested_at,
   'change',r.change,'status',r.status,'decidedAt',r.decided_at,'decidedBy',r.decided_by,'decisionReason',r.decision_reason) ORDER BY r.requested_at DESC)
   FROM (SELECT * FROM lzc.application_governance_requests WHERE instance_id=p_instance ORDER BY requested_at DESC LIMIT 100) r),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_governance(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_governance(uuid,uuid) TO configurator_app;

-- Changes may increase already configured limits only. They cannot silently
-- remove a budget, change its action, extend other instances or reset the clock.
CREATE FUNCTION lzc_auth.application_governance_validate_increase(p_instance uuid,p_change jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE governed lzc.application_governance; next_policy jsonb; period text; amount numeric; current_deadline timestamptz;
BEGIN
 SELECT * INTO governed FROM lzc.application_governance WHERE instance_id=p_instance FOR UPDATE;
 IF NOT FOUND OR governed.retirement_started_at IS NOT NULL THEN
  RAISE EXCEPTION 'application_governance_unavailable' USING ERRCODE='55000'; END IF;
 IF EXISTS(SELECT 1 FROM lzc.application_order_deletions WHERE instance_id=p_instance) THEN
  RAISE EXCEPTION 'application_governance_unavailable' USING ERRCODE='55000'; END IF;
 IF jsonb_typeof(p_change) IS DISTINCT FROM 'object' OR p_change-'expectedRevision'-'budgetLimits'-'deadline'-'reason'<>'{}'::jsonb
  OR jsonb_typeof(p_change->'expectedRevision') IS DISTINCT FROM 'number'
  OR (p_change->>'expectedRevision')::numeric<>governed.revision THEN
  RAISE EXCEPTION 'application_governance_changed' USING ERRCODE='40001'; END IF;
 IF jsonb_typeof(p_change->'reason') IS DISTINCT FROM 'string' OR length(btrim(p_change->>'reason')) NOT BETWEEN 1 AND 2000
  OR (NOT p_change?'deadline' AND coalesce(p_change->'budgetLimits','{}'::jsonb)='{}'::jsonb) THEN
  RAISE EXCEPTION 'invalid_application_governance_change' USING ERRCODE='22023'; END IF;
 next_policy:=governed.policy;
 IF p_change?'budgetLimits' THEN
  IF jsonb_typeof(p_change->'budgetLimits') IS DISTINCT FROM 'object'
   OR (p_change->'budgetLimits')-'monthly'-'yearly'-'total'<>'{}'::jsonb THEN
   RAISE EXCEPTION 'invalid_application_governance_change' USING ERRCODE='22023'; END IF;
  FOREACH period IN ARRAY ARRAY['monthly','yearly','total'] LOOP
   IF p_change->'budgetLimits'?period THEN
    IF jsonb_typeof(p_change->'budgetLimits'->period) IS DISTINCT FROM 'number'
     OR NOT governed.policy->'budgets'?period THEN
     RAISE EXCEPTION 'application_governance_increase_required' USING ERRCODE='22023'; END IF;
    amount:=(p_change->'budgetLimits'->>period)::numeric;
    IF amount<>trunc(amount) OR amount>1000000000000 OR amount<=(governed.policy->'budgets'->period->>'limitCents')::numeric THEN
     RAISE EXCEPTION 'application_governance_increase_required' USING ERRCODE='22023'; END IF;
    next_policy:=jsonb_set(next_policy,ARRAY['budgets',period,'limitCents'],to_jsonb(amount));
   END IF;
  END LOOP;
 END IF;
 IF p_change?'deadline' THEN
  IF governed.started_at IS NULL OR NOT governed.policy?'lifetime' OR jsonb_typeof(p_change->'deadline') IS DISTINCT FROM 'string' THEN
   RAISE EXCEPTION 'application_lifetime_not_started' USING ERRCODE='22023'; END IF;
  current_deadline:=coalesce(governed.deadline,governed.started_at+(governed.policy#>>'{lifetime,durationHours}')::integer*interval '1 hour');
  IF (p_change->>'deadline')::timestamptz<=current_deadline OR NOT isfinite((p_change->>'deadline')::timestamptz) THEN
   RAISE EXCEPTION 'application_governance_increase_required' USING ERRCODE='22023'; END IF;
 END IF;
 RETURN next_policy;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_governance_validate_increase(uuid,jsonb) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.request_application_governance_increase(p_session uuid,p_instance uuid,p_change jsonb,p_direct boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE next_policy jsonb;
BEGIN
 PERFORM lzc_auth.application_governance_authorize(p_session,p_instance,p_direct);
 next_policy:=lzc_auth.application_governance_validate_increase(p_instance,p_change);
 IF p_direct THEN
  UPDATE lzc.application_governance SET policy=next_policy,revision=revision+1,
   deadline=CASE WHEN p_change?'deadline' THEN (p_change->>'deadline')::timestamptz ELSE deadline END WHERE instance_id=p_instance;
  UPDATE lzc.application_governance_requests SET status='superseded',decided_at=clock_timestamp(),decided_by=lzc.current_user_id(),
   decision_reason=p_change->>'reason' WHERE instance_id=p_instance AND status='pending';
 ELSE
  INSERT INTO lzc.application_governance_requests(tenant_id,instance_id,requested_by,change)
   VALUES(lzc.current_tenant_id(),p_instance,lzc.current_user_id(),p_change);
 END IF;
 INSERT INTO lzc.application_governance_events(instance_id,revision,actor_id,kind,detail)
  SELECT instance_id,revision,lzc.current_user_id(),CASE WHEN p_direct THEN 'increased' ELSE 'requested' END,p_change FROM lzc.application_governance WHERE instance_id=p_instance;
 RETURN lzc_auth.application_governance(p_session,p_instance);
END $$;
REVOKE ALL ON FUNCTION lzc_auth.request_application_governance_increase(uuid,uuid,jsonb,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.request_application_governance_increase(uuid,uuid,jsonb,boolean) TO configurator_app;

CREATE FUNCTION lzc_auth.decide_application_governance_increase(p_session uuid,p_instance uuid,p_request uuid,p_expected integer,p_decision text,p_reason text,p_confirm boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE requested lzc.application_governance_requests; next_policy jsonb; governed lzc.application_governance;
BEGIN
 PERFORM lzc_auth.application_governance_authorize(p_session,p_instance,true);
 PERFORM lzc_auth.retirement_lock();
 SELECT * INTO governed FROM lzc.application_governance WHERE instance_id=p_instance FOR UPDATE;
 IF p_confirm IS DISTINCT FROM true OR p_decision NOT IN ('approved','rejected') OR p_decision IS NULL
  OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 2000 THEN
  RAISE EXCEPTION 'invalid_application_governance_decision' USING ERRCODE='22023'; END IF;
 IF NOT FOUND OR governed.revision IS DISTINCT FROM p_expected THEN
  RAISE EXCEPTION 'application_governance_changed' USING ERRCODE='40001'; END IF;
 SELECT * INTO requested FROM lzc.application_governance_requests WHERE id=p_request AND instance_id=p_instance AND status='pending' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'application_governance_request_unavailable' USING ERRCODE='55000'; END IF;
 IF p_decision='approved' THEN
  next_policy:=lzc_auth.application_governance_validate_increase(p_instance,requested.change);
  UPDATE lzc.application_governance SET policy=next_policy,revision=revision+1,
   deadline=CASE WHEN requested.change?'deadline' THEN (requested.change->>'deadline')::timestamptz ELSE deadline END WHERE instance_id=p_instance;
 END IF;
 UPDATE lzc.application_governance_requests SET status=p_decision,decided_by=lzc.current_user_id(),decided_at=clock_timestamp(),decision_reason=p_reason WHERE id=p_request;
 IF p_decision='approved' THEN
  UPDATE lzc.application_governance_requests SET status='superseded',decided_by=lzc.current_user_id(),decided_at=clock_timestamp(),decision_reason=p_reason
   WHERE instance_id=p_instance AND status='pending';
 END IF;
 INSERT INTO lzc.application_governance_events(instance_id,revision,actor_id,kind,detail)
  SELECT instance_id,revision,lzc.current_user_id(),p_decision,jsonb_build_object('requestId',p_request,'reason',p_reason) FROM lzc.application_governance WHERE instance_id=p_instance;
 RETURN lzc_auth.application_governance(p_session,p_instance);
END $$;
REVOKE ALL ON FUNCTION lzc_auth.decide_application_governance_increase(uuid,uuid,uuid,integer,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.decide_application_governance_increase(uuid,uuid,uuid,integer,text,text,boolean) TO configurator_app;

CREATE FUNCTION lzc_auth.withdraw_application_governance_request(p_session uuid,p_instance uuid,p_request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM lzc_auth.application_governance_authorize(p_session,p_instance);
 PERFORM 1 FROM lzc.application_governance WHERE instance_id=p_instance FOR UPDATE;
 UPDATE lzc.application_governance_requests SET status='withdrawn',decided_by=lzc.current_user_id(),decided_at=clock_timestamp()
  WHERE id=p_request AND instance_id=p_instance AND requested_by=lzc.current_user_id() AND status='pending';
 IF NOT FOUND THEN RAISE EXCEPTION 'application_governance_request_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO lzc.application_governance_events(instance_id,revision,actor_id,kind,detail)
  SELECT instance_id,revision,lzc.current_user_id(),'withdrawn',jsonb_build_object('requestId',p_request) FROM lzc.application_governance WHERE instance_id=p_instance;
 RETURN lzc_auth.application_governance(p_session,p_instance);
END $$;
REVOKE ALL ON FUNCTION lzc_auth.withdraw_application_governance_request(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.withdraw_application_governance_request(uuid,uuid,uuid) TO configurator_app;

-- A background reader uses the explicitly configured technical delegation; it
-- never borrows or extends a browser session. Recheck revocation and membership
-- both when claiming work and when storing its result.
CREATE FUNCTION lzc_auth.application_governance_monitor_context(p_instance uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('instanceId',i.id,'tenantId',i.tenant_id,'operatorId',d.delegated_by,
  'revision',g.revision,'policy',g.policy,'projectId',g.project_id,'startedAt',g.started_at,'deadline',g.deadline,
  'stateLineage',g.state_lineage,'stateSerial',g.state_serial::text,
  'organizationId',contract.organization_id,'credentialProfileId',d.credential_profile_id,'credentialVersion',d.credential_version,
  'credentialKeyId',d.credential_key_id,'serviceAccount',profile.service_account,
  'backendId',backend.id,'backendDescriptor',jsonb_set(backend.descriptor,ARRAY['key'],to_jsonb('applications/'||i.tenant_id::text||'/'||i.id::text||'/terraform.tfstate')),
  'backendCiphertext',encode(backend.credentials_ciphertext,'hex'))
 FROM lzc.application_governance g JOIN lzc.application_instances i ON i.id=g.instance_id AND i.tenant_id=g.tenant_id
 JOIN lzc.application_template_versions v ON v.id=i.version_id AND v.tenant_id=i.tenant_id
 JOIN lzc.application_execution_delegations d ON d.platform_revision=lzc_auth.effective_application_platform_revision(i.id) AND d.tenant_id=i.tenant_id AND d.revoked_at IS NULL
 JOIN lzc.application_platform_contracts contract ON contract.revision=d.platform_revision AND contract.tenant_id=i.tenant_id
 JOIN lzc.tenants tenant ON tenant.id=i.tenant_id AND tenant.archived_at IS NULL AND tenant.organization_verified AND tenant.organization_id=contract.organization_id
 JOIN lzc.memberships member ON member.tenant_id=i.tenant_id AND member.user_id=d.delegated_by AND 'platform-engineer'=ANY(member.product_roles)
 JOIN lzc.credential_profiles profile ON profile.id=d.credential_profile_id AND profile.tenant_id=i.tenant_id AND profile.owner_user_id=d.delegated_by AND profile.state='stored' AND profile.key_id=d.credential_key_id
 JOIN lzc.state_backends backend ON backend.id=d.backend_id AND backend.tenant_id=i.tenant_id AND backend.identity_sha256=d.backend_identity AND md5(encode(backend.credentials_ciphertext,'hex'))=d.backend_credentials_hash
 WHERE i.id=p_instance
 AND (NOT EXISTS(SELECT 1 FROM lzc.application_order_deletions deleted WHERE deleted.instance_id=i.id) OR EXISTS(SELECT 1 FROM lzc.application_order_deletions deleted WHERE deleted.instance_id=i.id AND deleted.deleted_at>clock_timestamp()-interval '45 days'))
 AND EXISTS(SELECT 1 FROM lzc.application_jobs job JOIN lzc.application_job_backends binding ON binding.job_id=job.id AND binding.backend_id=backend.id
   WHERE job.instance_id=i.id AND job.operation='apply' AND coalesce(job.inputs->>'purpose','standard')<>'destroy');
$$;
REVOKE ALL ON FUNCTION lzc_auth.application_governance_monitor_context(uuid) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc_auth.application_governance_monitor_claim(p_lease text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE candidate lzc.application_governance; context jsonb;
BEGIN
 IF p_lease IS NULL OR p_lease!~'^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'invalid_governance_lease' USING ERRCODE='42501'; END IF;
 FOR candidate IN SELECT * FROM lzc.application_governance WHERE poll_after<=clock_timestamp()
  AND (monitor_lease_until IS NULL OR monitor_lease_until<clock_timestamp()) ORDER BY poll_after,instance_id FOR UPDATE SKIP LOCKED LIMIT 20 LOOP
  context:=lzc_auth.application_governance_monitor_context(candidate.instance_id);
  IF context IS NULL THEN
   UPDATE lzc.application_governance SET poll_after=clock_timestamp()+interval '15 minutes',monitor_status='delegation-unavailable' WHERE instance_id=candidate.instance_id;
   CONTINUE;
  END IF;
  UPDATE lzc.application_governance SET monitor_lease_hash=encode(sha256(convert_to(p_lease,'UTF8')),'hex'),monitor_lease_until=clock_timestamp()+interval '5 minutes'
   WHERE instance_id=candidate.instance_id;
  RETURN context;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_governance_monitor_claim(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_governance_monitor_claim(text) TO configurator_app;

CREATE FUNCTION lzc_auth.application_governance_monitor_result(p_instance uuid,p_lease text,p_revision integer,p_project uuid,p_started timestamptz,p_lineage text,p_serial bigint,p_observations jsonb,p_status text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE governed lzc.application_governance; item jsonb; billing_start timestamptz; expected_from timestamptz; expected_to timestamptz; budget_period text;
BEGIN
 SELECT * INTO governed FROM lzc.application_governance WHERE instance_id=p_instance FOR UPDATE;
 IF NOT FOUND OR p_lease IS NULL OR p_lease!~'^[A-Za-z0-9_-]{43}$' OR governed.monitor_lease_until IS NULL
  OR governed.monitor_lease_until<clock_timestamp() OR governed.monitor_lease_hash IS DISTINCT FROM encode(sha256(convert_to(p_lease,'UTF8')),'hex')
  OR governed.revision<>p_revision OR lzc_auth.application_governance_monitor_context(p_instance) IS NULL THEN
  RAISE EXCEPTION 'application_governance_changed' USING ERRCODE='40001'; END IF;
 IF p_status IS NULL OR p_status NOT IN ('observed','state-pending','state-unavailable','cost-unavailable','project-changed','credential-unavailable') THEN
  RAISE EXCEPTION 'invalid_governance_observation' USING ERRCODE='22023'; END IF;
 IF p_project IS NOT NULL THEN
  IF p_started IS NULL OR p_started>clock_timestamp() OR NOT isfinite(p_started) OR p_lineage IS NULL
   OR p_lineage!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' OR p_serial IS NULL OR p_serial<0
   OR (governed.project_id IS NOT NULL AND (governed.project_id<>p_project OR governed.started_at<>p_started OR governed.state_lineage<>p_lineage OR governed.state_serial>p_serial)) THEN
   RAISE EXCEPTION 'application_governance_project_changed' USING ERRCODE='40001'; END IF;
  UPDATE lzc.application_governance SET project_id=p_project,started_at=p_started,state_lineage=p_lineage,state_serial=p_serial,
   deadline=CASE WHEN deadline IS NOT NULL THEN deadline WHEN policy?'lifetime' THEN p_started+(policy#>>'{lifetime,durationHours}')::integer*interval '1 hour' ELSE NULL END WHERE instance_id=p_instance;
  billing_start:=date_trunc('day',p_started AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  expected_to:=date_trunc('day',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  IF (clock_timestamp() AT TIME ZONE 'UTC')::time<time '07:30:00' THEN expected_to:=expected_to-interval '1 day'; END IF;
  IF jsonb_typeof(p_observations) IS DISTINCT FROM 'array' OR jsonb_array_length(p_observations)>3 THEN
   RAISE EXCEPTION 'invalid_governance_observation' USING ERRCODE='22023'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_observations) LOOP
   budget_period:=item->>'period';
   IF budget_period NOT IN ('monthly','yearly','total') OR budget_period IS NULL OR NOT governed.policy->'budgets'?budget_period THEN
    RAISE EXCEPTION 'invalid_governance_observation' USING ERRCODE='22023'; END IF;
   expected_from:=greatest(billing_start,CASE budget_period WHEN 'monthly' THEN date_trunc('month',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    WHEN 'yearly' THEN date_trunc('year',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' ELSE billing_start END);
   IF (item->>'from')::timestamptz IS DISTINCT FROM expected_from OR (item->>'to')::timestamptz IS DISTINCT FROM greatest(expected_from,expected_to)
    OR (item->>'observedAt')::timestamptz>clock_timestamp() OR (item->>'observedAt')::timestamptz<clock_timestamp()-interval '5 minutes'
    OR coalesce(item->>'coverage','') NOT IN ('complete','pending','unavailable')
    OR (item->>'coverage'='complete' AND coalesce(item->>'chargeCents','')!~'^-?(0|[1-9][0-9]{0,17})(\.[0-9]{1,12})?$') THEN
    RAISE EXCEPTION 'invalid_governance_observation' USING ERRCODE='22023'; END IF;
   INSERT INTO lzc.application_cost_observations(instance_id,period,from_at,to_at,charge_cents,coverage,observed_at)
    VALUES(p_instance,budget_period,expected_from,greatest(expected_from,expected_to),CASE WHEN item->>'coverage'='complete' THEN (item->>'chargeCents')::numeric ELSE NULL END,item->>'coverage',(item->>'observedAt')::timestamptz)
    ON CONFLICT(instance_id,period) DO UPDATE SET from_at=EXCLUDED.from_at,to_at=EXCLUDED.to_at,charge_cents=EXCLUDED.charge_cents,coverage=EXCLUDED.coverage,observed_at=EXCLUDED.observed_at;
  END LOOP;
 END IF;
 UPDATE lzc.application_governance SET monitor_lease_hash=NULL,monitor_lease_until=NULL,monitor_status=p_status,
  poll_after=clock_timestamp()+CASE WHEN p_status='observed' THEN interval '1 hour' ELSE interval '5 minutes' END WHERE instance_id=p_instance;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_governance_monitor_result(uuid,text,integer,uuid,timestamptz,text,bigint,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_governance_monitor_result(uuid,text,integer,uuid,timestamptz,text,bigint,jsonb,text) TO configurator_app;

-- Native artifact classification is computed by the API from the verified saved
-- Plan. The browser cannot supply this receipt or convert a count-only preview
-- into authority to update a provider-managed service.
CREATE TABLE lzc.application_governance_reduction_receipts (
 plan_id uuid PRIMARY KEY REFERENCES lzc.application_jobs(id),
 artifact_sha256 text NOT NULL CHECK(artifact_sha256~'^[a-f0-9]{64}$'),
 checked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON lzc.application_governance_reduction_receipts FROM PUBLIC,configurator_app;
CREATE TRIGGER immutable_application_governance_reduction BEFORE UPDATE OR DELETE ON lzc.application_governance_reduction_receipts
 FOR EACH ROW EXECUTE FUNCTION lzc.immutable_application_version();
CREATE FUNCTION lzc_auth.application_governance_record_reduction(p_session uuid,p_plan uuid,p_sha text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE planned lzc.application_jobs;
BEGIN
 SELECT * INTO planned FROM lzc.application_jobs WHERE id=p_plan AND tenant_id=lzc.current_tenant_id() AND owner_user_id=lzc.current_user_id() AND operation='plan';
 IF NOT FOUND THEN RAISE EXCEPTION 'application_access_denied' USING ERRCODE='42501'; END IF;
 PERFORM lzc_auth.application_governance_authorize(p_session,planned.instance_id);
 IF NOT EXISTS(SELECT 1 FROM lzc.application_governance WHERE instance_id=planned.instance_id) THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM lzc.application_runner_records artifact JOIN lzc.application_dispatches dispatch ON dispatch.job_id=artifact.job_id
  WHERE artifact.job_id=p_plan AND artifact.kind='artifact' AND artifact.sha256=p_sha AND dispatch.status='succeeded'
   AND dispatch.summary=artifact.summary AND artifact.summary->>'completeness'='complete'
   AND artifact.summary#>>'{resources,create}'='0' AND artifact.summary#>>'{resources,replace}'='0') THEN
  RAISE EXCEPTION 'application_plan_artifact_invalid' USING ERRCODE='42501'; END IF;
 INSERT INTO lzc.application_governance_reduction_receipts(plan_id,artifact_sha256) VALUES(p_plan,p_sha) ON CONFLICT(plan_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_governance_record_reduction(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.application_governance_record_reduction(uuid,uuid,text) TO configurator_app;

CREATE FUNCTION lzc_auth.assert_application_governance(p_job uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job lzc.application_jobs; governed lzc.application_governance; observation lzc.application_cost_observations;
 first_apply lzc.application_jobs; budget_period text; rule jsonb; blocked boolean:=false; expected_from timestamptz; expected_to timestamptz; summary jsonb;
BEGIN
 SELECT * INTO job FROM lzc.application_jobs WHERE id=p_job;
 IF NOT FOUND OR job.operation<>'apply' THEN RETURN; END IF;
 -- Use the same instance lock as admission, policy decisions and execution.
 PERFORM 1 FROM lzc.application_instances WHERE id=job.instance_id FOR UPDATE;
 SELECT * INTO governed FROM lzc.application_governance WHERE instance_id=job.instance_id FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF governed.retirement_started_at IS NOT NULL THEN RAISE EXCEPTION 'application_lifetime_retirement_started' USING ERRCODE='42501'; END IF;
 -- A fresh, verified destroy remains available while no State handoff occurred.
 IF job.inputs->>'purpose'='destroy' THEN RETURN; END IF;
 IF governed.policy#>>'{lifetime,action}'='retire-project' AND governed.deadline<=clock_timestamp() THEN blocked:=true; END IF;
 SELECT * INTO first_apply FROM lzc.application_jobs WHERE instance_id=job.instance_id AND operation='apply'
  AND coalesce(inputs->>'purpose','standard')<>'destroy' ORDER BY created_at,id LIMIT 1;
 expected_to:=date_trunc('day',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 IF (clock_timestamp() AT TIME ZONE 'UTC')::time<time '07:30:00' THEN expected_to:=expected_to-interval '1 day'; END IF;
 FOREACH budget_period IN ARRAY ARRAY['monthly','yearly','total'] LOOP
  rule:=governed.policy->'budgets'->budget_period;
  IF rule IS NULL OR rule->>'action'<>'restrict-growth' THEN CONTINUE; END IF;
  -- Before the first reportable day, only the approved initial variables may
  -- be reconciled. A new request cannot smuggle an expanded initial scope in.
  IF governed.started_at IS NULL OR date_trunc('day',governed.started_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'>=expected_to THEN
   IF first_apply.id IS NULL OR job.inputs->'variables' IS DISTINCT FROM first_apply.inputs->'variables' OR job.inputs->>'acceleratorRevision' IS DISTINCT FROM first_apply.inputs->>'acceleratorRevision' THEN blocked:=true; END IF;
   CONTINUE;
  END IF;
  expected_from:=greatest(date_trunc('day',governed.started_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',
   CASE budget_period WHEN 'monthly' THEN date_trunc('month',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    WHEN 'yearly' THEN date_trunc('year',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    ELSE date_trunc('day',governed.started_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' END);
  -- No report for a newly opened calendar budget_period is expected yet. Other active
  -- annual/total limits continue to apply independently.
  IF expected_from>=expected_to THEN CONTINUE; END IF;
  SELECT * INTO observation FROM lzc.application_cost_observations WHERE instance_id=job.instance_id AND application_cost_observations.period=budget_period;
  IF observation.instance_id IS NULL OR observation.coverage<>'complete' OR observation.from_at<>expected_from OR observation.to_at<>expected_to
   OR observation.observed_at<clock_timestamp()-interval '24 hours' OR observation.observed_at>clock_timestamp()
   OR coalesce(governed.monitor_status,'') NOT IN ('observed','cost-unavailable') OR observation.charge_cents>=(rule->>'limitCents')::numeric THEN blocked:=true; END IF;
 END LOOP;
 IF NOT blocked THEN RETURN; END IF;
 SELECT record.summary INTO summary FROM lzc.application_runner_records record JOIN lzc.application_dispatches dispatched ON dispatched.job_id=record.job_id
  WHERE record.job_id=job.plan_id AND record.kind='artifact' AND record.sha256=job.artifact_sha256
   AND dispatched.status='succeeded' AND dispatched.summary=record.summary;
 -- Only a complete saved plan with deletion/read/no-op actions can pass without
 -- further sizing evidence. Unknown updates and replacements fail closed.
 IF summary->>'completeness'='complete' AND summary#>>'{resources,create}'='0'
  AND summary#>>'{resources,replace}'='0' AND (summary#>>'{resources,update}'='0' OR EXISTS(
   SELECT 1 FROM lzc.application_governance_reduction_receipts receipt WHERE receipt.plan_id=job.plan_id AND receipt.artifact_sha256=job.artifact_sha256)) THEN RETURN; END IF;
 RAISE EXCEPTION 'application_budget_growth_restricted' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION lzc_auth.assert_application_governance(uuid) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc.guard_application_governance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM lzc_auth.assert_application_governance(NEW.id);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.guard_application_governance() FROM PUBLIC,configurator_app;
CREATE TRIGGER application_governance_admission AFTER INSERT ON lzc.application_jobs
 FOR EACH ROW EXECUTE FUNCTION lzc.guard_application_governance();
DO $$ DECLARE definition text; anchor text:='PERFORM 1 FROM lzc.application_instances WHERE id=job.instance_id FOR UPDATE;'; BEGIN
 definition:=pg_get_functiondef('lzc_auth.assert_application_execution_binding(uuid)'::regprocedure);
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'application_governance_execution_anchor_missing'; END IF;
 EXECUTE replace(definition,anchor,anchor||' PERFORM lzc_auth.assert_application_governance(p_job);');
END $$;
