package com.mishamath.backend.auth;

import com.mishamath.backend.support.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * /api/auth over real HTTP, against a real database.
 *
 * AuthControllerTest already covers the branching with mocks; what it cannot cover is
 * everything between the socket and the repository — JSON binding, the unique constraint
 * on users.email, cross-database tenant provisioning, and whether a token this endpoint
 * mints is actually accepted by JwtAuthFilter afterwards.
 */
class AuthApiTest extends AbstractIntegrationTest {

    private ResponseEntity<Map> post(String path, Object body) {
        return rest.postForEntity(path, body, Map.class);
    }

    @Test
    void signupCreatesAnAccountAndReturnsAUsableToken() {
        String email = uniqueEmail();

        ResponseEntity<Map> response = post("/api/auth/signup", Map.of("email", email, "password", "long-enough-pw"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(response.getBody()).containsEntry("email", email);
        String token = (String) response.getBody().get("token");
        assertThat(token).isNotBlank();

        // The real proof the token works: it has to survive a round trip through
        // JwtAuthFilter on an endpoint that requires authentication.
        ResponseEntity<String> protectedCall =
            rest.exchange("/api/transactions", org.springframework.http.HttpMethod.GET, authed(token), String.class);
        assertThat(protectedCall.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void signupProvisionsATenantSoTheAccountCanImmediatelyWriteData() {
        // Signup spans two databases: the user row lands in customer_master, the tenant in
        // main. Postgres has no cross-database transaction, so this is the seam most likely
        // to leave an account that exists but cannot own anything (see AuthController's
        // provisioning catch block).
        String token = newUserToken();

        ResponseEntity<Map> created = rest.exchange(
            "/api/transactions",
            org.springframework.http.HttpMethod.POST,
            authed(token, Map.of("description", "Coffee", "amount", "4.50", "type", "expense", "date", "2026-01-15")),
            Map.class);

        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(created.getBody().get("tenantId")).isNotNull();
    }

    @Test
    void signupRejectsADuplicateEmailWithConflict() {
        String email = uniqueEmail();
        post("/api/auth/signup", Map.of("email", email, "password", "long-enough-pw"));

        ResponseEntity<Map> second = post("/api/auth/signup", Map.of("email", email, "password", "different-pw-here"));

        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(second.getBody()).containsEntry("error", "that email is already registered");
    }

    @Test
    void signupTreatsEmailAsCaseAndWhitespaceInsensitive() {
        // The controller lowercases and trims before saving; if that ever stops matching
        // what login does, users get "invalid email or password" for the right password.
        String email = uniqueEmail();
        post("/api/auth/signup", Map.of("email", "  " + email.toUpperCase() + " ", "password", "long-enough-pw"));

        ResponseEntity<Map> login = post("/api/auth/login", Map.of("email", email, "password", "long-enough-pw"));

        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(login.getBody()).containsEntry("email", email);
    }

    @Test
    void signupRejectsAnAddressWithNoAtSign() {
        ResponseEntity<Map> response = post("/api/auth/signup", Map.of("email", "not-an-email", "password", "long-enough-pw"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("error", "a valid email is required");
    }

    @Test
    void signupRejectsAPasswordShorterThanEightCharacters() {
        ResponseEntity<Map> response = post("/api/auth/signup", Map.of("email", uniqueEmail(), "password", "short"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("error", "password must be at least 8 characters");
    }

    @Test
    void loginSucceedsWithTheRightPassword() {
        String email = uniqueEmail();
        post("/api/auth/signup", Map.of("email", email, "password", "long-enough-pw"));

        ResponseEntity<Map> response = post("/api/auth/login", Map.of("email", email, "password", "long-enough-pw"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat((String) response.getBody().get("token")).isNotBlank();
    }

    @Test
    void loginRejectsTheWrongPasswordWithoutRevealingThatTheAccountExists() {
        String email = uniqueEmail();
        post("/api/auth/signup", Map.of("email", email, "password", "long-enough-pw"));

        ResponseEntity<Map> wrongPassword = post("/api/auth/login", Map.of("email", email, "password", "wrong-password"));
        ResponseEntity<Map> unknownAccount = post("/api/auth/login", Map.of("email", uniqueEmail(), "password", "long-enough-pw"));

        // Identical status AND identical message: a difference here is an account
        // enumeration oracle, which is exactly what the dummyHash timing guard exists
        // to avoid leaking through response time.
        assertThat(wrongPassword.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(unknownAccount.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(wrongPassword.getBody()).isEqualTo(unknownAccount.getBody());
        assertThat(wrongPassword.getBody()).containsEntry("error", "invalid email or password");
    }

    @Test
    void loginNeverEchoesThePasswordHashBack() {
        String email = uniqueEmail();
        post("/api/auth/signup", Map.of("email", email, "password", "long-enough-pw"));

        ResponseEntity<Map> response = post("/api/auth/login", Map.of("email", email, "password", "long-enough-pw"));

        assertThat(response.getBody().keySet()).containsExactlyInAnyOrder("token", "email");
    }
}
