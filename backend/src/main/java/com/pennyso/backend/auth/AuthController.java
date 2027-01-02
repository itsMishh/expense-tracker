package com.pennyso.backend.auth;

import com.pennyso.backend.db.DbConstants;
import com.pennyso.backend.tenant.TenantProvisioningService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final UserRepository userRepo;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final TenantProvisioningService tenantProvisioningService;

    // Used to burn roughly the same BCrypt cost when the email doesn't exist,
    // so login response time doesn't reveal whether an account is registered.
    private final String dummyHash;

    public AuthController(
            UserRepository userRepo,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            TenantProvisioningService tenantProvisioningService) {
        this.userRepo = userRepo;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.tenantProvisioningService = tenantProvisioningService;
        this.dummyHash = passwordEncoder.encode("not-a-real-password-timing-guard");
    }

    @PostMapping("/signup")
    public ResponseEntity<?> signup(@RequestBody AuthRequest req) {
        String email = req.getEmail() == null ? "" : req.getEmail().trim().toLowerCase();
        String password = req.getPassword();

        if (email.isBlank() || !email.contains("@")) {
            return ResponseEntity.badRequest().body(Map.of("error", "a valid email is required"));
        }
        // users.email is VARCHAR(255); past that the insert fails at the database
        // rather than here, which would surface to the caller as a 500.
        if (email.length() > DbConstants.Limits.EMAIL_MAX) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "email must be " + DbConstants.Limits.EMAIL_MAX + " characters or fewer"));
        }
        if (password == null || password.length() < 8) {
            return ResponseEntity.badRequest().body(Map.of("error", "password must be at least 8 characters"));
        }
        if (userRepo.findByEmail(email).isPresent()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "that email is already registered"));
        }

        UserEntity user = new UserEntity();
        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode(password));
        UserEntity saved = userRepo.save(user);

        try {
            tenantProvisioningService.provisionPersonalTenant(saved.getId());
        } catch (Exception e) {
            // The auth account is now saved in customer_master, but has no tenant to
            // own transactions/budgets in the main DB — Postgres has no cross-database
            // transactions, so this can't be rolled back atomically with the insert
            // above. Surface it as a failed signup instead of handing back a token
            // for an account that can't actually use the app.
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", "signup could not be completed, please try again or contact support"));
        }

        String token = jwtService.generateToken(saved.getId(), saved.getEmail());
        return ResponseEntity.status(HttpStatus.CREATED).body(new AuthResponse(token, saved.getEmail()));
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody AuthRequest req) {
        String email = req.getEmail() == null ? "" : req.getEmail().trim().toLowerCase();
        String password = req.getPassword() == null ? "" : req.getPassword();

        Optional<UserEntity> userOpt = userRepo.findByEmail(email);
        String hashToCheck = userOpt.map(u -> u.getPasswordHash()).orElse(dummyHash);
        boolean passwordMatches = passwordEncoder.matches(password, hashToCheck);
        if (userOpt.isEmpty() || !passwordMatches) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "invalid email or password"));
        }

        UserEntity user = userOpt.get();
        String token = jwtService.generateToken(user.getId(), user.getEmail());
        return ResponseEntity.ok(new AuthResponse(token, user.getEmail()));
    }
}
