package com.example.sharestay.demo;

import com.example.sharestay.entity.ChatMessage;
import com.example.sharestay.entity.Conversation;
import com.example.sharestay.entity.Room;
import com.example.sharestay.entity.RoomReview;
import com.example.sharestay.entity.RoommateApplication;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.ChatMessageRepository;
import com.example.sharestay.repository.ConversationRepository;
import com.example.sharestay.repository.RoomRepository;
import com.example.sharestay.repository.RoomReviewRepository;
import com.example.sharestay.repository.RoommateApplicationRepository;
import com.example.sharestay.repository.UserRepository;
import jakarta.persistence.EntityManager;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 시연용 활동 데이터: 데모 게스트 계정이 입주 신청 → 호스트 수락·거절 → 문의와 답장 → 입주 후기를 남긴다.
 * 데모 계정은 아이디가 @sharestay.demo 로 끝나고 닉네임 앞에 '데모'가 붙어 실제 사용자와 구분된다.
 * 데모 계정은 무작위 비밀번호라 로그인할 수 없고, clear()로 한 번에 지울 수 있다.
 */
@Service
@RequiredArgsConstructor
public class DemoActivityService {

    static final String DEMO_DOMAIN = "@sharestay.demo";

    private static final String[] NAMES = {
            "민지", "서준", "하은", "도윤", "지우", "예준", "수아", "시우", "유나", "주원",
            "채원", "지호", "다은", "건우", "서연", "현우", "소윤", "우진", "지안", "태윤"};
    private static final String[] LIFESTYLES = {
            "조용한 생활", "아침형", "저녁형", "깔끔한 편", "사교적", "재택근무", "운동 좋아함", "요리 좋아함"};

    private final UserRepository userRepository;
    private final RoomRepository roomRepository;
    private final RoommateApplicationRepository applicationRepository;
    private final ConversationRepository conversationRepository;
    private final ChatMessageRepository messageRepository;
    private final RoomReviewRepository reviewRepository;
    private final PasswordEncoder passwordEncoder;
    private final EntityManager em;

    public record Result(int rooms, int applications, int conversations, int messages, int reviews, int guests) {}

