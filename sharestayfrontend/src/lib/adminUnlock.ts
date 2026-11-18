// src/lib/adminUnlock.ts
// 관리자 비밀번호(숫자 4자리)를 한 번 맞히면 서버가 12시간짜리 잠금 해제 키를 준다.
// 비밀번호 자체는 저장하지 않고 이 키만 브라우저에 둔다. 비밀번호를 바꾸면 서버에서 키가 무효가 된다.
import { api } from "./api";

const KEY = "sharestay.adminUnlock";
export const ADMIN_UNLOCK_EVENT = "sharestay:admin-unlock";

type Stored = { token: string; expiresAt: string };

export function getUnlockToken(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Stored;
    if (!s.token || new Date(s.expiresAt).getTime() <= Date.now()) {
      localStorage.removeItem(KEY);
      return null;
    }
    return s.token;
  } catch {
    return null;
  }
}

export function unlockExpiresAt(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw && getUnlockToken() ? (JSON.parse(raw) as Stored).expiresAt : null;
  } catch {
    return null;
  }
}

export function clearUnlock() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* 무시 */
  }
  window.dispatchEvent(new Event(ADMIN_UNLOCK_EVENT));
}

/** 비밀번호를 확인하고 키를 저장한다. 틀리면 서버 오류를 그대로 던진다. */
export async function unlockWithPin(pin: string): Promise<string> {
  const { data } = await api.post<Stored>("/admin/users/role-pin/unlock", { pin });
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* 저장 못 하면 이번 한 번만 쓴다 */
  }
  window.dispatchEvent(new Event(ADMIN_UNLOCK_EVENT));
  return data.token;
}
