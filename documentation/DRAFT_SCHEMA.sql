-- ============================================================
-- MISHAMATH — DRAFT DATABASE SCHEMA
-- Derived from documentation/ARCHITECTURAL_DESIGN.md (Sections 3, 4, 5)
-- and documentation/docs.md (Data Model).
-- DRAFT ONLY. Not wired as real Flyway migrations. Verify before use.
-- ============================================================

-- ============================================================
-- DB 1: main  (tenant-scoped operational data)
-- Existing: V1__init.sql (users, transactions), V2__drop_users.sql
-- Draft below = what V3+ needs per architecture doc phase 2.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- DECIDED (see DB_DESIGN.md, Decision 2): real tenants table, anchored in
-- main DB. Owns financial data; identity stays in customer-master DB.
-- Every signup provisions a default PERSONAL tenant. HOUSEHOLD/ORGANIZATION
-- tenants are the zero-migration path to Roadmap Phase 4 (collaborative
-- household budgeting) — just insert a tenant + add tenant_members rows,
-- no schema change needed when that ships.
CREATE TABLE tenants (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       VARCHAR(255) NOT NULL,
    type       VARCHAR(20) CHECK (type IN ('PERSONAL', 'HOUSEHOLD', 'ORGANIZATION')) NOT NULL DEFAULT 'PERSONAL',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- tenant_members: maps users (identity lives in customer-master DB) to
-- tenants. user_id is NOT a FK — cross-database FKs aren't possible in
-- Postgres (same reasoning as V2__drop_users.sql). Resolves Decision 3:
-- tenants are shared-capable via this junction, not strictly 1:1 with user.
CREATE TABLE tenant_members (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id   UUID NOT NULL,
    role      VARCHAR(20) CHECK (role IN ('OWNER', 'MEMBER', 'VIEWER')) NOT NULL DEFAULT 'OWNER',
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, user_id)
);

CREATE INDEX idx_tenant_members_user_id ON tenant_members(user_id);

-- transactions: add tenant_id (FK-backed) + RLS (Section 4.2, 4.6 Phase 2)
ALTER TABLE transactions ADD COLUMN tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON transactions
    USING (tenant_id IN (
        SELECT tenant_id FROM tenant_members
        WHERE user_id = current_setting('app.current_user_id')::uuid
    ));

CREATE INDEX idx_transactions_tenant_id ON transactions(tenant_id, id);

-- budgets (envelope limits — docs.md Budget model + arch doc tenant table list)
CREATE TABLE budgets (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID NOT NULL REFERENCES tenants(id),
    category   VARCHAR(50) NOT NULL,
    "limit"    NUMERIC(12, 2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON budgets
    USING (tenant_id IN (
        SELECT tenant_id FROM tenant_members
        WHERE user_id = current_setting('app.current_user_id')::uuid
    ));

CREATE INDEX idx_budgets_tenant_id ON budgets(tenant_id, id);

-- earnings: DECIDED against a separate table (see DB_DESIGN.md, Decision 1).
-- Income lives in transactions.type = 'income'. income_details extension
-- table deferred until a real requirement (paystub metadata etc.) shows up.


-- ============================================================
-- DB 2: customer-master  (mishamath_customer_master)
-- Existing: V1__init.sql (users)
-- Draft below = Section 4.3 + 5.2 additions.
-- ============================================================

-- mfa_secrets (Section 4.3)
CREATE TABLE mfa_secrets (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    secret_enc     TEXT NOT NULL,     -- encrypted at rest via app-level KMS/vault key
    created_at     TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- NOTE: tenant<->user membership (Section 4.3's "tenant_membership") now
-- lives as `tenant_members` in the main DB (see above), since tenants are
-- a financial-domain concept owned by main, not identity. No table here.

-- sessions / refresh_tokens (Section 4.3)
CREATE TABLE sessions (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ip_address VARCHAR(64),
    user_agent VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE refresh_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id  UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    token_hash  VARCHAR(255) NOT NULL,
    rotated_at  TIMESTAMP WITH TIME ZONE,
    expires_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at  TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_refresh_tokens_session_id ON refresh_tokens(session_id);

-- audit log (Section 4.3: "all auth events logged")
CREATE TABLE auth_audit_log (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID REFERENCES users(id) ON DELETE SET NULL,
    event_type VARCHAR(50) NOT NULL,  -- login, mfa_challenge, password_reset, token_refresh
    ip_address VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- schema_version_manager (Section 5.2) — lives here per doc recommendation
CREATE TABLE schema_version_manager (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    database_name   VARCHAR(50) NOT NULL,        -- 'main' | 'customer_master'
    version_label   VARCHAR(20) NOT NULL,        -- e.g. 'V3'
    migration_file  VARCHAR(255) NOT NULL,       -- e.g. 'V3__add_tenant_id.sql'
    checksum        VARCHAR(64) NOT NULL,        -- sha256 of migration file
    applied_by      VARCHAR(100) NOT NULL,       -- CI runner / operator identity
    applied_at      TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    status          VARCHAR(20) CHECK (status IN ('applied', 'rolled_back', 'failed')) NOT NULL DEFAULT 'applied',
    rollback_file   VARCHAR(255),
    notes           TEXT
);

CREATE UNIQUE INDEX idx_schema_version_unique ON schema_version_manager(database_name, version_label);

-- ============================================================
-- All three open questions from DB_DESIGN.md are now resolved:
-- 1. Single transactions table (income/expense), no earnings table.
-- 2. Real `tenants` table, main DB.
-- 3. Shared tenants via `tenant_members`, supports Roadmap Phase 4
--    (collaborative household budgeting) with zero future migration.
-- ============================================================
