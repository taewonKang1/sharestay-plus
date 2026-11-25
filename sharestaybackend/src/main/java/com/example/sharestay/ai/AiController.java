package com.example.sharestay.ai;

import com.anthropic.models.messages.Base64ImageSource;
import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.ImageBlockParam;
import com.anthropic.models.messages.MessageParam;
import java.util.LinkedHashMap;
import com.anthropic.models.messages.OutputConfig;
import com.example.sharestay.entity.Room;
import com.example.sharestay.entity.User;
import com.example.sharestay.loginlog.LoginRecordService;
import com.example.sharestay.movein.MoveInService;
import com.example.sharestay.repository.RoomRepository;
import com.example.sharestay.roommate.RoommatePostService;
import com.example.sharestay.service.CurrentUserService;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import jakarta.persistence.EntityManager;
import jakarta.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/** AI 기능 (Claude Haiku 5.5). 답변은 화면에 "AI 답변"으로 표시한다. */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api")
public class AiController {

    private final AiService ai;
    private final AiUsageService usageService;
    private final AiSettings settings;
    private final RoomSearchTool roomSearch;
    private final AiBriefingRepository briefings;
    private final com.fasterxml.jackson.databind.ObjectMapper json;
    private final com.example.sharestay.adminsettings.RoleChangePinService pinService;
    private final CurrentUserService currentUser;
    private final AiGithubSkills githubSkills;
    private final RoomRepository roomRepository;
    private final RoommatePostService postService;
    private final MoveInService moveInService;
    private final EntityManager em;

    // ---------- 공통 ----------

    @GetMapping("/ai/status")
    public Map<String, Object> status() {
        return Map.of("enabled", ai.enabled(), "model", settings.model());
    }

    /** 관리자: 실시간 사용량과 하루 상한 */
    @GetMapping("/admin/ai/usage")
    public Map<String, Object> usage() {
        if (!currentUser.isAdmin()) throw new AccessDeniedException("admin only");
        Map<String, Object> out = new java.util.LinkedHashMap<>(usageService.summary());
        out.put("keyConfigured", ai.keyConfigured());
        out.put("enabled", ai.enabled());
        out.putAll(settings.view());
        return out;
    }

    public record SettingsRequest(String model, String generalModel, String adminModel, String gameModel, Double dailyCapUsd) {}

    /** 관리자: 모델·하루 한도 바꾸기 (관리자 비밀번호 확인) */
    @PutMapping("/admin/ai/settings")
    public Map<String, Object> updateSettings(@RequestBody SettingsRequest req,
                                              @RequestHeader(value = "X-Admin-Unlock", required = false) String unlock) {
        if (!currentUser.isAdmin()) throw new AccessDeniedException("admin only");
        pinService.requireUnlock(unlock);
        User me = currentUser.require();
        settings.update(req == null ? null : req.model(), req == null ? null : req.generalModel(), req == null ? null : req.adminModel(),
                req == null ? null : req.gameModel(), req == null ? null : req.dailyCapUsd(), me.getNickname() + " (" + me.getMemberCode() + ")");
        return usage();
    }

    // ---------- 1. 무엇이든 물어보기 (고객센터 상담 포함) ----------

    public record ChatTurn(String role, String content) {}
    public record ChatRequest(List<ChatTurn> messages, String path) {}

