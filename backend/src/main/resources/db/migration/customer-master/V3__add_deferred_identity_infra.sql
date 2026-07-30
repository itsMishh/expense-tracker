-- V3: deferred identity infrastructure per documentation/DRAFT_SCHEMA.sql (DB 2 section) and
-- documentation/DB_DESIGN.md. sessions/refresh_tokens already landed in V2__add_auth_tables.sql
-- (current release scope); this migration is the rest, explicitly out of scope for the
-- basic-release plan and deferred: MFA, auth audit logging, and the cross-database
-- schema_version_manager table. Not yet consumed by application code.

-- mfa_secrets (ARCHITECTURAL_DESIGN.md Section 4.3)
CREATE TABLE mfa_secrets (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    secret_enc TEXT NOT NULL,     -- encrypted at rest via app-level KMS/vault key
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- auth_audit_log (Section 4.3: "all auth events logged")
CREATE TABLE auth_audit_log (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID REFERENCES users(id) ON DELETE SET NULL,
    event_type VARCHAR(50) NOT NULL,  -- login, mfa_challenge, password_reset, token_refresh
    ip_address VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- schema_version_manager (Section 5.2) — cross-database migration audit trail on top of
-- Flyway's own per-database flyway_schema_history. Lives here (smallest/most stable
-- schema, always present) per DB_DESIGN.md. Not yet written to by CI (Decision #38's
-- release pipeline is design-only so far) — table exists, nothing populates it yet.
CREATE TABLE schema_version_manager (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    database_name  VARCHAR(50) NOT NULL,        -- 'main' | 'customer_master'
    version_label  VARCHAR(20) NOT NULL,        -- e.g. 'V3'
    migration_file VARCHAR(255) NOT NULL,       -- e.g. 'V3__add_tenants.sql'
    checksum       VARCHAR(64) NOT NULL,        -- sha256 of migration file
    applied_by     VARCHAR(100) NOT NULL,       -- CI runner / operator identity
    applied_at     TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    status         VARCHAR(20) CHECK (status IN ('applied', 'rolled_back', 'failed')) NOT NULL DEFAULT 'applied',
    rollback_file  VARCHAR(255),
    notes          TEXT
);

CREATE UNIQUE INDEX idx_schema_version_unique ON schema_version_manager(database_name, version_label);
