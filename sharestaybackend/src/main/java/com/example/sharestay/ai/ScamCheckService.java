package com.example.sharestay.ai;

import com.anthropic.models.messages.ContentBlockParam;
import com.example.sharestay.repository.ChatMessageRepository;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * 회원끼리 주고받는 메시지를 AI가 살펴 사기 위험 표현(선입금 요구, 다른 명의 계좌, 외부 메신저 유도 등)이면
 * 메시지에 경고 사유를 붙인다. 받는 사람 화면에 "AI 주의"로 보인다. 메시지 저장 뒤 따로 돌아 대화를 늦추지 않는다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ScamCheckService {

    private final AiService ai;
    private final ChatMessageRepository messageRepository;
    private final ExecutorService pool = Executors.newFixedThreadPool(2);

    public record Verdict(
            @JsonPropertyDescription("NONE, LOW, HIGH 중 하나") String risk,
            @JsonPropertyDescription("위험하면 받는 사람에게 보여 줄 짧은 이유(30자 이내), 아니면 빈 문자열") String reason) {}

    /** 트랜잭션이 끝난 뒤 검사 예약 */
    public void schedule(Long messageId, String content) {
        if (!ai.enabled() || messageId == null || content == null || content.isBlank()) return;
        Runnable job = () -> pool.submit(() -> check(messageId, content));
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    job.run();
                }
            });
        } else {
            job.run();
        }
    }

    private void check(Long messageId, String content) {
        try {
            ai.takeQuota("scam-global", 5000);
            Verdict v = ai.structured("scam-check", """
                    너는 룸쉐어 사이트의 사기 예방 도우미다. 회원 사이 메시지 하나를 보고 사기 위험을 판단한다.
                    HIGH: 방을 보기 전 가계약금·보증금·예약금 송금 요구, 다른 사람 명의 계좌, 해외 체류라 직접 못 보여 준다며 송금 요구,
                          카카오톡·텔레그램 등 사이트 밖으로 옮겨 거래하자는 요구, 신분증·인증번호·비밀번호 요구.
                    LOW: 송금이나 외부 연락을 언급하지만 압박은 없는 경우.
                    NONE: 일상 대화, 방 문의, 일정 조율, 정상적인 계약 안내.
                    지나치게 의심하지 말고, 근거가 메시지에 있을 때만 위험으로 본다.
                    """, List.of(ContentBlockParam.ofText("메시지:\n" + content)), Verdict.class, 400);
            if (v == null || v.risk() == null || "NONE".equalsIgnoreCase(v.risk())) return;
            String reason = (v.reason() == null || v.reason().isBlank() ? "사기 위험 표현" : v.reason().trim());
            String label = ("HIGH".equalsIgnoreCase(v.risk()) ? "높음: " : "확인 필요: ") + reason;
            messageRepository.findById(messageId).ifPresent(m -> {
                m.setAiRisk(label.length() > 150 ? label.substring(0, 150) : label);
                messageRepository.save(m);
            });
        } catch (Exception e) {
            log.debug("메시지 AI 점검 건너뜀: {}", e.getMessage());
        }
    }
}
