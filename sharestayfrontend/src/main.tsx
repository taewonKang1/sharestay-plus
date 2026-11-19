// src/main.tsx
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "@fontsource/roboto/300.css";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "@fontsource/roboto/700.css";
import { registerServiceWorker } from "./lib/push";
import "./index.css";

// 새 배포 직후 예전 화면에서 없어진 파일을 불러오려 하면 한 번만 새로고침해서 새 파일을 받는다
window.addEventListener("vite:preloadError", (event) => {
  try {
    const key = "sharestay.reloadedAt";
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem(key, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  } catch {
    /* 저장소를 못 쓰면 그대로 둔다 */
  }
});


// 푸시 알림·홈 화면 앱용 서비스 워커 (화면 파일은 캐시하지 않음)
registerServiceWorker();

// 애플리케이션 엔트리 포인트: 루트 DOM에 React 앱을 마운트한다.
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
