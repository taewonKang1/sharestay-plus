package com.example.sharestay.service;

import com.example.sharestay.dto.RoomDetailResponse;
import com.example.sharestay.dto.RoomImageResponse;
import com.example.sharestay.dto.RoomRequest;
import com.example.sharestay.dto.RoomResponse;
import com.example.sharestay.entity.Host;
import com.example.sharestay.entity.Room;
import com.example.sharestay.entity.RoomImage;
//import com.example.sharestay.entity.ShareLink;
import com.example.sharestay.repository.FavoriteRepository;
import com.example.sharestay.repository.HostRepository;
import com.example.sharestay.repository.RoomImageRepository;
import com.example.sharestay.repository.RoomRepository;
import java.util.List;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
@RequiredArgsConstructor
@lombok.extern.slf4j.Slf4j
public class RoomService {

    private final RoomRepository roomRepository;
    private final RoomImageRepository roomImageRepository;
    private final HostRepository hostRepository;
    private final FirebaseService firebaseService;
    private final FavoriteRepository favoriteRepository;
    private final com.example.sharestay.safety.SafetyDataService safetyDataService;
    private final RoomListCache roomListCache;
    private final com.example.sharestay.repository.UserRepository userRepository;
    private final com.example.sharestay.repository.RoommateApplicationRepository applicationRepository;
    private final com.example.sharestay.repository.ChatMessageRepository chatMessageRepository;
    private final com.example.sharestay.repository.ConversationRepository conversationRepository;
    private final com.example.sharestay.repository.RoomReviewRepository reviewRepository;
    private final com.example.sharestay.moderation.UserHiddenRoomRepository userHiddenRoomRepository;

    /** 방 소유 호스트 본인 또는 관리자만 수정/삭제 가능 */
    private void assertCanModify(Room room) {
        if (!canModify(room)) {
            throw new org.springframework.security.access.AccessDeniedException("not the room owner");
        }
    }

    /** 방 소유 호스트 본인 또는 관리자인지 */
    private static boolean canModify(Room room) {
        if (com.example.sharestay.security.SecurityUtils.isAdmin()) return true;
        String username = com.example.sharestay.security.SecurityUtils.getCurrentUsername();
        String owner = (room.getHost() != null && room.getHost().getUser() != null)
                ? room.getHost().getUser().getUsername() : null;
        return username != null && username.equals(owner);
    }

    /** 방 등록 호스트: 로그인한 사용자의 호스트 정보 (관리자는 요청의 hostId 사용 가능) */
    private Host resolveHost(Long requestedHostId) {
        String username = com.example.sharestay.security.SecurityUtils.getCurrentUsername();
        var user = userRepository.findByUsername(username)
                .orElseThrow(() -> new org.springframework.security.access.AccessDeniedException("login required"));
        var own = hostRepository.findByUser(user);
        if (own.isPresent()) return own.get();
        // 관리자: 다른 호스트 대신 등록할 때만 hostId를 쓰고, 없거나 틀리면 관리자 본인의 호스트 정보를 만든다
        if (com.example.sharestay.security.SecurityUtils.isAdmin() && requestedHostId != null) {
            var other = hostRepository.findById(requestedHostId);
            if (other.isPresent()) return other.get();
        }
        // 호스트(또는 관리자)인데 호스트 정보가 없는 경우 자동 생성
        if ("HOST".equalsIgnoreCase(user.getRole()) || com.example.sharestay.security.SecurityUtils.isAdmin()) {
            return hostRepository.save(new Host("", true, user));
        }
        throw new org.springframework.security.access.AccessDeniedException("host only");
    }


