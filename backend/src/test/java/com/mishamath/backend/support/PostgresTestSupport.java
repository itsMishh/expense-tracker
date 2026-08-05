package com.mishamath.backend.support;

import org.springframework.test.context.DynamicPropertyRegistry;
import org.testcontainers.containers.PostgreSQLContainer;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;

/**
 * One throwaway Postgres 16 container, shared by every integration test in the JVM.
 *
 * The app needs TWO databases (`mishamath` and `customer_master`) on one server, which
 * Testcontainers can't express directly — the container is created with `mishamath` as
 * its database, then `customer_master` is created over raw JDBC before Spring starts.
 * Flyway builds both schemas at boot exactly as it does in production, so migrations
 * are exercised by every run rather than assumed.
 *
 * Deliberately NOT using @Testcontainers/@Container lifecycle management: the singleton
 * starts once in this static initializer and is reaped by Testcontainers' Ryuk sidecar
 * at JVM exit. Per-class lifecycle would restart Postgres for every test class and throw
 * away Spring's cached application contexts along with it.
 */
public final class PostgresTestSupport {

    private static final String MAIN_DB = "mishamath";
    private static final String CUSTOMER_MASTER_DB = "customer_master";
    private static final String USER = "mishamath";
    private static final String PASSWORD = "mishamath";

    @SuppressWarnings("resource") // Singleton by design; Ryuk stops the container at JVM exit.
    private static final PostgreSQLContainer<?> POSTGRES =
        new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName(MAIN_DB)
            .withUsername(USER)
            .withPassword(PASSWORD);

    static {
        POSTGRES.start();
        createCustomerMasterDatabase();
    }

    private PostgresTestSupport() {
    }

    /**
     * Points both datasources at the container. Wire into a test class with:
     * {@code @DynamicPropertySource static void props(DynamicPropertyRegistry r) { PostgresTestSupport.register(r); }}
     */
    public static void register(DynamicPropertyRegistry registry) {
        registry.add("app.datasource.main.url", () -> jdbcUrl(MAIN_DB));
        registry.add("app.datasource.main.username", () -> USER);
        registry.add("app.datasource.main.password", () -> PASSWORD);
        registry.add("app.datasource.main.driver-class-name", () -> "org.postgresql.Driver");

        registry.add("app.datasource.customer-master.url", () -> jdbcUrl(CUSTOMER_MASTER_DB));
        registry.add("app.datasource.customer-master.username", () -> USER);
        registry.add("app.datasource.customer-master.password", () -> PASSWORD);
        registry.add("app.datasource.customer-master.driver-class-name", () -> "org.postgresql.Driver");
    }

    public static String jdbcUrl(String database) {
        return "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/" + database;
    }

    /** Raw connection to a database in the container, for setup/assertions outside Spring. */
    public static Connection connect(String database) throws Exception {
        return DriverManager.getConnection(jdbcUrl(database), USER, PASSWORD);
    }

    private static void createCustomerMasterDatabase() {
        // CREATE DATABASE cannot run inside a transaction block or be parameterized,
        // hence the plain statement against the container's default database.
        try (Connection c = connect(MAIN_DB); Statement s = c.createStatement()) {
            try (ResultSet rs = s.executeQuery(
                    "SELECT 1 FROM pg_database WHERE datname = '" + CUSTOMER_MASTER_DB + "'")) {
                if (rs.next()) {
                    return;
                }
            }
            s.execute("CREATE DATABASE " + CUSTOMER_MASTER_DB + " OWNER " + USER);
        } catch (Exception e) {
            throw new IllegalStateException("Could not create the " + CUSTOMER_MASTER_DB + " test database", e);
        }
    }
}
