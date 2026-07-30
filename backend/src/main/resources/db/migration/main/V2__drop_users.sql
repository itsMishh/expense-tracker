-- V2: users now live in a separate "customer_master" database (distributed auth).
-- Cross-database foreign keys aren't possible in Postgres anyway, so the FK
-- constraint is dropped along with the now-redundant local users table.
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_user_id_fkey;
DROP TABLE IF EXISTS users;
