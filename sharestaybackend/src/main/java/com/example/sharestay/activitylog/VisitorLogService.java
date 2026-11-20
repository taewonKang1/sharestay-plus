package com.example.sharestay.activitylog;

import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 방문자 정보를 DB에 남긴다 (서버가 다시 켜져도 남도록).
 * 같은 화면에 머무는 동안 오는 신호는 1분에 한 번만 저장한다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class VisitorLogService {

    private final EntityManager em;
    /** visitorId → [마지막 저장 시각(ms), 마지막 화면] */
    private final Map<String, Object[]> last = new ConcurrentHashMap<>();

    @Transactional
    public void record(String vid, Long userId, Map<String, Object> info) {
        try {
            String path = str(info.get("path"), 300);
            Object[] prev = last.get(vid);
            long now = System.currentTimeMillis();
            boolean newPage = path != null && (prev == null || !path.equals(prev[1]));
            if (!newPage && prev != null && now - (long) prev[0] < 60_000) return;
            if (last.size() > 50_000) last.clear();
            last.put(vid, new Object[]{now, path});

            Visitor v = em.createQuery("select v from Visitor v where v.visitorId = :vid", Visitor.class)
                    .setParameter("vid", vid).getResultStream().findFirst().orElse(null);
            Instant t = Instant.now();
            if (v == null) {
                v = new Visitor();
                v.setVisitorId(vid);
                v.setFirstSeen(t);
                v.setPageViews(0);
                v.setReferrer(str(info.get("referrer"), 300));
                v.setLanding(str(info.get("landing"), 300));
                v.setUtm(str(info.get("utm"), 300));
                em.persist(v);
            }
            v.setLastSeen(t);
            if (userId != null) v.setLinkedUserId(userId);
            v.setIp(str(info.get("ip"), 64));
            v.setCountry(str(info.get("country"), 8));
            v.setBrowser(str(info.get("browser"), 40));
            v.setOs(str(info.get("os"), 40));
            v.setDeviceName(str(info.get("deviceName"), 60));
            v.setUserAgent(str(info.get("userAgent"), 400));
            v.setScreen(str(info.get("screen"), 40));
            v.setLanguage(str(info.get("language"), 40));
            v.setTimezone(str(info.get("timezone"), 60));
            v.setNetwork(str(info.get("network"), 40));
            if (path != null) v.setLastPath(path);
            if (newPage) {
                v.setPageViews((v.getPageViews() == null ? 0 : v.getPageViews()) + 1);
                VisitorPageView pv = new VisitorPageView();
                pv.setVisitorId(vid);
                pv.setUserId(userId);
                pv.setPath(path);
                pv.setTitle(str(info.get("title"), 200));
                pv.setCreatedAt(t);
                em.persist(pv);
            }
        } catch (Exception e) {
            log.debug("방문자 기록 실패: {}", e.toString());
        }
    }

    private static String str(Object o, int n) {
        if (o == null) return null;
        String s = o.toString().trim();
        return s.isEmpty() ? null : s.length() > n ? s.substring(0, n) : s;
    }
}
