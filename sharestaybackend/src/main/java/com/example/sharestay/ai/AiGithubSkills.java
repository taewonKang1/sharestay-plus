package com.example.sharestay.ai;

import com.anthropic.core.MultipartField;
import com.anthropic.models.skills.Skill;
import com.anthropic.models.skills.SkillCreateParams;
import com.anthropic.models.skills.SkillListParams;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

/**
 * GitHub의 Anthropic 공식 예제 스킬(anthropics/skills, Apache-2.0)을 이 조직의 스킬로 등록해
 * 운영진 AI 비서가 쓰게 한다. 서버가 켜질 때 없는 것만 등록하고, 관리자 화면에서 다시 가져올 수 있다.
 */
@Slf4j
@Service
public class AiGithubSkills {

    static final String REPO = "anthropics/skills";
    /** 가져올 스킬 (Apache-2.0 라이선스만) */
    static final Map<String, String> SKILLS = new LinkedHashMap<>();
    static {
        SKILLS.put("internal-comms", "공지·보고서·뉴스레터 같은 사내 글");
        SKILLS.put("theme-factory", "문서·발표자료 테마 입히기");
        SKILLS.put("frontend-design", "웹 페이지·HTML 화면 만들기");
        SKILLS.put("canvas-design", "포스터·이미지 디자인 (PNG·PDF)");
    }

    private final AiService ai;
    private final AiChatService chat;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15))
            .followRedirects(HttpClient.Redirect.NORMAL).build();
    private final ObjectMapper json = new ObjectMapper();
    private volatile Map<String, Object> lastResult = Map.of();

    public AiGithubSkills(AiService ai, AiChatService chat) {
        this.ai = ai;
        this.chat = chat;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void importOnStartup() {
        if (!ai.keyConfigured()) return;
        Thread t = new Thread(() -> {
            // 실패하면 10분 뒤 다시 (최대 3번). 실패 이유는 관리자 화면에 보인다
            for (int attempt = 1; attempt <= 3; attempt++) {
                try {
                    importMissing(false);
                    return;
                } catch (Exception e) {
                    log.warn("GitHub 스킬 가져오기 실패 ({}번째): {}", attempt, e.toString());
                    try {
                        Thread.sleep(600_000);
                    } catch (InterruptedException ie) {
                        return;
                    }
                }
            }
        }, "ai-github-skills");
        t.setDaemon(true);
        t.start();
    }

    public Map<String, Object> status() {
        return lastResult;
    }

    /** 없는 스킬만 등록한다. force 면 있는 것도 새 버전으로 다시 만든다(이름 뒤에 날짜) */
    public synchronized Map<String, Object> importMissing(boolean force) throws Exception {
        try {
            return doImport(force);
        } catch (Exception e) {
            lastResult = Map.of("error", String.valueOf(e.getMessage()), "at", java.time.Instant.now().toString());
            throw e;
        }
    }

    private Map<String, Object> doImport(boolean force) throws Exception {
        if (!ai.keyConfigured()) throw new IllegalArgumentException("AI 키가 없어 스킬을 등록할 수 없어요.");
        Set<String> have = ai.client().skills().list(SkillListParams.builder().limit(100L).build()).data().stream()
                .map(Skill::displayName).filter(n -> n != null).collect(Collectors.toSet());
        // 저장소 압축 파일 하나로 받는다 (api.github.com 은 공용 IP에서 요청 한도에 자주 걸림)
        Map<String, byte[]> repoFiles = new LinkedHashMap<>();
        try (var zip = new java.util.zip.ZipInputStream(new ByteArrayInputStream(get("https://codeload.github.com/" + REPO + "/zip/refs/heads/main")))) {
            java.util.zip.ZipEntry e;
            while ((e = zip.getNextEntry()) != null) {
                if (e.isDirectory()) continue;
                String path = e.getName();
                int slash = path.indexOf('/'); // 맨 앞 "skills-main/" 제거
                if (slash < 0) continue;
                path = path.substring(slash + 1);
                if (!path.startsWith("skills/")) continue;
                // 등록할 스킬의 파일만 메모리에 담는다 (저장소의 다른 스킬 파일은 건너뜀)
                String rest = path.substring("skills/".length());
                int end = rest.indexOf('/');
                if (end < 0 || !SKILLS.containsKey(rest.substring(0, end))) continue;
                byte[] data = zip.readAllBytes();
                if (data.length > 10_000_000) continue;
                repoFiles.put(path, data);
            }
        }
        List<Map<String, String>> results = new ArrayList<>();
        for (String name : SKILLS.keySet()) {
            String display = "github-" + name;
            if (have.contains(display) && !force) {
                results.add(Map.of("name", name, "result", "이미 있음"));
                continue;
            }
            try {
                String prefix = "skills/" + name + "/";
                List<MultipartField<InputStream>> files = new ArrayList<>();
                long total = 0;
                for (var f : repoFiles.entrySet()) {
                    String path = f.getKey();
                    if (!path.startsWith(prefix)) continue;
                    byte[] data = f.getValue();
                    total += data.length;
                    files.add(MultipartField.<InputStream>builder().value(new ByteArrayInputStream(data))
                            .filename(name + "/" + path.substring(prefix.length()))
                            .contentType("application/octet-stream").build());
                }
                if (files.isEmpty()) {
                    results.add(Map.of("name", name, "result", "GitHub에서 찾지 못함"));
                    continue;
                }
                Skill s = ai.client().skills().create(SkillCreateParams.builder()
                        .displayName(have.contains(display) ? display + "-" + java.time.LocalDate.now() : display)
                        .files(files).build());
                results.add(Map.of("name", name, "result", "등록됨 (" + files.size() + "개 파일, " + total / 1024 + "KB)", "id", s.id()));
                log.info("GitHub 스킬 등록: {} → {}", name, s.id());
            } catch (Exception e) {
                log.warn("GitHub 스킬 {} 등록 실패: {}", name, e.toString());
                results.add(Map.of("name", name, "result", "실패: " + e.getMessage()));
            }
        }
        chat.clearSkillCache();
        lastResult = Map.of("source", "https://github.com/" + REPO, "at", java.time.Instant.now().toString(), "skills", results);
        return lastResult;
    }

    private byte[] get(String url) throws Exception {
        HttpRequest.Builder rb = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(30))
                .header("User-Agent", "sharestay-server").header("Accept", "application/vnd.github+json, */*").GET();
        String token = System.getenv("GITHUB_TOKEN"); // 있으면 사용 (GitHub 요청 한도가 넉넉해짐)
        if (token != null && !token.isBlank() && url.startsWith("https://api.github.com/")) rb.header("Authorization", "Bearer " + token.trim());
        HttpResponse<byte[]> res = http.send(rb.build(), HttpResponse.BodyHandlers.ofByteArray());
        if (res.statusCode() != 200) throw new IllegalStateException("GitHub 응답 " + res.statusCode() + " (" + url + ")");
        return res.body();
    }
}
