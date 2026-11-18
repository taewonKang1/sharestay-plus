package com.example.sharestay.repository;

import com.example.sharestay.entity.RoomImage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface RoomImageRepository extends JpaRepository<RoomImage, Long> {
    List<RoomImage> findByRoomId(Long roomId);

    void deleteAllByRoomId(Long roomId);

    boolean existsByImageUrl(String imageUrl);

    /** 다른 호스트 매물의 사진 해시 [phash, roomId] */
    @org.springframework.data.jpa.repository.Query(
            "select ri.phash, ri.room.id from RoomImage ri where ri.phash is not null and ri.room.host.id <> :hostId")
    List<Object[]> findPhashesOfOtherHosts(@org.springframework.data.repository.query.Param("hostId") Long hostId);
}
