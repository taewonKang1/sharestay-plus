// src/lib/visiblePolling.ts
// 탭이 화면에 보일 때만 주기적으로 실행한다. 숨겨진 탭은 서버를 깨우거나 DB를 읽지 않는다.
export function startVisiblePolling(task: () => void, intervalMs: number) {
  let timer: number | null = null;
  const start = () => {
    if (timer === null) timer = window.setInterval(task, intervalMs);
  };
  const stop = () => {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") {
      task(); // 돌아오면 바로 한 번 갱신
      start();
    } else {
      stop();
    }
  };
  if (document.visibilityState === "visible") start();
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    stop();
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
