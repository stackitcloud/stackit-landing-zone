ALTER TABLE lzc_auth.notification_preferences DROP CONSTRAINT notification_preferences_email_topics_check;
ALTER TABLE lzc_auth.notification_preferences ADD CONSTRAINT notification_preferences_email_topics_check CHECK(email_topics <@ ARRAY['approvals','execution-success','execution-failure','recovery','access','reminders','retirement','budget','lifetime']::text[]);
ALTER TABLE lzc_auth.notification_preferences ALTER COLUMN email_topics SET DEFAULT ARRAY['approvals','execution-failure','recovery','access','reminders','budget','lifetime']::text[];
ALTER TABLE lzc_auth.notifications DROP CONSTRAINT notifications_topic_check;
ALTER TABLE lzc_auth.notifications ADD CONSTRAINT notifications_topic_check CHECK(topic IN ('invitations','approvals','execution-success','execution-failure','recovery','access','reminders','retirement','budget','lifetime'));
ALTER TABLE lzc_auth.notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE lzc_auth.notifications ADD CONSTRAINT notifications_kind_check CHECK(kind IN ('invitation','invitation-expiring','order-pending','order-approved','order-rejected','execution-succeeded','execution-failed','execution-cancelled','recovery-required','access-changed','action-overdue','upgrade-approved','retirement-announced','retirement-cancelled','retirement-completed','retirement-automation-failed','budget-warning','budget-reached','lifetime-reminder','lifetime-expired','lifetime-retired','limit-increase-requested','limit-increase-approved','limit-increase-rejected'));

