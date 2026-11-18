// src/components/PresenceTracker.tsx
// 로그인한 동안 접속 상태와 접속 환경을 서버에 알린다 (화면에는 아무것도 그리지 않음)
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { presencePageView, startPresence } from "../lib/presence";

export default function PresenceTracker() {
  const { user } = useAuth();
  const location = useLocation();
  const loggedIn = Boolean(user);

  useEffect(() => {
    if (!loggedIn) return;
    return startPresence();
  }, [loggedIn]);

  useEffect(() => {
    if (!loggedIn) return;
    // 페이지 제목이 바뀐 뒤에 보내도록 조금 기다린다
    const t = window.setTimeout(presencePageView, 400);
    return () => window.clearTimeout(t);
  }, [loggedIn, location.pathname, location.search]);

  return null;
}
