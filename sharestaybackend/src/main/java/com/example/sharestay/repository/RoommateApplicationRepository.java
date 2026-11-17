package com.example.sharestay.repository;

import com.example.sharestay.entity.RoommateApplication;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface RoommateApplicationRepository extends JpaRepository<RoommateApplication, Long> {

    List<RoommateApplication> findAllByApplicantIdOrderByCreatedAtDesc(Long applicantId);

    @Query("select a from RoommateApplication a where a.room.host.user.id = :hostUserId order by a.createdAt desc")
    List<RoommateApplication> findReceivedByHostUserId(@Param("hostUserId") Long hostUserId);

    Optional<RoommateApplication> findFirstByRoomIdAndApplicantIdOrderByCreatedAtDesc(Long roomId, Long applicantId);

    boolean existsByRoomIdAndApplicantIdAndStatus(Long roomId, Long applicantId, String status);

    long countByRoomIdAndStatus(Long roomId, String status);

    @Modifying
    @Query("delete from RoommateApplication a where a.room.id = :roomId")
    void deleteAllByRoomId(@Param("roomId") Long roomId);
}
