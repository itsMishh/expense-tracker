package com.pennyso.backend.bill;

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
import java.util.function.Consumer;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/bills")
public class BillController {

    private static final BigDecimal MAX_AMOUNT = new BigDecimal("999999999.99");
    private static final Pattern MONTH = Pattern.compile("[0-9]{4}-(0[1-9]|1[0-2])");
    private static final String MONTH_ERROR = "month must look like 2026-12";

    private final BillRepository repo;
    private final TenantContext tenantContext;

    public BillController(BillRepository repo, TenantContext tenantContext) {
        this.repo = repo;
        this.tenantContext = tenantContext;
    }

    @GetMapping
    @Transactional("mainTransactionManager")
    public List<BillEntity> getAll(Authentication auth) {
        return repo.findByTenantIdOrderByCreatedAt(tenantContext.enter(auth).tenantId());
    }

    @PostMapping
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> create(@RequestBody BillRequest req, Authentication auth) {
        String error = req.name() == null ? "name is required"
            : req.amount() == null ? "amount is required"
            : req.dayOfMonth() == null ? "dayOfMonth is required"
            : validate(req);
        if (error != null) return badRequest(error);

        TenantContext.Scope scope = tenantContext.enter(auth);
        BillEntity bill = new BillEntity();
        bill.setTenantId(scope.tenantId());
        bill.setUserId(scope.userId());
        apply(req, bill);
        if (req.paidMonths() != null) bill.getPaidMonths().addAll(req.paidMonths());
        return ResponseEntity.status(HttpStatus.CREATED).body(repo.save(bill));
    }

    @PutMapping("/{id}")
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> update(@PathVariable UUID id, @RequestBody BillRequest req, Authentication auth) {
        String error = validate(req);
        if (error != null) return badRequest(error);

        return repo.findByIdAndTenantId(id, tenantContext.enter(auth).tenantId())
            .<ResponseEntity<?>>map(bill -> {
                apply(req, bill);
                return ResponseEntity.ok(repo.save(bill));
            })
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> delete(@PathVariable UUID id, Authentication auth) {
        return repo.findByIdAndTenantId(id, tenantContext.enter(auth).tenantId())
            .<ResponseEntity<?>>map(bill -> {
                repo.delete(bill);
                return ResponseEntity.ok(bill);
            })
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    /** Ticks the bill as paid for a month. Ticking twice is the same as ticking once. */
    @PutMapping("/{id}/payments/{month}")
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> markPaid(@PathVariable UUID id, @PathVariable String month, Authentication auth) {
        return changePayments(id, month, auth, bill -> bill.getPaidMonths().add(month));
    }

    @DeleteMapping("/{id}/payments/{month}")
    @Transactional("mainTransactionManager")
    public ResponseEntity<?> markUnpaid(@PathVariable UUID id, @PathVariable String month, Authentication auth) {
        return changePayments(id, month, auth, bill -> bill.getPaidMonths().remove(month));
    }

    private ResponseEntity<?> changePayments(UUID id, String month, Authentication auth, Consumer<BillEntity> change) {
        if (!MONTH.matcher(month).matches()) return badRequest(MONTH_ERROR);

        return repo.lockByIdAndTenantId(id, tenantContext.enter(auth).tenantId())
            .<ResponseEntity<?>>map(bill -> {
                change.accept(bill);
                return ResponseEntity.ok(repo.save(bill));
            })
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    private static ResponseEntity<?> badRequest(String error) {
        return ResponseEntity.badRequest().body(Map.of("error", error));
    }

    private static void apply(BillRequest req, BillEntity bill) {
        if (req.name() != null) bill.setName(req.name().trim());
        if (req.amount() != null) bill.setAmount(req.amount());
        if (req.dayOfMonth() != null) bill.setDayOfMonth(req.dayOfMonth());
    }

    /** Checks the fields that are present; returns an error message, or null if they're fine. */
    private static String validate(BillRequest req) {
        if (req.name() != null) {
            if (req.name().isBlank()) return "name is required";
            if (req.name().trim().length() > 120) return "name must be 120 characters or fewer";
        }
        if (req.amount() != null) {
            if (req.amount().signum() <= 0) return "amount must be greater than zero";
            if (req.amount().compareTo(MAX_AMOUNT) > 0) return "amount is too large";
            // PostgreSQL would round the extra digits without saying so.
            if (req.amount().stripTrailingZeros().scale() > 2) return "amount can have at most 2 decimal places";
        }
        if (req.dayOfMonth() != null && (req.dayOfMonth() < 1 || req.dayOfMonth() > 31)) {
            return "dayOfMonth must be between 1 and 31";
        }
        if (req.paidMonths() != null
                && !req.paidMonths().stream().allMatch(m -> m != null && MONTH.matcher(m).matches())) {
            return MONTH_ERROR;
        }
        return null;
    }
}
