package com.example.sharestay.service;

import com.example.sharestay.entity.Host;
import com.example.sharestay.repository.HostRepository;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.UserRepository;
import com.example.sharestay.dto.AuthResponse;
import com.example.sharestay.dto.SignupRequest;
import com.example.sharestay.dto.UpdateUserRequest;
import com.example.sharestay.dto.UserProfileResponse;
import com.example.sharestay.security.SecurityUtils;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class UserService {
    private final UserRepository userRepository;
    private final HostRepository hostRepository;
    private final com.example.sharestay.repository.RoomRepository roomRepository;
    private final com.example.sharestay.adminsettings.RoleChangePinService ownerPolicy;
    private final BCryptPasswordEncoder passwordEncoder;

    public AuthResponse signup(SignupRequest request) {
        if (request.getUsername() == null || !request.getUsername().trim().matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")) {
            throw new IllegalArgumentException("이메일 형식이 올바르지 않습니다.");
        }
        AccountService.validateNewPassword(request.getPassword());
        if (userRepository.existsByUsername(request.getUsername())) {
            throw new IllegalArgumentException("이미 존재하는 이메일입니다.");
        }
        // 가입 시 선택 가능한 역할은 GUEST/HOST 뿐 (ADMIN 자가 지정 차단)
        String role = request.getRole() == null ? "GUEST" : request.getRole().trim().toUpperCase();
        if (!role.equals("GUEST") && !role.equals("HOST")) {
            throw new IllegalArgumentException("허용되지 않는 역할입니다.");
        }

        User user = new User(
                request.getUsername(),
                passwordEncoder.encode(request.getPassword()),
                "LOCAL",
                request.getNickname(),
                request.getAddress(),
                request.getPhoneNumber(),
                role,
                request.getLifeStyle()
        );

        User savedUser = userRepository.save(user);
        Host host = null;

        if ("HOST".equals(role)) {
            if (request.getHostIntroduction() == null || request.getHostIntroduction().isEmpty()) {
                throw new IllegalArgumentException("호스트 소개를 입력해 주세요.");
            }
            if (!request.isHostTermsAgreed()) {
                throw new IllegalArgumentException("호스트 약관에 동의해야 합니다.");
            }

            host = new Host(request.getHostIntroduction(), request.isHostTermsAgreed(), savedUser);
            hostRepository.save(host);
        }

        return AuthResponse.from(savedUser, host);
    }

    public UserProfileResponse getUser(String username) {
        assertSelfOrAdmin(username);
        User user = loadUserEntity(username);
        return toResponse(user);
    }

    public List<UserProfileResponse> getAllUser() {
        assertAdmin();
        // 호스트 정보를 한 번에 읽어 회원 수만큼 DB를 왕복하지 않게 한다
        java.util.Map<Long, Host> hosts = new java.util.HashMap<>();
        for (Host h : hostRepository.findAll()) {
            if (h.getUser() != null) hosts.put(h.getUser().getId(), h);
        }
        return userRepository.findAll().stream()
                .map(u -> toResponse(u, hosts.get(u.getId())))
                .collect(Collectors.toList());
    }

    public UserProfileResponse updateUser(String username, UpdateUserRequest request) {
        assertSelfOrAdmin(username);
        if (ownerPolicy.isOwner(username) && !ownerPolicy.isOwner(SecurityUtils.getCurrentUsername())) {
            throw new AccessDeniedException(ownerPolicy.ownerUsername() + " 계정 정보는 본인만 수정할 수 있습니다.");
        }
        User user = loadUserEntity(username);

        if (request.getNickname() != null) {
            user.setNickname(request.getNickname());
        }
        if (request.getAddress() != null) {
            user.setAddress(request.getAddress());
        }
        if (request.getPhoneNumber() != null) {
            user.setPhoneNumber(request.getPhoneNumber());
        }
        if (request.getLifeStyle() != null) {
            user.setLifeStyle(request.getLifeStyle());
        }

        handleHostUpdate(user, request);

        User saved = userRepository.save(user);
        return toResponse(saved);
    }

    private static final java.util.Set<String> ROLES = java.util.Set.of("GUEST", "HOST", "ADMIN");

    /**
     * 관리자 전용 권한 변경. 권한은 요청마다 DB에서 읽으므로 바로 반영된다.
     * - 자기 자신의 권한은 바꿀 수 없다 (실수로 관리자 권한을 잃지 않도록)
     * - 마지막 관리자는 강등할 수 없다
     * - 등록한 방이 있는 호스트는 게스트로 바꿀 수 없다 (방 관리 권한이 사라지므로)
     * - 호스트가 되면 호스트 프로필을 만들어 둔다
     */
    @org.springframework.transaction.annotation.Transactional
    public UserProfileResponse changeRole(Long userId, String rawRole) {
        if (!SecurityUtils.isAdmin()) {
            throw new AccessDeniedException("관리자만 권한을 바꿀 수 있습니다.");
        }
        String role = rawRole == null ? "" : rawRole.trim().toUpperCase().replaceFirst("^ROLE_", "");
        if (!ROLES.contains(role)) {
            throw new IllegalArgumentException("권한은 GUEST, HOST, ADMIN 중 하나여야 합니다.");
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("회원을 찾을 수 없습니다."));
        if (ownerPolicy.isOwner(user.getUsername())) {
            throw new IllegalArgumentException(ownerPolicy.ownerUsername() + " 계정은 관리자 권한으로 고정되어 있어 바꿀 수 없습니다.");
        }
        String current = user.getRole() == null ? "GUEST" : user.getRole().toUpperCase().replaceFirst("^ROLE_", "");
        if (current.equals(role)) {
            return toResponse(user);
        }
        if (user.getUsername() != null && user.getUsername().equals(SecurityUtils.getCurrentUsername())) {
            throw new IllegalArgumentException("자기 자신의 권한은 바꿀 수 없습니다. 다른 관리자에게 요청해 주세요.");
        }
        if ("ADMIN".equals(current) && userRepository.countByRoleIgnoreCase("ADMIN") <= 1) {
            throw new IllegalArgumentException("마지막 관리자는 다른 권한으로 바꿀 수 없습니다.");
        }
        Host host = hostRepository.findByUser(user).orElse(null);
        if ("GUEST".equals(role) && host != null && !roomRepository.findByHostId(host.getId()).isEmpty()) {
            throw new IllegalArgumentException("등록한 방이 있는 호스트는 게스트로 바꿀 수 없습니다. 방을 먼저 정리해 주세요.");
        }
        if ("HOST".equals(role) && host == null) {
            hostRepository.save(new Host("", true, user));
        }
        user.setRole(role);
        return toResponse(userRepository.save(user));
    }

    /** 관리자 전용: 본인 확인 호스트 표시 */
    @org.springframework.transaction.annotation.Transactional
    public UserProfileResponse setIdentityVerified(Long userId, boolean verified) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("회원을 찾을 수 없습니다."));
        user.setIdentityVerified(verified ? Boolean.TRUE : null);
        return toResponse(user, hostRepository.findByUser(user).orElse(null));
    }

    /** 관리자 전용: 데모 계정 지정·해제. @sharestay.demo 계정은 항상 데모이고, 최고 관리자는 지정할 수 없다 */
    @org.springframework.transaction.annotation.Transactional
    public UserProfileResponse setDemo(Long userId, boolean demo) {
        if (!SecurityUtils.isAdmin()) {
            throw new AccessDeniedException("관리자만 지정할 수 있습니다.");
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("회원을 찾을 수 없습니다."));
        if (user.getUsername() != null && user.getUsername().endsWith("@sharestay.demo")) {
            throw new IllegalArgumentException("자동 생성된 데모 계정은 항상 데모 계정입니다.");
        }
        if (demo && ownerPolicy.isOwner(user.getUsername())) {
            throw new IllegalArgumentException(ownerPolicy.ownerUsername() + " 계정은 데모 계정으로 지정할 수 없습니다.");
        }
        user.setDemoAccount(demo ? Boolean.TRUE : null);
        return toResponse(userRepository.save(user));
    }

    private void handleHostUpdate(User user, UpdateUserRequest request) {
        if (request.getHostIntroduction() == null || request.getHostIntroduction().isBlank()) {
            return;
        }
        if (!"HOST".equalsIgnoreCase(user.getRole()) && !SecurityUtils.isAdmin()) {
            throw new AccessDeniedException("호스트 정보는 호스트 계정만 수정할 수 있습니다.");
        }
        Host host = hostRepository.findByUser(user).orElseGet(() -> new Host("", true, user));

        host.setIntroduction(request.getHostIntroduction());
        hostRepository.save(host);
    }

    private User loadUserEntity(String username) {
        Optional<User> user = userRepository.findByUsername(username);
        return user.orElseThrow(() -> new RuntimeException("사용자를 찾을 수 없습니다."));
    }

    private UserProfileResponse toResponse(User user) {
        return toResponse(user, hostRepository.findByUser(user).orElse(null));
    }

    private UserProfileResponse toResponse(User user, Host host) {
        return new UserProfileResponse(
                user.getId(),
                user.getUsername(),
                user.getNickname(),
                user.getAddress(),
                user.getPhoneNumber(),
                user.getLifeStyle(),
                user.getRole(),
                user.getSignupDate(),
                host != null ? host.getId() : null,
                host != null ? host.getIntroduction() : null,
                host != null ? host.isTermsAgreed() : false,
                user.isDemo(),
                user.getProfileImageUrl(),
                user.isIdentityVerified(),
                user.getMemberCode()
        );
    }

    private void assertSelfOrAdmin(String username) {
        if (SecurityUtils.isAdmin()) {
            return;
        }
        String currentUser = SecurityUtils.getCurrentUsername();
        if (currentUser == null || !currentUser.equalsIgnoreCase(username)) {
            throw new AccessDeniedException("본인 정보에 대해서만 접근할 수 있습니다.");
        }
    }

    private void assertAdmin() {
        if (!SecurityUtils.isAdmin()) {
            throw new AccessDeniedException("관리자 권한이 필요합니다.");
        }
    }
}
