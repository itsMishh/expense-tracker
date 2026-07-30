package com.mishamath.backend.tenant;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Captor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TenantProvisioningServiceTest {

    @Mock
    private TenantRepository tenantRepo;

    @Mock
    private TenantMemberRepository memberRepo;

    @Captor
    private ArgumentCaptor<TenantEntity> tenantCaptor;

    @Captor
    private ArgumentCaptor<TenantMemberEntity> memberCaptor;

    @Test
    void provisionsAPersonalTenantWithAnOwnerMembership() {
        // Simulate what a real save does: Hibernate's UUID generator assigns an id.
        when(tenantRepo.save(any(TenantEntity.class))).thenAnswer(invocation -> {
            TenantEntity t = invocation.getArgument(0);
            t.setId(UUID.randomUUID());
            return t;
        });

        TenantProvisioningService service = new TenantProvisioningService(tenantRepo, memberRepo);
        UUID userId = UUID.randomUUID();

        UUID returnedTenantId = service.provisionPersonalTenant(userId);

        verify(tenantRepo).save(tenantCaptor.capture());
        TenantEntity savedTenant = tenantCaptor.getValue();
        assertThat(savedTenant.getName()).isEqualTo("Personal");
        assertThat(savedTenant.getType()).isEqualTo("PERSONAL");

        verify(memberRepo).save(memberCaptor.capture());
        TenantMemberEntity savedMember = memberCaptor.getValue();
        assertThat(savedMember.getTenantId()).isEqualTo(savedTenant.getId());
        assertThat(savedMember.getUserId()).isEqualTo(userId);
        assertThat(savedMember.getRole()).isEqualTo("OWNER");

        assertThat(returnedTenantId).isEqualTo(savedTenant.getId());
    }

    @Test
    void memberIsSavedAfterTenantSoItAlwaysHasAValidTenantId() {
        when(tenantRepo.save(any(TenantEntity.class))).thenAnswer(invocation -> {
            TenantEntity t = invocation.getArgument(0);
            t.setId(UUID.randomUUID());
            return t;
        });

        TenantProvisioningService service = new TenantProvisioningService(tenantRepo, memberRepo);
        service.provisionPersonalTenant(UUID.randomUUID());

        org.mockito.InOrder order = org.mockito.Mockito.inOrder(tenantRepo, memberRepo);
        order.verify(tenantRepo).save(any(TenantEntity.class));
        order.verify(memberRepo).save(any(TenantMemberEntity.class));
    }
}
