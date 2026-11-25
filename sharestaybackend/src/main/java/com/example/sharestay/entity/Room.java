package com.example.sharestay.entity;

import com.example.sharestay.dto.RoomRequest;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Data
@Entity
@NoArgsConstructor(force = true)
public class Room {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(nullable = false, updatable = false, name = "room_id")
    private Long id;

    // host랑 관계 (host 클래스 만든 곳이랑 머지후 주석 풀기
//    @ManyToOne(fetch = FetchType.LAZY)
//    @JoinColumn(name = "host_id")
//    private final Host host;

    @Column(nullable = false)
    private String title;

    @Column(nullable = false)
    private double rentPrice;   // 룸쉐어링 할 때의 가격

    @Column(nullable = false)
    private String address;

    @Column(nullable = false)
    private String type;  // 원룸인지 투룸인지

    @Column
    private Double latitude;  // 위도

    @Column
    private Double longitude;     // 경도

    @Column(nullable = false)
    private int availabilityStatus;   // 수용 인원

    @Column(nullable = false)
    private String description;  // 상세 설명 같은 거..?

    // 룸메이트 조건
    @Column
    private String preferredGender;   // 선호 성별

    @Column
    private String preferredAge;      // 선호 연령대

    @Column
    private Integer totalMembers;     // 총 인원수

    // 생활 패턴 (콤마로 구분된 문자열)
    @Column(length = 500)
    private String lifestyle;

    // 필터 검색 안 돼서 추가함 (한 꺼번에 저장하고 프론트에 , 기준으로 땜)
    @Column(length = 500)
    private String options;  // 예: "에어컨, 냉장고, 세탁기"
    /*
        Application 에서 room.setOption으로 넣으면 프론트에서 이미 쓰고 있는 extractTags 함수가
        "에어컨, 냉장고, 세탁기"를 잘라서 [ "에어컨", "냉장고", "세탁기" ]로 만들어줌.
     */

    @Column(nullable = false)
    private int deposit;

    // 생활 규칙 (자유 입력, 줄바꿈으로 항목 구분)
    @Column(length = 2000)
    private String houseRules;

    /** 영상 투어 링크 (YouTube·Vimeo만 허용) */
    @Column(length = 300)
    private String videoUrl;

    /** 지도 검색으로 얻은 '시도 시군구' (주소를 짧게 적어도 안전도를 찾기 위함) */
    @Column(length = 60)
    private String region;

    /** 운영진이 확인한 매물 */
    @Column
    private Boolean verified;

    @Column
    private java.time.LocalDateTime verifiedAt;

    /** 다른 호스트 매물과 사진이 매우 비슷함 (자동 감지, 운영진 확인용) */
    @Column
    private Boolean duplicatePhotoSuspect;

    /** 관리비 (월, 원). null이면 미입력 */
    @Column(name = "maintenance_fee")
    private Integer maintenanceFee;

    /** 관리비가 월세에 포함되는지 */
    @Column(name = "maintenance_included")
    private Boolean maintenanceIncluded;

    /** 최소 거주 기간 (개월). null이면 제한 없음 */
    @Column(name = "min_stay_months")
    private Integer minStayMonths;

    /** 가장 가까운 지하철역 이름과 직선거리(m) — 카카오 지도 검색 결과 */
    @Column(name = "nearest_station", length = 60)
    private String nearestStation;

    @Column(name = "station_distance_m")
    private Integer stationDistanceM;

    /** 주소·화면에 쓰는 방 코드 (예: R7KX3Q9M) */
    @Column(length = 12, unique = true)
    private String code;

    /** 등록 시각 (저장한 검색의 '새 방' 판단용, 예전 방은 null) */
    @Column(updatable = false)
    private java.time.LocalDateTime createdAt;

    @PrePersist
    void onCreate() {
        if (createdAt == null) createdAt = java.time.LocalDateTime.now();
        if (code == null) code = com.example.sharestay.publiccode.PublicCode.generate('R');
    }

    /** 운영진이 가린 글 (null이면 보임) */
    @Column
    private Boolean hidden;

    @Column(length = 300)
    private String hiddenReason;

    @Column
    private java.time.LocalDateTime hiddenAt;

    /** 가린 운영진 회원 번호(id) */
    @Column
    private Long hiddenBy;

    public boolean isHiddenByAdmin() { return Boolean.TRUE.equals(hidden); }

    /** 운영진 가리기·다시 보이기 */
    public void applyHidden(boolean hide, String reason, Long adminId) {
        this.hidden = hide ? Boolean.TRUE : null;
        this.hiddenReason = hide ? reason : null;
        this.hiddenAt = hide ? java.time.LocalDateTime.now() : null;
        this.hiddenBy = hide ? adminId : null;
    }

    public boolean isVerifiedRoom() { return Boolean.TRUE.equals(verified); }

