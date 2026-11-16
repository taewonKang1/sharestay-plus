package com.example.sharestay.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Demo seed data settings. Seed accounts never use hard-coded passwords:
 * passwords come from environment variables, otherwise a random value
 * (account exists but nobody can log in with it).
 */
@Component
public class SeedSettings {

    @Value("${app.seed-demo-data:false}")
    private boolean enabled;

    @Value("${SEED_USER_PASSWORD:}")
    private String userPassword;

    @Value("${SEED_ADMIN_PASSWORD:}")
    private String adminPassword;

    public boolean isEnabled() {
        return enabled;
    }

    public String userPassword() {
        return pick(userPassword);
    }

    public String adminPassword() {
        return pick(adminPassword);
    }

    private static String pick(String value) {
        return (value == null || value.isBlank()) ? UUID.randomUUID().toString() : value;
    }
}
