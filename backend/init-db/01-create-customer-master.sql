-- Runs once, only on first container init (postgres image convention).
-- POSTGRES_DB already creates "mishamath"; this adds the second database
-- for the Customer Master (login/signup) split.
CREATE DATABASE customer_master OWNER mishamath;
