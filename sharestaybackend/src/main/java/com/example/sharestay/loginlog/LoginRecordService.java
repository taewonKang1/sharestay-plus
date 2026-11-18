package com.example.sharestay.loginlog;

import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Slf4j
public class LoginRecordService {

    static final int KEEP_DAYS = 180;

    private final LoginRecordRepository repository;
    private final AccessRecordRepository accessRepository;
    private final com.example.sharestay.repository.UserRepository userRepository;

    /** 서버가 UTC라도 한국 시각으로 남긴다 */
    public static LocalDateTime now() {
        return LocalDateTime.now(java.time.ZoneId.of("Asia/Seoul"));
    }

    /** 같은 회원·IP·기기는 10분에 한 번만 DB에 쓴다 */
    private final java.util.Map<String, Long> accessThrottle = new java.util.concurrent.ConcurrentHashMap<>();

    /** 로그인한 회원의 접속을 접속 이력에 남긴다 (자동 로그인 상태 포함) */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordAccess(HttpServletRequest req, Long userId, Map<String, String> client) {
        if (userId == null) return;
        try {
            String model = client == null ? null : client.get("uaModel");
            String ua = cut(req.getHeader("User-Agent"), 400);
            String ip = cut(clientIp(req), 64);
            String[] p = parseUserAgent(ua);
            String device = cut(deviceName(ua, model), 60);
            // 기기 상세값이 함께 온 요청(ping)은 따로 세어, API 요청 기록 때문에 상세값이 빠지지 않게 한다
            String key = userId + "|" + ip + "|" + device + "|" + p[0] + (client != null ? "|c" : "");
            long nowMs = System.currentTimeMillis();
            Long last = accessThrottle.get(key);
            if (last != null && nowMs - last < 10 * 60_000L) return;
            accessThrottle.put(key, nowMs);
            if (accessThrottle.size() > 20_000) accessThrottle.clear();
            LocalDateTime now = now();
            String country = cut(req.getHeader("CF-IPCountry"), 8);
            AccessRecord rec = accessRepository.findFirstByUserIdAndIpAndDeviceNameAndBrowser(userId, ip, device, p[0])
                    .orElse(null);
            if (rec == null) {
                rec = new AccessRecord(userId, ip, country, device, p[0], p[1], ua, now);
            } else {
                rec.touch(country, p[1], ua, now);
            }
            if (client != null) {
                rec.details(cpuArch(client.get("uaArch"), ua), parseInt(client.get("cores")),
                        parseDouble(client.get("memoryGb")), cut(screenOf(client), 40));
            }
            accessRepository.save(rec);
        } catch (Exception e) {
            log.warn("접속 이력 저장 실패: {}", e.getMessage());
        }
    }

    /** CPU 구조: 크롬 계열은 브라우저가 알려 주고(arm/x86), 아니면 User-Agent로 추정 */
    static String cpuArch(String hint, String ua) {
        if (hint != null && !hint.isBlank()) {
            String h = hint.toLowerCase();
            if (h.startsWith("arm")) return "ARM";
            if (h.startsWith("x86")) return "x86-64 (Intel/AMD)";
            return cut(hint, 40);
        }
        if (ua == null) return null;
        String u = ua.toLowerCase();
        if (u.contains("aarch64") || u.contains("arm64") || u.contains("armv")) return "ARM";
        if (u.contains("iphone") || u.contains("ipad") || u.contains("android")) return "ARM (추정)";
        if (u.contains("win64") || u.contains("x64") || u.contains("x86_64") || u.contains("wow64")) return "x86-64 (Intel/AMD)";
        if (u.contains("macintosh")) return "Apple Silicon 또는 Intel (구분 불가)";
        return null;
    }

    private static String screenOf(Map<String, String> c) {
        String s = c.get("screen");
        if (s == null || s.isBlank()) return null;
        String ratio = c.get("pixelRatio");
        return ratio == null || ratio.isBlank() || ratio.equals("1") ? s : s + " @" + ratio + "x";
    }

    private static Integer parseInt(String v) {
        try { return v == null || v.isBlank() ? null : (int) Double.parseDouble(v); } catch (NumberFormatException e) { return null; }
    }

    private static Double parseDouble(String v) {
        try { return v == null || v.isBlank() ? null : Double.parseDouble(v); } catch (NumberFormatException e) { return null; }
    }

