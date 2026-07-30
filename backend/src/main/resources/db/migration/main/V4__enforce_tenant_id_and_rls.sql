-- V4: enforce tenant_id + enable Row Level Security on transactions.
-- Safe to run immediately after V3: the backfill (one PERSONAL tenant per
-- pre-existing transactions.user_id) now happens inside V3 itself, so every row
-- already has a tenant_id by the time this runs, fresh database or not.

ALTER TABLE transactions ALTER COLUMN tenant_id SET NOT NULL;
ALTER TABLE transactions ADD CONSTRAINT fk_transactions_tenant
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON transactions
    USING (tenant_id IN (
        SELECT tenant_id FROM tenant_members
        WHERE user_id = current_setting('app.current_user_id')::uuid
    ));

CREATE INDEX idx_transactions_tenant_id ON transactions(tenant_id, id);
