package com.pennyso.backend.transaction;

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
                if (req.getAmount() != null) {
                    String amountError = validateAmount(req.getAmount());
                    if (amountError != null) {
                        return ResponseEntity.badRequest().body(Map.of("error", amountError));
                    }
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
     * Puts the current transaction under the `tenant_isolation` RLS policy
     * (V4__enforce_tenant_id_and_rls.sql). Sets the user id the policy reads, and
     * switches to `pennyso_app` (V5__app_role_for_rls.sql), because Postgres doesn't
     * apply policies to the table owner or a superuser. The `true` (is_local) scopes
     * both to this transaction, so neither leaks to the next request that reuses the
     * pooled connection. Must run inside the same @Transactional method as the
     * tenant-scoped query/write, and before it.
     */
    private void applyRlsContext(UUID userId) {
        em.createNativeQuery(
                "SELECT set_config('app.current_user_id', :uid, true), set_config('role', 'pennyso_app', true)")
            .setParameter("uid", userId.toString())
            .getSingleResult();
    }

    private String validateForCreate(TransactionRequest req) {
        if (req.getDescription() == null || req.getDescription().isBlank()) return "description is required";
        String amountError = validateAmount(req.getAmount());
        if (amountError != null) return amountError;
        if (req.getType() == null || !(req.getType().equals("income") || req.getType().equals("expense"))) {
            return "type must be 'income' or 'expense'";
        }
        if (req.getDate() == null) return "date is required";
        return null;
    }

    private static final BigDecimal MAX_AMOUNT = new BigDecimal("999999999.99");

    /** Returns an error message if amount is missing/non-positive/out of range, else null. */
    private String validateAmount(BigDecimal amount) {
        if (amount == null) return "amount is required";
        if (amount.signum() <= 0) return "amount must be greater than 0";
        if (amount.compareTo(MAX_AMOUNT) > 0) return "amount is too large";
        return null;
    }
}
