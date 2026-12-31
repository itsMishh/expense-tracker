-- V6: accounts, for net worth. One table holds both what a tenant has (bank accounts,
-- investments, cash, any other asset) and what it owes (cards, loans, mortgages).
--
-- `kind` decides which side a row counts on. `type` is only a label the user picks or
-- types ("TFSA", "Auto loan"), so a new sort of account never needs a migration.
--
-- balance is what's in the account, or what's owed on the debt. Either can be negative:
-- an overdrawn chequing account, or a credit card that was overpaid.
CREATE TABLE accounts (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    -- Who added it. Not an FK: users live in customer_master (see V3).
    user_id    UUID NOT NULL,
    name       VARCHAR(120) NOT NULL,
    kind       VARCHAR(10) CHECK (kind IN ('asset', 'debt')) NOT NULL,
    type       VARCHAR(50) NOT NULL,
    balance    NUMERIC(14, 2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- When the balance was last confirmed, so an out-of-date one can be spotted.
    balance_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_accounts_tenant_id ON accounts(tenant_id, created_at);

-- Same isolation as transactions (V4), through the same role (V5).
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON accounts
    USING (tenant_id IN (
        SELECT tenant_id FROM tenant_members
        WHERE user_id = current_setting('app.current_user_id')::uuid
    ));
GRANT SELECT, INSERT, UPDATE, DELETE ON accounts TO pennyso_app;
