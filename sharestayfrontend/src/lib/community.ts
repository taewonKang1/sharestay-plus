// src/lib/community.ts
// 룸메이트 신청, 1:1 문의(메시지), 고객 문의, 후기, 계정 관련 API
import { AxiosError } from "axios";
import { api } from "./api";
import { getUnlockToken } from "./adminUnlock";

export type ApplicationStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED";

export interface RoommateApplication {
  id: number;
  roomId: number;
  roomCode?: string | null;
  roomTitle: string;
  roomAddress: string;
  applicantId: number;
  applicantNickname: string;
  applicantLifeStyle?: string | null;
  hostUserId?: number | null;
  hostNickname?: string | null;
  message: string;
  moveInDate?: string | null;
  status: ApplicationStatus;
  hostNote?: string | null;
  createdAt: string;
  updatedAt?: string | null;
}

export interface Conversation {
  id: number;
  roomId: number | null;
  roomCode?: string | null;
  roomTitle: string;
  guestId: number;
  guestNickname: string;
  hostUserId: number;
  hostNickname: string;
  counterpartNickname: string;
  counterpartProfileImageUrl?: string | null;
  iAmHost: boolean;
  lastMessagePreview?: string | null;
  lastMessageAt?: string | null;
  unreadCount: number;
  createdAt: string;
  /** 운영진 1:1 대화 (방 없음) */
  support?: boolean;
  /** false면 관리자가 남의 대화를 보는 중 */
  participant?: boolean;
  /** 룸메이트 구해요 글에서 시작한 대화의 글 코드 */
  postCode?: string | null;
}

export interface ChatMessage {
  id: number;
  conversationId: number;
  senderId: number;
  senderNickname: string;
  mine: boolean;
  content: string;
  createdAt: string;
  readAt?: string | null;
  /** 운영진(관리자)이 보낸 메시지 */
  fromStaff?: boolean;
  /** 운영진 회원번호 (앞 네 자리만, 나머지 *) */
  staffCode?: string | null;
  aiRisk?: string | null;
  /** 보낸 사람이 전송 취소한 메시지 (내용은 비어 있음, 관리자에게만 원문) */
  canceled?: boolean;
}

/** 보낸 뒤 이 시간 안에만 전송 취소할 수 있다 (서버와 같은 값) */
export const MESSAGE_CANCEL_WINDOW_MS = 5 * 60 * 1000;

export type InquiryCategory =
  | "GENERAL"
  | "ROOM"
  | "ACCOUNT"
  | "PASSWORD_RESET"
  | "REPORT"
  | "ETC";

export const inquiryCategoryLabels: Record<InquiryCategory, string> = {
  GENERAL: "일반 문의",
  ROOM: "방·매물 문의",
  ACCOUNT: "계정 문의",
  PASSWORD_RESET: "비밀번호 재설정",
  REPORT: "신고",
  ETC: "기타",
};

export interface SupportInquiry {
  id: number;
  userId?: number | null;
  name: string;
  email: string;
  category: InquiryCategory;
  title: string;
  content: string;
  status: "OPEN" | "ANSWERED";
  answer?: string | null;
  answeredAt?: string | null;
  createdAt: string;
}

export interface Review {
  id: number;
  roomId: number;
  authorId: number;
  authorNickname: string;
  authorProfileImageUrl?: string | null;
  rating: number;
  content: string;
  createdAt: string;
  mine: boolean;
  /** 운영진이 가린 후기 (작성자·운영진에게만 내려옴) */
  hidden?: boolean;
  hiddenReason?: string | null;
}

export interface RoomReviews {
  average: number;
  count: number;
  reviews: Review[];
}

export interface HostStats {
  hostUserId: number;
  ratingAverage: number;
  reviewCount: number;
  responseRate: number | null;
  averageResponseMinutes: number | null;
  conversationCount: number;
  pendingApplications: number;
}

export const applicationStatusLabels: Record<ApplicationStatus, string> = {
  PENDING: "검토 중",
  ACCEPTED: "수락됨",
  REJECTED: "거절됨",
  CANCELLED: "취소됨",
};

export const applicationStatusColors: Record<
  ApplicationStatus,
  "default" | "primary" | "success" | "error" | "warning"
> = {
  PENDING: "warning",
  ACCEPTED: "success",
  REJECTED: "error",
  CANCELLED: "default",
};

/** 서버가 내려준 한국어 오류 메시지를 꺼낸다 */
export const apiErrorMessage = (err: unknown, fallback: string) => {
  if (err instanceof AxiosError) {
    const data = err.response?.data as { message?: string } | undefined;
    if (data?.message) return data.message;
    if (err.response?.status === 401) return "로그인이 필요합니다.";
    if (err.response?.status === 403) return "권한이 없습니다.";
    if (err.response?.status === 413) return "사진 용량이 너무 큽니다. 사진 수를 줄이거나 작은 사진으로 다시 시도해 주세요.";
    return fallback;
  }
  // 화면에서 직접 만든 오류(입력 확인 등)는 그 문구를 보여 준다
  if (err instanceof Error && err.message) return err.message;
  return fallback;
};

