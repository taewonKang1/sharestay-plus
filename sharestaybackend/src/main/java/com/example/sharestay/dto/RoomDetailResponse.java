package com.example.sharestay.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import java.util.List;

@Getter
@NoArgsConstructor
@AllArgsConstructor
public class RoomDetailResponse {
    private Long id;
    private String title;
    private double rentPrice;
    private int deposit;
    private String address;
    private String type;
    private int availabilityStatus;
    private String description;

    // 룸메이트 선호 추가
    private String preferredGender;
    private String preferredAge;
    private Integer totalMembers;

    private List<String> lifestyle;
    private List<String> options;
    private Double latitude;
    private Double longitude;
    private List<String> imageUrls;
//    private String shareLinkUrl;

    // 호스트 프로필로 들어가서 수정할 때 필요해서 추가
    private Long hostId;
    private Long hostUserId;

    private String hostIntroduction;
    private String hostNickname;
    private String houseRules;
    private com.example.sharestay.safety.RoomSafety safety;
    private String hostProfileImageUrl;
    private String videoUrl;
    private boolean verified;
    private boolean hostVerified;
    private boolean duplicatePhotoSuspect;
    private String code;

    /** 관리비·최소 거주·가까운 역 */
    private Integer maintenanceFee;
    private Boolean maintenanceIncluded;
    private Integer minStayMonths;
    private String nearestStation;
    private Integer stationDistanceM;

    /** 운영진이 가린 방 (본인·운영진에게만 내려감) */
    private boolean hidden;
    private String hiddenReason;
}
