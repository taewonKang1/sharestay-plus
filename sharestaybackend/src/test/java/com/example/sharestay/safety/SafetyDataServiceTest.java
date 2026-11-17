package com.example.sharestay.safety;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

class SafetyDataServiceTest {

    static SafetyDataService service;

    @BeforeAll
    static void setUp() {
        service = new SafetyDataService(new ObjectMapper());
        service.load();
    }

    private String region(String address) {
        return service.roomSafety(address).map(RoomSafety::region).orElse(null);
    }

    @Test
    void 시군구_주소를_찾는다() {
        assertThat(region("서울특별시 종로구 세종대로 175")).isEqualTo("서울 종로구");
        assertThat(region("서울 강남구 테헤란로 1")).isEqualTo("서울 강남구");
        assertThat(region("경기도 수원시 장안구 정자동")).isEqualTo("경기 수원시");
        assertThat(region("부산광역시 부산진구 중앙대로")).isEqualTo("부산 부산진구");
        assertThat(region("강원도 춘천시 중앙로")).isEqualTo("강원 춘천시");
        assertThat(region("서울종로구 종로 1")).isEqualTo("서울 종로구");
    }

    @Test
    void 개편된_행정구역_이름도_찾는다() {
        assertThat(region("인천광역시 제물포구 참외전로")).isEqualTo("인천 동구");
        assertThat(region("인천광역시 영종구 운서동")).isEqualTo("인천 중구");
        assertThat(region("인천광역시 검단구 검단로")).isEqualTo("인천 서구");
        assertThat(region("인천광역시 서해구 서곶로")).isEqualTo("인천 서구");
        assertThat(region("전남광주통합특별시 광산구 첨단로")).isEqualTo("광주 광산구");
        assertThat(region("전남광주통합특별시 순천시 장명로")).isEqualTo("전남 순천시");
    }

    @Test
    void 시군구가_없으면_시도_값을_쓴다() {
        RoomSafety s = service.roomSafety("울산광역시 1번지").orElseThrow();
        assertThat(s.scope()).isEqualTo("SIDO");
        assertThat(s.region()).isEqualTo("울산광역시");
        assertThat(region("세종특별자치시 한누리대로 2130")).isEqualTo("세종특별자치시");
        assertThat(region("제주특별자치도 제주시 문연로 6")).isEqualTo("제주특별자치도");
    }

    @Test
    void 모르는_주소는_비운다() {
        assertThat(service.roomSafety("Tokyo Shibuya")).isEmpty();
        assertThat(service.roomSafety("")).isEmpty();
        assertThat(service.roomSafety(null)).isEmpty();
    }

    @Test
    void 목록은_점수순이다() {
        var seoul = service.list("서울", true, 30);
        assertThat(seoul).hasSize(25);
        assertThat(seoul.get(0).safetyScore()).isGreaterThanOrEqualTo(seoul.get(24).safetyScore());
        assertThat(service.list(null, true, 30)).hasSize(17);
    }
}
