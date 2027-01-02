package com.pennyso.backend.db;

import java.util.Set;

/**
 * Every literal value the schema constrains, in one place.
 *
 * These are the strings that decide what a row *is* — the CHECK-constrained
 * discriminator columns and the VARCHAR widths — so passing an unrecognized one
 * doesn't fail a validation, it fails at the database with a constraint violation
 * or a truncation error, surfacing to the user as a 500. Sourcing them from here
 * means a value that reaches the database was spelled by the schema, not by a
 * caller, and that widening a CHECK constraint is a one-file change on this side.
 *
 * Each group names the migration that defines it. When a migration changes an
 * allowed set or a column width, change it here in the same commit — nothing
 * validates the two against each other automatically.
 */
public final class DbConstants {

    private DbConstants() {}

    /** transactions.type — CHECK (type IN (...)), main/V1__init.sql. */
    public static final class TransactionType {
        public static final String INCOME  = "income";
        public static final String EXPENSE = "expense";

        public static final Set<String> ALL = Set.of(INCOME, EXPENSE);

        public static boolean isValid(String value) {
            return value != null && ALL.contains(value);
        }

        private TransactionType() {}
    }

    /** budgets.period — CHECK (period IN (...)), main/V8__add_budgets.sql. */
    public static final class BudgetPeriod {
        public static final String MONTHLY = "monthly";
        public static final String WEEKLY  = "weekly";

        public static final Set<String> ALL = Set.of(MONTHLY, WEEKLY);

        private BudgetPeriod() {}
    }

    /** tenants.type — CHECK (type IN (...)), main/V3__add_tenants.sql. */
    public static final class TenantType {
        public static final String PERSONAL     = "PERSONAL";
        public static final String HOUSEHOLD    = "HOUSEHOLD";
        public static final String ORGANIZATION = "ORGANIZATION";

        public static final Set<String> ALL = Set.of(PERSONAL, HOUSEHOLD, ORGANIZATION);

        private TenantType() {}
    }

    /** tenant_members.role — CHECK (role IN (...)), main/V3__add_tenants.sql. */
    public static final class TenantRole {
        public static final String OWNER  = "OWNER";
        public static final String MEMBER = "MEMBER";
        public static final String VIEWER = "VIEWER";

        public static final Set<String> ALL = Set.of(OWNER, MEMBER, VIEWER);

        private TenantRole() {}
    }

    /**
     * signing_secrets.secret_type — customer-master/V2__add_auth_tables.sql.
     * Not CHECK-constrained in the schema, but the column is a discriminator all
     * the same: a typo here reads as "no active key" and the app refuses to boot.
     */
    public static final class SecretType {
        public static final String JWT_SIGNING_KEY = "JWT_SIGNING_KEY";
        public static final String PASSWORD_PEPPER = "PASSWORD_PEPPER";

        private SecretType() {}
    }

    /**
     * VARCHAR widths and NUMERIC precision, so over-long input is rejected as a
     * validation error instead of reaching the database and failing there.
     */
    public static final class Limits {
        /** transactions.description VARCHAR(255) — main/V1__init.sql. */
        public static final int TRANSACTION_DESCRIPTION_MAX = 255;
        /** transactions.category VARCHAR(50) — main/V1__init.sql. */
        public static final int TRANSACTION_CATEGORY_MAX = 50;
        /** transactions.amount NUMERIC(12,2) — main/V1__init.sql: 10 digits left of the point. */
        public static final String TRANSACTION_AMOUNT_MAX = "999999999.99";
        /** budgets.category VARCHAR(50) — main/V8__add_budgets.sql. */
        public static final int BUDGET_CATEGORY_MAX = 50;
        /** budgets.limit_amount CHECK (limit_amount <= 1000000) — main/V8__add_budgets.sql. */
        public static final String BUDGET_LIMIT_MAX = "1000000";
        /** users.email VARCHAR(255) — customer-master/V1__init.sql. */
        public static final int EMAIL_MAX = 255;
        /** tenants.name VARCHAR(255) — main/V3__add_tenants.sql. */
        public static final int TENANT_NAME_MAX = 255;

        private Limits() {}
    }
}
