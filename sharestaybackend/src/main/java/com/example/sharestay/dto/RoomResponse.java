package com.example.sharestay.dto;

import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor
@AllArgsConstructor
public class RoomResponse {
    private Long id;
    private String title;
    private double rentPrice;
    private int deposit;
    private String address;
    private String type;
    private int availabilityStatus;
    private String description;
    private List<String> options;
    private List<String> lifestyle;
    private String preferredGender;
    private String preferredAge;
    private Integer totalMembers;
    private List<RoomImageResponse> images;
    //private String shareLinkUrl;
    private Long hostId;
    private Long hostUserId;
    private String houseRules;
    private com.example.sharestay.safety.RoomSafety safety;
    private boolean verified;
    private boolean hasVideo;
    private java.time.LocalDateTime createdAt;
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
