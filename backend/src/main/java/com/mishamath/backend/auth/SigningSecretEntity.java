package com.mishamath.backend.auth;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/**
 * Maps to signing_secrets (V2__add_auth_tables.sql). Read-only from the app's
 * side on purpose — rows are seeded/rotated directly against the DB per
 * environment, never through application code or a committed migration.
 */
@Entity
@Table(name = "signing_secrets")
public class SigningSecretEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "secret_type", nullable = false)
    private String secretType;

    @Column(name = "key_version", nullable = false)
    private int keyVersion;

    @Column(name = "secret_value", nullable = false)
    private String secretValue;

    @Column(nullable = false)
    private boolean active;

    @Column(name = "created_at")
    private Instant createdAt;

    public UUID getId() { return id; }
    public String getSecretType() { return secretType; }
    public int getKeyVersion() { return keyVersion; }
    public String getSecretValue() { return secretValue; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }
}
