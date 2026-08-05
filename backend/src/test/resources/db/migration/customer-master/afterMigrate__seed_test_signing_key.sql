-- Flyway afterMigrate callback, TEST CLASSPATH ONLY (src/test/resources) — it is not
-- packaged into the jar and never runs against a real environment.
--
-- JwtService refuses to construct without an active JWT_SIGNING_KEY row, and that row is
-- seeded by hand per environment precisely so key material never lands in git. Tests still
-- need *a* key to exist before the Spring context finishes starting, and this callback is
-- the only hook that fires late enough (signing_secrets exists after V2) and early enough
-- (before JPA repositories and JwtService are built).
--
-- The value below is a throwaway constant for ephemeral containers, not a secret: it signs
-- tokens that live only as long as one test run's database. Must be >= 32 bytes for HS256.
--
-- Idempotent because the container is shared across test classes, so migrate() runs more
-- than once against the same database.
INSERT INTO signing_secrets (secret_type, key_version, secret_value, active)
SELECT 'JWT_SIGNING_KEY', 1, 'test-only-signing-key-not-a-real-secret-0123456789', true
WHERE NOT EXISTS (
    SELECT 1 FROM signing_secrets WHERE secret_type = 'JWT_SIGNING_KEY' AND key_version = 1
);
