package com.pennyso.backend.transaction;

import com.pennyso.backend.support.AbstractIntegrationTest;
import com.pennyso.backend.support.PostgresTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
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

/**
 * /api/transactions over real HTTP: CRUD, validation, and — the part that matters most —
 * that one account cannot reach another account's rows. Tenant scoping here is enforced in
 * three separate places (the tenant-scoped query, the ownership filter on update/delete,
 * and the RLS policy), and a mistake in any of them is invisible until a second
 * user exists, which is precisely what these tests set up.
 */
class TransactionApiTest extends AbstractIntegrationTest {

    private static Map<String, Object> validPayload() {
        // HashMap, not Map.of: several tests null out a field to check required-ness.
        Map<String, Object> payload = new HashMap<>();
        payload.put("description", "Groceries");
        payload.put("amount", "42.75");
        payload.put("type", "expense");
        payload.put("category", "Food");
        payload.put("date", "2026-03-14");
        return payload;
    }

    private ResponseEntity<Map> create(String token, Map<String, Object> payload) {
        return rest.exchange("/api/transactions", POST, authed(token, payload), Map.class);
    }

    private ResponseEntity<Map> createValid(String token) {
        ResponseEntity<Map> created = create(token, validPayload());
        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return created;
    }

    // ---------------------------------------------------------------- authentication

    /**
     * The front end's api-client.ts treats 401 as "your token died": it clears the stored
     * session and sends the user to login.html. Any other status strands them on the page.
     */
    private static final HttpStatus UNAUTHENTICATED = HttpStatus.UNAUTHORIZED;

    @Test
    void rejectsARequestWithNoToken() {
        ResponseEntity<String> response = rest.exchange("/api/transactions", GET, HttpEntity.EMPTY, String.class);

        assertThat(response.getStatusCode()).isEqualTo(UNAUTHENTICATED);
    }

    @Test
    void rejectsAForgedToken() {
        // Signed with a different key: JwtAuthFilter swallows the parse failure and leaves
        // the request unauthenticated rather than 500-ing.
        String forged = "eyJhbGciOiJIUzI1NiJ9."
            + "eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTAwMDAtMDAwMC0wMDAwMDAwMDAwMDEifQ."
            + "not-a-valid-signature";

        ResponseEntity<String> response = rest.exchange("/api/transactions", GET, authed(forged), String.class);

        assertThat(response.getStatusCode()).isEqualTo(UNAUTHENTICATED);
    }

