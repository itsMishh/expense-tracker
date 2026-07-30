package com.mishamath.backend.auth;

import com.mishamath.backend.tenant.TenantProvisioningService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthControllerTest {

    @Mock
    private UserRepository userRepo;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private JwtService jwtService;

    @Mock
    private TenantProvisioningService tenantProvisioningService;

    private AuthController controller;

    @BeforeEach
    void setUp() {
        // AuthController's constructor calls encode() once for the timing-safe dummy
        // hash — needed by every test, not just the ones that hit that code path.
        when(passwordEncoder.encode(anyString())).thenReturn("hashed");
        controller = new AuthController(userRepo, passwordEncoder, jwtService, tenantProvisioningService);
    }

    private static AuthRequest request(String email, String password) {
        AuthRequest req = new AuthRequest();
        req.setEmail(email);
        req.setPassword(password);
        return req;
    }

    // --- signup ---

    @Test
    void signupRejectsInvalidEmail() {
        ResponseEntity<?> response = controller.signup(request("not-an-email", "password123"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        verifyNoInteractions(jwtService, tenantProvisioningService);
    }

    @Test
    void signupRejectsShortPassword() {
        ResponseEntity<?> response = controller.signup(request("user@example.com", "short"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        verifyNoInteractions(jwtService, tenantProvisioningService);
    }

    @Test
    void signupRejectsAlreadyRegisteredEmail() {
        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(new UserEntity()));

        ResponseEntity<?> response = controller.signup(request("user@example.com", "password123"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        verify(userRepo, never()).save(any());
    }

    @Test
    void signupNormalizesEmailAndReturnsAToken() {
        UUID userId = UUID.randomUUID();
        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.empty());
        when(userRepo.save(any(UserEntity.class))).thenAnswer(inv -> {
            UserEntity u = inv.getArgument(0);
            u.setId(userId);
            return u;
        });
        when(jwtService.generateToken(userId, "user@example.com")).thenReturn("fake-jwt");

        // Mixed case + surrounding whitespace — controller must normalize before any lookup.
        ResponseEntity<?> response = controller.signup(request(" USER@Example.com ", "password123"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        AuthResponse body = (AuthResponse) response.getBody();
        assertThat(body).isNotNull();
        assertThat(body.getToken()).isEqualTo("fake-jwt");
        assertThat(body.getEmail()).isEqualTo("user@example.com");
        verify(tenantProvisioningService).provisionPersonalTenant(userId);
    }

    @Test
    void signupFailsTheRequestWhenTenantProvisioningThrows() {
        UUID userId = UUID.randomUUID();
        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.empty());
        when(userRepo.save(any(UserEntity.class))).thenAnswer(inv -> {
            UserEntity u = inv.getArgument(0);
            u.setId(userId);
            return u;
        });
        when(tenantProvisioningService.provisionPersonalTenant(userId))
            .thenThrow(new RuntimeException("main DB unreachable"));

        ResponseEntity<?> response = controller.signup(request("user@example.com", "password123"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        // The user row was already committed in customer_master (can't be rolled back
        // atomically — see TenantProvisioningService's class comment) but no token is
        // ever handed out for an account that can't actually use the app.
        verify(userRepo).save(any(UserEntity.class));
        verify(jwtService, never()).generateToken(any(), any());
    }

    // --- login ---

    @Test
    void loginSucceedsWithCorrectPassword() {
        UUID userId = UUID.randomUUID();
        UserEntity user = new UserEntity();
        user.setId(userId);
        user.setEmail("user@example.com");
        user.setPasswordHash("stored-hash");
        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("password123", "stored-hash")).thenReturn(true);
        when(jwtService.generateToken(userId, "user@example.com")).thenReturn("fake-jwt");

        ResponseEntity<?> response = controller.login(request("user@example.com", "password123"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(((AuthResponse) response.getBody()).getToken()).isEqualTo("fake-jwt");
    }

    @Test
    void loginRejectsWrongPassword() {
        UserEntity user = new UserEntity();
        user.setPasswordHash("stored-hash");
        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("wrong-password", "stored-hash")).thenReturn(false);

        ResponseEntity<?> response = controller.login(request("user@example.com", "wrong-password"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void loginOnNonexistentEmailStillRunsAPasswordCheck() {
        // Timing-safe behavior (Bug #18 in PROJECT_LOG.md): a nonexistent email must
        // still run passwordEncoder.matches() against *some* hash, so response time
        // doesn't leak whether the account exists by short-circuiting early.
        when(userRepo.findByEmail("ghost@example.com")).thenReturn(Optional.empty());
        when(passwordEncoder.matches(eq("whatever"), anyString())).thenReturn(false);

        ResponseEntity<?> response = controller.login(request("ghost@example.com", "whatever"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(passwordEncoder).matches(eq("whatever"), anyString());
    }
}
