package com.mishamath.backend.tenant;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/**
 * Maps to the `tenants` table added by V3__add_tenants.sql (main DB).
 * Every user gets a default PERSONAL tenant on signup (Decision #41,
 * documentation/PROJECT_LOG.md); HOUSEHOLD/ORGANIZATION are the zero-migration
 * path to Roadmap Phase 4 (collaborative household budgeting) — not used yet.
 */
@Entity
@Table(name = "tenants")
public class TenantEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private String type;

    @Column(name = "created_at")
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
        if (type == null) {
            type = "PERSONAL";
        }
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getType() { return type; }
    public void setType(String type) { this.type = type; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
