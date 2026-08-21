package com.pennyso.backend.transaction;

import com.pennyso.backend.db.DbConstants;
import com.pennyso.backend.tenant.TenantMemberEntity;
import com.pennyso.backend.tenant.TenantMemberRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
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
@RequestMapping("/api/transactions")
public class TransactionController {

    private final TransactionRepository repo;
    private final TenantMemberRepository tenantMemberRepo;

    @PersistenceContext(unitName = "main")
    private EntityManager em;

    public TransactionController(TransactionRepository repo, TenantMemberRepository tenantMemberRepo) {
        this.repo = repo;
        this.tenantMemberRepo = tenantMemberRepo;
    }

    @GetMapping
    @Transactional("mainTransactionManager")
    public List<TransactionEntity> getAll(Authentication auth) {
        UUID uid = userId(auth);
        applyRlsContext(uid);
        return repo.findByTenantIdOrderByCreatedAtDesc(resolveTenantId(uid));
    }

    @PostMapping
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> create(@RequestBody TransactionRequest req, Authentication auth) {
        String validationError = validateForCreate(req);
        if (validationError != null) {
            return ResponseEntity.badRequest().body(Map.of("error", validationError));
        }

        UUID uid = userId(auth);
        applyRlsContext(uid);
        UUID tenantId = resolveTenantId(uid);

        TransactionEntity tx = new TransactionEntity();
        tx.setUserId(uid);
        tx.setTenantId(tenantId);
        tx.setDescription(req.getDescription().trim());
        tx.setAmount(req.getAmount());
        tx.setType(req.getType());
        tx.setCategory(req.getCategory());
        tx.setDate(req.getDate());

        TransactionEntity saved = repo.save(tx);
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    @PutMapping("/{id}")
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> update(@PathVariable UUID id, @RequestBody TransactionRequest req, Authentication auth) {
        UUID uid = userId(auth);
        applyRlsContext(uid);
        UUID tenantId = resolveTenantId(uid);
        return repo.findById(id)
            .filter(tx -> tenantId.equals(tx.getTenantId()))
            .<ResponseEntity<?>>map(tx -> {
                String validationError = validateForUpdate(req);
                if (validationError != null) {
                    return ResponseEntity.badRequest().body(Map.of("error", validationError));
                }
                if (req.getDescription() != null) tx.setDescription(req.getDescription().trim());
                if (req.getAmount() != null) tx.setAmount(req.getAmount());
                if (req.getType() != null) tx.setType(req.getType());
                if (req.getCategory() != null) tx.setCategory(req.getCategory());
                if (req.getDate() != null) tx.setDate(req.getDate());
                return ResponseEntity.ok(repo.save(tx));
            })
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> delete(@PathVariable UUID id, Authentication auth) {
        UUID uid = userId(auth);
        applyRlsContext(uid);
        UUID tenantId = resolveTenantId(uid);
        return repo.findById(id)
            .filter(tx -> tenantId.equals(tx.getTenantId()))
            .map(tx -> {
                repo.deleteById(id);
                return ResponseEntity.ok(tx);
            })
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    private UUID userId(Authentication auth) {
        return (UUID) auth.getPrincipal();
    }

    /**
     * V1 assumes exactly one tenant per user (see TenantMemberRepository).
     * Throws if a user somehow has none — should only happen for accounts
     * that predate tenant provisioning; there's no automatic backfill yet.
     */
    private UUID resolveTenantId(UUID userId) {
        return tenantMemberRepo.findFirstByUserId(userId)
            .map(TenantMemberEntity::getTenantId)
            .orElseThrow(() -> new IllegalStateException("no tenant provisioned for user " + userId));
    }

    /**
     * Sets the Postgres session variable the `tenant_isolation` RLS policy
     * (V4__enforce_tenant_id_and_rls.sql) reads via current_setting(). Uses
     * set_config(..., true) — the `true` (is_local) scopes it to the current
     * transaction, so it never leaks to the next request that reuses this
     * pooled connection. Must run inside the same @Transactional method that
     * performs the tenant-scoped query/write, before that query/write runs.
     */
    private void applyRlsContext(UUID userId) {
        em.createNativeQuery("SELECT set_config('app.current_user_id', :uid, true)")
            .setParameter("uid", userId.toString())
            .getSingleResult();
    }

    private String validateForCreate(TransactionRequest req) {
        if (req.getDescription() == null || req.getDescription().isBlank()) return "description is required";
        String descriptionError = validateDescription(req.getDescription());
        if (descriptionError != null) return descriptionError;
        String amountError = validateAmount(req.getAmount());
        if (amountError != null) return amountError;
        if (!DbConstants.TransactionType.isValid(req.getType())) {
            return "type must be '" + DbConstants.TransactionType.INCOME
                + "' or '" + DbConstants.TransactionType.EXPENSE + "'";
        }
        String categoryError = validateCategory(req.getCategory());
        if (categoryError != null) return categoryError;
        if (req.getDate() == null) return "date is required";
        return null;
    }

    /**
     * Merge-patch semantics: only fields actually present in the body are checked,
     * since a null one means "leave unchanged". Blank-but-present values are still
     * rejected — clearing a required column is not an update, it is a broken row.
     */
    private String validateForUpdate(TransactionRequest req) {
        if (req.getDescription() != null) {
            if (req.getDescription().isBlank()) return "description cannot be blank";
            String descriptionError = validateDescription(req.getDescription());
            if (descriptionError != null) return descriptionError;
        }
        if (req.getAmount() != null) {
            String amountError = validateAmount(req.getAmount());
            if (amountError != null) return amountError;
        }
        if (req.getType() != null && !DbConstants.TransactionType.isValid(req.getType())) {
            return "type must be '" + DbConstants.TransactionType.INCOME
                + "' or '" + DbConstants.TransactionType.EXPENSE + "'";
        }
        String categoryError = validateCategory(req.getCategory());
        if (categoryError != null) return categoryError;
        return null;
    }

    private static final BigDecimal MAX_AMOUNT =
        new BigDecimal(DbConstants.Limits.TRANSACTION_AMOUNT_MAX);

    /** Returns an error message if amount is missing/non-positive/out of range, else null. */
    private String validateAmount(BigDecimal amount) {
        if (amount == null) return "amount is required";
        if (amount.signum() <= 0) return "amount must be greater than 0";
        if (amount.compareTo(MAX_AMOUNT) > 0) return "amount is too large";
        return null;
    }

    /**
     * Length is checked against the column width rather than left to the database:
     * a value past VARCHAR(255) is a bad request, not a server fault, and Postgres
     * would otherwise reject it as a constraint violation that surfaces as a 500.
     * Trimmed first, because that is what create/update actually store.
     */
    private String validateDescription(String description) {
        if (description.trim().length() > DbConstants.Limits.TRANSACTION_DESCRIPTION_MAX) {
            return "description must be " + DbConstants.Limits.TRANSACTION_DESCRIPTION_MAX
                + " characters or fewer";
        }
        return null;
    }

    /** Same reasoning as validateDescription — category is a free-text column, but a bounded one. */
    private String validateCategory(String category) {
        if (category != null && category.length() > DbConstants.Limits.TRANSACTION_CATEGORY_MAX) {
            return "category must be " + DbConstants.Limits.TRANSACTION_CATEGORY_MAX
                + " characters or fewer";
        }
        return null;
    }
}