CREATE FUNCTION lzc_auth.application_governance_notice(p_instance uuid,p_key text,p_topic text,p_kind text,p_requester_only boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ordered lzc.application_instances; recipient uuid;
BEGIN
 SELECT * INTO ordered FROM lzc.application_instances WHERE id=p_instance;
 IF NOT FOUND THEN RETURN; END IF;
 FOR recipient IN SELECT DISTINCT member.user_id FROM lzc.memberships member JOIN lzc.tenants tenant ON tenant.id=member.tenant_id AND tenant.archived_at IS NULL
  WHERE member.tenant_id=ordered.tenant_id AND (member.user_id=ordered.requested_by OR (NOT p_requester_only AND 'platform-engineer'=ANY(member.product_roles))) LOOP
  PERFORM lzc_auth.enqueue_notification(ordered.tenant_id,recipient,p_key,p_topic,p_kind,'application',p_instance);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_governance_notice(uuid,text,text,text,boolean) FROM PUBLIC,configurator_app;

CREATE FUNCTION lzc.application_governance_event_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE topic text; ordered lzc.application_instances; recipient uuid;
BEGIN
 SELECT * INTO ordered FROM lzc.application_instances WHERE id=NEW.instance_id;
 topic:=CASE WHEN NEW.change?'deadline' AND coalesce(NEW.change->'budgetLimits','{}'::jsonb)='{}'::jsonb THEN 'lifetime' ELSE 'budget' END;
 IF TG_OP='INSERT' THEN
  FOR recipient IN SELECT user_id FROM lzc.memberships WHERE tenant_id=ordered.tenant_id AND 'platform-engineer'=ANY(product_roles) AND user_id<>NEW.requested_by LOOP
   PERFORM lzc_auth.enqueue_notification(ordered.tenant_id,recipient,NEW.id::text||':requested',topic,'limit-increase-requested','application',NEW.instance_id);
  END LOOP;
 ELSIF NEW.status IN ('approved','rejected') AND OLD.status='pending' THEN
  PERFORM lzc_auth.enqueue_notification(ordered.tenant_id,NEW.requested_by,NEW.id::text||':'||NEW.status,topic,'limit-increase-'||NEW.status,'application',NEW.instance_id);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.application_governance_event_notice() FROM PUBLIC,configurator_app;
CREATE TRIGGER notify_application_governance_request AFTER INSERT OR UPDATE OF status ON lzc.application_governance_requests
 FOR EACH ROW EXECUTE FUNCTION lzc.application_governance_event_notice();

CREATE FUNCTION lzc.application_budget_observation_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE governed lzc.application_governance; rule jsonb; threshold text;
BEGIN
 IF NEW.coverage<>'complete' THEN RETURN NEW; END IF;
 SELECT * INTO governed FROM lzc.application_governance WHERE instance_id=NEW.instance_id;
 rule:=governed.policy->'budgets'->NEW.period;
 IF NEW.charge_cents>=(rule->>'limitCents')::numeric THEN threshold:='reached';
 ELSIF NEW.charge_cents>=(rule->>'limitCents')::numeric*0.8 THEN threshold:='warning';
 ELSE RETURN NEW; END IF;
 PERFORM lzc_auth.application_governance_notice(NEW.instance_id,NEW.instance_id::text||':'||NEW.period||':'||extract(epoch FROM NEW.from_at)::bigint::text||':'||(rule->>'limitCents')||':'||threshold,'budget','budget-'||threshold);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.application_budget_observation_notice() FROM PUBLIC,configurator_app;
CREATE TRIGGER notify_application_budget AFTER INSERT OR UPDATE ON lzc.application_cost_observations
 FOR EACH ROW EXECUTE FUNCTION lzc.application_budget_observation_notice();

CREATE INDEX application_lifetime_due ON lzc.application_governance(deadline) WHERE deadline IS NOT NULL;
CREATE FUNCTION lzc_auth.application_lifetime_notices() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE governed lzc.application_governance; horizon integer; notice_key text;
BEGIN
 FOR governed IN SELECT g.* FROM lzc.application_governance g JOIN lzc.application_instances ordered ON ordered.id=g.instance_id
  WHERE g.deadline IS NOT NULL AND g.deadline<clock_timestamp()+interval '24 hours'
   AND NOT EXISTS(SELECT 1 FROM lzc.application_order_deletions deleted WHERE deleted.instance_id=g.instance_id)
   AND NOT EXISTS(SELECT 1 FROM lzc_auth.notifications sent WHERE sent.tenant_id=ordered.tenant_id
    AND sent.event_key=g.instance_id::text||':lifetime:'||extract(epoch FROM g.deadline)::bigint::text||':expired')
  ORDER BY g.deadline,g.instance_id LIMIT 1000 LOOP
  notice_key:=governed.instance_id::text||':lifetime:'||extract(epoch FROM governed.deadline)::bigint::text;
  IF governed.deadline<=clock_timestamp() THEN
   PERFORM lzc_auth.application_governance_notice(governed.instance_id,notice_key||':expired','lifetime','lifetime-expired');
  ELSE
   FOREACH horizon IN ARRAY ARRAY[86400,3600,900] LOOP
    IF extract(epoch FROM governed.deadline-clock_timestamp())<=horizon
     AND extract(epoch FROM governed.deadline-governed.started_at)>horizon THEN
     PERFORM lzc_auth.application_governance_notice(governed.instance_id,notice_key||':reminder:'||horizon::text,'lifetime','lifetime-reminder');
    END IF;
   END LOOP;
  END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION lzc_auth.application_lifetime_notices() FROM PUBLIC,configurator_app;
DO $$ DECLARE definition text; anchor text:='PERFORM lzc_auth.notification_reminders();'; BEGIN
 definition:=pg_get_functiondef('lzc_auth.notification_maintenance()'::regprocedure);
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'application_lifetime_notice_anchor_missing'; END IF;
 EXECUTE replace(definition,anchor,anchor||' PERFORM lzc_auth.application_lifetime_notices();');
END $$;

-- New accounts without a preferences row inherit the same defaults as the UI.
DO $$ DECLARE definition text; anchor text:='ARRAY[''approvals'',''execution-failure'',''recovery'',''access'',''reminders'']::text[]'; BEGIN
 definition:=pg_get_functiondef('lzc_auth.notification_delivery_allowed(lzc_auth.notifications)'::regprocedure);
 IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'governance_mail_defaults_anchor_missing'; END IF;
 EXECUTE replace(definition,anchor,'ARRAY[''approvals'',''execution-failure'',''recovery'',''access'',''reminders'',''budget'',''lifetime'']::text[]');
END $$;
CREATE FUNCTION lzc.application_governance_direct_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.kind='increased' THEN
  PERFORM lzc_auth.application_governance_notice(NEW.instance_id,NEW.instance_id::text||':increase:'||NEW.revision::text,
   CASE WHEN NEW.detail?'deadline' AND coalesce(NEW.detail->'budgetLimits','{}'::jsonb)='{}'::jsonb THEN 'lifetime' ELSE 'budget' END,
   'limit-increase-approved',true);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lzc.application_governance_direct_notice() FROM PUBLIC,configurator_app;
CREATE TRIGGER notify_application_governance_direct AFTER INSERT ON lzc.application_governance_events FOR EACH ROW EXECUTE FUNCTION lzc.application_governance_direct_notice();
