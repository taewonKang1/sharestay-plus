// src/pages/LoginSuccess.tsx
// Google 로그인 콜백: 토큰을 저장하고, 새로고침 없이 바로 로그인 상태가 되도록 프로필을 불러온다.
import { Box, CircularProgress, Typography } from "@mui/material";
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { clearTokens, setAccessToken, setStoredUsername } from "../lib/api";
import { useAuth } from "../auth/useAuth";

export default function LoginSuccess() {
  const navigate = useNavigate();
  const { refreshProfile } = useAuth();
  const handled = useRef(false);

  useEffect(() => {
    // 개발 모드(StrictMode)에서 두 번 실행되지 않도록
    if (handled.current) return;
    handled.current = true;

    // 토큰은 URL fragment(#)로 전달됩니다(서버 로그·Referer에 남지 않도록).
    const hash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : "";
    const params = new URLSearchParams(hash || window.location.search);
    window.history.replaceState(null, "", window.location.pathname);

    const accessToken = params.get("accessToken");
    const refreshToken = params.get("refreshToken");
    const username = params.get("username");

    if (!accessToken || !username) {
      navigate("/login", { replace: true, state: { error: "Google 로그인 정보를 받지 못했습니다. 다시 시도해 주세요." } });
      return;
    }

    setAccessToken(accessToken);
    if (refreshToken) {
      localStorage.setItem("refreshToken", refreshToken);
    }
    setStoredUsername(username);

    // 앱이 처음 뜰 때는 토큰이 없어서 '로그인 안 됨'으로 판단했으므로 여기서 프로필을 다시 불러온다
    refreshProfile()
      .then(() => navigate("/", { replace: true }))
      .catch(() => {
        clearTokens();
        navigate("/login", { replace: true, state: { error: "로그인을 마치지 못했습니다. 다시 시도해 주세요." } });
      });
  }, [navigate, refreshProfile]);

  return (
    <Box sx={{ minHeight: "60vh", display: "grid", placeItems: "center" }}>
      <Box sx={{ textAlign: "center" }}>
        <CircularProgress />
        <Typography sx={{ mt: 2 }} color="text.secondary">
          로그인 처리 중...
        </Typography>
      </Box>
    </Box>
  );
}