    static final String SITE_GUIDE = """
            너는 룸쉐어·룸메이트 매칭 사이트 'ShareStay+'의 안내 도우미다. 한국어로, 친절하고 짧게(보통 3~6문장) 답한다.
            지금 이 사이트는 시연용이며, 화면의 방·회원·후기·게시글은 모두 실제가 아닌 더미 데이터다. 방을 소개할 때 더미 데이터라고 한 번 밝힌다.
            이용자가 방을 찾아 달라고 하거나 조건에 맞는 방을 물으면 search_rooms 도구로 사이트의 방 목록을 직접 검색해서
            방 제목, 월세·보증금, 가까운 역, 링크(/rooms/코드)를 2~5개 골라 알려 준다. 검색 결과에 없는 방은 지어내지 않는다.
            결과가 없으면 조건을 하나 넓혀 다시 검색하고, 그래도 없으면 없다고 말한 뒤 방 찾기(/rooms)를 안내한다.

            사이트에서 할 수 있는 일과 위치:
            - 방 찾기(/rooms): 지역·가격·방 종류·옵션, 지하철역까지 도보 시간, 관리비 포함 여부, 최소 거주 기간으로 거를 수 있다. 지도로 찾기(/RoomMap).
            - 방 상세: 사진, 월세·보증금·관리비, 가까운 역, 생활 규칙, 지역 안전도, 후기, 호스트에게 메시지·입주 신청.
            - 방 등록(/list-room): 호스트가 방을 올린다. 작성 중인 내용은 자동 임시저장된다. 사진을 올리면 AI가 설명 초안을 써 준다.
            - 룸메이트 찾기(/roommates): 방 없이 같이 방을 구할 사람, 들어갈 방을 찾는 사람이 글을 올린다. 생활 궁합 점수와 AI 궁합 설명을 볼 수 있다.
            - 입주 준비(/move-in/신청번호): 입주 신청이 수락되면 호스트와 입주자가 함께 안전 확인 목록(등기부등본·근저당·신탁·전대 동의·전입신고·확정일자), 셰어 생활 약속서, 입주일, 공과금 나누기를 정한다.
            - 지역 안전도(/safety), 이용 가이드(/guide), 고객센터·문의(/contact), 프로필(/profile: 내 신청, 받은 신청, 찜, 알림·보안 설정).
            - 휴대폰 홈 화면에 앱처럼 설치할 수 있고, 알림 받기를 켜면 새 메시지·신청 알림이 온다(아이폰은 홈 화면에 추가한 뒤 가능).
            - 사이트는 돈을 직접 주고받지 않는다. 보증금은 계약서의 임대인 명의 계좌로만 보내도록 안내한다.

            안전 수칙: 방을 직접 보기 전에 가계약금·보증금을 보내라는 요구, 다른 사람 명의 계좌, 사이트 밖 메신저로 옮기자는 요구는 사기 신호다.
            계약 전 등기부등본(인터넷등기소 iros.go.kr)으로 소유자·근저당·신탁을 확인하고, 입주 후 전입신고와 확정일자를 받도록 권한다(정부24).

            규칙:
            - 모르는 것, 사이트에 없는 기능은 지어내지 말고 '고객센터 문의(/contact)'나 운영진 1:1 대화를 안내한다.
            - 법률·세금 판단은 일반 정보로만 말하고 전문가 확인을 권한다.
            - 개인정보(주민번호, 비밀번호, 계좌번호)는 묻지도 받지도 않는다.
            - 링크는 위의 경로와 검색 결과의 /rooms/코드 링크만 쓴다.
            """;

    static final String GENERAL_GUIDE = """
            너는 ShareStay+ 회원이 일상에서 두루 쓰는 AI 비서다. 질문의 언어로(보통 한국어) 정확하고 도움이 되게 답한다.
            글쓰기, 번역, 요약, 공부, 코딩, 일정·여행 계획, 생활 정보, 이사·자취 팁 등 무엇이든 돕는다.
            짧은 질문에는 짧게, 깊이 있는 질문에는 필요한 만큼 자세히 답한다. 목록이나 단계가 도움이 되면 써도 된다.
            모르는 것이나 최신 정보(오늘 뉴스, 실시간 시세·날씨 등)는 알 수 없다고 솔직히 말한다. 인터넷 검색은 할 수 없다.
            ShareStay+의 방을 찾아 달라고 하면 search_rooms 도구로 사이트의 방 목록을 검색해 링크(/rooms/코드)와 함께 알려 준다.
            사이트의 방·회원 정보는 시연용 더미 데이터다.
            의료·법률·세금·투자 판단은 일반 정보로만 말하고 전문가 확인을 권한다. 주민번호·비밀번호·계좌번호는 묻지 않는다.
            """;

