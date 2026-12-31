package com.pennyso.backend.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AccountRepository extends JpaRepository<AccountEntity, UUID> {
    List<AccountEntity> findByTenantIdOrderByCreatedAt(UUID tenantId);
    Optional<AccountEntity> findByIdAndTenantId(UUID id, UUID tenantId);
}
