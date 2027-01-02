package com.pennyso.backend.budget;

import com.pennyso.backend.db.DbConstants;
import com.pennyso.backend.tenant.TenantContext;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/budgets")
public class BudgetController {

    private static final BigDecimal MAX_LIMIT = new BigDecimal(DbConstants.Limits.BUDGET_LIMIT_MAX);

    private final BudgetRepository repo;
    private final TenantContext tenantContext;

    public BudgetController(BudgetRepository repo, TenantContext tenantContext) {
        this.repo = repo;
        this.tenantContext = tenantContext;
    }

    @GetMapping
    @Transactional("mainTransactionManager")
    public List<BudgetEntity> getAll(Authentication auth) {
        return repo.findByTenantIdOrderByCreatedAt(tenantContext.enter(auth).tenantId());
    }

    @PostMapping
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> create(@RequestBody BudgetRequest req, Authentication auth) {
        String error = req.category() == null ? "category is required"
            : req.limit() == null ? "limit is required"
            : req.period() == null ? "period is required"
            : validate(req);
        if (error != null) return ResponseEntity.badRequest().body(Map.of("error", error));

        TenantContext.Scope scope = tenantContext.enter(auth);
        BudgetEntity budget = new BudgetEntity();
        budget.setTenantId(scope.tenantId());
        budget.setUserId(scope.userId());
        apply(req, budget);
        return ResponseEntity.status(HttpStatus.CREATED).body(repo.save(budget));
    }

    @PutMapping("/{id}")
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> update(@PathVariable UUID id, @RequestBody BudgetRequest req, Authentication auth) {
        String error = validate(req);
        if (error != null) return ResponseEntity.badRequest().body(Map.of("error", error));

        return repo.findByIdAndTenantId(id, tenantContext.enter(auth).tenantId())
            .<ResponseEntity<?>>map(budget -> {
                apply(req, budget);
                return ResponseEntity.ok(repo.save(budget));
            })
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> delete(@PathVariable UUID id, Authentication auth) {
        return repo.findByIdAndTenantId(id, tenantContext.enter(auth).tenantId())
            .<ResponseEntity<?>>map(budget -> {
                repo.delete(budget);
                return ResponseEntity.ok(budget);
            })
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    /**
     * A second envelope for a category. Only the database can tell when two requests arrive
     * together, so there's no check before saving: its constraint is the one rule.
     */
    @ExceptionHandler
    ResponseEntity<?> duplicateCategory(DataIntegrityViolationException e) {
        if (e.getCause() instanceof ConstraintViolationException cause
                && "budgets_one_per_category".equals(cause.getConstraintName())) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of("error", "an envelope already exists for this category"));
        }
        throw e;
    }

    private static void apply(BudgetRequest req, BudgetEntity budget) {
        if (req.category() != null) budget.setCategory(req.category().trim());
        if (req.limit() != null) budget.setLimit(req.limit());
        if (req.period() != null) budget.setPeriod(req.period());
    }

    /** Checks the fields that are present; returns an error message, or null if they're fine. */
    private static String validate(BudgetRequest req) {
        if (req.category() != null) {
            if (req.category().isBlank()) return "category is required";
            if (req.category().trim().length() > DbConstants.Limits.BUDGET_CATEGORY_MAX) {
                return "category must be " + DbConstants.Limits.BUDGET_CATEGORY_MAX + " characters or fewer";
            }
        }
        if (req.limit() != null) {
            if (req.limit().signum() <= 0) return "limit must be greater than zero";
            if (req.limit().compareTo(MAX_LIMIT) > 0) return "limit must be 1,000,000 or less";
            // PostgreSQL would round the extra digits without saying so.
            if (req.limit().stripTrailingZeros().scale() > 2) return "limit can have at most 2 decimal places";
        }
        if (req.period() != null && !DbConstants.BudgetPeriod.ALL.contains(req.period())) {
            return "period must be '" + DbConstants.BudgetPeriod.MONTHLY
                + "' or '" + DbConstants.BudgetPeriod.WEEKLY + "'";
        }
        return null;
    }
}
