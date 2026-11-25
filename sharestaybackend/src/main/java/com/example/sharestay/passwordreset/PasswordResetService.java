package com.example.sharestay.passwordreset;

import com.example.sharestay.entity.User;
import com.example.sharestay.repository.UserRepository;
import com.example.sharestay.service.AccountService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.HtmlUtils;

/**
 * 비밀번호 재설정 (OWASP Forgot Password Cheat Sheet 기준)
 * - 가입 여부와 관계없이 같은 응답
 * - 32바이트 무작위 토큰, DB에는 해시만, 30분 유효, 한 번만 사용, 새로 요청하면 이전 링크 무효
 * - IP당 분당 5회, 계정당 15분에 3통 제한
 * - 변경 후 알림 메일, 자동 로그인 없음
 */
@Slf4j
@Service
public class PasswordResetService {

    static final Duration TOKEN_TTL = Duration.ofMinutes(30);
    static final int MAX_PER_ACCOUNT = 3;
    static final Duration ACCOUNT_WINDOW = Duration.ofMinutes(15);
    static final int MAX_PER_IP_PER_MINUTE = 5;
    /** IP 당 1분 창, 키 최대 20000개 (가짜 IP 로 메모리를 키우지 못하게) */
    private final com.example.sharestay.security.IpRateLimiter ipLimiter = new com.example.sharestay.security.IpRateLimiter(60_000, MAX_PER_IP_PER_MINUTE, 20_000);

    private final UserRepository userRepository;
    private final PasswordResetTokenRepository tokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final MailService mailService;
    private final String frontendUrl;
    private final SecureRandom random = new SecureRandom();


    public PasswordResetService(UserRepository userRepository,
                                PasswordResetTokenRepository tokenRepository,
                                PasswordEncoder passwordEncoder,
                                MailService mailService,
                                @Value("${app.frontend-url:http://localhost:5173}") String frontendUrl) {
        this.userRepository = userRepository;
        this.tokenRepository = tokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.mailService = mailService;
        this.frontendUrl = frontendUrl.replaceAll("/+$", "");
    }

    public boolean emailEnabled() {
        return mailService.enabled();
    }

    /** 요청 접수. 계정이 없거나 Google 계정이어도 조용히 끝낸다. */
    @Transactional
    public void request(String rawEmail, String ip) {
        checkIpLimit(ip);
        String email = rawEmail == null ? "" : rawEmail.trim();
        if (email.isEmpty() || email.length() > 120 || !email.contains("@")) {
            throw new IllegalArgumentException("이메일 주소를 확인해 주세요.");
        }
        if (!mailService.enabled()) {
            throw new IllegalStateException("지금은 메일 발송을 쓸 수 없습니다. 운영진 문의로 요청해 주세요.");
        }
        Optional<User> found = userRepository.findByUsername(email);
        if (found.isEmpty() || "google".equalsIgnoreCase(found.get().getLoginType())) {
            return;
        }
        User user = found.get();
        // 운영진 계정은 메일 재설정으로 넘어가지 않게 막는다 (메일함을 잃거나 남의 도메인이면 계정 탈취로 이어진다)
        if (user.getRole() != null && "ADMIN".equalsIgnoreCase(String.valueOf(user.getRole()))) {
            log.info("운영진 계정 비밀번호 재설정 요청 무시 (user {})", user.getId());
            return;
        }
        Instant now = Instant.now();
        if (tokenRepository.countByUserIdAndCreatedAtAfter(user.getId(), now.minus(ACCOUNT_WINDOW)) >= MAX_PER_ACCOUNT) {
            log.info("비밀번호 재설정 요청 한도 초과 (user {})", user.getId());
            return;
        }
        tokenRepository.invalidateOpenTokens(user.getId(), now);

        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        tokenRepository.save(new PasswordResetToken(user, sha256(token), now.plus(TOKEN_TTL), truncate(ip, 64)));

        String link = frontendUrl + "/reset-password?token=" + token;
        String name = HtmlUtils.htmlEscape(user.getNickname() == null ? "회원" : user.getNickname());
        String to = user.getUsername();
        // 응답 시간으로 가입 여부가 드러나지 않도록 메일은 따로 보낸다
        CompletableFuture.runAsync(() -> mailService.send(to,
                "[ShareStay+] 비밀번호 재설정 안내",
                resetHtml(name, link),
                name + "님, 아래 링크에서 30분 안에 새 비밀번호를 설정하세요.\n" + link
                        + "\n\n본인이 요청하지 않았다면 이 메일을 무시하셔도 됩니다. 비밀번호는 바뀌지 않습니다."));
    }

