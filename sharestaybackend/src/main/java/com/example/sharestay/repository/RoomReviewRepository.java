package com.example.sharestay.repository;

import com.example.sharestay.entity.RoomReview;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface RoomReviewRepository extends JpaRepository<RoomReview, Long> {

    List<RoomReview> findAllByRoomIdOrderByCreatedAtDesc(Long roomId);

    boolean existsByRoomIdAndAuthorId(Long roomId, Long authorId);

    @Query("select r from RoomReview r where r.room.host.user.id = :hostUserId")
    List<RoomReview> findAllByHostUserId(@Param("hostUserId") Long hostUserId);

    /** 공개 호스트 평점용: 운영진이 가린 후기와 가린 방의 후기 제외 */
    @Query("select r from RoomReview r where r.room.host.user.id = :hostUserId "
            + "and (r.hidden is null or r.hidden = false) and (r.room.hidden is null or r.room.hidden = false)")
    List<RoomReview> findVisibleByHostUserId(@Param("hostUserId") Long hostUserId);

    /** 관리자 콘텐츠 관리 목록 */
    @Query(value = """
      select r from RoomReview r join fetch r.author a join fetch r.room rm
      where (:hiddenOnly = false or r.hidden = true)
        and (:q is null or r.content like concat('%', :q, '%') or a.nickname like concat('%', :q, '%')
             or rm.title like concat('%', :q, '%') or rm.code = :q)
    """, countQuery = """
      select count(r) from RoomReview r join r.author a join r.room rm
      where (:hiddenOnly = false or r.hidden = true)
        and (:q is null or r.content like concat('%', :q, '%') or a.nickname like concat('%', :q, '%')
             or rm.title like concat('%', :q, '%') or rm.code = :q)
    """)
    org.springframework.data.domain.Page<RoomReview> searchForAdmin(@Param("q") String q, @Param("hiddenOnly") boolean hiddenOnly,
                                                                   org.springframework.data.domain.Pageable pageable);

    @Modifying
    @Query("delete from RoomReview r where r.room.id = :roomId")
    void deleteAllByRoomId(@Param("roomId") Long roomId);
}
