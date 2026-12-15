-- Isolated qualification state. A runner cannot request another tenant's row.
CREATE TABLE lzc.private_cycles (
  tenant_id uuid NOT NULL REFERENCES lzc.tenants(id) ON DELETE CASCADE,
  target uuid NOT NULL,
  payload bytea NOT NULL,
  PRIMARY KEY (tenant_id, target)
);
ALTER TABLE lzc.private_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE lzc.private_cycles FORCE ROW LEVEL SECURITY;
CREATE POLICY private_cycle_workspace ON lzc.private_cycles
  USING (tenant_id = lzc.current_tenant_id())
  WITH CHECK (tenant_id = lzc.current_tenant_id());
GRANT SELECT, INSERT, UPDATE ON lzc.private_cycles TO configurator_app;

CREATE FUNCTION lzc_auth.private_cycle_allowed(p_session uuid, p_user uuid, p_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS (
   SELECT 1 FROM lzc_auth.sessions s
   JOIN lzc.memberships m ON m.tenant_id=coalesce(s.active_tenant_id,s.tenant_id) AND m.user_id=s.user_id
   JOIN lzc.tenants t ON t.id=m.tenant_id
   WHERE s.id=p_session AND s.user_id=p_user AND s.expires_at>now()
   AND m.tenant_id=lzc.current_tenant_id() AND t.kind='organisation'
   AND 'platform-engineer'=ANY(m.product_roles) AND t.organization_id=p_org AND t.organization_verified AND t.archived_at IS NULL
 )
$$;
REVOKE ALL ON FUNCTION lzc_auth.private_cycle_allowed(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lzc_auth.private_cycle_allowed(uuid,uuid,uuid) TO configurator_app;
