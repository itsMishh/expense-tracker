package com.pennyso.backend.tenant;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/** Puts the current database transaction in the signed-in user's tenant. */
@Component
public class TenantContext {

    public record Scope(UUID userId, UUID tenantId) {}

    private final TenantMemberRepository tenantMemberRepo;

    @PersistenceContext(unitName = "main")
    private EntityManager em;

    public TenantContext(TenantMemberRepository tenantMemberRepo) {
        this.tenantMemberRepo = tenantMemberRepo;
    }

    /**
     * Puts the current transaction under the `tenant_isolation` RLS policies
     * (V4__enforce_tenant_id_and_rls.sql, V6__add_accounts.sql, V7__add_bills.sql,
     * V8__add_budgets.sql). Sets the user id the policies read, and switches to `pennyso_app` (V5__app_role_for_rls.sql), because
     * Postgres doesn't apply policies to the table owner or a superuser. The `true`
     * (is_local) scopes both to this transaction, so neither leaks to the next request
     * that reuses the pooled connection.
     *
     * Call it before any tenant-scoped query or write. MANDATORY makes calling it outside
     * a @Transactional method fail, where the setting would otherwise be lost silently.
     *
     * V1 assumes exactly one tenant per user (see TenantMemberRepository). Throws if a
     * user somehow has none, which should only happen for accounts that predate tenant
     * provisioning; there's no automatic backfill yet.
     */
    @Transactional(transactionManager = "mainTransactionManager", propagation = Propagation.MANDATORY)
    public Scope enter(Authentication auth) {
        UUID userId = (UUID) auth.getPrincipal();
        em.createNativeQuery(
                "SELECT set_config('app.current_user_id', :uid, true), set_config('role', 'pennyso_app', true)")
            .setParameter("uid", userId.toString())
            .getSingleResult();
        UUID tenantId = tenantMemberRepo.findFirstByUserId(userId)
            .map(TenantMemberEntity::getTenantId)
            .orElseThrow(() -> new IllegalStateException("no tenant provisioned for user " + userId));
        return new Scope(userId, tenantId);
    }
}
