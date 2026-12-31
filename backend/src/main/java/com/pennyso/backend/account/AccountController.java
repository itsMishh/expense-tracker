package com.pennyso.backend.account;

import com.pennyso.backend.tenant.TenantContext;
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
@RequestMapping("/api/accounts")
public class AccountController {

    private static final BigDecimal MAX_BALANCE = new BigDecimal("999999999999.99");

    private final AccountRepository repo;
    private final TenantContext tenantContext;

    public AccountController(AccountRepository repo, TenantContext tenantContext) {
        this.repo = repo;
        this.tenantContext = tenantContext;
    }

    @GetMapping
    @Transactional("mainTransactionManager")
    public List<AccountEntity> getAll(Authentication auth) {
        return repo.findByTenantIdOrderByCreatedAt(tenantContext.enter(auth).tenantId());
    }

    @PostMapping
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> create(@RequestBody AccountRequest req, Authentication auth) {
        String error = req.name() == null ? "name is required"
            : req.kind() == null ? "kind is required"
            : req.type() == null ? "type is required"
            : req.balance() == null ? "balance is required"
            : validate(req);
        if (error != null) return ResponseEntity.badRequest().body(Map.of("error", error));

        TenantContext.Scope scope = tenantContext.enter(auth);
        AccountEntity account = new AccountEntity();
        account.setTenantId(scope.tenantId());
        account.setUserId(scope.userId());
        apply(req, account);
        return ResponseEntity.status(HttpStatus.CREATED).body(repo.save(account));
    }

    @PutMapping("/{id}")
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> update(@PathVariable UUID id, @RequestBody AccountRequest req, Authentication auth) {
        String error = validate(req);
        if (error != null) return ResponseEntity.badRequest().body(Map.of("error", error));

        return repo.findByIdAndTenantId(id, tenantContext.enter(auth).tenantId())
            .<ResponseEntity<?>>map(account -> {
                apply(req, account);
                return ResponseEntity.ok(repo.save(account));
            })
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> delete(@PathVariable UUID id, Authentication auth) {
        return repo.findByIdAndTenantId(id, tenantContext.enter(auth).tenantId())
            .<ResponseEntity<?>>map(account -> {
                repo.delete(account);
                return ResponseEntity.ok(account);
            })
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    private static void apply(AccountRequest req, AccountEntity account) {
        if (req.name() != null) account.setName(req.name().trim());
        if (req.kind() != null) account.setKind(req.kind());
        if (req.type() != null) account.setType(req.type().trim());
        if (req.balance() != null) account.setBalance(req.balance());
    }

    /** Checks the fields that are present; returns an error message, or null if they're fine. */
    private static String validate(AccountRequest req) {
        if (req.name() != null) {
            if (req.name().isBlank()) return "name is required";
            if (req.name().trim().length() > 120) return "name must be 120 characters or fewer";
        }
        if (req.kind() != null && !(req.kind().equals("asset") || req.kind().equals("debt"))) {
            return "kind must be 'asset' or 'debt'";
        }
        if (req.type() != null) {
            if (req.type().isBlank()) return "type is required";
            if (req.type().trim().length() > 50) return "type must be 50 characters or fewer";
        }
        if (req.balance() != null) {
            if (req.balance().abs().compareTo(MAX_BALANCE) > 0) return "balance is too large";
            // PostgreSQL would round the extra digits without saying so.
            if (req.balance().stripTrailingZeros().scale() > 2) return "balance can have at most 2 decimal places";
        }
        return null;
    }
}
