package com.mishamath.backend.support;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Base for tests that boot the whole application against the container from
 * {@link PostgresTestSupport} and talk to it over real HTTP — through the servlet
 * container, the Spring Security filter chain, and JwtAuthFilter, the same path a
 * browser takes. Anything that can be asserted without a database belongs in a plain
 * unit test instead (see AuthControllerTest); these are slower by nature.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
public abstract class AbstractIntegrationTest {

    @Autowired
    protected TestRestTemplate rest;

    @DynamicPropertySource
    static void datasourceProperties(DynamicPropertyRegistry registry) {
        PostgresTestSupport.register(registry);
    }

    /** Signup is the only way to create a user, and it provisions the tenant transactions need. */
    protected String signUpAndGetToken(String email, String password) {
        var response = rest.postForEntity(
            "/api/auth/signup", Map.of("email", email, "password", password), Map.class);
        assertThat(response.getStatusCode().value())
            .as("signup for %s failed: %s", email, response.getBody())
            .isEqualTo(201);
        Object token = response.getBody().get("token");
        assertThat(token).as("signup response carried no token").isNotNull();
        return (String) token;
    }

    /** A fresh user per test, since the container's data outlives a single test class. */
    protected String newUserToken() {
        return signUpAndGetToken(uniqueEmail(), "correct-horse-battery");
    }

    protected static String uniqueEmail() {
        return "user-" + UUID.randomUUID() + "@example.test";
    }

    protected static HttpEntity<Object> authed(String token, Object body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(token);
        return new HttpEntity<>(body, headers);
    }

    protected static HttpEntity<Object> authed(String token) {
        return authed(token, null);
    }
}
