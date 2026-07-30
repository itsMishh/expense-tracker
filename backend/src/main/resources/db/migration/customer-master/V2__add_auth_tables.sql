-- V2: auth infrastructure for persistent cookie login and DB-sourced signing keys
-- (ARCHITECTURAL_DESIGN.md Section 4.3, Decision #36/#37 follow-up).
--
-- signing_secrets holds the password pepper and JWT signing key material.
-- This migration only creates the (empty) table. Do NOT insert real secret
-- values here or in any other versioned migration file -- that would commit
-- key material to git history permanently. Secrets are seeded once per
-- environment via a separate, non-versioned ops script/manual INSERT using a
-- CSPRNG-generated value.

CREATE TABLE signing_secrets (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    secret_type  VARCHAR(50) NOT NULL,   -- 'PASSWORD_PEPPER' | 'JWT_SIGNING_KEY'
    key_version  INT NOT NULL,
    secret_value TEXT NOT NULL,
    active       BOOLEAN NOT NULL DEFAULT true,
    created_at   TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX idx_signing_secrets_active ON signing_secrets(secret_type, key_version);

CREATE TABLE sessions (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ip_address VARCHAR(64),
    user_agent VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE refresh_tokens (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,
    rotated_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_refresh_tokens_session_id ON refresh_tokens(session_id);
