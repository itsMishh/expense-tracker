package com.pennyso.backend.tenant;

import com.pennyso.backend.db.DbConstants;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Creates the default PERSONAL tenant + OWNER membership every user needs on
 * signup (Decision #41, documentation/PROJECT_LOG.md). Lives in the main
 * datasource because tenants/tenant_members are financial-domain tables, not
 * identity — called from AuthController.signup() after the user row is
 * committed in customer_master.
 *
 * Not atomic with the customer_master user insert: Postgres has no
 * cross-database transactions, so if this fails after the user row is
 * already saved, the account exists but has no tenant. AuthController
 * surfaces that as a signup failure rather than returning a broken account.
 */
@Service
public class TenantProvisioningService {

    private final TenantRepository tenantRepo;
    private final TenantMemberRepository memberRepo;

    public TenantProvisioningService(TenantRepository tenantRepo, TenantMemberRepository memberRepo) {
        this.tenantRepo = tenantRepo;
        this.memberRepo = memberRepo;
    }

    @Transactional("mainTransactionManager")
    public UUID provisionPersonalTenant(UUID userId) {
        TenantEntity tenant = new TenantEntity();
        tenant.setName("Personal");
        tenant.setType(DbConstants.TenantType.PERSONAL);
        tenant = tenantRepo.save(tenant);

        TenantMemberEntity member = new TenantMemberEntity();
        member.setTenantId(tenant.getId());
        member.setUserId(userId);
        member.setRole(DbConstants.TenantRole.OWNER);
        memberRepo.save(member);

        return tenant.getId();
    }
}