    @Transactional
    public Result generate(int roomLimit, List<Long> roomIds) {
        List<User> guests = ensureGuests();
        List<Room> rooms = new ArrayList<>();
        if (roomIds != null && !roomIds.isEmpty()) {
            rooms.addAll(roomRepository.findAllById(roomIds));
        }
        int limit = Math.max(1, Math.min(roomLimit, 300));
        if (rooms.size() < limit) {
            for (Room r : roomRepository.findAll(PageRequest.of(0, limit, Sort.by("id"))).getContent()) {
                if (rooms.size() >= limit) break;
                if (rooms.stream().noneMatch(x -> x.getId().equals(r.getId()))) rooms.add(r);
            }
        }

        int apps = 0, convs = 0, msgs = 0, reviews = 0, done = 0;
        LocalDateTime now = LocalDateTime.now();
        for (Room room : rooms) {
            User host = room.getHost() != null ? room.getHost().getUser() : null;
            if (host == null) continue;
            boolean already = guests.stream().anyMatch(g -> reviewRepository.existsByRoomIdAndAuthorId(room.getId(), g.getId())
                    || conversationRepository.findByRoomIdAndGuestId(room.getId(), g.getId()).isPresent());
            if (already) continue;

            Random rnd = new Random(room.getId() * 7919L);
            List<User> pick = pickGuests(guests, rnd, 3);
            LocalDateTime base = now.minusDays(25 + rnd.nextInt(45)).withSecond(0).withNano(0)
                    .withHour(9 + rnd.nextInt(12)).withMinute(rnd.nextInt(60));
            String type = room.getType() == null ? "방" : room.getType();
            List<String> options = room.getOptionsAsList() == null ? List.of() : room.getOptionsAsList();

            // 1) 문의 대화: 첫째·셋째 게스트. 일부 방은 셋째 문의에 아직 답이 없다(응답률 100% 미만)
            for (int gi = 0; gi < pick.size(); gi += 2) {
                User guest = pick.get(gi);
                boolean answered = gi == 0 || rnd.nextInt(100) >= 25;
                LocalDateTime t = base.minusDays(2 + gi).plusMinutes(rnd.nextInt(180));
                Conversation c = new Conversation();
                c.setRoom(room);
                c.setGuest(guest);
                c.setHostUser(host);
                c.setCreatedAt(t);
                em.persist(c);
                convs++;

                int q = rnd.nextInt(QUESTIONS.length);
                String question = QUESTIONS[q][0].replace("{type}", type)
                        .replace("{month}", String.valueOf(base.plusDays(20).getMonthValue()))
                        .replace("{life}", LIFESTYLES[rnd.nextInt(LIFESTYLES.length)]);
                msgs += message(c, guest, question, t, answered ? t.plusMinutes(3) : null);
                LocalDateTime last = t;
                String preview = question;
                if (answered) {
                    int delay = new int[]{6, 12, 18, 25, 40, 55, 90, 140, 210}[rnd.nextInt(9)];
                    LocalDateTime r1 = t.plusMinutes(delay);
                    msgs += message(c, host, QUESTIONS[q][1], r1, r1.plusMinutes(10 + rnd.nextInt(60)));
                    LocalDateTime f1 = r1.plusMinutes(15 + rnd.nextInt(90));
                    msgs += message(c, guest, FOLLOW_UPS[rnd.nextInt(FOLLOW_UPS.length)], f1, f1.plusMinutes(5));
                    LocalDateTime r2 = f1.plusMinutes(5 + rnd.nextInt(30));
                    String closing = HOST_CLOSINGS[rnd.nextInt(HOST_CLOSINGS.length)];
                    msgs += message(c, host, closing, r2, r2.plusMinutes(20));
                    last = r2;
                    preview = closing;
                }
                c.setLastMessageAt(last);
                c.setLastMessagePreview(preview.length() > 100 ? preview.substring(0, 100) : preview);
            }

            // 2) 입주 신청: 첫째는 수락, 둘째는 수락 또는 대기, 셋째는 거절 또는 대기
            String[] statuses = {
                    RoommateApplication.ACCEPTED,
                    rnd.nextBoolean() ? RoommateApplication.ACCEPTED : RoommateApplication.PENDING,
                    rnd.nextInt(10) < 4 ? RoommateApplication.REJECTED : RoommateApplication.PENDING};
            List<User> accepted = new ArrayList<>();
            for (int gi = 0; gi < pick.size(); gi++) {
                User guest = pick.get(gi);
                RoommateApplication a = new RoommateApplication();
                a.setRoom(room);
                a.setApplicant(guest);
                a.setMessage(INTRODUCTIONS[rnd.nextInt(INTRODUCTIONS.length)]
                        .replace("{life}", LIFESTYLES[rnd.nextInt(LIFESTYLES.length)]));
                a.setMoveInDate(base.plusDays(14 + rnd.nextInt(10)).toLocalDate().toString());
                a.setStatus(statuses[gi]);
                LocalDateTime applied = base.plusHours(gi * 5L);
                a.setCreatedAt(applied);
                if (RoommateApplication.ACCEPTED.equals(statuses[gi])) {
                    a.setHostNote(ACCEPT_NOTES[rnd.nextInt(ACCEPT_NOTES.length)]);
                    a.setUpdatedAt(applied.plusHours(3 + rnd.nextInt(20)));
                    accepted.add(guest);
                } else if (RoommateApplication.REJECTED.equals(statuses[gi])) {
                    a.setHostNote("죄송하지만 이번에는 입주 일정이 맞지 않아 어렵게 되었어요. 다음에 기회가 되면 좋겠습니다.");
                    a.setUpdatedAt(applied.plusHours(6 + rnd.nextInt(30)));
                } else {
                    a.setUpdatedAt(applied);
                }
                em.persist(a);
                apps++;
            }

            // 3) 입주 후기: 수락된 게스트만
            for (User guest : accepted) {
                int rating = new int[]{5, 5, 5, 4, 4, 4, 3}[rnd.nextInt(7)];
                RoomReview rv = new RoomReview();
                rv.setRoom(room);
                rv.setAuthor(guest);
                rv.setRating(rating);
                rv.setContent(review(rating, options, rnd));
                LocalDateTime written = base.plusDays(18 + rnd.nextInt(20));
                rv.setCreatedAt(written.isAfter(now.minusHours(6)) ? now.minusDays(1) : written);
                em.persist(rv);
                reviews++;
            }
            done++;
        }
        return new Result(done, apps, convs, msgs, reviews, guests.size());
    }

