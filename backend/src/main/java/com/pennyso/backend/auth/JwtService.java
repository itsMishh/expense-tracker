package com.pennyso.backend.auth;

import com.pennyso.backend.db.DbConstants;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

@Component
public class JwtService {

    private static final String SECRET_TYPE = DbConstants.SecretType.JWT_SIGNING_KEY;

    private final SecretKey key;
    private final long expirationMillis;

    public JwtService(
            SigningSecretRepository signingSecretRepository,
            @Value("${app.jwt.expiration-minutes}") long expirationMinutes) {
        String secret = signingSecretRepository
            .findFirstBySecretTypeAndActiveTrueOrderByKeyVersionDesc(SECRET_TYPE)
            .orElseThrow(() -> new IllegalStateException(
                "No active " + SECRET_TYPE + " row in signing_secrets (customer_master DB). "
                + "Seed one directly in the database before starting the app — "
                + "see V2__add_auth_tables.sql."))
            .getSecretValue();
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.expirationMillis = expirationMinutes * 60_000L;
    }

    public String generateToken(UUID userId, String email) {
        Instant now = Instant.now();
        return Jwts.builder()
            .subject(userId.toString())
            .claim("email", email)
            .issuedAt(Date.from(now))
            .expiration(Date.from(now.plusMillis(expirationMillis)))
            .signWith(key)
            .compact();
    }

    /** Throws if the token is missing, malformed, expired, or has a bad signature. */
    public UUID validateAndGetUserId(String token) {
        Claims claims = Jwts.parser()
            .verifyWith(key)
            .build()
            .parseSignedClaims(token)
            .getPayload();
        return UUID.fromString(claims.getSubject());
    }
}
