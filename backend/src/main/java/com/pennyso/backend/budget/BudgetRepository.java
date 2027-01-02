package com.pennyso.backend.budget;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BudgetRepository extends JpaRepository<BudgetEntity, UUID> {
    List<BudgetEntity> findByTenantIdOrderByCreatedAt(UUID tenantId);
    Optional<BudgetEntity> findByIdAndTenantId(UUID id, UUID tenantId);
}
