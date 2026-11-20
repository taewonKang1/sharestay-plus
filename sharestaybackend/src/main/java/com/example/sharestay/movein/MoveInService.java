package com.example.sharestay.movein;

import com.example.sharestay.entity.Room;
import com.example.sharestay.entity.RoommateApplication;
import com.example.sharestay.entity.User;
import com.example.sharestay.push.Notifier;
import com.example.sharestay.repository.RoommateApplicationRepository;
import com.example.sharestay.service.CurrentUserService;
import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import jakarta.persistence.EntityNotFoundException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class MoveInService {

    /** 화면의 확인 목록 키 (이 밖의 값은 받지 않는다) */
    static final Set<String> CHECK_KEYS = Set.of(
            "visit", "registry_address", "registry_owner", "registry_mortgage", "registry_trust",
            "sublease_consent", "contract_written", "deposit_account", "move_in_report", "fixed_date");

    private final MoveInPlanRepository repository;
    private final RoommateApplicationRepository applicationRepository;
    private final CurrentUserService currentUser;
    private final Notifier notifier;
    private final Gson gson = new Gson();

    public record BillItem(String name, Integer amount) {}
    public record BillsRequest(Integer headcount, List<BillItem> items) {}

    private record Ctx(RoommateApplication app, User me, User host, User guest, boolean isHost, MoveInPlan plan) {}

    private Ctx ctx(Long applicationId, boolean write) {
        User me = currentUser.require();
        RoommateApplication app = applicationRepository.findById(applicationId)
                .orElseThrow(() -> new EntityNotFoundException("신청을 찾을 수 없습니다."));
        Room room = app.getRoom();
        User host = room.getHost() != null ? room.getHost().getUser() : null;
        User guest = app.getApplicant();
        boolean isHost = host != null && host.getId().equals(me.getId());
        boolean isGuest = guest.getId().equals(me.getId());
        if (!isHost && !isGuest && !(currentUser.isAdmin() && !write)) throw new AccessDeniedException("not a party");
        if (!"ACCEPTED".equals(app.getStatus())) throw new IllegalArgumentException("수락된 신청만 입주 준비를 할 수 있어요.");
        MoveInPlan plan = repository.findByApplicationId(applicationId).orElseGet(() -> {
            MoveInPlan p = new MoveInPlan();
            p.setApplicationId(applicationId);
            p.setAgreement(defaultAgreement(room));
            p.setUpdatedAt(com.example.sharestay.loginlog.LoginRecordService.now());
            return write ? repository.save(p) : p;
        });
        return new Ctx(app, me, host, guest, isHost, plan);
    }

    @Transactional
    public Map<String, Object> get(Long applicationId) {
        Ctx c = ctx(applicationId, false);
        return view(c);
    }

    @Transactional
    public Map<String, Object> check(Long applicationId, String key, boolean done) {
        if (key == null || !CHECK_KEYS.contains(key)) throw new IllegalArgumentException("알 수 없는 확인 항목입니다.");
        Ctx c = ctx(applicationId, true);
        JsonObject list = parse(c.plan().getChecklist());
        if (done) {
            JsonObject item = new JsonObject();
            item.addProperty("done", true);
            item.addProperty("by", c.me().getNickname());
            item.addProperty("at", now().toString());
            list.add(key, item);
        } else {
            list.remove(key);
        }
        c.plan().setChecklist(list.toString());
        touch(c);
        return view(c);
    }

    @Transactional
    public Map<String, Object> setDate(Long applicationId, String date) {
        Ctx c = ctx(applicationId, true);
        LocalDate d = null;
        if (date != null && !date.isBlank()) {
            try { d = LocalDate.parse(date.trim()); } catch (Exception e) { throw new IllegalArgumentException("날짜 형식이 올바르지 않습니다."); }
            if (d.isBefore(LocalDate.now().minusYears(1)) || d.isAfter(LocalDate.now().plusYears(2))) throw new IllegalArgumentException("입주일을 다시 확인해 주세요.");
        }
        c.plan().setMoveInDate(d);
        touch(c);
        if (d != null) notifyOther(c, "입주일이 정해졌어요", c.me().getNickname() + "님이 입주일을 " + d + "로 정했어요.");
        return view(c);
    }

    @Transactional
    public Map<String, Object> setAgreement(Long applicationId, String text) {
        Ctx c = ctx(applicationId, true);
        String t = CurrentUserService.clean(text, 4000, "약속서", true);
        if (!t.equals(c.plan().getAgreement())) {
            c.plan().setAgreement(t);
            // 내용이 바뀌면 두 사람 모두 다시 동의
            c.plan().setHostAgreedAt(null);
            c.plan().setGuestAgreedAt(null);
            touch(c);
            notifyOther(c, "생활 약속서가 수정됐어요", c.me().getNickname() + "님이 약속서를 고쳤어요. 확인하고 동의해 주세요.");
        }
        return view(c);
    }

    @Transactional
    public Map<String, Object> agree(Long applicationId, boolean agree) {
        Ctx c = ctx(applicationId, true);
        LocalDateTime at = agree ? now() : null;
        if (c.isHost()) c.plan().setHostAgreedAt(at);
        else c.plan().setGuestAgreedAt(at);
        touch(c);
        if (agree) notifyOther(c, "생활 약속서에 동의했어요", c.me().getNickname() + "님이 셰어 생활 약속서에 동의했어요.");
        return view(c);
    }

    @Transactional
    public Map<String, Object> setBills(Long applicationId, BillsRequest req) {
        Ctx c = ctx(applicationId, true);
        int head = req == null || req.headcount() == null ? 2 : Math.max(1, Math.min(req.headcount(), 10));
        List<BillItem> items = req == null || req.items() == null ? List.of() : req.items().stream()
                .filter(i -> i != null && i.name() != null && !i.name().isBlank())
                .limit(12)
                .map(i -> new BillItem(i.name().trim().length() > 20 ? i.name().trim().substring(0, 20) : i.name().trim(),
                        i.amount() == null ? 0 : Math.max(0, Math.min(i.amount(), 10_000_000))))
                .toList();
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("headcount", head);
        b.put("items", items);
        c.plan().setBills(gson.toJson(b));
        touch(c);
        return view(c);
    }

    private void touch(Ctx c) {
        c.plan().setUpdatedAt(now());
        c.plan().setUpdatedBy(c.me().getNickname());
        repository.save(c.plan());
    }

    private void notifyOther(Ctx c, String title, String body) {
        User other = c.isHost() ? c.guest() : c.host();
        if (other != null && !other.getId().equals(c.me().getId())) {
            notifier.notifyUser(other.getId(), title, body, "/move-in/" + c.app().getId(), "movein-" + c.app().getId());
        }
    }

    private Map<String, Object> view(Ctx c) {
        MoveInPlan p = c.plan();
        Room room = c.app().getRoom();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("applicationId", c.app().getId());
        m.put("roomId", room.getId());
        m.put("roomCode", room.getCode());
        m.put("roomTitle", room.getTitle());
        m.put("roomAddress", room.getAddress());
        m.put("rentPrice", room.getRentPrice());
        m.put("deposit", room.getDeposit());
        m.put("maintenanceFee", room.getMaintenanceFee());
        m.put("maintenanceIncluded", room.getMaintenanceIncluded());
        m.put("hostNickname", c.host() != null ? c.host().getNickname() : null);
        m.put("guestNickname", c.guest().getNickname());
        m.put("iAmHost", c.isHost());
        m.put("hopedMoveIn", c.app().getMoveInDate());
        m.put("checklist", gson.fromJson(parse(p.getChecklist()), Map.class));
        m.put("moveInDate", p.getMoveInDate());
        m.put("agreement", p.getAgreement());
        m.put("hostAgreedAt", p.getHostAgreedAt());
        m.put("guestAgreedAt", p.getGuestAgreedAt());
        m.put("bills", p.getBills() == null ? null : gson.fromJson(p.getBills(), Map.class));
        m.put("updatedAt", p.getUpdatedAt());
        m.put("updatedBy", p.getUpdatedBy());
        m.put("houseRules", room.getHouseRules());
        m.put("hostLifestyle", c.host() != null ? c.host().getLifeStyle() : null);
        m.put("guestLifestyle", c.guest().getLifeStyle());
        return m;
    }

    private static JsonObject parse(String s) {
        try {
            return s == null || s.isBlank() ? new JsonObject() : JsonParser.parseString(s).getAsJsonObject();
        } catch (Exception e) {
            return new JsonObject();
        }
    }

    private static LocalDateTime now() {
        return com.example.sharestay.loginlog.LoginRecordService.now();
    }

    private static String defaultAgreement(Room room) {
        StringBuilder sb = new StringBuilder();
        sb.append("[셰어 생활 약속서]\n\n");
        sb.append("1. 비용: 월세와 관리비·공과금은 매달 정한 날짜까지 나눠 냅니다. 나누는 방법은 아래 '공과금 나누기'를 따릅니다.\n");
        sb.append("2. 공용 공간: 거실·주방·욕실은 쓴 사람이 바로 정리하고, 청소 당번은 주 단위로 돌아가며 맡습니다.\n");
        sb.append("3. 조용한 시간: 밤 11시~아침 7시에는 큰 소리(통화·음악·세탁기)를 자제합니다.\n");
        sb.append("4. 손님: 손님을 부를 때는 미리 알리고, 자고 가는 손님은 서로 동의를 받습니다.\n");
        sb.append("5. 개인 물건: 상대 방과 개인 물건은 허락 없이 쓰거나 들어가지 않습니다.\n");
        sb.append("6. 퇴실: 나가기 한 달 전에 알리고, 보증금 정산은 계약서에 적힌 대로 합니다.\n");
        if (room.getHouseRules() != null && !room.getHouseRules().isBlank()) {
            sb.append("\n[이 방의 생활 규칙]\n").append(room.getHouseRules().trim()).append("\n");
        }
        sb.append("\n※ 이 약속서는 함께 사는 규칙을 정리한 것으로, 임대차 계약서를 대신하지 않습니다.");
        String s = sb.toString();
        return s.length() > 4000 ? s.substring(0, 4000) : s;
    }
}