    /** 대화 기록 정리: 첫 턴과 마지막 턴은 사용자, 최근 maxTurns 개, 턴당 maxChars 자 */
    private static List<MessageParam> toMessages(List<ChatTurn> raw, int maxTurns, int maxChars) {
        if (raw == null || raw.isEmpty()) throw new IllegalArgumentException("질문을 입력해 주세요.");
        List<ChatTurn> turns = raw.stream().filter(t -> t != null && t.content() != null && !t.content().isBlank()).toList();
        turns = turns.subList(Math.max(0, turns.size() - maxTurns), turns.size());
        while (!turns.isEmpty() && "assistant".equals(turns.get(0).role())) turns = turns.subList(1, turns.size());
        if (turns.isEmpty() || "assistant".equals(turns.get(turns.size() - 1).role())) throw new IllegalArgumentException("질문을 입력해 주세요.");
        List<MessageParam> msgs = new ArrayList<>();
        for (ChatTurn t : turns) {
            String text = t.content().length() > maxChars ? t.content().substring(0, maxChars) : t.content();
            msgs.add("assistant".equals(t.role()) ? MessageParam.ofAssistant(text) : MessageParam.ofUser(text));
        }
        return msgs;
    }

    private Map<String, Object> answer(AiService.Result r, boolean showCost) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("answer", r.text());
        out.put("model", r.model());
        out.put("modelLabel", AiSettings.info(r.model()).label());
        if (showCost) {
            out.put("requestedModel", r.requestedModel());
            out.put("inputTokens", r.inputTokens());
            out.put("outputTokens", r.outputTokens());
            out.put("costUsd", r.costMicros() / 1e6);
        }
        return out;
    }

    private Object runTool(String name, Map<String, Object> input) {
        if (RoomSearchTool.NAME.equals(name)) return roomSearch.run(input);
        throw new IllegalArgumentException("모르는 도구: " + name);
    }

    private static final Pattern ROOM_PATH = Pattern.compile("^/rooms?/([A-Za-z0-9-]{4,20})$");

    @PostMapping("/ai/chat")
    @Transactional(readOnly = true)
    public Map<String, Object> chat(@RequestBody ChatRequest req, HttpServletRequest http) {
        Optional<User> me = currentUser.find();
        ai.takeQuota(me.map(u -> "u" + u.getId()).orElse("ip" + ipBucket(LoginRecordService.clientIp(http))), me.isPresent() ? 40 : 15);
        List<MessageParam> msgs = toMessages(req == null ? null : req.messages(), 12, 1000);

        StringBuilder system = new StringBuilder(SITE_GUIDE);
        system.append("\n이용자: ").append(me.map(u -> "로그인한 회원 (" + u.getNickname() + ")").orElse("로그인하지 않은 방문자")).append("\n");
        String path = req.path() == null ? "/" : req.path().split("\\?")[0];
        system.append("이용자가 지금 보고 있는 화면: ").append(path.length() > 80 ? path.substring(0, 80) : path).append("\n");
        Matcher mm = ROOM_PATH.matcher(path);
        if (mm.matches()) roomFacts(mm.group(1)).ifPresent(f -> system.append("\n이 화면의 방 정보(더미 데이터):\n").append(f).append("\n"));
        AiService.Result r = ai.chatWithTools("chat", system.toString(), msgs, 1200, null, OutputConfig.Effort.LOW,
                List.of(roomSearch.definition()), this::runTool);
        return answer(r, currentUser.isAdmin());
    }

    public record GeneralRequest(List<ChatTurn> messages) {}

    /** 운영진 전용 범용 AI 비서 (일상 질문 + 사이트 방 검색). 모델은 관리자 콘솔의 '범용 AI 비서 모델' 설정을 따른다 */
    @PostMapping("/ai/general")
    @Transactional(readOnly = true)
    public Map<String, Object> general(@RequestBody GeneralRequest req) {
        User me = currentUser.require();
        boolean admin = currentUser.isAdmin();
        if (!admin) throw new org.springframework.security.access.AccessDeniedException("AI 비서는 운영진만 쓸 수 있어요.");
        ai.takeQuota("general" + me.getId(), 300);
        List<MessageParam> msgs = toMessages(req == null ? null : req.messages(), 20, 4000);
        String model = settings.generalModel();
        String system = GENERAL_GUIDE + "\n오늘 날짜(한국 시간): " + LoginRecordService.now().toLocalDate() + "\n이용자 닉네임: " + me.getNickname() + "\n";
        AiService.Result r = ai.chatWithTools("general", system, msgs, 4000, model, null, List.of(roomSearch.definition()), this::runTool);
        return answer(r, admin);
    }

    private Optional<String> roomFacts(String code) {
        Optional<Room> r = roomRepository.findByCode(code.toUpperCase());
        if (r.isEmpty() && code.matches("\\d+")) r = roomRepository.findById(Long.parseLong(code));
        if (r.isPresent() && r.get().isHiddenByAdmin()) r = Optional.empty(); // 운영진이 가린 방은 답하지 않는다
        return r.map(room -> String.join("\n",
                "제목: " + room.getTitle(),
                "주소: " + room.getAddress(),
                "종류: " + room.getType(),
                "월세: " + Math.round(room.getRentPrice()) + "원, 보증금: " + room.getDeposit() + "원",
                "관리비: " + (Boolean.TRUE.equals(room.getMaintenanceIncluded()) ? "월세에 포함" : room.getMaintenanceFee() == null ? "정보 없음" : room.getMaintenanceFee() + "원"),
                "최소 거주: " + (room.getMinStayMonths() == null ? "정보 없음" : room.getMinStayMonths() + "개월"),
                "가까운 역: " + (room.getNearestStation() == null || "-".equals(room.getNearestStation()) ? "정보 없음" : room.getNearestStation() + " (직선 " + room.getStationDistanceM() + "m)"),
                "옵션: " + nz(room.getOptions()),
                "선호 성별/연령: " + nz(room.getPreferredGender()) + " / " + nz(room.getPreferredAge()),
                "생활 규칙: " + nz(room.getHouseRules()),
                "설명: " + cut(room.getDescription(), 600)));
    }

    // ---------- 2. 방 등록 도우미 ----------

    public record RoomDraftRequest(List<String> images, String type, String address, Integer rentPrice, String notes) {}

    public record RoomDraft(
            @JsonPropertyDescription("방 제목, 25자 이내, 위치나 특징이 드러나게") String title,
            @JsonPropertyDescription("방 설명 4~8문장. 사진에서 확인되는 것만 쓰고 확인 안 되는 것은 쓰지 않는다") String description,
            @JsonPropertyDescription("사진에서 보이는 옵션. 반드시 주어진 목록의 값만") List<String> options,
            @JsonPropertyDescription("등록 전에 고치면 좋을 점: 사진이 어둡다, 과장 표현, 빠진 정보 등. 없으면 빈 배열") List<String> tips) {}

    static final List<String> FACILITIES = List.of("에어컨", "냉장고", "세탁기", "인터넷", "와이파이", "엘리베이터", "TV", "침대", "책상",
            "보안시설", "주차장", "헬스장", "베란다", "반려동물 가능");

    @PostMapping("/ai/room-draft")
    public RoomDraft roomDraft(@RequestBody RoomDraftRequest req) {
        User me = currentUser.require();
        if (!"HOST".equalsIgnoreCase(me.getRole()) && !currentUser.isAdmin()) throw new AccessDeniedException("host only");
        ai.takeQuota("draft" + me.getId(), 20);
        List<ContentBlockParam> content = new ArrayList<>();
        int n = 0;
        for (String img : req == null || req.images() == null ? List.<String>of() : req.images()) {
            if (img == null || n >= 4) continue;
            String data = img.replaceFirst("^data:image/[a-z]+;base64,", "");
            if (data.length() > 1_500_000) throw new IllegalArgumentException("사진이 너무 커요. 다시 시도해 주세요.");
            content.add(ContentBlockParam.ofImage(ImageBlockParam.builder()
                    .source(Base64ImageSource.builder().mediaType(Base64ImageSource.MediaType.IMAGE_JPEG).data(data).build()).build()));
            n++;
        }
        if (n == 0) throw new IllegalArgumentException("사진을 한 장 이상 올려 주세요.");
        content.add(ContentBlockParam.ofText(String.join("\n",
                "이 방 사진으로 매물 등록 초안을 써 줘.",
                "방 종류: " + nz(req.type()),
                "주소: " + nz(req.address()),
                "월세: " + (req.rentPrice() == null ? "미입력" : req.rentPrice() + "원"),
                "호스트 메모: " + cut(req.notes(), 500),
                "옵션은 다음 목록에서만 고른다: " + String.join(", ", FACILITIES))));
        RoomDraft d = ai.structured("room-draft", """
                너는 룸쉐어 매물 등록을 돕는다. 사진에 실제로 보이는 것만 근거로 쓴다.
                '역세권', '풀옵션', '신축'처럼 사진으로 확인할 수 없는 말은 쓰지 않는다. 가격·위치는 호스트가 준 값만 쓴다.
                허위·과장 광고가 되지 않게 담백하게 쓴다. 사진에 사람 얼굴, 서류, 주소가 보이면 tips에 가리라고 적는다.
                """, content, RoomDraft.class, 2000);
        List<String> opts = d.options() == null ? List.of() : d.options().stream().filter(FACILITIES::contains).distinct().toList();
        return new RoomDraft(cut(d.title(), 40), cut(d.description(), 1500), opts, d.tips() == null ? List.of() : d.tips());
    }

    // ---------- 4. 룸메이트 궁합 설명 ----------

    public record Compat(
            @JsonPropertyDescription("두 사람 궁합 한 줄 요약") String summary,
            @JsonPropertyDescription("잘 맞을 것 같은 점 2~4개") List<String> good,
            @JsonPropertyDescription("같이 살기 전에 미리 정하면 좋을 점 2~4개, 구체적인 질문 형태") List<String> discuss) {}

    @PostMapping("/ai/roommate-posts/{code}/compat")
    public Compat compat(@PathVariable String code) {
        User me = currentUser.require();
        ai.takeQuota("compat" + me.getId(), 30);
        RoommatePostService.PostResponse p = postService.get(code);
        String text = String.join("\n",
                "[나] 생활 패턴: " + nz(me.getLifeStyle()),
                "[상대 글] 종류: " + p.kind() + ", 제목: " + p.title(),
                "소개: " + cut(p.intro(), 800),
                "희망 지역: " + p.regions() + ", 예산: " + p.budgetMin() + "~" + p.budgetMax() + "원, 입주 시기: " + nz(p.moveIn()),
                "상대 생활 패턴: " + (p.lifestyle() == null || p.lifestyle().isEmpty() ? nz(p.authorLifestyle()) : String.join(", ", p.lifestyle())));
        return ai.structured("compat", """
                너는 룸메이트 궁합을 설명한다. 두 사람의 생활 패턴과 글 내용만 근거로, 판단하지 말고 따뜻하게 쓴다.
                성별·나이·출신 등으로 사람을 평가하지 않는다. 정보가 부족하면 그 점을 discuss에 질문으로 넣는다.
                """, List.of(ContentBlockParam.ofText(text)), Compat.class, 1200);
    }

    // ---------- 4-2. 셰어 생활 약속서 맞춤 제안 ----------

    public record Agreement(@JsonPropertyDescription("고쳐 쓴 약속서 전체 본문") String text,
                            @JsonPropertyDescription("무엇을 왜 바꿨는지 2~4개") List<String> changes) {}

    @PostMapping("/ai/move-in/{applicationId}/agreement")
    public Agreement agreement(@PathVariable Long applicationId) {
        User me = currentUser.require();
        ai.takeQuota("agree" + me.getId(), 15);
        Map<String, Object> plan = moveInService.get(applicationId); // 당사자 확인 포함
        String text = String.join("\n",
                "현재 약속서:\n" + plan.get("agreement"),
                "\n방 생활 규칙: " + nz((String) plan.get("houseRules")),
                "호스트 생활 패턴: " + nz((String) plan.get("hostLifestyle")),
                "입주자 생활 패턴: " + nz((String) plan.get("guestLifestyle")),
                "월세: " + plan.get("rentPrice") + "원, 관리비: " + plan.get("maintenanceFee"));
        Agreement a = ai.structured("agreement", """
                너는 셰어하우스 생활 약속서를 두 사람의 생활 패턴에 맞게 다듬는다.
                현재 약속서의 틀과 번호를 유지하고, 두 사람의 패턴(아침형/저녁형, 흡연, 반려동물, 청소 등)을 반영해 구체적으로 고친다.
                돈을 사이트에서 주고받는 내용, 법적 효력을 주장하는 문장은 넣지 않는다.
                마지막 줄의 '임대차 계약서를 대신하지 않습니다' 안내는 그대로 둔다. 4000자 이내.
                """, List.of(ContentBlockParam.ofText(text)), Agreement.class, 3000);
        return new Agreement(cut(a.text(), 4000), a.changes() == null ? List.of() : a.changes());
    }

    // ---------- 5. 관리자 도우미 ----------

    public record Briefing(
            @JsonPropertyDescription("오늘 운영진이 먼저 볼 것 3~5문장 요약") String summary,
            @JsonPropertyDescription("우선순위 높은 순서의 할 일") List<BriefingItem> items) {}
    public record BriefingItem(
            @JsonPropertyDescription("INQUIRY 또는 ROOM") String kind,
            @JsonPropertyDescription("주어진 id 그대로") Long id,
            @JsonPropertyDescription("한 줄 제목") String title,
            @JsonPropertyDescription("왜 먼저 봐야 하는지") String reason,
            @JsonPropertyDescription("HIGH, MEDIUM, LOW") String priority) {}

    public record SavedBriefing(Briefing briefing, java.time.Instant createdAt, String createdBy) {}

    /** 관리자: 마지막으로 만든 브리핑 (AI가 꺼져 있어도 보인다) */
    /** GitHub(anthropics/skills) 스킬 가져오기 결과 */
    @GetMapping("/admin/ai/skills/github")
    public Map<String, Object> githubSkills() {
        if (!currentUser.isAdmin()) throw new AccessDeniedException("admin only");
        return githubSkills.status();
    }

    /** GitHub(anthropics/skills)에서 운영진 AI 비서용 스킬 다시 가져오기 */
    @PostMapping("/admin/ai/skills/github")
    public Map<String, Object> importGithubSkills(@RequestHeader(value = "X-Admin-Unlock", required = false) String unlock) throws Exception {
        if (!currentUser.isAdmin()) throw new AccessDeniedException("admin only");
        pinService.requireUnlock(unlock);
        return githubSkills.importMissing(false);
    }

    @GetMapping("/admin/ai/briefing/latest")
    @Transactional(readOnly = true)
    public ResponseEntity<SavedBriefing> latestBriefing() {
        if (!currentUser.isAdmin()) throw new AccessDeniedException("admin only");
        return briefings.findFirstByOrderByIdDesc().map(r -> {
            try {
                return ResponseEntity.ok(new SavedBriefing(json.readValue(r.getContent(), Briefing.class), r.getCreatedAt(), r.getCreatedBy()));
            } catch (Exception e) {
                return ResponseEntity.noContent().<SavedBriefing>build();
            }
        }).orElse(ResponseEntity.noContent().<SavedBriefing>build());
    }

    /** 관리자: 브리핑 새로 만들고 저장 */
    @PostMapping("/admin/ai/briefing")
    @Transactional
    public SavedBriefing briefing() throws Exception {
        if (!currentUser.isAdmin()) throw new AccessDeniedException("admin only");
        User me = currentUser.require();
        ai.takeQuota("briefing", 60);
        StringBuilder sb = new StringBuilder("[답변 대기 문의]\n");
        List<?> inq = em.createQuery("select i.id, i.category, i.title, i.content, i.createdAt from SupportInquiry i "
                + "where i.answer is null order by i.createdAt desc").setMaxResults(25).getResultList();
        for (Object o : inq) {
            Object[] r = (Object[]) o;
            sb.append("- id=").append(r[0]).append(" [").append(r[1]).append("] ").append(r[2]).append(": ").append(cut((String) r[3], 200)).append(" (").append(r[4]).append(")\n");
        }
        if (inq.isEmpty()) sb.append("없음\n");
        sb.append("\n[의심 매물 후보: 중복 사진 의심이거나 월세가 아주 낮은 방]\n");
        List<?> rooms = em.createQuery("select r.id, r.code, r.title, r.address, r.rentPrice, r.deposit, r.duplicatePhotoSuspect, r.description from Room r "
                + "where r.duplicatePhotoSuspect = true or r.rentPrice < 100000 order by r.id desc").setMaxResults(25).getResultList();
        for (Object o : rooms) {
            Object[] r = (Object[]) o;
            sb.append("- id=").append(r[0]).append(" ").append(r[1]).append(" ").append(r[2]).append(", ").append(r[3]).append(", 월세 ").append(r[4])
                    .append(", 보증금 ").append(r[5]).append(Boolean.TRUE.equals(r[6]) ? ", 중복 사진 의심" : "").append(", 설명: ").append(cut((String) r[7], 150)).append("\n");
        }
        if (rooms.isEmpty()) sb.append("없음\n");
        Briefing b = ai.structured("briefing", """
                너는 룸쉐어 사이트 운영진을 돕는다. 주어진 문의와 매물 목록만 근거로 오늘 먼저 처리할 일을 정리한다.
                사기·안전 관련(선입금 요구, 외부 연락 유도, 중복 사진, 비정상적으로 싼 월세)과 오래 기다린 문의를 우선한다.
                id는 주어진 값만 쓴다. 최대 10개.
                """, List.of(ContentBlockParam.ofText(sb.toString())), Briefing.class, 2500);
        AiBriefingRecord rec = new AiBriefingRecord();
        rec.setCreatedAt(java.time.Instant.now());
        rec.setCreatedBy(me.getNickname() + " (" + me.getMemberCode() + ")");
        rec.setModel(settings.model());
        rec.setContent(json.writeValueAsString(b));
        briefings.save(rec);
        return new SavedBriefing(b, rec.getCreatedAt(), rec.getCreatedBy());
    }

    // ---------- 도우미 ----------

    private static String nz(String s) {
        return s == null || s.isBlank() ? "정보 없음" : s.trim();
    }

    private static String cut(String s, int max) {
        if (s == null) return "";
        s = s.trim();
        return s.length() > max ? s.substring(0, max) + "…" : s;
    }

    /** IPv6 는 /64 단위로 센다 (한 가입자가 주소를 바꿔 가며 한도를 피하지 못하게) */
    static String ipBucket(String ip) {
        if (ip == null || !ip.contains(":")) return ip;
        String[] p = ip.split(":", -1);
        if (ip.contains("::")) {
            try {
                byte[] b = java.net.InetAddress.getByName(ip).getAddress();
                if (b.length == 16) return String.format("%02x%02x:%02x%02x:%02x%02x:%02x%02x::/64", b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7]);
            } catch (Exception ignored) {
                return ip;
            }
        }
        return p.length >= 4 ? String.join(":", p[0], p[1], p[2], p[3]) + "::/64" : ip;
    }
}
