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

-- tenant_id target. Arch doc references tenant_id everywhere but never
-- defines a tenants table — added here so tenant_id has something to
-- reference. Confirm with team before shipping.
CREATE TABLE tenants (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- transactions: add tenant_id + RLS (Section 4.2, 4.6 Phase 2)
ALTER TABLE transactions ADD COLUMN tenant_id UUID NOT NULL REFERENCES tenants(id);

ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON transactions
    USING (tenant_id = current_setting('app.current_tenant')::uuid);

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
    USING (tenant_id = current_setting('app.current_tenant')::uuid);

CREATE INDEX idx_budgets_tenant_id ON budgets(tenant_id, id);

-- earnings: arch doc §4.2 names `earnings` as an upcoming tenant table
-- alongside transactions/budgets. Note: docs.md's Data Model treats
-- income as transactions.type = 'income' in one table — this may be
-- redundant with transactions. Confirm intent before building.
CREATE TABLE earnings (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID NOT NULL REFERENCES tenants(id),
    description VARCHAR(255) NOT NULL,
    amount      NUMERIC(12, 2) NOT NULL,
    category    VARCHAR(50),
    date        DATE NOT NULL,
    created_at  TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE earnings ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON earnings
    USING (tenant_id = current_setting('app.current_tenant')::uuid);

CREATE INDEX idx_earnings_tenant_id ON earnings(tenant_id, id);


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

-- tenant_membership: user_id -> tenant_id map (Section 4.3)
-- tenant_id here references the `tenants` table in the main DB, but
-- cross-database FKs aren't possible in Postgres (see V2__drop_users.sql
-- rationale) — stored as a plain UUID, no FK constraint.
CREATE TABLE tenant_membership (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tenant_id  UUID NOT NULL,
    role       VARCHAR(50) NOT NULL DEFAULT 'member',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX idx_tenant_membership_unique ON tenant_membership(user_id, tenant_id);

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
-- OPEN QUESTIONS (need confirmation, not decided here):
-- 1. `earnings` vs transactions.type='income' — pick one, avoid duplication.
-- 2. `tenants` table — arch doc assumes tenant_id everywhere but never
--    defines the table it points to. Added as a draft stub above.
-- 3. Household/org tenant model not detailed — is a tenant always 1 user,
--    or can multiple users share a tenant (tenant_membership implies yes)?
-- ============================================================
