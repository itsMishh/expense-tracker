package com.mishamath.backend.tenant;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/**
 * Maps to the `tenant_members` table added by V3__add_tenants.sql (main DB).
 * user_id is a plain UUID, not a JPA relationship — identity lives in the
 * separate customer_master database, and cross-database foreign keys aren't
 * possible in Postgres (same reasoning as V2__drop_users.sql).
 */
@Entity
@Table(name = "tenant_members")
@IdClass(TenantMemberId.class)
public class TenantMemberEntity {

    @Id
    @Column(name = "tenant_id")
    private UUID tenantId;

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Column(nullable = false)
    private String role;

    @Column(name = "joined_at")
    private Instant joinedAt;

    @PrePersist
    void onCreate() {
        if (joinedAt == null) {
            joinedAt = Instant.now();
        }
        if (role == null) {
            role = "OWNER";
        }
    }

    public UUID getTenantId() { return tenantId; }
    public void setTenantId(UUID tenantId) { this.tenantId = tenantId; }

    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }

    public String getRole() { return role; }
    public void setRole(String role) { this.role = role; }

    public Instant getJoinedAt() { return joinedAt; }
    public void setJoinedAt(Instant joinedAt) { this.joinedAt = joinedAt; }
}
