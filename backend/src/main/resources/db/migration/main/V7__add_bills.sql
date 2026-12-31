-- V7: fixed monthly bills, and the months each one was ticked as paid.
CREATE TABLE bills (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    -- Who added it. Not an FK: users live in customer_master (see V3).
    user_id      UUID NOT NULL,
    name         VARCHAR(120) NOT NULL,
    amount       NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    -- Roughly when it's due. In a month with fewer days, it means the last day.
    day_of_month INTEGER NOT NULL CHECK (day_of_month BETWEEN 1 AND 31),
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_bills_tenant_id ON bills(tenant_id, created_at);

-- A row means the user ticked the bill for that month; no row means they haven't.
-- It isn't a transaction: the payment itself may arrive through a statement import.
CREATE TABLE bill_payments (
    bill_id UUID NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
    month   VARCHAR(7) NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    PRIMARY KEY (bill_id, month)
);

-- Same isolation as accounts (V6).
ALTER TABLE bills ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON bills
    USING (tenant_id IN (
        SELECT tenant_id FROM tenant_members
        WHERE user_id = current_setting('app.current_user_id')::uuid
    ));
GRANT SELECT, INSERT, UPDATE, DELETE ON bills TO pennyso_app;

-- The policy on bills filters this subquery, so a payment is visible only with its bill.
ALTER TABLE bill_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON bill_payments
    USING (bill_id IN (SELECT id FROM bills));
GRANT SELECT, INSERT, UPDATE, DELETE ON bill_payments TO pennyso_app;
