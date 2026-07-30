package com.mishamath.backend.tenant;

import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

/**
 * Composite key class for TenantMemberEntity's (tenant_id, user_id) primary key.
 * Used via @IdClass rather than @EmbeddedId to keep the entity's plain UUID
 * fields (simpler repository query derivation, e.g. findFirstByUserId).
 */
public class TenantMemberId implements Serializable {

    private UUID tenantId;
    private UUID userId;

    public TenantMemberId() {}

    public TenantMemberId(UUID tenantId, UUID userId) {
        this.tenantId = tenantId;
        this.userId = userId;
    }

    public UUID getTenantId() { return tenantId; }
    public void setTenantId(UUID tenantId) { this.tenantId = tenantId; }

    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof TenantMemberId)) return false;
        TenantMemberId that = (TenantMemberId) o;
        return Objects.equals(tenantId, that.tenantId) && Objects.equals(userId, that.userId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(tenantId, userId);
    }
}
