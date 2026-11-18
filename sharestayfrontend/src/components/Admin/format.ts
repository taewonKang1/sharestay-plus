// 관리자 화면 공용 날짜 표시
export const fmtDate = (v?: string | null | unknown) =>
  v ? new Date(String(v)).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "medium" }) : "-";

export function timeAgo(v?: string | null) {
  if (!v) return "기록 없음";
  const s = Math.max(0, (Date.now() - new Date(v).getTime()) / 1000);
  if (s < 60) return "방금 전";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}
