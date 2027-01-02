package com.pennyso.backend.budget;

import com.pennyso.backend.support.AbstractIntegrationTest;
import com.pennyso.backend.support.PostgresTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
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

/** /api/budgets over real HTTP: CRUD, one envelope per category, validation, and isolation between tenants. */
class BudgetApiTest extends AbstractIntegrationTest {

    private static final String DUPLICATE = "an envelope already exists for this category";

    private static Map<String, Object> payload(String category, Object limit, String period) {
        Map<String, Object> payload = new HashMap<>(); // allows null, for the required-field tests
        payload.put("category", category);
        payload.put("limit", limit);
        payload.put("period", period);
        return payload;
    }

    private ResponseEntity<Map> create(String token, Map<String, Object> payload) {
        return rest.exchange("/api/budgets", POST, authed(token, payload), Map.class);
    }

    private ResponseEntity<Map> update(String token, String id, Map<String, Object> payload) {
        return rest.exchange("/api/budgets/" + id, PUT, authed(token, payload), Map.class);
    }

    private ResponseEntity<Map> delete(String token, String id) {
        return rest.exchange("/api/budgets/" + id, DELETE, authed(token), Map.class);
    }

    private String createFood(String token) {
        ResponseEntity<Map> created = create(token, payload("Food", "500.50", "monthly"));
        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return (String) created.getBody().get("id");
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> list(String token) {
        ResponseEntity<List> response = rest.exchange("/api/budgets", GET, authed(token), List.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    private void assertRejected(Map<String, Object> payload, String error) {
        ResponseEntity<Map> response = create(newUserToken(), payload);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("error", error);
    }

    private static void assertDuplicate(ResponseEntity<Map> response) {
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("error", DUPLICATE);
    }

    @Test
    void rejectsARequestWithNoToken() {
        assertThat(rest.exchange("/api/budgets", GET, HttpEntity.EMPTY, String.class).getStatusCode())
            .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void savesBudgetsAndListsThemInTheOrderAdded() {
        String token = newUserToken();
        createFood(token);
        create(token, payload("  Transport  ", "1000000", "weekly"));

        List<Map<String, Object>> budgets = list(token);
        assertThat(budgets).extracting(b -> b.get("category")).containsExactly("Food", "Transport");
        assertThat(budgets).extracting(b -> b.get("limit")).containsExactly(500.50, 1000000.00);
        assertThat(budgets).extracting(b -> b.get("period")).containsExactly("monthly", "weekly");
        assertThat(budgets.get(0)).containsKey("createdAt").doesNotContainKey("tenantId");
    }

    @Test
    void allowsOneEnvelopePerCategoryWhateverThePeriod() {
        String token = newUserToken();
        createFood(token);

        assertDuplicate(create(token, payload("Food", "20", "weekly")));
        assertDuplicate(create(token, payload(" Food ", "20", "monthly")));
        assertThat(list(token)).hasSize(1).first().satisfies(b -> assertThat(b)
            .containsEntry("limit", 500.50).containsEntry("period", "monthly"));

        createFood(newUserToken()); // another account can have its own
    }

    @Test
    void addingTheSameCategoryAtTheSameTimeSavesItOnce() {
        String token = newUserToken();

        List<Integer> statuses = IntStream.range(0, 8).parallel()
            .mapToObj(i -> create(token, payload("Food", "500", "monthly")).getStatusCode().value())
            .toList();

        assertThat(statuses).containsOnlyOnce(201).containsOnly(201, 409);
        assertThat(list(token)).hasSize(1);
    }

    @Test
    void updatesOnlyTheFieldsPresent() {
        String token = newUserToken();
        String id = createFood(token);

        assertThat(update(token, id, Map.of("limit", "650")).getBody()).containsEntry("limit", 650);
        assertThat(list(token).get(0)).containsEntry("category", "Food").containsEntry("limit", 650.00)
            .containsEntry("period", "monthly");

        update(token, id, Map.of("period", "weekly"));
        assertThat(list(token).get(0)).containsEntry("limit", 650.00).containsEntry("period", "weekly");
    }

    @Test
    void rejectsAnUpdateThatIsInvalidOrWouldDuplicateACategory() {
        String token = newUserToken();
        createFood(token);
        String id = (String) create(token, payload("Transport", "80", "monthly")).getBody().get("id");

        assertDuplicate(update(token, id, Map.of("category", "Food")));
        assertThat(update(token, id, Map.of("limit", "0")).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(list(token).get(1)).containsEntry("category", "Transport").containsEntry("limit", 80.00);
    }

    @Test
    void aDeletedBudgetCanBeAddedBack() {
        String token = newUserToken();
        String id = createFood(token);

        ResponseEntity<Map> deleted = delete(token, id);
        assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(list(token)).isEmpty();
        assertThat(delete(token, id).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

        createFood(token);
        assertThat(list(token)).hasSize(1);
    }

    @Test
    void rejectsMissingOrUnusableFields() {
        assertRejected(payload(null, "1", "monthly"), "category is required");
        assertRejected(payload("  ", "1", "monthly"), "category is required");
        assertRejected(payload("x".repeat(51), "1", "monthly"), "category must be 50 characters or fewer");
        assertRejected(payload("Food", null, "monthly"), "limit is required");
        assertRejected(payload("Food", "0", "monthly"), "limit must be greater than zero");
        assertRejected(payload("Food", "-5", "monthly"), "limit must be greater than zero");
        assertRejected(payload("Food", "1000000.01", "monthly"), "limit must be 1,000,000 or less");
        assertRejected(payload("Food", "1.005", "monthly"), "limit can have at most 2 decimal places");
        assertRejected(payload("Food", "1", null), "period is required");
        assertRejected(payload("Food", "1", "yearly"), "period must be 'monthly' or 'weekly'");
    }

    @Test
    void oneTenantCannotSeeChangeOrDeleteAnothersBudgets() {
        String alice = newUserToken();
        String bob = newUserToken();
        String id = createFood(alice);

        assertThat(list(bob)).isEmpty();
        assertThat(update(bob, id, Map.of("limit", "1")).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(delete(bob, id).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(list(alice)).hasSize(1).first().satisfies(b -> assertThat(b).containsEntry("limit", 500.50));
    }

    /** Skips the controller, so only the database's own rules can hide or refuse the rows. */
    @Test
    void theDatabaseItselfIsolatesTenantsAndRefusesDuplicates() throws Exception {
        UUID id = UUID.fromString(createFood(newUserToken()));

        try (Connection c = PostgresTestSupport.connect("mishamath")) {
            UUID owner;
            try (PreparedStatement ps = c.prepareStatement("SELECT user_id FROM budgets WHERE id = ?")) {
                ps.setObject(1, id);
                try (ResultSet rs = ps.executeQuery()) {
                    assertThat(rs.next()).isTrue();
                    owner = rs.getObject(1, UUID.class);
                }
            }
            UUID stranger = UUID.randomUUID();
            String update = "UPDATE budgets SET limit_amount = 1 WHERE id = ?";
            // The subquery has to read tenant_members: budgets itself is hidden from a stranger.
            String insert = "INSERT INTO budgets (tenant_id, user_id, category, limit_amount, period) "
                + "SELECT tenant_id, user_id, '%s', 1, 'weekly' FROM tenant_members WHERE user_id = ?";

            assertThat(rowsChangedBy(c, owner, update, id)).isEqualTo(1);
            assertThat(rowsChangedBy(c, owner, insert.formatted("Transport"), owner)).isEqualTo(1);
            assertThatThrownBy(() -> rowsChangedBy(c, owner, insert.formatted("Food"), owner))
                .isInstanceOf(SQLException.class).hasMessageContaining("budgets_one_per_category");

            assertThat(rowsChangedBy(c, stranger, update, id)).isZero();
            assertThatThrownBy(() -> rowsChangedBy(c, stranger, insert.formatted("Transport"), owner))
                .isInstanceOf(SQLException.class).hasMessageContaining("row-level security");
        }
    }

    private static int rowsChangedBy(Connection c, UUID userId, String sql, UUID param) throws SQLException {
        c.setAutoCommit(false);
        try (PreparedStatement context = c.prepareStatement(
                 "SELECT set_config('app.current_user_id', ?, true), set_config('role', 'pennyso_app', true)");
             PreparedStatement change = c.prepareStatement(sql)) {
            context.setString(1, userId.toString());
            context.execute();
            change.setObject(1, param);
            return change.executeUpdate();
        } finally {
            c.rollback();
        }
    }
}
