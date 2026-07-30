package com.mishamath.backend.auth;

import io.jsonwebtoken.JwtException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class JwtServiceTest {

    @Mock
    private SigningSecretRepository signingSecretRepository;

    private JwtService newService(long expirationMinutes) {
        SigningSecretEntity secret = new SigningSecretEntity();
        // 32+ bytes required for HS256/512 — matches the real seeded key's length class.
        setSecretValue(secret, "test-only-signing-key-not-for-real-use-1234567890");
        when(signingSecretRepository.findFirstBySecretTypeAndActiveTrueOrderByKeyVersionDesc("JWT_SIGNING_KEY"))
            .thenReturn(Optional.of(secret));
        return new JwtService(signingSecretRepository, expirationMinutes);
    }

    // SigningSecretEntity has no public setter for secretValue (read-only entity by
    // design — see its class comment), so tests set it via reflection instead of
    // widening the production API just for test convenience.
    private void setSecretValue(SigningSecretEntity entity, String value) {
        try {
            var field = SigningSecretEntity.class.getDeclaredField("secretValue");
            field.setAccessible(true);
            field.set(entity, value);
        } catch (ReflectiveOperationException e) {
            throw new RuntimeException(e);
        }
    }

    @Test
    void generatedTokenValidatesBackToTheSameUserId() {
        JwtService service = newService(60);
        UUID userId = UUID.randomUUID();

        String token = service.generateToken(userId, "user@example.com");

        assertThat(service.validateAndGetUserId(token)).isEqualTo(userId);
    }

    @Test
    void expiredTokenIsRejected() throws InterruptedException {
        JwtService service = newService(0); // expires essentially immediately
        String token = service.generateToken(UUID.randomUUID(), "user@example.com");
        Thread.sleep(50); // ensure wall-clock time has actually moved past expiration

        assertThatThrownBy(() -> service.validateAndGetUserId(token))
            .isInstanceOf(JwtException.class);
    }

    @Test
    void malformedTokenIsRejected() {
        JwtService service = newService(60);

        assertThatThrownBy(() -> service.validateAndGetUserId("not-a-real-jwt"))
            .isInstanceOf(JwtException.class);
    }

    @Test
    void tokenSignedWithADifferentKeyIsRejected() {
        JwtService serviceA = newService(60);
        String tokenFromA = serviceA.generateToken(UUID.randomUUID(), "user@example.com");

        SigningSecretRepository otherRepo = org.mockito.Mockito.mock(SigningSecretRepository.class);
        SigningSecretEntity otherSecret = new SigningSecretEntity();
        setSecretValue(otherSecret, "a-completely-different-signing-key-1234567890ABCDEF");
        when(otherRepo.findFirstBySecretTypeAndActiveTrueOrderByKeyVersionDesc("JWT_SIGNING_KEY"))
            .thenReturn(Optional.of(otherSecret));
        JwtService serviceB = new JwtService(otherRepo, 60);

        assertThatThrownBy(() -> serviceB.validateAndGetUserId(tokenFromA))
            .isInstanceOf(JwtException.class);
    }

    @Test
    void constructorThrowsWhenNoActiveSigningKeyExists() {
        when(signingSecretRepository.findFirstBySecretTypeAndActiveTrueOrderByKeyVersionDesc("JWT_SIGNING_KEY"))
            .thenReturn(Optional.empty());

        assertThatThrownBy(() -> new JwtService(signingSecretRepository, 60))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("signing_secrets");
    }
}
