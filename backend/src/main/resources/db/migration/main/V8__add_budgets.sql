-- V8: budget envelopes, until now kept only in each browser's localStorage.
CREATE TABLE budgets (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    -- Who added it. Not an FK: users live in customer_master (see V3).
    user_id      UUID NOT NULL,
    -- Matched against transactions.category, so it has the same size.
    category     VARCHAR(50) NOT NULL,
    -- "limit" is a reserved word.
    limit_amount NUMERIC(12, 2) NOT NULL CHECK (limit_amount > 0 AND limit_amount <= 1000000),
    period       VARCHAR(10) NOT NULL CHECK (period IN ('monthly', 'weekly')),
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- One envelope per category, whatever its period. BudgetController looks for this name.
    CONSTRAINT budgets_one_per_category UNIQUE (tenant_id, category)
);

-- Same isolation as accounts (V6).
ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON budgets
    USING (tenant_id IN (
        SELECT tenant_id FROM tenant_members
        WHERE user_id = current_setting('app.current_user_id')::uuid
    ));
GRANT SELECT, INSERT, UPDATE, DELETE ON budgets TO pennyso_app;