    /** 주소·가격·사진처럼 중요한 내용이 바뀌면 운영진 인증을 다시 받아야 한다 */
    public void clearVerified() {
        this.verified = null;
        this.verifiedAt = null;
    }
    public boolean isDuplicateSuspect() { return Boolean.TRUE.equals(duplicatePhotoSuspect); }



//    // Room 이 저장될 때 함께 저장, 삭제 될 때 함께 삭제
//    @OneToOne(mappedBy = "room", cascade = CascadeType.ALL, orphanRemoval = true)
//    private ShareLink shareLink;
//
//    public void setShareLink(ShareLink shareLink) {
//        this.shareLink = shareLink;
//        if (shareLink != null && shareLink.getRoom() != this) {
//            shareLink.setRoom(this);  // 주인 쪽도 맞춰줌
//        }
//    }

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "host_id")
    private Host host;

    @JsonIgnoreProperties("room")    // RoomImage 클래스의 필드명이 room이기 때문
    @OneToMany(mappedBy = "room", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<RoomImage> roomImages = new ArrayList<>();

    /*
        List<RoomImage> roomImages 초기화를 new ArrayList<>() 로 해두면 NPE 방지됨.

RoomImage와 ShareLink의 cascade 관계는 명확히 관리되지만, 순환참조 방지를 위해 @ToString.Exclude 추가 추천.
     */


    public Room(Host host, String title, double rentPrice, String address, String type,
                double latitude, double longitude, int availabilityStatus, String description, int deposit) {
        this.host = host;
        this.title = title;
                this.rentPrice = rentPrice;
        this.address = address;
        this.type = type;
        this.latitude = latitude;
        this.longitude = longitude;
        this.availabilityStatus = availabilityStatus;
        this.description = description;
        this.deposit = deposit;
    }

    // 업데이트 메서드 (RoomRequest 기반)
    public void update(RoomRequest request) {
        this.title = request.getTitle();
        this.rentPrice = request.getRentPrice();
        this.deposit = request.getDeposit();
        this.address = request.getAddress();
        this.type = request.getType();
        this.latitude = request.getLatitude();
        this.longitude = request.getLongitude();
        this.availabilityStatus = request.getAvailabilityStatus();
        this.description = request.getDescription();
        this.preferredGender = request.getPreferredGender();
        this.preferredAge = request.getPreferredAge();
        this.totalMembers = request.getTotalMembers();
        this.houseRules = request.cleanHouseRules();
        this.videoUrl = RoomRequest.cleanVideoUrl(request.getVideoUrl());
        if (request.getRegion() != null && !request.getRegion().isBlank()) this.region = request.getRegion().trim();
        setOptionsFromList(request.safeOptions());
        setLifestyleFromList(request.safeLifestyle());
        applyExtras(request);
    }

    /** 관리비·최소 거주 기간·가까운 역 (역 정보는 새 값이 왔을 때만 바꾼다) */
    public void applyExtras(RoomRequest request) {
        this.maintenanceFee = request.getMaintenanceFee() == null ? null : Math.max(0, Math.min(request.getMaintenanceFee(), 10_000_000));
        this.maintenanceIncluded = request.getMaintenanceIncluded();
        this.minStayMonths = request.getMinStayMonths() == null ? null : Math.max(0, Math.min(request.getMinStayMonths(), 60));
        if (request.getNearestStation() != null && !request.getNearestStation().isBlank()) {
            setStation(request.getNearestStation(), request.getStationDistanceM());
        }
    }

    public void setStation(String name, Integer distanceM) {
        if (name == null || name.isBlank()) return;
        this.nearestStation = name.trim().length() > 60 ? name.trim().substring(0, 60) : name.trim();
        this.stationDistanceM = distanceM == null ? null : Math.max(0, Math.min(distanceM, 100_000));
    }
    // update()로, 수정할 때 매번 필드를 하나하나 꺼내서 set 할 필요가 없음.
    // room.update(request) 하면 끝

    // RoomImage 더미데이터 때문에 만들어 놓은 거
    public void addRoomImage(String imageUrl) {
        RoomImage image = new RoomImage();  // Lombok @Data / @NoArgsConstructor 있으니까 기본 생성자 사용
        image.setImageUrl(imageUrl);
        image.setRoom(this);               // 역방향 연관관계 세팅
        this.roomImages.add(image);        // 컬렉션에 추가
    }

    // options 검색할 때 필요 문자열을 List 형태로 변환
    // DTO → 엔티티 저장할 때 사용
    public void setOptionsFromList(List<String> optionList) {
        if (optionList == null || optionList.isEmpty()) {
            this.options = null;    // 혹은 "" 로 통일해도 됨
        } else {
            this.options = optionList.stream()
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .distinct()
                    .collect(Collectors.joining(","));
        }
    }

    // 엔티티 → DTO 보낼 때 사용 (문자열 → 리스트)
    public List<String> getOptionsAsList() {
        if (options == null || options.isBlank()) {
            return List.of();
        }
        return Arrays.stream(options.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.toList());
    }

    // lifestyle 검색/응답용
    public void setLifestyleFromList(List<String> lifestyleList) {
        if (lifestyleList == null || lifestyleList.isEmpty()) {
            this.lifestyle = null;
        } else {
            this.lifestyle = lifestyleList.stream()
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .distinct()
                    .collect(Collectors.joining(","));
        }
    }

    public List<String> getLifestyleAsList() {
        if (lifestyle == null || lifestyle.isBlank()) {
            return List.of();
        }
        return Arrays.stream(lifestyle.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.toList());
    }


}
