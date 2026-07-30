package com.mishamath.backend.tenant;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface TenantMemberRepository extends JpaRepository<TenantMemberEntity, TenantMemberId> {
    /**
     * V1 assumes exactly one tenant per user (the auto-provisioned PERSONAL
     * tenant from signup), so "first" is enough. Once Phase 4 (shared
     * households) lets a user belong to more than one tenant, callers that
     * need a specific tenant will have to pass a tenant_id explicitly instead
     * of relying on this method.
     */
    Optional<TenantMemberEntity> findFirstByUserId(UUID userId);
}