    // 상세보기
    /*
        이 메서드 안에서 DB 작업(삭제 + 저장)이 하나의 트랜잭션으로 처리됨
        중간에 예외 나면 전체 롤백
     */
    /** 주소에 쓰인 값으로 방 상세: 방 코드(R…) 또는 예전 숫자 번호 */
    @Transactional(readOnly = true)
    public RoomDetailResponse getRoomDetailByKey(String key) {
        if (key != null && key.matches("\\d{1,18}")) return getRoomDetail(Long.parseLong(key));
        Room room = roomRepository.findByCode(key == null ? "" : key.trim().toUpperCase())
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("방을 찾을 수 없습니다."));
        return getRoomDetail(room.getId());
    }

    @Transactional(readOnly = true)
    public RoomDetailResponse getRoomDetail(Long roomId) {
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("방을 찾을 수 없습니다."));
        // 운영진이 가린 방은 호스트 본인과 운영진만 볼 수 있다
        boolean privileged = canModify(room);
        if (room.isHiddenByAdmin() && !privileged) {
            throw new jakarta.persistence.EntityNotFoundException("방을 찾을 수 없습니다.");
        }

        List<String> imageUrls = roomImageRepository.findByRoomId(roomId)
                .stream()
                .map(RoomImage::getImageUrl)
                .collect(Collectors.toList());

        Long hostId = room.getHost() != null ? room.getHost().getId() : null;
        Long hostUserId = (room.getHost() != null && room.getHost().getUser() != null)
                ? room.getHost().getUser().getId()
                : null;
        String hostIntroduction = (room.getHost() != null)
                ? room.getHost().getIntroduction()
                : null;
        String hostNickname = (room.getHost() != null && room.getHost().getUser() != null)
                ? room.getHost().getUser().getNickname()   // 여기 User 엔티티에 맞춰서 getName()이면 그걸로
                : null;


        return new RoomDetailResponse(
                room.getId(),
                room.getTitle(),
                room.getRentPrice(),
                room.getDeposit(),
                room.getAddress(),
                room.getType(),
                room.getAvailabilityStatus(),
                room.getDescription(),
                room.getPreferredGender(),
                room.getPreferredAge(),
                room.getTotalMembers(),
                lifestyleOf(room),
                room.getOptionsAsList(),
                room.getLatitude(),
                room.getLongitude(),
                imageUrls,
                //room.getShareLink() != null ? room.getShareLink().getLinkUrl() : null,
                hostId,
                hostUserId,
                hostIntroduction,
                hostNickname,
                room.getHouseRules(),
                safetyOf(room),
                (room.getHost() != null && room.getHost().getUser() != null)
                        ? room.getHost().getUser().getProfileImageUrl() : null,
                room.getVideoUrl(),
                room.isVerifiedRoom(),
                room.getHost() != null && room.getHost().getUser() != null
                        && room.getHost().getUser().isIdentityVerified(),
                room.isDuplicateSuspect(),
                room.getCode(),
                room.getMaintenanceFee(),
                room.getMaintenanceIncluded(),
                room.getMinStayMonths(),
                room.getNearestStation(),
                room.getStationDistanceM(),
                room.isHiddenByAdmin(),
                room.isHiddenByAdmin() ? room.getHiddenReason() : null
        );
    }

    // RoomService 안에 추가 ⭐
    // 이미지 수정때문에 이미지 저장 공통 메서드 추가
    private static final int MAX_ROOM_IMAGES = 10;

    /** 다른 호스트 매물에 거의 같은 사진이 있으면 운영진 확인용 표시를 남긴다 (등록은 막지 않음) */
    private void flagDuplicatePhotos(Room room, List<Long> hashes) {
        if (hashes.isEmpty() || room.getHost() == null) return;
        for (Object[] row : roomImageRepository.findPhashesOfOtherHosts(room.getHost().getId())) {
            long other = (Long) row[0];
            for (long h : hashes) {
                if (com.example.sharestay.photo.ImageHash.distance(h, other) <= com.example.sharestay.photo.ImageHash.SAME_PHOTO_DISTANCE) {
                    room.setDuplicatePhotoSuspect(true);
                    log.info("사진 중복 의심: room {} ↔ room {}", room.getId(), row[1]);
                    return;
                }
            }
        }
    }

    private void saveRoomImages(Room room, List<MultipartFile> files) {
        if (files == null || files.isEmpty()) {
            return; // 업로드할 이미지가 없으면 아무 것도 안 함
        }

        List<Long> newHashes = new java.util.ArrayList<>();
        for (MultipartFile file : files) {
            if (file == null || file.isEmpty()) continue;
            // 1) Firebase에 파일 업로드하고 URL 받기
            String imageUrl = firebaseService.uploadFile(file);

            // 2) RoomImage 엔티티 생성 (room 연관관계 포함) + 유사도 비교용 해시
            RoomImage image = new RoomImage(room, imageUrl);
            try {
                image.setPhash(com.example.sharestay.photo.ImageHash.dHash(file.getBytes()));
            } catch (java.io.IOException ignored) { }
            if (image.getPhash() != null) newHashes.add(image.getPhash());

            // 3) room → roomImages 컬렉션에 추가
            room.getRoomImages().add(image);
        }
        flagDuplicatePhotos(room, newHashes);

        // 4) room 저장 (cascade 설정되어 있으면 같이 저장됨)
        roomRepository.save(room);
    }



    // 방 등록
    @Transactional
    public RoomResponse createRoom(RoomRequest request, List<MultipartFile> files) {
        roomListCache.invalidate();
        if (files != null && files.stream().filter(f -> f != null && !f.isEmpty()).count() > MAX_ROOM_IMAGES) {
            throw new IllegalArgumentException("사진은 최대 " + MAX_ROOM_IMAGES + "장까지 등록할 수 있습니다.");
        }
        Host host = resolveHost(request.getHostId());

        Room room = request.toEntity(host);

//        ShareLink shareLink = new ShareLink();
//        room.setShareLink(shareLink);

        // 위도/경도가 null이거나 0일 경우 DB에 null로 저장
        if (room.getLatitude() == null || room.getLatitude() == 0.0) {
            room.setLatitude(null);
        }
        if (room.getLongitude() == null || room.getLongitude() == 0.0) {
            room.setLongitude(null);
        }

        roomRepository.save(room);

        // 🔥 공통 메서드로 이미지 저장 (이전에는 업로드가 두 번 되던 문제 수정)
        saveRoomImages(room, files);

        return toResponse(room);
    }

    // 검색(간단 검색 / 필터 검색 통합)
    @Transactional(readOnly = true)
    public List<RoomResponse> searchRooms(
            String region, String district, String type,
            Double minPrice, Double maxPrice,
            String option, String keyword
    ) {
        String key = String.join("|", "search", String.valueOf(region), String.valueOf(district), String.valueOf(type),
                String.valueOf(minPrice), String.valueOf(maxPrice), String.valueOf(option), String.valueOf(keyword));
        return roomListCache.get(key, () -> roomRepository
                .searchRooms(district, region, type, minPrice, maxPrice, option, keyword)
                .stream()
                .map(this::toResponse)
                .collect(Collectors.toList()));
    }

    // 이미지 수정용(위에 만든 공통 메서드 활용)
    @Transactional
    public void updateRoomImages(Long roomId, List<MultipartFile> files, List<String> keepUrls) {
        roomListCache.invalidate();
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("방을 찾을 수 없습니다."));
        assertCanModify(room);
        if (!com.example.sharestay.security.SecurityUtils.isAdmin() && room.isVerifiedRoom()) {
            List<String> before = imageUrlsOf(room);
            boolean adds = files != null && files.stream().anyMatch(f -> f != null && !f.isEmpty());
            boolean removes = keepUrls == null || !keepUrls.containsAll(before);
            if (adds || removes) room.clearVerified();
        }

        List<String> oldUrls = imageUrlsOf(room);
        // 남길 사진: 이 방에 실제로 있던 사진만, 순서는 요청한 순서대로 (keepUrls가 null이면 모두 교체)
        List<String> kept = keepUrls == null ? List.of()
                : keepUrls.stream().filter(oldUrls::contains).distinct().toList();
        int newCount = files == null ? 0 : (int) files.stream().filter(f -> f != null && !f.isEmpty()).count();
        if (kept.size() + newCount > MAX_ROOM_IMAGES) {
            throw new IllegalArgumentException("사진은 최대 " + MAX_ROOM_IMAGES + "장까지 등록할 수 있습니다.");
        }

        // 1) 기존 이미지 행 삭제 후, 남길 사진을 순서대로 다시 넣는다 (유사도 해시는 유지)
        java.util.Map<String, Long> oldHash = new java.util.HashMap<>();
        for (RoomImage img : roomImageRepository.findByRoomId(roomId)) {
            if (img.getPhash() != null) oldHash.put(img.getImageUrl(), img.getPhash());
        }
        roomImageRepository.deleteAllByRoomId(roomId);
        room.getRoomImages().clear();  // JPA 엔티티의 컬렉션 내역도 같이 비워줌(1차 캐시 상태 정리)
        for (String url : kept) {
            RoomImage keptImage = new RoomImage(room, url);
            keptImage.setPhash(oldHash.get(url));
            room.getRoomImages().add(keptImage);
        }

        // 2) 새 이미지들 저장 (공통 메서드 활용)
        saveRoomImages(room, files);
        if (newCount == 0) roomRepository.save(room);

        // 3) 더 이상 쓰지 않는 예전 사진 파일 정리
        roomImageRepository.flush();
        cleanupUnusedImages(oldUrls);
    }


    @Transactional
    public RoomResponse updateRoom(Long roomId, RoomRequest request) {
        roomListCache.invalidate();
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("방을 찾을 수 없습니다."));
        assertCanModify(room);

        String oldAddress = room.getAddress();
        Object oldRent = room.getRentPrice(), oldDeposit = room.getDeposit();
        room.update(request);
        if (!com.example.sharestay.security.SecurityUtils.isAdmin() && (!java.util.Objects.equals(oldAddress, room.getAddress())
                || !java.util.Objects.equals(oldRent, room.getRentPrice())
                || !java.util.Objects.equals(oldDeposit, room.getDeposit()))) {
            room.clearVerified();
        }

        // 위도/경도가 null이거나 0일 경우 DB에 null로 저장
        if (room.getLatitude() == null || room.getLatitude() == 0.0) {
            room.setLatitude(null);
        }
        if (room.getLongitude() == null || room.getLongitude() == 0.0) {
            room.setLongitude(null);
        }

        Room updated = roomRepository.save(room);
        return toResponse(updated);
    }

    @Transactional
    public void deleteRoom(Long roomId) {
        roomListCache.invalidate();
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("방을 찾을 수 없습니다."));
        assertCanModify(room);
        favoriteRepository.deleteAllByRoomId(roomId);
        // 방에 딸린 신청·문의 대화·후기도 함께 정리 (메시지 → 대화 순서)
        applicationRepository.deleteAllByRoomId(roomId);
        chatMessageRepository.deleteAllByRoomId(roomId);
        conversationRepository.deleteAllByRoomId(roomId);
        reviewRepository.deleteAllByRoomId(roomId);
        userHiddenRoomRepository.deleteAllByRoomId(roomId);

        List<String> imageUrls = imageUrlsOf(room);
        roomRepository.delete(room);
        roomRepository.flush();
        cleanupUnusedImages(imageUrls);
    }

    /** 관리자: 매물 확인 표시 지정·해제 */
    @Transactional
    public void setRoomVerified(Long roomId, boolean verified) {
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("방을 찾을 수 없습니다."));
        room.setVerified(verified ? Boolean.TRUE : null);
        room.setVerifiedAt(verified ? java.time.LocalDateTime.now() : null);
        roomListCache.invalidate();
    }

    /** 관리자: 사진 중복 의심 표시 해제 (확인 결과 문제없음) */
    @Transactional
    public void clearDuplicateSuspect(Long roomId) {
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("방을 찾을 수 없습니다."));
        room.setDuplicatePhotoSuspect(null);
    }

    @Transactional(readOnly = true)
    public List<java.util.Map<String, Object>> duplicateSuspects() {
        return roomRepository.findByDuplicatePhotoSuspectTrue().stream().map(r -> {
            java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
            m.put("id", r.getId());
            m.put("title", r.getTitle());
            m.put("address", r.getAddress());
            m.put("hostNickname", r.getHost() != null && r.getHost().getUser() != null ? r.getHost().getUser().getNickname() : null);
            return m;
        }).toList();
    }

    private static List<String> imageUrlsOf(Room room) {
        return room.getRoomImages().stream().map(RoomImage::getImageUrl).toList();
    }

    /**
     * 더 이상 어떤 방에서도 쓰지 않는 사진 파일을 지운다.
     * DB에 저장한 파일은 같은 트랜잭션에서, 외부 저장소(Firebase) 파일은 커밋이 끝난 뒤 지운다.
     * 샘플 방처럼 여러 방이 같은 사진을 쓰면 남은 방이 있는 동안 지우지 않는다.
     */
    private void cleanupUnusedImages(List<String> urls) {
        if (urls == null || urls.isEmpty()) return;
        List<String> unused = urls.stream()
                .filter(u -> u != null && !u.isBlank())
                .distinct()
                .filter(u -> !roomImageRepository.existsByImageUrl(u))
                .toList();
        List<String> external = new java.util.ArrayList<>();
        for (String url : unused) {
            if (url.startsWith("/api/files/")) firebaseService.deleteFile(url);
            else external.add(url);
        }
        if (external.isEmpty()) return;
        Runnable deleteExternal = () -> external.forEach(url -> {
            try {
                firebaseService.deleteFile(url);
            } catch (RuntimeException e) {
                log.warn("사진 파일 정리 실패: {}", e.getClass().getSimpleName());
            }
        });
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
            org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                    new org.springframework.transaction.support.TransactionSynchronization() {
                        @Override
                        public void afterCommit() {
                            deleteExternal.run();
                        }
                    });
        } else {
            deleteExternal.run();
        }
    }

    // 그냥 전체 목록만 불러오기
    @Transactional(readOnly = true)
    public List<RoomResponse> getRoomList() {
        return roomListCache.get("all", () -> roomRepository.findAllVisible()
                .stream()
                .map(this::toResponse)
                .collect(Collectors.toList()));
    }

    @Transactional(readOnly = true)
    public List<RoomResponse> getRoomListByHost(Long hostId) {
        List<Room> rooms = roomRepository.findByHostId(hostId);
        // 가린 방은 호스트 본인·운영진에게만 (가렸다는 표시와 함께)
        return rooms.stream()
                .filter(r -> !r.isHiddenByAdmin() || canModify(r))
                .map(this::toResponse)
                .collect(Collectors.toList());
    }



    /**
     * 마이그레이션 용도: 기존 방들 중 공유 링크가 없는 경우 기본 ShareLink를 채워 넣습니다.
     * 존재하지 않으면 새 ShareLink를 생성하고 저장합니다.
     */
