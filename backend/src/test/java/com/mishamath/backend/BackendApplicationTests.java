package com.mishamath.backend;

import com.mishamath.backend.support.AbstractIntegrationTest;
import com.mishamath.backend.support.PostgresTestSupport;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Startup smoke test: does this application actually come up, and does it serve traffic?
 *
 * The cheapest test in the suite by value. Bug #22 (SecurityConfig importing the wrong
 * UsernamePasswordAuthenticationFilter) and Bug #21 (V3/V4 migration ordering) both broke
 * startup while every unit test stayed green — nothing that mocks its dependencies can
 * catch a context that won't build or a migration that won't apply.
 *
 * It used to require a hand-prepared local Postgres, which meant it never ran in CI. It
 * now boots against a disposable container (PostgresTestSupport), so a fresh clone and a
 * clean runner both exercise it.
 */
class BackendApplicationTests extends AbstractIntegrationTest {

    @Test
    void contextLoads() {
        // Intentionally empty: if the ApplicationContext fails to start (bad bean wiring,
        // a failed Flyway migration, a missing signing key), this fails with the real
        // startup exception before the empty body ever runs.
    }

    @Test
    @SuppressWarnings("unchecked")
    void healthEndpointIsPubliclyReachableAndReportsTheDatabaseUp() {
        Map<String, Object> body = rest.getForObject("/health", Map.class);

        assertThat(body).containsEntry("status", "ok");
        // "database: down" means the app started but can't reach Postgres — a different
        // failure from a hard startup crash, and the shape an outage takes in production.
        assertThat(body).containsEntry("database", "up");
    }

    @Test
    void bothDatabasesAreMigratedToTheirLatestVersion() {
        // Flyway is configured twice, once per datasource (MainDataSourceConfig,
        // CustomerMasterDataSourceConfig). A mis-pointed `locations` would leave one
        // database empty while the app still starts, so assert each one really ran.
        assertThat(appliedMigrations("mishamath"))
            .as("main DB migrations")
            .contains("1", "2", "3", "4");
        assertThat(appliedMigrations("customer_master"))
            .as("customer_master DB migrations")
            .contains("1", "2", "3");
    }

    private List<String> appliedMigrations(String database) {
        List<String> versions = new ArrayList<>();
        try (Connection c = PostgresTestSupport.connect(database);
             Statement s = c.createStatement();
             ResultSet rs = s.executeQuery(
                 "SELECT version FROM flyway_schema_history WHERE success = true AND version IS NOT NULL")) {
            while (rs.next()) {
                versions.add(rs.getString(1));
            }
        } catch (Exception e) {
            throw new IllegalStateException("Could not read flyway_schema_history from " + database, e);
        }
        return versions;
    }
}