    /** 데모 계정과 그 계정이 남긴 신청·대화·메시지·후기를 모두 지운다 */
    @Transactional
    public Map<String, Integer> clear() {
        String like = "%" + DEMO_DOMAIN;
        Map<String, Integer> out = new LinkedHashMap<>();
        out.put("messages", em.createQuery("delete from ChatMessage m where m.conversation.id in "
                + "(select c.id from Conversation c where c.guest.username like :d)").setParameter("d", like).executeUpdate());
        out.put("conversations", em.createQuery("delete from Conversation c where c.guest.username like :d")
                .setParameter("d", like).executeUpdate());
        out.put("applications", em.createQuery("delete from RoommateApplication a where a.applicant.username like :d")
                .setParameter("d", like).executeUpdate());
        out.put("reviews", em.createQuery("delete from RoomReview r where r.author.username like :d")
                .setParameter("d", like).executeUpdate());
        out.put("guests", em.createQuery("delete from User u where u.username like :d")
                .setParameter("d", like).executeUpdate());
        return out;
    }

    private int message(Conversation c, User sender, String content, LocalDateTime at, LocalDateTime readAt) {
        ChatMessage m = new ChatMessage();
        m.setConversation(c);
        m.setSender(sender);
        m.setContent(content);
        m.setCreatedAt(at);
        m.setReadAt(readAt);
        em.persist(m);
        return 1;
    }

    private List<User> ensureGuests() {
        List<User> guests = new ArrayList<>();
        for (int i = 0; i < NAMES.length; i++) {
            String username = String.format("guest%02d", i + 1) + DEMO_DOMAIN;
            User u = userRepository.findByUsername(username).orElse(null);
            if (u == null) {
                u = new User(username,
                        passwordEncoder.encode(UUID.randomUUID().toString()),
                        "LOCAL",
                        "데모 " + NAMES[i],
                        "대한민국",
                        "010-0000-0000",
                        "GUEST",
                        LIFESTYLES[i % LIFESTYLES.length]);
                u = userRepository.save(u);
            }
            guests.add(u);
        }
        return guests;
    }

    private static List<User> pickGuests(List<User> guests, Random rnd, int n) {
        List<User> copy = new ArrayList<>(guests);
        List<User> out = new ArrayList<>();
        for (int i = 0; i < n && !copy.isEmpty(); i++) out.add(copy.remove(rnd.nextInt(copy.size())));
        return out;
    }

    private static String review(int rating, List<String> options, Random rnd) {
        String opt = options.isEmpty() ? "기본 가구" : options.get(rnd.nextInt(options.size()));
        String[] pool = rating == 5 ? REVIEWS_5 : rating == 4 ? REVIEWS_4 : REVIEWS_3;
        return pool[rnd.nextInt(pool.length)].replace("{opt}", opt);
    }