//    @Transactional
//    public void backfillShareLinks() {
//        List<Room> rooms = roomRepository.findAll();
//        for (Room room : rooms) {
//            if (room.getShareLink() == null) {
//                ShareLink link = new ShareLink();
//                room.setShareLink(link);
//                roomRepository.save(room);
//            }
//        }
//    }

    private RoomResponse toResponse(Room room) {
        List<RoomImageResponse> imageUrls = room.getRoomImages()
                .stream()
                .map(img -> new RoomImageResponse(img.getId(), img.getImageUrl()))
                .toList();

        Long hostId = room.getHost() != null ? room.getHost().getId() : null;
        Long hostUserId = (room.getHost() != null && room.getHost().getUser() != null)
                ? room.getHost().getUser().getId()
                : null;

        return new RoomResponse(
                room.getId(),
                room.getTitle(),
                room.getRentPrice(),
                room.getDeposit(),
                room.getAddress(),
                room.getType(),
                room.getAvailabilityStatus(),
                room.getDescription(),
                room.getOptionsAsList(),
                lifestyleOf(room),
                room.getPreferredGender(),
                room.getPreferredAge(),
                room.getTotalMembers(),
                imageUrls,
                //room.getShareLink() != null ? room.getShareLink().getLinkUrl() : null,
                hostId,
                hostUserId,
                room.getHouseRules(),
                safetyOf(room),
                room.isVerifiedRoom(),
                room.getVideoUrl() != null,
                room.getCreatedAt(),
                room.getCode(),
                room.getMaintenanceFee(),
                room.getMaintenanceIncluded(),
                room.getMinStayMonths(),
                room.getNearestStation(),
                room.getStationDistanceM(),
                room.isHiddenByAdmin(),
                room.isHiddenByAdmin() ? room.getHiddenReason() : null
        );
    }

    /** 관리자: 가까운 역 정보가 없는 방 (좌표·주소 포함) */
    @Transactional(readOnly = true)
    public List<java.util.Map<String, Object>> roomsMissingStation(int limit) {
        return roomRepository.findByNearestStationIsNullOrderByIdAsc(
                        org.springframework.data.domain.PageRequest.of(0, Math.max(1, Math.min(limit, 500))))
                .stream()
                .map(r -> {
                    java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
                    m.put("id", r.getId());
                    m.put("address", r.getAddress());
                    m.put("latitude", r.getLatitude());
                    m.put("longitude", r.getLongitude());
                    return m;
                }).toList();
    }

    @Transactional(readOnly = true)
    public long countMissingStation() {
        return roomRepository.countByNearestStationIsNull();
    }

    /** 관리자: 가까운 역 저장 (역이 없으면 '없음'으로 표시해 다시 묻지 않는다) */
    @Transactional
    public void setRoomStation(Long roomId, String station, Integer distanceM) {
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("방을 찾을 수 없습니다."));
        room.setStation(station == null || station.isBlank() ? "-" : station, distanceM);
        roomRepository.save(room);
        roomListCache.invalidate();
    }

    /** 주소로 못 찾으면 등록 때 저장한 '시도 시군구'로 찾는다 */
    private com.example.sharestay.safety.RoomSafety safetyOf(Room room) {
        return safetyDataService.roomSafety(room.getAddress())
                .or(() -> safetyDataService.roomSafety(room.getRegion()))
                .orElse(null);
    }

    /** 방에 생활 태그가 없으면 호스트 프로필의 생활 습관을 쓴다 (생활 궁합 계산용) */
    private List<String> lifestyleOf(Room room) {
        List<String> own = room.getLifestyleAsList();
        if (own != null && !own.isEmpty()) return own;
        if (room.getHost() == null || room.getHost().getUser() == null) return own;
        String s = room.getHost().getUser().getLifeStyle();
        if (s == null || s.isBlank()) return own;
        return java.util.Arrays.stream(s.split("[,·/]"))
                .map(String::trim).filter(t -> !t.isEmpty()).distinct().toList();
    }
}