    private final Map<String, Long> userIdCache = new java.util.concurrent.ConcurrentHashMap<>();

    /**
     * 로그인한 사용자의 일반 API 요청에서 접속 이력을 남긴다 (같은 IP·기기는 10분에 한 번만 DB에 씀).
     * 요청마다 트랜잭션을 열지 않도록 여기에는 @Transactional을 두지 않는다 (저장은 저장소 메서드 단위).
     */
    public void recordAccessForUsername(HttpServletRequest req, String username) {
        if (username == null || username.isBlank()) return;
        try {
            Long uid = userIdCache.get(username);
            if (uid == null) {
                uid = userRepository.findByUsername(username).map(com.example.sharestay.entity.User::getId).orElse(null);
                if (uid == null) return;
                if (userIdCache.size() > 50_000) userIdCache.clear();
                userIdCache.put(username, uid);
            }
            recordAccess(req, uid, null);
        } catch (Exception e) {
            log.warn("접속 이력 저장 실패: {}", e.getMessage());
        }
    }

    /** 사람이 읽기 쉬운 기기 이름: 휴대폰 (iPhone), 윈도우 PC, 애플 Mac ... */
    public static String deviceName(String ua, String model) {
        if (ua == null || ua.isBlank()) return "알 수 없음";
        String m = (model == null || model.isBlank()) ? "" : " · " + model.trim();
        if (ua.contains("iPhone") || ua.contains("iPod")) return "휴대폰 (iPhone" + m + ")";
        if (ua.contains("iPad")) return "태블릿 (iPad" + m + ")";
        if (ua.contains("Android")) {
            String brand = androidModel(ua);
            String label = !m.isEmpty() ? model.trim() : brand;
            return (ua.contains("Mobile") ? "휴대폰 (Android" : "태블릿 (Android") + (label == null ? "" : " · " + label) + ")";
        }
        if (ua.contains("CrOS")) return "크롬북";
        if (ua.contains("Windows")) return "윈도우 PC";
        if (ua.contains("Macintosh") || ua.contains("Mac OS X")) return "애플 Mac";
        if (ua.contains("Linux")) return "리눅스 PC";
        return "기타 기기";
    }

    /** "Android 14; SM-S918N Build/..." 에서 모델명 */
    private static String androidModel(String ua) {
        java.util.regex.Matcher mt = java.util.regex.Pattern.compile("Android [^;)]*; ([^;)]+?)(?: Build/|\\))").matcher(ua);
        if (mt.find()) {
            String v = mt.group(1).trim();
            if (!v.isEmpty() && !v.equalsIgnoreCase("K") && !v.startsWith("wv")) return v;
        }
        return null;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> accessHistory(Long userId, int limit) {
        return accessRepository.findByUserIdOrderByLastSeenAtDesc(userId, PageRequest.of(0, clamp(limit))).stream().map(a -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", a.getId());
            m.put("ip", a.getIp());
            m.put("country", a.getCountry());
            m.put("deviceName", a.getDeviceName());
            m.put("browser", a.getBrowser());
            m.put("os", a.getOs());
            m.put("userAgent", a.getUserAgent());
            m.put("cpuArch", a.getCpuArch());
            m.put("cpuCores", a.getCpuCores());
            m.put("memoryGb", a.getMemoryGb());
            m.put("screenResolution", a.getScreenResolution());
            m.put("firstSeenAt", a.getFirstSeenAt());
            m.put("lastSeenAt", a.getLastSeenAt());
            m.put("hits", a.getHits());
            return m;
        }).toList();
    }

    @Transactional(readOnly = true)
    public long distinctIps(Long userId) {
        return accessRepository.countDistinctIps(userId);
    }

    /** 로그인 처리에 영향을 주지 않도록 실패해도 삼킨다 */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(HttpServletRequest req, Long userId, String username, String method, boolean success, String failReason) {
        try {
            String ua = cut(req.getHeader("User-Agent"), 400);
            String[] parsed = parseUserAgent(ua);
            String lang = req.getHeader("Accept-Language");
            if (lang != null) lang = cut(lang.split(",")[0].trim(), 40);
            if (success && userId != null) recordAccess(req, userId, null);
            repository.save(new LoginRecord(userId, cut(username, 120), method, success, failReason,
                    cut(clientIp(req), 64), cut(req.getHeader("CF-IPCountry"), 8), ua,
                    parsed[0], parsed[1], parsed[2], lang));
        } catch (Exception e) {
            log.warn("로그인 기록 저장 실패: {}", e.getMessage());
        }
    }

