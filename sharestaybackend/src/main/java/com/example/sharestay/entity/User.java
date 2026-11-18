package com.example.sharestay.entity;

import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.Date;

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class User {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(nullable = false, updatable = false, name = "user_id")
    private Long id;

    @Column(unique = true)
    private String username;

    @Column(nullable = false, name = "password_hash")
    private String password;

    @Column(nullable = false)
    private String loginType; // local or google

    @Column(nullable = false, unique = true)
    private String nickname;

    @Column(name = "address")
    private String address;

    @Column(nullable = false)
    private String phoneNumber;

    @Column(nullable = false)
    private String role;

    @Column(nullable = false)
    private Date signupDate;

    @Column(name = "life_style")
    private String lifeStyle;

    /** 관리자가 데모(시연용) 계정으로 지정한 경우 true. 회원 관리에서 '데모 계정 숨기기'로 숨긴다 */
    @Column(name = "demo_account")
    private Boolean demoAccount;

    /** 본인이 올린 프로필 사진 주소 (없으면 이니셜 표시) */
    @Column(name = "profile_image_url", length = 500)
    private String profileImageUrl;

    /** 운영진이 본인 확인을 마친 호스트 */
    @Column
    private Boolean identityVerified;

    /** 화면에 보여 주는 회원번호 (예: M4HZ82PD) */
    @Column(length = 12, unique = true)
    private String memberCode;

    public boolean isIdentityVerified() { return Boolean.TRUE.equals(identityVerified); }

    public boolean isDemo() {
        return Boolean.TRUE.equals(demoAccount)
                || (username != null && username.endsWith("@sharestay.demo"));
    }

    @PrePersist
    public void prePersist() {
        if (this.signupDate == null) {
            this.signupDate = new Date();
        }
        if (this.memberCode == null) {
            this.memberCode = com.example.sharestay.publiccode.PublicCode.generate('M');
        }
    }

    public User(String username,
                String password,
                String loginType,
                String nickname,
                String address,
                String phoneNumber,
                String role,
                String lifeStyle) {
        this.username = username;
        this.password = password;
        this.loginType = loginType;
        this.nickname = nickname;
        this.address = address;
        this.phoneNumber = phoneNumber;
        this.role = role;
        this.lifeStyle = lifeStyle;
    }

    public static User createGoogleUser(String email) {
        return createGoogleUser(email, "");
    }

    public static User createGoogleUser(String email, String encodedPassword) {
        String safePassword = encodedPassword != null ? encodedPassword : "";
        User user = new User(email,
                safePassword,
                "google",
                "GoogleUser",
                null,
                "000-0000-0000",
                "GUEST",
                null);
        return user;
    }

    public boolean isBanned() {
        return false;
    }

}