    @Transactional
    public void confirm(String token, String newPassword) {
        if (token == null || token.isBlank() || token.length() > 100) {
            throw new IllegalArgumentException("재설정 링크가 올바르지 않습니다.");
        }
        PasswordResetToken saved = tokenRepository.findByTokenHash(sha256(token.trim()))
                .orElseThrow(() -> new IllegalArgumentException("재설정 링크가 올바르지 않거나 만료되었습니다. 다시 요청해 주세요."));
        Instant now = Instant.now();
        if (!saved.usable(now)) {
            throw new IllegalArgumentException("재설정 링크가 올바르지 않거나 만료되었습니다. 다시 요청해 주세요.");
        }
        User user = saved.getUser();
        AccountService.validateNewPassword(newPassword);
        if (passwordEncoder.matches(newPassword, user.getPassword())) {
            throw new IllegalArgumentException("이전과 다른 비밀번호를 입력해 주세요.");
        }
        user.setPassword(passwordEncoder.encode(newPassword));
        saved.markUsed(now);
        tokenRepository.invalidateOpenTokens(user.getId(), now);

        String name = HtmlUtils.htmlEscape(user.getNickname() == null ? "회원" : user.getNickname());
        String to = user.getUsername();
        CompletableFuture.runAsync(() -> mailService.send(to,
                "[ShareStay+] 비밀번호가 변경되었습니다",
                changedHtml(name),
                name + "님의 ShareStay+ 비밀번호가 변경되었습니다. 본인이 바꾸지 않았다면 바로 고객센터로 알려 주세요.\n"
                        + frontendUrl + "/contact/inquiry"));
    }

    /** 하루 지난 토큰 기록 정리 */
    @Scheduled(cron = "0 17 4 * * *")
    @Transactional
    public void purgeOldTokens() {
        tokenRepository.deleteOlderThan(Instant.now().minus(Duration.ofDays(1)));
    }

    private void checkIpLimit(String ip) {
        if (!ipLimiter.tryAcquire(ip == null ? "unknown" : ip)) {
            throw new IllegalStateException("요청이 너무 많습니다. 1분 뒤에 다시 시도해 주세요.");
        }
    }

    static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String truncate(String s, int max) {
        return s == null ? null : s.length() <= max ? s : s.substring(0, max);
    }

    private String layout(String title, String body) {
        return """
                <div style="font-family:Apple SD Gothic Neo,Malgun Gothic,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1d2433">
                  <div style="font-size:22px;font-weight:800;color:#0c51ff;margin-bottom:24px">ShareStay+</div>
                  <h1 style="font-size:20px;margin:0 0 16px">%s</h1>
                  %s
                  <p style="margin-top:32px;font-size:12px;color:#8a93a6">이 메일은 발신 전용입니다. 문의는 %s/contact 에서 남겨 주세요.</p>
                </div>""".formatted(title, body, frontendUrl);
    }

    private String resetHtml(String name, String link) {
        String safeLink = HtmlUtils.htmlEscape(link);
        return layout("비밀번호 재설정 안내", """
                <p>%s님, 비밀번호 재설정을 요청하셨나요? 아래 버튼을 눌러 <b>30분 안에</b> 새 비밀번호를 설정하세요.</p>
                <p style="margin:28px 0"><a href="%s" style="background:#0c51ff;color:#fff;text-decoration:none;padding:12px 24px;border-radius:999px;font-weight:700">새 비밀번호 설정하기</a></p>
                <p style="font-size:13px;color:#5b6475">버튼이 열리지 않으면 이 주소를 복사해 브라우저에 붙여 넣으세요.<br><span style="word-break:break-all">%s</span></p>
                <p style="font-size:13px;color:#5b6475">본인이 요청하지 않았다면 이 메일을 무시하셔도 됩니다. 비밀번호는 바뀌지 않습니다.</p>
                """.formatted(name, safeLink, safeLink));
    }

    private String changedHtml(String name) {
        return layout("비밀번호가 변경되었습니다", """
                <p>%s님의 ShareStay+ 비밀번호가 방금 변경되었습니다.</p>
                <p style="font-size:13px;color:#5b6475">본인이 바꾸지 않았다면 바로 <a href="%s/contact/inquiry">고객센터</a>로 알려 주세요.</p>
                """.formatted(name, frontendUrl));
    }
}
