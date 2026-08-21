-- Runs once, only on first container init (postgres image convention).
-- POSTGRES_DB already creates the main database; this adds the second one
-- for the Customer Master (login/signup) split.
--
-- No OWNER clause on purpose: CREATE DATABASE defaults the owner to the role
-- running the statement, which is POSTGRES_USER. Naming a role literally here
-- would break every stack started with DB_USER overridden — the role wouldn't
-- exist, the entrypoint would abort mid-init, and customer_master would never
-- be created on that volume.
CREATE DATABASE customer_master;
