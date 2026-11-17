// src/lib/adminBans.ts
// 관리자 화면에서 쓰는 이용 정지 상태 도우미

export interface BanRecord {
  banId: number;
  userId: number;
  reason: string;
  bannedAt: string;
  endDate?: string | null;
  memo?: string | null;
  isActive: boolean;
  active?: boolean;
}

/** none: 정지 아님, active: 기간 정지 중, permanent: 영구 정지, expired: 기간은 지났지만 해제 처리 안 됨 */
export type BanState = "none" | "active" | "permanent" | "expired";

export const normalizeBan = (ban: BanRecord): BanRecord => ({
  ...ban,
  isActive: typeof ban.isActive === "boolean" ? ban.isActive : Boolean(ban.active),
  endDate: ban.endDate ?? null,
  memo: ban.memo ?? null,
});

export function banState(ban?: BanRecord | null): BanState {
  if (!ban || !ban.isActive) return "none";
  if (!ban.endDate) return "permanent";
  return new Date(ban.endDate).getTime() > Date.now() ? "active" : "expired";
}

export function banStateChip(ban?: BanRecord | null): {
  label: string;
  color: "warning" | "error" | "default" | "success";
  bg: string;
} {
  switch (banState(ban)) {
    case "active":
      return { label: "정지", color: "warning", bg: "#e6a100" };
    case "permanent":
      return { label: "영구 정지", color: "error", bg: "#d64545" };
    case "expired":
      return { label: "자동 해제 중", color: "default", bg: "#8a93a6" };
    default:
      return { label: "정상", color: "success", bg: "#1b9e5a" };
  }
}

export function remainingText(ban?: BanRecord | null) {
  const s = banState(ban);
  if (s === "permanent") return "해제할 때까지";
  if (s === "expired") return "곧 자동 해제됩니다";
  if (s !== "active" || !ban?.endDate) return "";
  const ms = new Date(ban.endDate).getTime() - Date.now();
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  if (days > 0) return `${days}일 ${hours}시간 남음`;
  const mins = Math.max(1, Math.floor((ms % 3600000) / 60000));
  return hours > 0 ? `${hours}시간 ${mins}분 남음` : `${mins}분 남음`;
}

export function formatDateTime(value?: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}
