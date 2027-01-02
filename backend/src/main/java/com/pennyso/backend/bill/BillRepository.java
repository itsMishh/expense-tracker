package com.pennyso.backend.bill;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BillRepository extends JpaRepository<BillEntity, UUID> {
    List<BillEntity> findByTenantIdOrderByCreatedAt(UUID tenantId);
    Optional<BillEntity> findByIdAndTenantId(UUID id, UUID tenantId);

    /** Locks the bill, so two people ticking the same month take turns and don't collide. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM BillEntity b WHERE b.id = :id AND b.tenantId = :tenantId")
    Optional<BillEntity> lockByIdAndTenantId(UUID id, UUID tenantId);
}
