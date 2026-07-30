-- V3: tenant scaffolding for multi-tenancy (ARCHITECTURAL_DESIGN.md Section 4.2, 4.6 Phase 2).
-- tenant_id is added NULLABLE here, then immediately backfilled in-migration below
-- (one PERSONAL tenant + tenant_members row per distinct existing transactions.user_id)
-- so V4 can safely enforce NOT NULL + FK + RLS right after. Flyway applies both in the
-- same batch on next boot — there's no window for a separate app-side backfill step
-- in between, so it has to happen here rather than in a CommandLineRunner.

CREATE TABLE tenants (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       VARCHAR(255) NOT NULL,
    type       VARCHAR(20) CHECK (type IN ('PERSONAL', 'HOUSEHOLD', 'ORGANIZATION')) NOT NULL DEFAULT 'PERSONAL',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- user_id is not an FK: identity lives in the separate customer_master database,
-- cross-database foreign keys aren't possible in Postgres (same reasoning as
-- V2__drop_users.sql's removal of the transactions -> users FK).
CREATE TABLE tenant_members (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id   UUID NOT NULL,
    role      VARCHAR(20) CHECK (role IN ('OWNER', 'MEMBER', 'VIEWER')) NOT NULL DEFAULT 'OWNER',
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, user_id)
);

CREATE INDEX idx_tenant_members_user_id ON tenant_members(user_id);

ALTER TABLE transactions ADD COLUMN tenant_id UUID;

-- Backfill: one PERSONAL tenant + OWNER membership per distinct user_id already
-- present in transactions, so pre-existing rows get a real tenant_id before V4
-- makes the column NOT NULL. No-op on a fresh/empty database.
DO $$
DECLARE
    existing_user_id UUID;
    new_tenant_id UUID;
BEGIN
    FOR existing_user_id IN
        SELECT DISTINCT user_id FROM transactions WHERE user_id IS NOT NULL
    LOOP
        INSERT INTO tenants (name, type) VALUES ('Personal', 'PERSONAL')
        RETURNING id INTO new_tenant_id;

        INSERT INTO tenant_members (tenant_id, user_id, role)
        VALUES (new_tenant_id, existing_user_id, 'OWNER');

        UPDATE transactions SET tenant_id = new_tenant_id WHERE user_id = existing_user_id;
    END LOOP;
END $$;
