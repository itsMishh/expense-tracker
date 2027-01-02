package com.pennyso.backend.account;

import com.pennyso.backend.support.AbstractIntegrationTest;
import com.pennyso.backend.support.PostgresTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.HttpMethod.DELETE;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.HttpMethod.PUT;

/** /api/accounts over real HTTP: CRUD, validation, and isolation between tenants. */
class AccountApiTest extends AbstractIntegrationTest {

    private static Map<String, Object> payload(String name, String kind, String type, Object balance) {
        Map<String, Object> payload = new HashMap<>(); // allows null, for the required-field tests
        payload.put("name", name);
        payload.put("kind", kind);
        payload.put("type", type);
        payload.put("balance", balance);
        return payload;
    }

    private ResponseEntity<Map> create(String token, Map<String, Object> payload) {
        return rest.exchange("/api/accounts", POST, authed(token, payload), Map.class);
    }

    private String createTfsa(String token) {
        ResponseEntity<Map> created = create(token, payload("Main TFSA", "asset", "TFSA", "8250.40"));
        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return (String) created.getBody().get("id");
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> list(String token) {
        ResponseEntity<List> response = rest.exchange("/api/accounts", GET, authed(token), List.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    private void assertRejected(Map<String, Object> payload, String error) {
        ResponseEntity<Map> response = create(newUserToken(), payload);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("error", error);
    }

    @Test
    void rejectsARequestWithNoToken() {
        assertThat(rest.exchange("/api/accounts", GET, HttpEntity.EMPTY, String.class).getStatusCode())
            .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void listsAssetsAndDebtsInTheOrderTheyWereAdded() {
        String token = newUserToken();
        createTfsa(token);
        create(token, payload("  Car  ", "debt", "Auto loan", "14000"));
        create(token, payload("Grandma's ring", "asset", "Something I made up", "900.5"));

        List<Map<String, Object>> accounts = list(token);
        assertThat(accounts).extracting(a -> a.get("name")).containsExactly("Main TFSA", "Car", "Grandma's ring");
        assertThat(accounts).extracting(a -> a.get("kind")).containsExactly("asset", "debt", "asset");
        assertThat(accounts).extracting(a -> a.get("balance")).containsExactly(8250.40, 14000.00, 900.50);
        assertThat(accounts.get(0)).containsKey("balanceAt").doesNotContainKey("tenantId");
    }

    @Test
    void aBalanceCanBeZeroOrNegative() {
        String token = newUserToken();
        assertThat(create(token, payload("Overdrawn", "asset", "Chequing", "-40.25")).getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(create(token, payload("Paid off", "debt", "Credit card", "0")).getStatusCode()).isEqualTo(HttpStatus.CREATED);
    }

    @Test
    void updatesOnlyTheFieldsPresentAndRefreshesTheBalanceDate() throws Exception {
        String token = newUserToken();
        String id = createTfsa(token);
        String before = (String) list(token).get(0).get("balanceAt");
        Thread.sleep(5);

        rest.exchange("/api/accounts/" + id, PUT, authed(token, Map.of("name", "Joint TFSA")), Map.class);
        Map<String, Object> renamed = list(token).get(0);
        assertThat(renamed).containsEntry("name", "Joint TFSA").containsEntry("balance", 8250.40)
            .containsEntry("type", "TFSA").containsEntry("balanceAt", before);

        // Saving the same number again still means "checked today".
        rest.exchange("/api/accounts/" + id, PUT, authed(token, Map.of("balance", "8250.40")), Map.class);
        assertThat((String) list(token).get(0).get("balanceAt")).isNotEqualTo(before);
    }

    @Test
    void deletesAnAccount() {
        String token = newUserToken();
        String id = createTfsa(token);

        ResponseEntity<Map> deleted = rest.exchange("/api/accounts/" + id, DELETE, authed(token), Map.class);

        assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(deleted.getBody()).containsEntry("id", id);
        assertThat(list(token)).isEmpty();
    }

    @Test
    void rejectsMissingOrUnusableFields() {
        assertRejected(payload(null, "asset", "Cash", "1"), "name is required");
        assertRejected(payload("  ", "asset", "Cash", "1"), "name is required");
        assertRejected(payload("x".repeat(121), "asset", "Cash", "1"), "name must be 120 characters or fewer");
        assertRejected(payload("Wallet", null, "Cash", "1"), "kind is required");
        assertRejected(payload("Wallet", "income", "Cash", "1"), "kind must be 'asset' or 'debt'");
        assertRejected(payload("Wallet", "asset", " ", "1"), "type is required");
        assertRejected(payload("Wallet", "asset", "x".repeat(51), "1"), "type must be 50 characters or fewer");
        assertRejected(payload("Wallet", "asset", "Cash", null), "balance is required");
        assertRejected(payload("Wallet", "asset", "Cash", "1000000000000"), "balance is too large");
        assertRejected(payload("Wallet", "asset", "Cash", "1.005"), "balance can have at most 2 decimal places");
    }

    @Test
    void rejectsAnUpdateWithAnInvalidField() {
        String token = newUserToken();
        String id = createTfsa(token);

        ResponseEntity<Map> response =
            rest.exchange("/api/accounts/" + id, PUT, authed(token, Map.of("kind", "nonsense")), Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(list(token).get(0)).containsEntry("kind", "asset");
    }

    @Test
    void oneTenantCannotSeeChangeOrDeleteAnothersAccounts() {
        String alice = newUserToken();
        String bob = newUserToken();
        String id = createTfsa(alice);

        assertThat(list(bob)).isEmpty();
        assertThat(rest.exchange("/api/accounts/" + id, PUT, authed(bob, Map.of("balance", "0")), String.class).getStatusCode())
            .isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(rest.exchange("/api/accounts/" + id, DELETE, authed(bob), String.class).getStatusCode())
            .isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(list(alice)).hasSize(1).first().satisfies(a -> assertThat(a).containsEntry("balance", 8250.40));
    }

    /** Skips the controller, so only the RLS policy can hide or refuse the row. */
    @Test
    void theDatabaseItselfIsolatesTenants() throws Exception {
        UUID id = UUID.fromString(createTfsa(newUserToken()));

        try (Connection c = PostgresTestSupport.connect("mishamath")) {
            UUID owner;
            try (PreparedStatement ps = c.prepareStatement("SELECT user_id FROM accounts WHERE id = ?")) {
                ps.setObject(1, id);
                try (ResultSet rs = ps.executeQuery()) {
                    assertThat(rs.next()).isTrue();
                    owner = rs.getObject(1, UUID.class);
                }
            }
            assertThat(rowsUpdatedBy(c, owner, id)).isEqualTo(1);
            assertThat(rowsUpdatedBy(c, UUID.randomUUID(), id)).isZero();
        }
    }

    private static int rowsUpdatedBy(Connection c, UUID userId, UUID accountId) throws Exception {
        c.setAutoCommit(false);
        try (PreparedStatement context = c.prepareStatement(
                 "SELECT set_config('app.current_user_id', ?, true), set_config('role', 'pennyso_app', true)");
             PreparedStatement update = c.prepareStatement("UPDATE accounts SET balance = 0 WHERE id = ?")) {
            context.setString(1, userId.toString());
            context.execute();
            update.setObject(1, accountId);
            return update.executeUpdate();
        } finally {
            c.rollback();
        }
    }
}
