// src/lib/ai.ts
// AI 기능 (서버가 Claude Haiku 5.5를 부른다). 서버에 키가 없으면 enabled=false 로 화면에서 숨긴다.
import { api } from "./api";

let statusPromise: Promise<boolean> | null = null;
export function aiEnabled(): Promise<boolean> {
  if (!statusPromise) {
    statusPromise = api
      .get<{ enabled: boolean }>("/ai/status")
      .then(({ data }) => Boolean(data?.enabled))
      .catch(() => {
        statusPromise = null;
        return false;
      });
  }
  return statusPromise;
}

export type AiTurn = { role: "user" | "assistant"; content: string };
export async function aiChat(messages: AiTurn[], path: string) {
  const { data } = await api.post<{ answer: string }>("/ai/chat", { messages, path }, { timeout: 60000 });
  return data.answer;
}

export type GeneralAnswer = {
  answer: string;
  model: string;
  modelLabel: string;
  requestedModel?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
};
/** 회원용 범용 AI 비서 */
export async function aiGeneral(messages: AiTurn[]) {
  const { data } = await api.post<GeneralAnswer>("/ai/general", { messages }, { timeout: 120000 });
  return data;
}

// ---------- AI 비서 (서버 저장 대화, 백그라운드 답변) ----------
export type AiFileInfo = { id: number; name: string; mediaType: string; size: number; kind: "INPUT" | "OUTPUT" };
export type AiChatMsg = {
  id: number;
  role: "user" | "assistant";
  content: string | null;
  status: "DONE" | "PENDING" | "ERROR";
  activity?: string | null;
  createdAt: string;
  tools: string[];
  skills: string[];
  attachments: AiFileInfo[];
  outputs: AiFileInfo[];
  model?: string;
  modelLabel?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
};
export type AiConversationSummary = { id: number; title: string; updatedAt: string; pending: boolean };
export type AiConversation = { id: number; title: string; messages: AiChatMsg[] };
export type AiChatOptions = {
  admin: boolean;
  enabled: boolean;
  model: string;
  modelLabel: string;
  tools: { id: string; label: string; description: string }[];
  defaultTools: string[];
  skills: { id: string; label: string; source: string }[];
  attachments: boolean;
  maxFileMb: number;
  maxFiles?: number;
  dailyLimit: number;
  autoAll?: boolean;
};

export async function aiChatOptions() {
  const { data } = await api.get<AiChatOptions>("/ai/chat/options");
  return data;
}
export async function aiConversations() {
  const { data } = await api.get<AiConversationSummary[]>("/ai/chat/conversations");
  return data;
}
export async function aiConversation(id: number) {
  const { data } = await api.get<AiConversation>(`/ai/chat/conversations/${id}`);
  return data;
}
export async function aiDeleteConversation(id: number) {
  await api.delete(`/ai/chat/conversations/${id}`);
}
export async function aiSend(body: { conversationId?: number | null; text: string; attachmentIds: number[]; tools: string[]; skills: string[] }) {
  const { data } = await api.post<AiConversation>("/ai/chat/send", body, { timeout: 60000 });
  return data;
}
export async function aiUploadFile(file: File) {
  const form = new FormData();
  form.append("file", file);
  const { data } = await api.post<AiFileInfo>("/ai/chat/files", form, { timeout: 120000, headers: { "Content-Type": "multipart/form-data" } });
  return data;
}
export async function aiDownloadFile(f: AiFileInfo) {
  const { data } = await api.get<Blob>(`/ai/chat/files/${f.id}`, { responseType: "blob", timeout: 120000 });
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url;
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export type RoomDraft = { title: string; description: string; options: string[]; tips: string[] };
export async function aiRoomDraft(files: File[], info: { type?: string; address?: string; rentPrice?: number; notes?: string }) {
  const images = await Promise.all(files.slice(0, 4).map((f) => shrinkImage(f)));
  const { data } = await api.post<RoomDraft>("/ai/room-draft", { images, ...info }, { timeout: 90000 });
  return data;
}

export type Compat = { summary: string; good: string[]; discuss: string[] };
export async function aiCompat(code: string) {
  const { data } = await api.post<Compat>(`/ai/roommate-posts/${code}/compat`, {}, { timeout: 60000 });
  return data;
}

export type AgreementSuggestion = { text: string; changes: string[] };
export async function aiAgreement(applicationId: string | number) {
  const { data } = await api.post<AgreementSuggestion>(`/ai/move-in/${applicationId}/agreement`, {}, { timeout: 90000 });
  return data;
}

export type BriefingItem = { kind: "INQUIRY" | "ROOM"; id: number; title: string; reason: string; priority: "HIGH" | "MEDIUM" | "LOW" };
export type Briefing = { summary: string; items: BriefingItem[] };
export type SavedBriefing = { briefing: Briefing; createdAt: string; createdBy?: string | null };
/** 새로 만들고 서버에 저장 */
export async function aiBriefing() {
  const { data } = await api.post<SavedBriefing>("/admin/ai/briefing", {}, { timeout: 120000 });
  return data;
}
/** 마지막으로 만든 브리핑 (없으면 null) */
export async function latestBriefing() {
  const res = await api.get<SavedBriefing | "">("/admin/ai/briefing/latest");
  return res.status === 204 || !res.data ? null : (res.data as SavedBriefing);
}

/** 사진을 긴 변 1024px JPEG로 줄여 base64(dataURL)로 만든다 (전송량·비용 절약) */
export function shrinkImage(file: File, max = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("사진을 읽지 못했어요."));
    };
    img.src = url;
  });
}