    public static String clientIp(HttpServletRequest req) {
        String cf = req.getHeader("CF-Connecting-IP");
        if (cf != null && !cf.isBlank()) return cf.trim();
        String fwd = req.getHeader("X-Forwarded-For");
        if (fwd != null && !fwd.isBlank()) return fwd.split(",")[0].trim();
        return req.getRemoteAddr();
    }

    /** [브라우저, OS, 기기] */
    public static String[] parseUserAgent(String ua) {
        if (ua == null || ua.isBlank()) return new String[]{null, null, null};
        String browser;
        if (ua.contains("KAKAOTALK")) browser = "카카오톡";
        else if (ua.contains("NAVER(inapp")) browser = "네이버 앱";
        else if (ua.contains("SamsungBrowser/")) browser = "삼성 인터넷";
        else if (ua.contains("Whale/")) browser = "웨일";
        else if (ua.contains("Edg/")) browser = "Edge";
        else if (ua.contains("OPR/")) browser = "Opera";
        else if (ua.contains("Firefox/")) browser = "Firefox";
        else if (ua.contains("CriOS/") || ua.contains("Chrome/")) browser = "Chrome";
        else if (ua.contains("Safari/")) browser = "Safari";
        else browser = "기타";
        String os;
        if (ua.contains("iPhone") || ua.contains("iPad") || ua.contains("iPod")) os = "iOS";
        else if (ua.contains("Android")) os = "Android";
        else if (ua.contains("Windows")) os = "Windows";
        else if (ua.contains("Mac OS X") || ua.contains("Macintosh")) os = "macOS";
        else if (ua.contains("Linux")) os = "Linux";
        else os = "기타";
        String device;
        if (ua.contains("iPad") || (ua.contains("Android") && !ua.contains("Mobile"))) device = "태블릿";
        else if (ua.contains("Mobile") || ua.contains("iPhone")) device = "모바일";
        else device = "PC";
        return new String[]{browser, os, device};
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> forUser(Long userId, int limit) {
        return repository.findByUserIdOrderByCreatedAtDesc(userId, PageRequest.of(0, clamp(limit))).stream().map(this::toMap).toList();
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> recent(int limit) {
        return repository.findAllByOrderByCreatedAtDesc(PageRequest.of(0, clamp(limit))).stream().map(this::toMap).toList();
    }

    /** 회원별 마지막 로그인 (목록 화면용) */
    @Transactional(readOnly = true)
    public Map<Long, Map<String, Object>> lastPerUser() {
        Map<Long, Map<String, Object>> out = new LinkedHashMap<>();
        for (LoginRecord r : repository.findLastSuccessPerUser()) out.putIfAbsent(r.getUserId(), toMap(r));
        return out;
    }

    @Transactional
    public void deleteForUser(Long userId) {
        repository.deleteByUserId(userId);
        accessRepository.deleteByUserId(userId);
    }

    @EventListener(ApplicationReadyEvent.class)
    @Scheduled(cron = "0 30 4 * * *")
    @Transactional
    public void purgeOld() {
        try {
            int n = repository.deleteOlderThan(now().minusDays(KEEP_DAYS));
            n += accessRepository.deleteOlderThan(now().minusDays(KEEP_DAYS));
            if (n > 0) log.info("오래된 로그인 기록 {}건 삭제", n);
        } catch (Exception e) {
            log.warn("로그인 기록 정리 실패: {}", e.getMessage());
        }
    }

    private Map<String, Object> toMap(LoginRecord r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.getId());
        m.put("userId", r.getUserId());
        m.put("username", r.getUsername());
        m.put("method", r.getMethod());
        m.put("success", r.isSuccess());
        m.put("failReason", r.getFailReason());
        m.put("ip", r.getIp());
        m.put("country", r.getCountry());
        m.put("browser", r.getBrowser());
        m.put("os", r.getOs());
        m.put("device", r.getDevice());
        m.put("deviceName", r.getDeviceName());
        m.put("language", r.getLanguage());
        m.put("userAgent", r.getUserAgent());
        m.put("createdAt", r.getCreatedAt());
        return m;
    }

    private static int clamp(int limit) {
        return Math.max(1, Math.min(limit, 200));
    }

    private static String cut(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max);
    }
}
