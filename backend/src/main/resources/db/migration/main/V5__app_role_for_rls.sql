-- V5: make the tenant_isolation policy from V4 actually apply to the app.
--
-- PostgreSQL skips row-level security for superusers and for a table's owner, and the
-- app logs in as both locally (POSTGRES_USER). So V4's policy existed but was never
-- checked. This adds a role with neither exemption; TransactionController switches to it
-- at the start of each transaction, and PostgreSQL switches back on commit or rollback.
--
-- NOLOGIN: nobody can connect as this role, so there's no password to manage.
-- Roles belong to the whole server, not one database, hence the existence check.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pennyso_app') THEN
        CREATE ROLE pennyso_app NOLOGIN;
    END IF;
END $$;

-- Lets the login role switch to it when that login isn't a superuser.
GRANT pennyso_app TO CURRENT_USER;

GRANT USAGE ON SCHEMA public TO pennyso_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON transactions TO pennyso_app;
-- Read-only: the policy and the tenant lookup both query it.
GRANT SELECT ON tenant_members TO pennyso_app;