export const formatDateTime = (value?: string | null) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const formatRelative = (value?: string | null) => {
  if (!value) return "";
  const d = new Date(value);
  const diff = Date.now() - d.getTime();
  if (Number.isNaN(diff)) return value;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "방금";
  if (min < 60) return `${min}분 전`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour}시간 전`;
  const day = Math.floor(hour / 24);
  if (day < 7) return `${day}일 전`;
  return d.toLocaleDateString("ko-KR");
};

export const formatResponseTime = (minutes?: number | null) => {
  if (minutes === null || minutes === undefined) return "—";
  if (minutes < 60) return `${Math.max(1, minutes)}분 이내`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}시간 이내`;
  return `${Math.round(hours / 24)}일 이내`;
};

// ---------- 룸메이트 신청 ----------
export const applyForRoom = async (payload: {
  roomId: number;
  message: string;
  moveInDate?: string;
}) => (await api.post<RoommateApplication>("/applications", payload)).data;

export const fetchMyApplications = async () =>
  (await api.get<RoommateApplication[]>("/applications/my")).data;

export const fetchReceivedApplications = async () =>
  (await api.get<RoommateApplication[]>("/applications/received")).data;

export const fetchMyApplicationForRoom = async (roomId: number) => {
  const res = await api.get<RoommateApplication | "">(
    `/applications/room/${roomId}/mine`
  );
  return res.status === 204 || !res.data ? null : (res.data as RoommateApplication);
};

export const changeApplicationStatus = async (
  id: number,
  status: ApplicationStatus,
  hostNote?: string
) =>
  (await api.patch<RoommateApplication>(`/applications/${id}`, { status, hostNote }))
    .data;

// ---------- 1:1 문의 ----------
export const startConversation = async (roomId: number, message?: string) =>
  (await api.post<Conversation>("/conversations", { roomId, message })).data;

/** 운영진이 남의 대화를 볼 때 서버가 관리자 비밀번호 잠금 해제 키를 요구한다 */
function unlockHeaders() {
  const t = getUnlockToken();
  return t ? { headers: { "X-Admin-Unlock": t } } : undefined;
}

export const fetchConversations = async () =>
  (await api.get<Conversation[]>("/conversations")).data;

export const fetchConversation = async (id: number) =>
  (await api.get<Conversation>(`/conversations/${id}`, unlockHeaders())).data;

export const fetchMessages = async (id: number) =>
  (await api.get<ChatMessage[]>(`/conversations/${id}/messages`, unlockHeaders())).data;

export const sendMessage = async (id: number, content: string) =>
  (await api.post<ChatMessage>(`/conversations/${id}/messages`, { content }, unlockHeaders())).data;

export const cancelMessage = async (conversationId: number, messageId: number) =>
  (await api.delete<ChatMessage>(`/conversations/${conversationId}/messages/${messageId}`)).data;

export const fetchUnreadCount = async () =>
  (await api.get<{ count: number }>("/conversations/unread-count")).data.count;

// ---------- 고객 문의 ----------
export const createInquiry = async (payload: {
  name?: string;
  email?: string;
  category: InquiryCategory;
  title: string;
  content: string;
}) => (await api.post<SupportInquiry>("/inquiries", payload)).data;

export const fetchMyInquiries = async () =>
  (await api.get<SupportInquiry[]>("/inquiries/my")).data;

export const fetchAllInquiries = async (status?: "OPEN" | "ANSWERED") =>
  (await api.get<SupportInquiry[]>("/inquiries", { params: { status } })).data;

export const answerInquiry = async (id: number, answer: string) =>
  (await api.patch<SupportInquiry>(`/inquiries/${id}/answer`, { answer })).data;

// ---------- 후기 ----------
export const fetchRoomReviews = async (roomId: number) =>
  (await api.get<RoomReviews>(`/reviews/room/${roomId}`)).data;

export const fetchReviewEligibility = async (roomId: number) =>
  (
    await api.get<{ canReview: boolean; reason?: string | null }>(
      `/reviews/room/${roomId}/eligibility`
    )
  ).data;

export const createReview = async (payload: {
  roomId: number;
  rating: number;
  content: string;
}) => (await api.post<Review>("/reviews", payload)).data;

export const deleteReview = async (id: number) => {
  await api.delete(`/reviews/${id}`);
};

// ---------- 계정 / 호스트 ----------
export const changePassword = async (currentPassword: string, newPassword: string) => {
  await api.put("/account/password", { currentPassword, newPassword });
};

export const fetchHostStats = async (hostUserId: number) =>
  (await api.get<HostStats>(`/hosts/${hostUserId}/stats`)).data;

/** 관리자: 회원과의 운영진 1:1 대화를 열고(없으면 만들고) 대화방을 돌려준다 */
export const openSupportConversation = async (userId: number, message?: string) =>
  (await api.post<Conversation>(`/admin/users/${userId}/support-conversation`, { message })).data;