    @Test
    void aBadRequestFromASignedInUserIsNotReportedAsSignedOut() {
        // Unreadable JSON is answered through the /error forward, where the token isn't read again.
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(newUserToken());
        headers.setContentType(MediaType.APPLICATION_JSON);

        ResponseEntity<String> response =
            rest.exchange("/api/transactions", POST, new HttpEntity<>("{not json", headers), String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void deniesEndpointsThatAreNeitherPublicNorExplicitlyAllowed() {
        // SecurityConfig ends with anyRequest().denyAll(), so a new controller added
        // without a matching rule is closed by default instead of open.
        ResponseEntity<String> response =
            rest.exchange("/api/something-new", GET, authed(newUserToken()), String.class);

        assertThat(response.getStatusCode()).isIn(HttpStatusCode.valueOf(403), HttpStatusCode.valueOf(404));
    }

    // ------------------------------------------------------------------------- CRUD

    @Test
    void createsAndThenListsATransaction() {
        String token = newUserToken();

        ResponseEntity<Map> created = createValid(token);
        assertThat(created.getBody()).containsEntry("description", "Groceries");
        assertThat(created.getBody()).containsEntry("type", "expense");
        assertThat(created.getBody()).containsEntry("category", "Food");
        assertThat(created.getBody()).containsEntry("date", "2026-03-14");
        assertThat(created.getBody().get("id")).isNotNull();

        ResponseEntity<List> listed = rest.exchange("/api/transactions", GET, authed(token), List.class);
        assertThat(listed.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(listed.getBody()).hasSize(1);
    }

    @Test
    void trimsWhitespaceAroundTheDescription() {
        String token = newUserToken();
        Map<String, Object> payload = validPayload();
        payload.put("description", "   Rent   ");

        assertThat(create(token, payload).getBody()).containsEntry("description", "Rent");
    }

    @Test
    void updatesOnlyTheFieldsPresentInTheRequest() {
        // Merge-patch semantics: a null field means "leave unchanged", matching what the
        // frontend's update() sends. Getting this wrong silently wipes columns.
        String token = newUserToken();
        String id = (String) createValid(token).getBody().get("id");

        ResponseEntity<Map> updated = rest.exchange(
            "/api/transactions/" + id, PUT, authed(token, Map.of("amount", "99.99")), Map.class);

        assertThat(updated.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(updated.getBody()).containsEntry("amount", 99.99);
        assertThat(updated.getBody()).containsEntry("description", "Groceries");
        assertThat(updated.getBody()).containsEntry("category", "Food");
        assertThat(updated.getBody()).containsEntry("date", "2026-03-14");
    }

    @Test
    void deletesATransactionAndReturnsTheDeletedRow() {
        String token = newUserToken();
        String id = (String) createValid(token).getBody().get("id");

        ResponseEntity<Map> deleted = rest.exchange("/api/transactions/" + id, DELETE, authed(token), Map.class);
        assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(deleted.getBody()).containsEntry("id", id);

        ResponseEntity<List> remaining = rest.exchange("/api/transactions", GET, authed(token), List.class);
        assertThat(remaining.getBody()).isEmpty();
    }

    @Test
    void returnsNotFoundForAnIdThatDoesNotExist() {
        String token = newUserToken();
        String missing = "00000000-0000-0000-0000-000000000123";

        assertThat(rest.exchange("/api/transactions/" + missing, DELETE, authed(token), String.class).getStatusCode())
            .isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(rest.exchange("/api/transactions/" + missing, PUT, authed(token, Map.of("amount", "1.00")), String.class)
            .getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    // ------------------------------------------------------------------- validation

    @Test
    void rejectsACreateWithAMissingOrBlankDescription() {
        String token = newUserToken();
        Map<String, Object> payload = validPayload();
        payload.put("description", "   ");

        ResponseEntity<Map> response = create(token, payload);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("error", "description is required");
    }

    @Test
    void rejectsAnAmountThatIsZeroOrNegative() {
        String token = newUserToken();
        Map<String, Object> zero = validPayload();
        zero.put("amount", "0");
        Map<String, Object> negative = validPayload();
        negative.put("amount", "-5.00");

        assertThat(create(token, zero).getBody()).containsEntry("error", "amount must be greater than 0");
        assertThat(create(token, negative).getBody()).containsEntry("error", "amount must be greater than 0");
    }

    @Test
    void rejectsAnAmountBeyondWhatTheColumnCanStore() {
        // transactions.amount is NUMERIC(12,2); anything larger would throw at the database
        // instead of returning a usable error, so the controller caps it first.
        String token = newUserToken();
        Map<String, Object> payload = validPayload();
        payload.put("amount", "1000000000.00");

        ResponseEntity<Map> response = create(token, payload);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("error", "amount is too large");
    }

    @Test
    void rejectsATypeOtherThanIncomeOrExpense() {
        String token = newUserToken();
        Map<String, Object> payload = validPayload();
        payload.put("type", "refund");

        assertThat(create(token, payload).getBody()).containsEntry("error", "type must be 'income' or 'expense'");
    }

    @Test
    void rejectsTextLongerThanItsColumnInsteadOfFailingAtTheDatabase() {
        String token = newUserToken();
        String id = (String) createValid(token).getBody().get("id");

        for (Map.Entry<String, Integer> limit : Map.of("description", 255, "category", 50).entrySet()) {
            Map<String, Object> payload = validPayload();
            payload.put(limit.getKey(), "x".repeat(limit.getValue()));
            assertThat(create(token, payload).getStatusCode()).isEqualTo(HttpStatus.CREATED);

            payload.put(limit.getKey(), "x".repeat(limit.getValue() + 1));
            assertThat(create(token, payload).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(rest.exchange("/api/transactions/" + id, PUT,
                authed(token, Map.of(limit.getKey(), payload.get(limit.getKey()))), Map.class).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        }
    }

    @Test
    void rejectsAnUpdateToABlankDescriptionOrUnknownType() {
        String token = newUserToken();
        String id = (String) createValid(token).getBody().get("id");

        for (Map<String, Object> bad : List.<Map<String, Object>>of(Map.of("description", "  "), Map.of("type", "refund"))) {
            assertThat(rest.exchange("/api/transactions/" + id, PUT, authed(token, bad), Map.class).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        }
    }

    @Test
    void rejectsACreateWithNoDate() {
        String token = newUserToken();
        Map<String, Object> payload = validPayload();
        payload.remove("date");

        assertThat(create(token, payload).getBody()).containsEntry("error", "date is required");
    }

    @Test
    void rejectsAnUpdateThatWouldSetAnInvalidAmount() {
        String token = newUserToken();
        String id = (String) createValid(token).getBody().get("id");

        ResponseEntity<Map> response = rest.exchange(
            "/api/transactions/" + id, PUT, authed(token, Map.of("amount", "-1.00")), Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("error", "amount must be greater than 0");
    }

    // -------------------------------------------------------------- tenant isolation

    @Test
    void oneAccountNeverSeesAnotherAccountsTransactions() {
        String alice = newUserToken();
        String bob = newUserToken();
        createValid(alice);

        ResponseEntity<List> bobsList = rest.exchange("/api/transactions", GET, authed(bob), List.class);

        assertThat(bobsList.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(bobsList.getBody()).isEmpty();
    }

    @Test
    void oneAccountCannotUpdateOrDeleteAnotherAccountsTransaction() {
        String alice = newUserToken();
        String bob = newUserToken();
        String aliceTxId = (String) createValid(alice).getBody().get("id");

        // 404, not 403: confirming the row exists would tell Bob he guessed a real id.
        assertThat(rest.exchange("/api/transactions/" + aliceTxId, PUT,
            authed(bob, Map.of("description", "hijacked")), String.class).getStatusCode())
            .isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(rest.exchange("/api/transactions/" + aliceTxId, DELETE, authed(bob), String.class).getStatusCode())
            .isEqualTo(HttpStatus.NOT_FOUND);

        // And Alice's row survived both attempts, unmodified.
        ResponseEntity<List> aliceList = rest.exchange("/api/transactions", GET, authed(alice), List.class);
        assertThat(aliceList.getBody()).hasSize(1);
        @SuppressWarnings("unchecked")
        Map<String, Object> aliceRow = (Map<String, Object>) aliceList.getBody().get(0);
        assertThat(aliceRow).containsEntry("description", "Groceries");
    }

    /**
     * The tests above would still pass if only the controller checked tenants. This one
     * skips the controller: it queries as the app's role with no tenant filter, so the
     * RLS policy is the only thing that can hide the row.
     */
    @Test
    void theDatabaseItselfHidesOtherTenantsRows() throws Exception {
        UUID txId = UUID.fromString((String) createValid(newUserToken()).getBody().get("id"));

        try (Connection c = PostgresTestSupport.connect("mishamath")) {
            UUID owner;
            try (PreparedStatement ps = c.prepareStatement("SELECT user_id FROM transactions WHERE id = ?")) {
                ps.setObject(1, txId);
                try (ResultSet rs = ps.executeQuery()) {
                    assertThat(rs.next()).isTrue();
                    owner = rs.getObject(1, UUID.class);
                }
            }

            assertThat(rowsVisibleTo(c, owner, txId)).isEqualTo(1);
            assertThat(rowsVisibleTo(c, UUID.randomUUID(), txId)).isZero();
        }
    }

    private static int rowsVisibleTo(Connection c, UUID userId, UUID txId) throws Exception {
        c.setAutoCommit(false);
        try (PreparedStatement context = c.prepareStatement(
                 "SELECT set_config('app.current_user_id', ?, true), set_config('role', 'pennyso_app', true)");
             PreparedStatement count = c.prepareStatement("SELECT count(*) FROM transactions WHERE id = ?")) {
            context.setString(1, userId.toString());
            context.execute();
            count.setObject(1, txId);
            try (ResultSet rs = count.executeQuery()) {
                rs.next();
                return rs.getInt(1);
            }
        } finally {
            c.rollback();
        }
    }
}
