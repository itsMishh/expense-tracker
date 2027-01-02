package com.pennyso.backend.bill;

import com.pennyso.backend.support.AbstractIntegrationTest;
import com.pennyso.backend.support.PostgresTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.http.HttpMethod.DELETE;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.HttpMethod.PUT;

/** /api/bills over real HTTP: CRUD, ticking months, validation, and isolation between tenants. */
class BillApiTest extends AbstractIntegrationTest {

    private static Map<String, Object> payload(String name, Object amount, Object dayOfMonth) {
        Map<String, Object> payload = new HashMap<>(); // allows null, for the required-field tests
        payload.put("name", name);
        payload.put("amount", amount);
        payload.put("dayOfMonth", dayOfMonth);
        return payload;
    }

    private ResponseEntity<Map> create(String token, Map<String, Object> payload) {
        return rest.exchange("/api/bills", POST, authed(token, payload), Map.class);
    }

    private String createRent(String token) {
        ResponseEntity<Map> created = create(token, payload("Rent", "1500.50", 1));
        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return (String) created.getBody().get("id");
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> list(String token) {
        ResponseEntity<List> response = rest.exchange("/api/bills", GET, authed(token), List.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    private ResponseEntity<Map> payment(HttpMethod method, String token, String id, String month) {
        return rest.exchange("/api/bills/" + id + "/payments/" + month, method, authed(token), Map.class);
    }

    private void assertRejected(Map<String, Object> payload, String error) {
        ResponseEntity<Map> response = create(newUserToken(), payload);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("error", error);
    }

    @Test
    void rejectsARequestWithNoToken() {
        assertThat(rest.exchange("/api/bills", GET, HttpEntity.EMPTY, String.class).getStatusCode())
            .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void savesABillThatStartsUnpaid() {
        String token = newUserToken();
        createRent(token);
        create(token, payload("  Phone  ", "65", 31));

        List<Map<String, Object>> bills = list(token);
        assertThat(bills).extracting(b -> b.get("name")).containsExactly("Rent", "Phone");
        assertThat(bills).extracting(b -> b.get("amount")).containsExactly(1500.50, 65.00);
        assertThat(bills).extracting(b -> b.get("dayOfMonth")).containsExactly(1, 31);
        assertThat(bills).extracting(b -> b.get("paidMonths")).containsExactly(List.of(), List.of());
        assertThat(bills.get(0)).containsKey("createdAt").doesNotContainKey("tenantId");
    }

    @Test
    void ticksAndUnticksOneMonthAtATime() {
        String token = newUserToken();
        String id = createRent(token);
        String other = (String) create(token, payload("Phone", "65", 5)).getBody().get("id");

        payment(PUT, token, id, "2026-12");
        payment(PUT, token, id, "2026-11");
        ResponseEntity<Map> again = payment(PUT, token, id, "2026-12");
        assertThat(again.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(list(token)).extracting(b -> b.get("paidMonths"))
            .containsExactly(List.of("2026-11", "2026-12"), List.of());

        assertThat(payment(DELETE, token, id, "2026-12").getBody()).containsEntry("paidMonths", List.of("2026-11"));
        assertThat(payment(DELETE, token, other, "2026-12").getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(list(token).get(0)).containsEntry("paidMonths", List.of("2026-11"));
    }

    @Test
    void tickingTheSameMonthAtTheSameTimeWorksForEveryone() {
        String token = newUserToken();
        String id = createRent(token);

        List<HttpStatus> statuses = IntStream.range(0, 8).parallel()
            .mapToObj(i -> HttpStatus.valueOf(payment(PUT, token, id, "2026-12").getStatusCode().value()))
            .toList();

        assertThat(statuses).containsOnly(HttpStatus.OK);
        assertThat(list(token).get(0)).containsEntry("paidMonths", List.of("2026-12"));
    }

    @Test
    void tickingABillDoesNotCreateATransaction() {
        String token = newUserToken();
        payment(PUT, token, createRent(token), "2026-12");
        assertThat(rest.exchange("/api/transactions", GET, authed(token), List.class).getBody()).isEmpty();
    }

    @Test
    void updatesOnlyTheFieldsPresentAndKeepsTheTicks() {
        String token = newUserToken();
        String id = createRent(token);
        payment(PUT, token, id, "2026-12");

        rest.exchange("/api/bills/" + id, PUT, authed(token, Map.of("amount", "1600")), Map.class);

        assertThat(list(token).get(0)).containsEntry("name", "Rent").containsEntry("amount", 1600.00)
            .containsEntry("dayOfMonth", 1).containsEntry("paidMonths", List.of("2026-12"));
    }

    @Test
    void aDeletedBillCanBeAddedBackWithItsTicks() {
        String token = newUserToken();
        String id = createRent(token);
        payment(PUT, token, id, "2026-12");

        ResponseEntity<Map> deleted = rest.exchange("/api/bills/" + id, DELETE, authed(token), Map.class);
        assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(list(token)).isEmpty();

        Map<String, Object> restored = payload("Rent", "1500.50", 1);
        restored.put("paidMonths", deleted.getBody().get("paidMonths"));
        create(token, restored);
        assertThat(list(token).get(0)).containsEntry("paidMonths", List.of("2026-12"));
    }

    @Test
    void rejectsMissingOrUnusableFields() {
        assertRejected(payload(null, "1", 1), "name is required");
        assertRejected(payload("  ", "1", 1), "name is required");
        assertRejected(payload("x".repeat(121), "1", 1), "name must be 120 characters or fewer");
        assertRejected(payload("Rent", null, 1), "amount is required");
        assertRejected(payload("Rent", "0", 1), "amount must be greater than zero");
        assertRejected(payload("Rent", "1000000000", 1), "amount is too large");
        assertRejected(payload("Rent", "1.005", 1), "amount can have at most 2 decimal places");
        assertRejected(payload("Rent", "1", null), "dayOfMonth is required");
        assertRejected(payload("Rent", "1", 0), "dayOfMonth must be between 1 and 31");
        assertRejected(payload("Rent", "1", 32), "dayOfMonth must be between 1 and 31");
        Map<String, Object> badMonth = payload("Rent", "1", 1);
        badMonth.put("paidMonths", List.of("2026-13"));
        assertRejected(badMonth, "month must look like 2026-12");
    }

    @Test
    void rejectsAnInvalidUpdateOrMonth() {
        String token = newUserToken();
        String id = createRent(token);

        assertThat(rest.exchange("/api/bills/" + id, PUT, authed(token, Map.of("dayOfMonth", 40)), Map.class).getStatusCode())
            .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(payment(PUT, token, id, "december").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(list(token).get(0)).containsEntry("dayOfMonth", 1).containsEntry("paidMonths", List.of());
    }

    @Test
    void oneTenantCannotSeeChangeTickOrDeleteAnothersBills() {
        String alice = newUserToken();
        String bob = newUserToken();
        String id = createRent(alice);
        payment(PUT, alice, id, "2026-11");

        assertThat(list(bob)).isEmpty();
        assertThat(rest.exchange("/api/bills/" + id, PUT, authed(bob, Map.of("amount", "1")), String.class).getStatusCode())
            .isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(rest.exchange("/api/bills/" + id, DELETE, authed(bob), String.class).getStatusCode())
            .isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(payment(PUT, bob, id, "2026-12").getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(payment(DELETE, bob, id, "2026-11").getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(list(alice)).hasSize(1).first().satisfies(b -> assertThat(b)
            .containsEntry("amount", 1500.50).containsEntry("paidMonths", List.of("2026-11")));
    }

    /** Skips the controller, so only the RLS policies can hide or refuse the rows. */
    @Test
    void theDatabaseItselfIsolatesTenants() throws Exception {
        String token = newUserToken();
        UUID id = UUID.fromString(createRent(token));
        payment(PUT, token, id.toString(), "2026-11");

        try (Connection c = PostgresTestSupport.connect("mishamath")) {
            UUID owner;
            try (PreparedStatement ps = c.prepareStatement("SELECT user_id FROM bills WHERE id = ?")) {
                ps.setObject(1, id);
                try (ResultSet rs = ps.executeQuery()) {
                    assertThat(rs.next()).isTrue();
                    owner = rs.getObject(1, UUID.class);
                }
            }
            UUID stranger = UUID.randomUUID();
            String updateBill = "UPDATE bills SET amount = 1 WHERE id = ?";
            String deletePayment = "DELETE FROM bill_payments WHERE bill_id = ?";
            String addPayment = "INSERT INTO bill_payments (bill_id, month) VALUES (?, '2026-12')";

            assertThat(rowsChangedBy(c, owner, updateBill, id)).isEqualTo(1);
            assertThat(rowsChangedBy(c, owner, deletePayment, id)).isEqualTo(1);
            assertThat(rowsChangedBy(c, owner, addPayment, id)).isEqualTo(1);

            assertThat(rowsChangedBy(c, stranger, updateBill, id)).isZero();
            assertThat(rowsChangedBy(c, stranger, deletePayment, id)).isZero();
            assertThatThrownBy(() -> rowsChangedBy(c, stranger, addPayment, id))
                .isInstanceOf(SQLException.class).hasMessageContaining("row-level security");
        }
    }

    private static int rowsChangedBy(Connection c, UUID userId, String sql, UUID billId) throws SQLException {
        c.setAutoCommit(false);
        try (PreparedStatement context = c.prepareStatement(
                 "SELECT set_config('app.current_user_id', ?, true), set_config('role', 'pennyso_app', true)");
             PreparedStatement change = c.prepareStatement(sql)) {
            context.setString(1, userId.toString());
            context.execute();
            change.setObject(1, billId);
            return change.executeUpdate();
        } finally {
            c.rollback();
        }
    }
}
