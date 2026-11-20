package com.example.sharestay.seo;

import jakarta.persistence.EntityManager;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 검색엔진용 공개 목록: 사이트맵(sitemap.xml)을 만들 때 쓰는 방·룸메이트 글 코드와 수정 날짜.
 * 프론트(Cloudflare Pages Function)가 1시간 캐시해서 XML로 바꾼다.
 */
@RestController
@RequiredArgsConstructor
public class SitemapController {

    private final EntityManager em;
    private volatile Map<String, Object> cache;
    private volatile long cachedAt;

    @GetMapping("/api/public/sitemap")
    @Transactional(readOnly = true)
    public Map<String, Object> sitemap() {
        if (cache != null && System.currentTimeMillis() - cachedAt < 3_600_000) return cache;
        List<Map<String, String>> rooms = new ArrayList<>();
        for (Object[] r : em.createQuery("select r.code, r.createdAt from Room r where r.code is not null and r.rentPrice >= 10000 and (r.hidden is null or r.hidden = false) order by r.id desc",
                Object[].class).setMaxResults(45_000).getResultList()) {
            rooms.add(Map.of("code", String.valueOf(r[0]), "lastmod", day(r[1])));
        }
        List<Map<String, String>> posts = new ArrayList<>();
        for (Object[] r : em.createQuery("select p.code, p.updatedAt from RoommatePost p where p.code is not null and p.status = 'OPEN' and (p.hidden is null or p.hidden = false) order by p.id desc",
                Object[].class).setMaxResults(4_000).getResultList()) {
            posts.add(Map.of("code", String.valueOf(r[0]), "lastmod", day(r[1])));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rooms", rooms);
        out.put("roommatePosts", posts);
        cache = out;
        cachedAt = System.currentTimeMillis();
        return out;
    }

    private static String day(Object t) {
        return t instanceof LocalDateTime d ? d.toLocalDate().toString() : "";
    }
}
