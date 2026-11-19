package com.example.sharestay.dto;

import com.example.sharestay.entity.Host;
import com.example.sharestay.entity.Room;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.springframework.web.multipart.MultipartFile;

import java.util.ArrayList;
import java.util.List;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class RoomRequest {   // 방 등록, 수정 할 때 필요함
    private Long hostId;
    private String title;
    private double rentPrice;
    private int deposit;
    private String address;
    private String type;

    private int availabilityStatus;
    private String description;

    private String preferredGender;
    private String preferredAge;
    private Integer totalMembers;

    // 옵션: 0개 이상 선택 가능 → List<String> (nullable 허용)
    private List<String> options;
    // 생활 패턴: 0개 이상 선택 가능
    private List<String> lifestyle;

    // 생활 규칙 (자유 입력)
    private String houseRules;

    // 영상 투어 링크 (선택)
    private String videoUrl;

    /** 지도 검색 결과의 '시도 시군구' */
    private String region;

    /** 관리비(월, 원), 관리비 포함 여부, 최소 거주 기간(개월) */
    private Integer maintenanceFee;
    private Boolean maintenanceIncluded;
    private Integer minStayMonths;
    /** 가장 가까운 지하철역 (화면이 카카오 지도로 찾아서 보냄) */
    private String nearestStation;
    private Integer stationDistanceM;

    private static final java.util.regex.Pattern VIDEO_URL = java.util.regex.Pattern.compile(
            "^https://(www\\.|m\\.)?(youtube\\.com/(watch\\?v=|shorts/|embed/)|youtu\\.be/|vimeo\\.com/)[A-Za-z0-9_\\-?=&/.]{3,200}$");

    /** YouTube·Vimeo 링크만 받는다. 비어 있으면 null */
    public static String cleanVideoUrl(String url) {
        if (url == null || url.isBlank()) return null;
        String v = url.trim();
        if (!VIDEO_URL.matcher(v).matches()) {
            throw new IllegalArgumentException("영상 링크는 YouTube 또는 Vimeo 주소만 넣을 수 있어요.");
        }
        return v;
    }

    public String cleanHouseRules() {
        if (houseRules == null || houseRules.isBlank()) return null;
        String v = houseRules.trim();
        if (v.length() > 2000) throw new IllegalArgumentException("생활 규칙은 2000자 이내로 입력해 주세요.");
        return v;
    }

    // 편의 메서드 (null 방지용)
    public List<String> safeOptions() {
        return options == null ? List.of() : options;
    }
    public List<String> safeLifestyle() {
        return lifestyle == null ? List.of() : lifestyle;
    }

    /*
        클라이언트가 옵션 안 보냈으면 options == null
        빈 배열 보내면 options.isEmpty() == true
        둘 다 “옵션 없음” 으로 처리하면 됨.
     */


    private double latitude;
    private double longitude;

    public Room toEntity(Host host) {
        Room room = new Room(
                host,
                this.title,
                this.rentPrice,
                this.address,
                this.type,
                this.latitude,
                this.longitude,
                this.availabilityStatus,
                this.description,
                this.deposit
        );
        room.setOptionsFromList(safeOptions());
        room.setLifestyleFromList(safeLifestyle());
        room.setPreferredGender(this.preferredGender);
        room.setPreferredAge(this.preferredAge);
        room.setTotalMembers(this.totalMembers);
        room.setHouseRules(cleanHouseRules());
        room.setVideoUrl(cleanVideoUrl(this.videoUrl));
        if (this.region != null && !this.region.isBlank()) room.setRegion(this.region.trim());
        room.applyExtras(this);
        return room;
    }
    //    private List<MultipartFile> images; // 여러 이미지 업로드 가능
    /*
        📌 이 필드는 프론트에서 FormData로 전송해야 합니다.
예: axios.post("/api/rooms", formData, { headers: { "Content-Type": "multipart/form-data" } })
     */

}
