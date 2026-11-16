package com.example.sharestay.config;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;

import java.io.ByteArrayInputStream;
import java.util.Base64;

/**
 * Firebase is optional. The service-account JSON is passed base64-encoded via
 * FIREBASE_CREDENTIALS_BASE64 (never committed). Without it, uploads fall back
 * to local disk storage (see FirebaseService).
 */
@Slf4j
@Configuration
public class FirebaseConfig {

    @Value("${app.firebase.credentials-base64:}")
    private String credentialsBase64;

    @Value("${app.firebase.storage-bucket:}")
    private String storageBucket;

    @PostConstruct
    public void initialize() {
        if (credentialsBase64 == null || credentialsBase64.isBlank()) {
            log.warn("Firebase credentials not set: image uploads use local disk storage.");
            return;
        }
        try {
            byte[] json = Base64.getDecoder().decode(credentialsBase64.trim());
            FirebaseOptions options = FirebaseOptions.builder()
                    .setCredentials(GoogleCredentials.fromStream(new ByteArrayInputStream(json)))
                    .setStorageBucket(storageBucket)
                    .build();
            if (FirebaseApp.getApps().isEmpty()) {
                FirebaseApp.initializeApp(options);
                log.info("Firebase initialized (bucket={})", storageBucket);
            }
        } catch (Exception e) {
            throw new IllegalStateException("Invalid FIREBASE_CREDENTIALS_BASE64", e);
        }
    }
}
