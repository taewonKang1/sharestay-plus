// src/lib/roommates.ts
// 룸메이트 구해요 게시판 API
import { api } from "./api";
import type { Conversation } from "./community";

export type PostKind = "TOGETHER" | "NEED_ROOM";

export interface RoommatePost {
  id: number;
  code: string;
  kind: PostKind;
  title: string;
  intro: string;
  regions: string[];
  budgetMin: number | null;
  budgetMax: number | null;
  moveIn: string | null;
  stayMonths: number | null;
  myGender: string | null;
  myAge: string | null;
  preferredGender: string | null;
  lifestyle: string[];
  status: "OPEN" | "CLOSED" | "DELETED";
  authorId: number;
  authorNickname: string | null;
  authorProfileImageUrl: string | null;
  authorLifestyle: string | null;
  mine: boolean;
  createdAt: string;
  updatedAt: string;
  /** 운영진이 가린 글 (작성자·운영진에게만 내려옴) */
  hidden?: boolean;
  hiddenReason?: string | null;
}

export type PostInput = Omit<
  RoommatePost,
  "id" | "code" | "status" | "authorId" | "authorNickname" | "authorProfileImageUrl" | "authorLifestyle" | "mine" | "createdAt" | "updatedAt" | "hidden" | "hiddenReason"
>;

export const KIND_LABEL: Record<PostKind, string> = {
  TOGETHER: "같이 방 구해요",
  NEED_ROOM: "들어갈 방 찾아요",
};
export const KIND_HINT: Record<PostKind, string> = {
  TOGETHER: "방이 없어도 괜찮아요. 함께 집을 알아볼 룸메이트를 찾아요.",
  NEED_ROOM: "빈방이 있는 호스트·룸메이트의 연락을 기다려요.",
};
export const GENDER_LABEL: Record<string, string> = { MALE: "남성", FEMALE: "여성", ANY: "성별 무관" };

export const fetchRoommatePosts = async () => (await api.get<RoommatePost[]>("/roommate-posts")).data;
export const fetchMyRoommatePosts = async () => (await api.get<RoommatePost[]>("/roommate-posts/mine")).data;
export const fetchRoommatePost = async (code: string) => (await api.get<RoommatePost>(`/roommate-posts/${code}`)).data;
export const createRoommatePost = async (input: PostInput) => (await api.post<RoommatePost>("/roommate-posts", input)).data;
export const updateRoommatePost = async (code: string, input: PostInput) =>
  (await api.put<RoommatePost>(`/roommate-posts/${code}`, input)).data;
export const setRoommatePostStatus = async (code: string, status: "OPEN" | "CLOSED" | "DELETED") =>
  (await api.patch<RoommatePost>(`/roommate-posts/${code}/status`, { status })).data;
export const contactRoommatePost = async (code: string, message: string) =>
  (await api.post<Conversation>(`/roommate-posts/${code}/contact`, { message })).data;

export const budgetLabel = (min: number | null, max: number | null) => {
  const f = (v: number) => (v >= 10000 ? `${Math.round(v / 10000)}만` : `${v.toLocaleString()}`);
  if (min == null && max == null) return "예산 협의";
  if (min != null && max != null) return `월 ${f(min)}~${f(max)}원`;
  if (max != null) return `월 ${f(max)}원 이하`;
  return `월 ${f(min!)}원 이상`;
};
