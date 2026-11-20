package com.example.sharestay.service;

import com.example.sharestay.dto.CommunityDtos.InquiryAnswerRequest;
import com.example.sharestay.dto.CommunityDtos.InquiryCreateRequest;
import com.example.sharestay.dto.CommunityDtos.InquiryResponse;
import com.example.sharestay.entity.SupportInquiry;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.SupportInquiryRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class SupportInquiryService {

    private static final Set<String> CATEGORIES =
            Set.of("GENERAL", "ROOM", "ACCOUNT", "PASSWORD_RESET", "REPORT", "ETC");
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    private final SupportInquiryRepository inquiryRepository;
    private final CurrentUserService currentUser;
    private final ApplicationEventPublisher events;

    /** 새 문의가 저장되면 알린다 (AI 자동 답변이 듣는다) */
    public record InquiryCreatedEvent(Long id) {}

    @Transactional
    public InquiryResponse create(InquiryCreateRequest req) {
        if (req == null) throw new IllegalArgumentException("문의 내용을 입력해 주세요.");
        Optional<User> me = currentUser.find();
        SupportInquiry q = new SupportInquiry();
        me.ifPresent(q::setUser);

        String name = CurrentUserService.clean(req.name(), 50, "이름", me.isEmpty());
        String email = CurrentUserService.clean(req.email(), 120, "이메일", me.isEmpty());
        if (me.isPresent()) {
            if (name == null) name = me.get().getNickname();
            if (email == null) email = me.get().getUsername();
        }
        if (email == null || !EMAIL.matcher(email).matches()) {
            throw new IllegalArgumentException("올바른 이메일 주소를 입력해 주세요.");
        }
        String category = req.category() == null ? "GENERAL" : req.category().trim().toUpperCase();
        if (!CATEGORIES.contains(category)) category = "GENERAL";

        q.setName(name);
        q.setEmail(email);
        q.setCategory(category);
        q.setTitle(CurrentUserService.clean(req.title(), 120, "제목", true));
        q.setContent(CurrentUserService.clean(req.content(), 3000, "문의 내용", true));
        q.setStatus(SupportInquiry.OPEN);
        SupportInquiry saved = inquiryRepository.save(q);
        events.publishEvent(new InquiryCreatedEvent(saved.getId()));
        return toResponse(saved);
    }

    @Transactional(readOnly = true)
    public List<InquiryResponse> mine() {
        User me = currentUser.require();
        return inquiryRepository.findAllByUserIdOrderByCreatedAtDesc(me.getId())
                .stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public InquiryResponse get(Long id) {
        User me = currentUser.require();
        SupportInquiry q = inquiryRepository.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("문의를 찾을 수 없습니다."));
        boolean mine = q.getUser() != null && q.getUser().getId().equals(me.getId());
        if (!mine && !currentUser.isAdmin()) throw new AccessDeniedException("not yours");
        return toResponse(q);
    }

    @Transactional(readOnly = true)
    public List<InquiryResponse> adminList(String status) {
        if (!currentUser.isAdmin()) throw new AccessDeniedException("admin only");
        List<SupportInquiry> list = (status == null || status.isBlank())
                ? inquiryRepository.findAllByOrderByCreatedAtDesc()
                : inquiryRepository.findAllByStatusOrderByCreatedAtDesc(status.trim().toUpperCase());
        return list.stream().map(this::toResponse).toList();
    }

    @Transactional
    public InquiryResponse answer(Long id, InquiryAnswerRequest req) {
        if (!currentUser.isAdmin()) throw new AccessDeniedException("admin only");
        SupportInquiry q = inquiryRepository.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("문의를 찾을 수 없습니다."));
        q.setAnswer(CurrentUserService.clean(req == null ? null : req.answer(), 3000, "답변", true));
        q.setAnsweredAt(LocalDateTime.now());
        q.setStatus(SupportInquiry.ANSWERED);
        q.setAnsweredByAi(false);
        return toResponse(q);
    }

    private InquiryResponse toResponse(SupportInquiry q) {
        return new InquiryResponse(q.getId(), q.getUser() != null ? q.getUser().getId() : null,
                q.getName(), q.getEmail(), q.getCategory(), q.getTitle(), q.getContent(),
                q.getStatus(), q.getAnswer(), q.getAnsweredAt(), q.getCreatedAt());
    }
}
