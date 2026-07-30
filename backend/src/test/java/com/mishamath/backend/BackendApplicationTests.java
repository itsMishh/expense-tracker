package com.mishamath.backend;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

/**
 * Boots the full Spring context against the real local Postgres (both `main` and
 * `customer_master` datasources, application.yml's default connection). No test
 * database override exists yet — this is a real integration smoke test, not a unit
 * test, and requires Postgres running locally with the app's expected databases/
 * credentials and a seeded JWT_SIGNING_KEY row (see JwtService).
 *
 * This one test would have caught Bug #22 (SecurityConfig's wrong import) and Bug #21
 * (the V3/V4 migration ordering issue) immediately, on the very first run — both were
 * only found this session by manually booting the app. A single context-load test is
 * cheap insurance against "the code compiles/reads fine but doesn't actually start."
 */
@SpringBootTest
class BackendApplicationTests {

    @Test
    void contextLoads() {
        // Intentionally empty: if the ApplicationContext fails to start (bad bean
        // wiring, a Flyway migration error, a missing signing key, etc.), this test
        // fails with the real startup exception before the empty body ever runs.
    }
}
