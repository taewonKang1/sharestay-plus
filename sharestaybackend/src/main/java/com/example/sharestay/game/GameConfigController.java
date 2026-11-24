package com.example.sharestay.game;

import com.example.sharestay.entity.User;
import com.example.sharestay.service.CurrentUserService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.NOT_FOUND;

/**
 * 미니게임 난이도 설정.
 * 게임: GET /api/public/game-config/{game} → {values} (누구나, 바꾼 값 + 기본값)
 * 운영진: GET/PUT /api/admin/game-config/{game} (스키마·값 읽기 / 저장), DELETE 는 기본값으로 되돌리기.
 */
@RestController
@RequiredArgsConstructor
public class GameConfigController {

    private final GameConfigRepository repo;
    private final CurrentUserService currentUser;
    private final ObjectMapper mapper = new ObjectMapper();

    private User admin() {
        User me = currentUser.require();
        if (!currentUser.isAdmin()) throw new AccessDeniedException("운영진만 바꿀 수 있어요.");
        return me;
    }

    private static List<GameConfigSchema.Field> fields(String game) {
        List<GameConfigSchema.Field> f = GameConfigSchema.FIELDS.get(game);
        if (f == null) throw new ResponseStatusException(NOT_FOUND, "없는 게임");
        return f;
    }

    /** 저장된 값 중 스키마에 맞는 것만 + 나머지는 기본값 */
    private Map<String, Object> values(String game) {
        List<GameConfigSchema.Field> fs = fields(game);
        Map<String, Object> saved = Map.of();
        var row = repo.findById(game);
        if (row.isPresent() && row.get().getValuesJson() != null) {
            try {
                saved = mapper.readValue(row.get().getValuesJson(), new TypeReference<Map<String, Object>>() {});
            } catch (Exception ignored) {
                saved = Map.of();
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        for (var f : fs) {
            Object v = saved.get(f.key());
            Object clean = v == null ? null : sanitize(f, v);
            out.put(f.key(), clean != null ? clean : defaultOf(f));
        }
        return out;
    }

    private static Object defaultOf(GameConfigSchema.Field f) {
        if ("list".equals(f.type())) {
            List<Double> l = new ArrayList<>();
            for (int i = 0; i < f.size(); i++) l.add(((Number) f.def()).doubleValue());
            return l;
        }
        return f.def();
    }

    private static Double clampNum(GameConfigSchema.Field f, Object v) {
        if (!(v instanceof Number n)) return null;
        double d = n.doubleValue();
        if (Double.isNaN(d) || Double.isInfinite(d)) return null;
        return Math.max(f.min(), Math.min(f.max(), d));
    }

    /** 범위 밖은 끝값으로, 타입이 틀리면 null */
    private static Object sanitize(GameConfigSchema.Field f, Object v) {
        if ("list".equals(f.type())) {
            if (!(v instanceof List<?> l) || l.size() != f.size()) return null;
            List<Double> out = new ArrayList<>();
            for (Object o : l) {
                Double d = clampNum(f, o);
                if (d == null) return null;
                out.add(d);
            }
            return out;
        }
        return clampNum(f, v);
    }

    @GetMapping("/api/public/game-config/{game}")
    public ResponseEntity<Map<String, Object>> publicConfig(@PathVariable String game) {
        var row = repo.findById(game);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("game", game);
        body.put("values", values(game));
        body.put("updatedAt", row.map(GameConfig::getUpdatedAt).orElse(null));
        return ResponseEntity.ok().cacheControl(CacheControl.noCache()).body(body);
    }

    @GetMapping("/api/admin/game-config")
    public List<Map<String, String>> games() {
        admin();
        List<Map<String, String>> out = new ArrayList<>();
        for (String g : GameConfigSchema.FIELDS.keySet()) out.add(Map.of("game", g, "title", GameConfigSchema.TITLES.get(g)));
        return out;
    }

    @GetMapping("/api/admin/game-config/{game}")
    public Map<String, Object> adminConfig(@PathVariable String game) {
        admin();
        var row = repo.findById(game);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("game", game);
        body.put("title", GameConfigSchema.TITLES.get(game));
        body.put("fields", fields(game));
        body.put("values", values(game));
        body.put("updatedAt", row.map(GameConfig::getUpdatedAt).orElse(null));
        body.put("updatedBy", row.map(GameConfig::getUpdatedBy).orElse(null));
        return body;
    }

    @PutMapping("/api/admin/game-config/{game}")
    @Transactional
    public Map<String, Object> save(@PathVariable String game, @RequestBody Map<String, Object> input) {
        User me = admin();
        List<GameConfigSchema.Field> fs = fields(game);
        Map<String, Object> clean = new LinkedHashMap<>();
        for (var f : fs) {
            if (!input.containsKey(f.key())) continue;
            Object v = sanitize(f, input.get(f.key()));
            if (v == null) throw new ResponseStatusException(BAD_REQUEST, f.label() + " 값이 올바르지 않아요.");
            clean.put(f.key(), v);
        }
        String json;
        try {
            json = mapper.writeValueAsString(clean);
        } catch (Exception e) {
            throw new ResponseStatusException(BAD_REQUEST, "저장 실패");
        }
        GameConfig row = repo.findById(game).orElseGet(() -> new GameConfig(game));
        row.update(json, me.getUsername() != null ? me.getUsername() : String.valueOf(me.getId()));
        repo.save(row);
        return adminConfig(game);
    }

    @DeleteMapping("/api/admin/game-config/{game}")
    @Transactional
    public Map<String, Object> reset(@PathVariable String game) {
        admin();
        fields(game);
        repo.findById(game).ifPresent(repo::delete);
        return adminConfig(game);
    }
}