    private static final String[][] QUESTIONS = {
            {"안녕하세요! {type} 보고 연락드려요. 혹시 {month}월 초에 입주 가능할까요?",
                    "안녕하세요! 네, {month}월 초 입주 가능합니다. 원하시는 날짜 알려 주시면 맞춰 볼게요."
                            .replace("{month}", "다음 달")},
            {"관리비는 월세에 포함인가요, 따로 내는 건가요?",
                    "관리비는 월 5만 원 정도 따로 있고 인터넷·수도가 포함이에요. 전기·가스는 사용량대로 나눠 냅니다."},
            {"근처에 편의점이나 마트가 가까운지 궁금합니다.",
                    "걸어서 3분 거리에 편의점이 있고, 큰 마트는 버스로 두 정거장이에요. 지하철역도 가까운 편입니다."},
            {"현재 같이 사시는 분들 생활 패턴이 어떻게 되시나요? 저는 {life} 편이에요.",
                    "지금 계신 분들은 대부분 직장인이라 평일 밤에는 조용한 편이에요. 생활 패턴 잘 맞으실 것 같아요!"},
            {"방 직접 보러 가 볼 수 있을까요? 이번 주말 괜찮으신지요.",
                    "네 가능합니다. 토요일 오후 2시나 일요일 오전 11시 중에 편하신 시간 말씀해 주세요."},
            {"택배는 어디로 받으면 되나요? 공동현관 비밀번호가 있는지 궁금해요.",
                    "공동현관 안쪽에 택배함이 있어요. 입주 확정되면 비밀번호 바로 알려 드릴게요."},
            {"계약 기간은 최소 몇 개월인가요?",
                    "최소 6개월부터 가능하고, 이후에는 한 달 전에만 말씀해 주시면 연장이나 퇴실 모두 괜찮아요."},
            {"주방 사용 규칙이 있을까요? 요리를 자주 하는 편이라서요.",
                    "주방은 자유롭게 쓰시면 되고, 사용 후 바로 설거지만 부탁드려요. 냉장고 칸도 나눠 드립니다."},
    };
    private static final String[] FOLLOW_UPS = {
            "답변 감사합니다! 입주 신청서 보내 드릴게요.", "자세히 알려 주셔서 감사해요. 조금 더 고민해 보고 연락드릴게요.",
            "좋네요! 그럼 신청서 작성해서 보내겠습니다.", "확인했습니다. 감사합니다 :)", "네 알겠습니다. 주말에 뵐게요!"};
    private static final String[] HOST_CLOSINGS = {
            "네, 신청서 확인하는 대로 바로 연락드릴게요!", "편하게 고민해 보시고 궁금한 점 있으면 언제든 물어보세요.",
            "좋습니다. 기다리고 있을게요 :)", "감사합니다. 좋은 하루 보내세요!"};
    private static final String[] INTRODUCTIONS = {
            "안녕하세요. 회사 근처로 이사를 준비하고 있는 직장인입니다. {life} 편이고 공용 공간은 늘 깨끗하게 쓰겠습니다.",
            "대학원생입니다. 낮에는 주로 연구실에 있고 밤에는 조용히 지내는 편이에요. 잘 부탁드립니다!",
            "취업 준비 중인 학생입니다. 생활 패턴은 {life} 쪽이고, 흡연은 하지 않습니다.",
            "이직하면서 새 집을 찾고 있어요. 청소 당번이나 규칙 잘 지키겠습니다.",
            "교환학생 마치고 돌아와 방을 구하고 있습니다. {life} 편이라 함께 지내기 편하실 거예요."};
    private static final String[] ACCEPT_NOTES = {
            "환영합니다! 입주일 맞춰서 열쇠랑 생활 안내 드릴게요.", "같이 지내게 되어 반가워요. 입주 전에 한 번 연락드릴게요.",
            "신청 감사합니다. 입주 당일 오전에 계약서 같이 확인해요."};
    private static final String[] REVIEWS_5 = {
            "사진보다 실제가 더 깔끔했어요. {opt} 있어서 생활하기 편했고 호스트님 답장도 정말 빨랐습니다.",
            "룸메이트분들이 다들 배려심이 많아서 지내기 좋았어요. 역까지 가깝고 밤에도 동네가 조용합니다.",
            "입주 전 문의부터 계약까지 친절하게 안내해 주셨어요. {opt} 상태도 좋고 공용 공간 관리가 잘 돼요.",
            "처음 셰어하우스 살아 보는데 걱정했던 것보다 훨씬 편했어요. 규칙이 명확해서 다툼이 없었습니다."};
    private static final String[] REVIEWS_4 = {
            "전반적으로 만족해요. {opt} 잘 되어 있고 위치도 좋아요. 다만 주말 저녁에는 조금 시끄러울 때가 있어요.",
            "호스트님이 문제 생기면 바로 해결해 주세요. 방 크기는 사진보다 살짝 작게 느껴졌지만 지내기 괜찮았습니다.",
            "가격 대비 괜찮은 방이에요. 관리비가 조금 있지만 인터넷 포함이라 납득했어요.",
            "동네가 조용하고 치안도 괜찮은 편이에요. 세탁기 쓰는 시간만 조율하면 불편한 점 없었어요."};
    private static final String[] REVIEWS_3 = {
            "위치는 좋은데 방음이 조금 아쉬웠어요. 호스트님 응대는 친절했습니다.",
            "무난하게 지냈어요. {opt}이(가) 가끔 고장 나서 수리까지 며칠 걸린 적이 있어요.",
            "가격은 괜찮지만 공용 욕실 쓰는 시간이 겹쳐서 아침에 조금 불편했어요."};
}
