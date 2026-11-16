// src/pages/LoginSuccess.tsx
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { setAccessToken, setStoredUsername } from "../lib/api";

export default function LoginSuccess() {
  const navigate = useNavigate();

  useEffect(() => {
    // 토큰은 URL fragment(#)로 전달됩니다(서버 로그·Referer에 남지 않도록).
    const hash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : "";
    const params = new URLSearchParams(hash || window.location.search);
    window.history.replaceState(null, "", window.location.pathname);

    const accessToken = params.get("accessToken");
    const refreshToken = params.get("refreshToken");
    const username = params.get("username");

    if (accessToken) {
      setAccessToken(accessToken);
    }
    if (refreshToken) {
      localStorage.setItem("refreshToken", refreshToken);
    }
    if (username) {
      setStoredUsername(username);
    }

    // 로그인 처리 후 홈으로 이동
    navigate("/", { replace: true });
  }, [navigate]);

  return <div>로그인 처리 중...</div>;
}