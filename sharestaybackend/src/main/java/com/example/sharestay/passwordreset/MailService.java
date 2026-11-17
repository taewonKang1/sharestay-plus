package com.example.sharestay.passwordreset;

import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

/**
 * Resend HTTP API로 메일을 보낸다. (Render 무료 플랜은 SMTP 포트가 막혀 있어 HTTPS API 사용)
 * RESEND_API_KEY가 없으면 발송 기능이 꺼진 상태로 동작한다.
 */
@Slf4j
@Service
public class MailService {

    private final String apiKey;
    private final String from;
    private final RestClient client;

    public MailService(
            @Value("${app.mail.resend-api-key:}") String apiKey,
            @Value("${app.mail.from:ShareStay+ <no-reply@sharestay.dpdns.org>}") String from,
            @Value("${app.mail.resend-base-url:https://api.resend.com}") String baseUrl) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.from = from;
        this.client = RestClient.builder().baseUrl(baseUrl).build();
    }

    public boolean enabled() {
        return !apiKey.isEmpty();
    }

    /** 실패해도 예외를 밖으로 던지지 않는다 (요청자에게 계정 존재 여부가 드러나지 않도록) */
    public boolean send(String to, String subject, String html, String text) {
        if (!enabled()) {
            log.info("메일 발송이 꺼져 있어 보내지 않았습니다 (RESEND_API_KEY 없음).");
            return false;
        }
        try {
            client.post()
                    .uri("/emails")
                    .header("Authorization", "Bearer " + apiKey)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("from", from, "to", List.of(to), "subject", subject, "html", html, "text", text))
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (Exception e) {
            // 메시지에는 요청 주소와 응답 코드만 들어 있고 API 키는 없다
            log.warn("메일 발송 실패: {} {}", e.getClass().getSimpleName(), e.getMessage());
            return false;
        }
    }
}
