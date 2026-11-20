// src/lib/moderation.ts
// 운영진 콘텐츠 관리(가리기·삭제)와 회원의 방 숨기기·차단
import { api } from "./api";
import type { UserInfo } from "../auth/types";

export type ModerationType = "room" | "roommate-post" | "review";

export const isAdminUser = (user?: UserInfo | null) =>
  (user?.roles ?? (user?.role ? [user.role] : [])).includes("ADMIN");

// ---------- 운영진 ----------

export interface ModerationItem {
  id: number;
  code?: string | null;
  title: string;
  subtitle?: string | null;
  authorId?: number | null;
  authorNickname?: string | null;
  createdAt?: string | null;
  link: string;
  hidden: boolean;
  hiddenReason?: string | null;
  hiddenAt?: string | null;
}

export interface ModerationPage {
  items: ModerationItem[];
  total: number;
  page: number;
  totalPages: number;
}

export const fetchModerationList = async (
  type: ModerationType,
  params: { q?: string; hiddenOnly?: boolean; page?: number; size?: number }
) => (await api.get<ModerationPage>(`/admin/moderation/${type}`, { params })).data;

export const setContentHidden = async (type: ModerationType, id: number | string, hidden: boolean, reason?: string) =>
  (
    await api.patch<{ hidden: boolean; hiddenReason?: string | null }>(`/admin/moderation/${type}/${id}/hidden`, {
      hidden,
      reason: reason?.trim() || null,
    })
  ).data;

export const deleteContent = async (type: ModerationType, id: number | string) => {
  await api.delete(`/admin/moderation/${type}/${id}`);
};

// ---------- 회원: 숨긴 방 ----------

export interface HiddenRoom {
  roomId: number;
  code?: string | null;
  title: string;
  address?: string | null;
  createdAt: string;
}

export const fetchHiddenRooms = async () => (await api.get<HiddenRoom[]>("/me/hidden-rooms")).data;

export const hideRoomForMe = async (roomId: number) => {
  await api.post(`/me/hidden-rooms/${roomId}`);
};

export const unhideRoomForMe = async (roomId: number) => {
  await api.delete(`/me/hidden-rooms/${roomId}`);
};

// ---------- 회원: 차단 ----------

export interface BlockedUser {
  userId: number;
  nickname: string;
  profileImageUrl?: string | null;
  createdAt: string;
}

export const fetchBlockedUsers = async () => (await api.get<BlockedUser[]>("/me/blocks")).data;

export const blockUser = async (userId: number) => (await api.post<BlockedUser>(`/me/blocks/${userId}`)).data;

export const unblockUser = async (userId: number) => {
  await api.delete(`/me/blocks/${userId}`);
};
