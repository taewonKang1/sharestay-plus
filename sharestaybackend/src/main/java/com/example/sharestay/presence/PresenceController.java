package com.example.sharestay.presence;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class PresenceController {

    private final PresenceService presenceService;
    private final com.example.sharestay.loginlog.LoginRecordService loginRecordService;
    private final com.example.sharestay.repository.UserRepository userRepository;
    private final com.example.sharestay.adminsettings.RoleChangePinService pinService;
    private final com.example.sharestay.activitylog.VisitorLogService visitorLog;
    /** username → user id (접속 이력 저장용) */
    private final java.util.Map<String, Long> idCache = new java.util.concurrent.ConcurrentHashMap<>();
    /** IP당 1분에 40번까지 (화면은 1분마다, 그리고 페이지를 옮길 때 부른다) */
    private final com.example.sharestay.security.IpRateLimiter visitRate =
            new com.example.sharestay.security.IpRateLimiter(60_000, 40, 20_000);
    /** IP당 1시간에 새 방문자 ID 20개까지 (ID를 바꿔 가며 기록을 늘리는 것 방지) */
    private final com.example.sharestay.security.IpRateLimiter newVisitorRate =
            new com.example.sharestay.security.IpRateLimiter(3_600_000, 20, 20_000);

    /**
     * 화면이 열려 있는 동안 1분마다 부른다. 인터셉터가 활동 시각을 남기고,
     * 여기서는 접속 환경(현재 페이지, 화면 크기, 시간대, 언어)을 받아 둔다.
     */
    /** 화면이 보내는 접속 환경 키 (이 목록 밖의 값은 버린다) */
    private static final java.util.Set<String> CLIENT_KEYS = java.util.Set.of(
            "path", "title", "screen", "viewport", "pixelRatio", "colorDepth", "orientation",
            "timezone", "tzOffset", "language", "languages", "platform", "cores", "memoryGb", "touchPoints",
            "network", "downlinkMbps", "rttMs", "saveData", "cookies", "doNotTrack", "theme", "reducedMotion",
            "standalone", "referrer", "landing", "utm", "sessionStart", "pageViews", "visible",
            "uaBrands", "uaMobile", "uaPlatform", "uaPlatformVersion", "uaModel", "uaArch");

    /**
     * 화면이 열려 있는 동안 1분마다, 그리고 페이지를 옮길 때 부른다.
     * 인터셉터가 활동 시각을 남기고, 여기서는 브라우저가 알려 주는 접속 환경을 받아 둔다.
     */
    @GetMapping("/api/users/me/ping")
    public Map<String, Boolean> ping(
            org.springframework.security.core.Authentication auth,
            jakarta.servlet.http.HttpServletRequest req,
            @org.springframework.web.bind.annotation.RequestParam Map<String, String> params) {
        if (auth != null) {
            presenceService.forgetVisitor(params.get("vid"));
            Map<String, Object> info = new java.util.LinkedHashMap<>();
            params.forEach((k, v) -> { if (CLIENT_KEYS.contains(k)) put(info, k, v, 300); });
            put(info, "ip", com.example.sharestay.loginlog.LoginRecordService.clientIp(req), 64);
            put(info, "country", req.getHeader("CF-IPCountry"), 8);
            String ua = req.getHeader("User-Agent");
            put(info, "userAgent", ua, 400);
            String[] p = com.example.sharestay.loginlog.LoginRecordService.parseUserAgent(ua);
            put(info, "browser", p[0], 40);
            put(info, "os", p[1], 40);
            put(info, "device", p[2], 16);
            put(info, "deviceName", com.example.sharestay.loginlog.LoginRecordService.deviceName(ua, params.get("uaModel")), 60);
            presenceService.updateClient(auth.getName(), info);
            if (idCache.size() > 10_000) idCache.clear();
            Long uid = idCache.computeIfAbsent(auth.getName(),
                    n -> userRepository.findByUsername(n).map(com.example.sharestay.entity.User::getId).orElse(null));
            String vid = params.get("vid");
            if (vid != null && VID.matcher(vid).matches()) visitorLog.record(vid, uid, info); // 로그인 전 기록과 회원을 잇는다
            loginRecordService.recordAccess(req, uid, params);
        }
        return Map.of("ok", true);
    }

    private static final java.util.regex.Pattern VID = java.util.regex.Pattern.compile("[A-Za-z0-9_-]{8,40}");

    /** 비회원 방문자: 로그인 없이 화면을 열어 둔 사람 (메모리에만, 하루 지나면 사라짐) */
    @GetMapping("/api/presence/visit")
    public Map<String, Boolean> visit(jakarta.servlet.http.HttpServletRequest req,
                                      @org.springframework.web.bind.annotation.RequestParam Map<String, String> params) {
        String vid = params.get("vid");
        if (vid == null || !VID.matcher(vid).matches()) return Map.of("ok", false);
        // 비회원 기록은 로그인 없이 부를 수 있으므로 IP마다 횟수를 제한한다 (메모리·DB가 끝없이 커지는 것 방지)
        String ip = com.example.sharestay.loginlog.LoginRecordService.clientIp(req);
        if (!visitRate.tryAcquire(ip)) return Map.of("ok", false);
        if (!presenceService.knowsVisitor(vid) && !newVisitorRate.tryAcquire(ip)) return Map.of("ok", false);
        Map<String, Object> info = new java.util.LinkedHashMap<>();
        params.forEach((k, v) -> { if (CLIENT_KEYS.contains(k)) put(info, k, v, 300); });
        put(info, "ip", com.example.sharestay.loginlog.LoginRecordService.clientIp(req), 64);
        put(info, "country", req.getHeader("CF-IPCountry"), 8);
        String ua = req.getHeader("User-Agent");
        put(info, "userAgent", ua, 400);
        String[] p = com.example.sharestay.loginlog.LoginRecordService.parseUserAgent(ua);
        put(info, "browser", p[0], 40);
        put(info, "os", p[1], 40);
        put(info, "deviceName", com.example.sharestay.loginlog.LoginRecordService.deviceName(ua, params.get("uaModel")), 60);
        presenceService.visit(vid, info);
        visitorLog.record(vid, null, info);
        return Map.of("ok", true);
    }

    /** 관리자: 비회원 방문자 목록 (IP 등이 있으므로 관리자 비밀번호 필요) */
    @GetMapping("/api/admin/presence/visitors")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Object> visitors(@org.springframework.web.bind.annotation.RequestHeader(value = "X-Admin-Unlock", required = false) String unlock) {
        pinService.requireUnlock(unlock);
        return Map.of("onlineCount", presenceService.guestOnlineCount(), "visitors", presenceService.visitors(200));
    }

    private static void put(Map<String, Object> m, String k, String v, int max) {
        if (v == null || v.isBlank()) return;
        m.put(k, v.length() > max ? v.substring(0, max) : v);
    }

    @GetMapping("/api/admin/presence")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Object> presence() {
        return presenceService.snapshot();
    }
}
