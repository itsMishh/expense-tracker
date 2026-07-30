package com.mishamath.backend.auth;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface SigningSecretRepository extends JpaRepository<SigningSecretEntity, UUID> {
    Optional<SigningSecretEntity> findFirstBySecretTypeAndActiveTrueOrderByKeyVersionDesc(String secretType);
}
