// src/components/Admin/UserActivitySection.tsx
// 관리자: 회원 활동 내역 전체 (잠금 해제 키 필요). 각 항목을 펼치면 전체 내용, 대화방은 메시지 전체를 본다.
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { apiErrorMessage } from "../../lib/community";
import { clearUnlock } from "../../lib/adminUnlock";
import { fmtDate } from "./format";
import { AiAnswerText } from "../AiText";

type Row = Record<string, string | number | boolean | null>;
type Activity = { counts: Record<string, number>; limit: number } & Record<string, Row[]>;
type Message = { id: number; byUser: boolean; sender: string; content: string; createdAt: string; readAt: string | null; canceledAt?: string | null };

const TABS: { key: string; label: string }[] = [
  { key: "rooms", label: "등록한 방" },
  { key: "applications", label: "보낸 입주 신청" },
  { key: "receivedApplications", label: "받은 입주 신청" },
  { key: "conversations", label: "대화방" },
  { key: "reviews", label: "후기" },
  { key: "favorites", label: "찜" },
  { key: "inquiries", label: "고객 문의" },
  { key: "bans", label: "정지 이력" },
  { key: "aiConversations", label: "AI 비서" },
  { key: "searches", label: "검색 기록" },
  { key: "locations", label: "위치 기록" },
];
const usd = (micros: unknown) => `$${(Number(micros || 0) / 1_000_000).toFixed(4)}`;
type AiMsg = {
  id: number; role: string; content: string; status: string; model: string | null; inputTokens: number; outputTokens: number;
  costMicros: number; tools: string | null; skills: string | null; createdAt: string; finishedAt: string | null;
  files: { id: number; name: string; size: number; kind: string }[];
};
const STATUS: Record<string, string> = { PENDING: "대기", ACCEPTED: "수락", REJECTED: "거절", CANCELLED: "취소" };
const ROOM_STATUS: Record<string, string> = { "0": "모집 중", "1": "협의 중", "2": "마감" };
const won = (v: unknown) => (v == null ? "-" : `${Math.round(Number(v)).toLocaleString()}원`);
const roomTo = (r: Row, codeKey = "roomCode", idKey = "") => {
  const key = (r[codeKey] as string) || (idKey ? r[idKey] : null);
  return key ? `/rooms/${key}` : null;
};

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="body2" sx={{ whiteSpace: "pre-line", wordBreak: "break-word" }}>
        {value}
      </Typography>
    </Box>
  );
}

function Item({ title, to, meta, children }: { title: string; to?: string | null; meta: string; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Box sx={{ borderBottom: 1, borderColor: "divider" }}>
      <Stack
        direction="row"
        justifyContent="space-between"
        spacing={1}
        onClick={() => children && setOpen((v) => !v)}
        sx={{ py: 1, cursor: children ? "pointer" : "default" }}
      >
        <Typography variant="body2" fontWeight={700} noWrap>
          {children && (open ? "▾ " : "▸ ")}
          {title}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
          {meta}
        </Typography>
      </Stack>
      {children && (
        <Collapse in={open} unmountOnExit>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)" }, gap: 1, pb: 1.5, pl: 2 }}>
            {children}
            {to && (
              <Box>
                <Button size="small" component={RouterLink} to={to} target="_blank">
                  방 페이지 열기
                </Button>
              </Box>
            )}
          </Box>
        </Collapse>
      )}
    </Box>
  );
}

export default function UserActivitySection({ userId, token }: { userId: number; token: string }) {
  const [data, setData] = useState<Activity | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState("rooms");
  const [chat, setChat] = useState<{ row: Row; messages: Message[] | null } | null>(null);
  const [aiChat, setAiChat] = useState<{ row: Row; messages: AiMsg[] | null } | null>(null);

  const openAiChat = async (row: Row) => {
    setAiChat({ row, messages: null });
    try {
      const { data } = await api.get<{ messages: AiMsg[] }>(`/admin/users/${userId}/ai-conversations/${row.id}`, {
        headers: { "X-Admin-Unlock": token },
      });
      setAiChat({ row, messages: data.messages });
    } catch (err) {
      setAiChat(null);
      setError(apiErrorMessage(err, "AI 대화 내용을 불러오지 못했습니다."));
    }
  };

  const downloadAiFile = async (f: { id: number; name: string }) => {
    try {
      const res = await api.get(`/admin/users/${userId}/ai-files/${f.id}`, { headers: { "X-Admin-Unlock": token }, responseType: "blob" });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setError(apiErrorMessage(err, "파일을 내려받지 못했습니다."));
    }
  };

  const load = useCallback(
    async (limit: number) => {
      setLoading(true);
      setError(null);
      try {
        const { data } = await api.get<Activity>(`/admin/users/${userId}/activity`, {
          params: { limit },
          headers: { "X-Admin-Unlock": token },
        });
        setData(data);
      } catch (err) {
        if ((err as { response?: { status?: number } })?.response?.status === 403) clearUnlock();
        setError(apiErrorMessage(err, "활동 내역을 불러오지 못했습니다."));
      } finally {
        setLoading(false);
      }
    },
    [userId, token]
  );

  useEffect(() => {
    void load(100);
  }, [load]);

  const openChat = async (row: Row) => {
    setChat({ row, messages: null });
    try {
      const { data } = await api.get<{ messages: Message[] }>(`/admin/users/${userId}/conversations/${row.id}/messages`, {
        headers: { "X-Admin-Unlock": token },
      });
      setChat({ row, messages: data.messages });
    } catch (err) {
      setChat(null);
      setError(apiErrorMessage(err, "대화 내용을 불러오지 못했습니다."));
    }
  };

  const rows = data ? ((data[tab] as Row[] | undefined) ?? []) : [];
  const total = data?.counts[tab] ?? 0;

  const render = (r: Row) => {
    switch (tab) {
      case "rooms":
        return (
          <Item key={String(r.id)} title={String(r.title)} to={roomTo(r, "code", "id")} meta={fmtDate(r.createdAt)}>
            <Field label="방 코드" value={r.code as string} />
            <Field label="주소" value={r.address as string} />
            <Field label="종류" value={r.type as string} />
            <Field label="월세 / 보증금" value={`${won(r.rentPrice)} / ${won(r.deposit)}`} />
            <Field label="모집 상태" value={ROOM_STATUS[String(r.availabilityStatus)] ?? String(r.availabilityStatus)} />
            <Field label="사진" value={`${r.images ?? 0}장`} />
            <Field label="확인 매물" value={r.verified ? "예" : "아니오"} />
            <Field label="사진 중복 의심" value={r.duplicateSuspect ? "예" : "아니오"} />
          </Item>
        );
      case "applications":
      case "receivedApplications":
        return (
          <Item
            key={String(r.id)}
            title={`${r.roomTitle}${r.applicantNickname ? ` · ${r.applicantNickname}` : ""}`}
            to={roomTo(r)}
            meta={`${STATUS[String(r.status)] ?? r.status} · ${fmtDate(r.createdAt)}`}
          >
            {r.applicantNickname && <Field label="신청자" value={r.applicantNickname as string} />}
            <Field label="상태" value={STATUS[String(r.status)] ?? String(r.status)} />
            <Field label="입주 희망일" value={r.moveInDate as string} />
            <Field label="신청 메시지" value={r.message as string} />
            <Field label="호스트 메모" value={r.hostNote as string} />
            <Field label="마지막 변경" value={r.updatedAt ? fmtDate(r.updatedAt) : null} />
          </Item>
        );
      case "conversations":
        return (
          <Box key={String(r.id)} sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>
            <Stack direction="row" justifyContent="space-between" spacing={1} alignItems="center">
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" fontWeight={700} noWrap>
                  {String(r.roomTitle)}
                </Typography>
                <Typography variant="caption" color="text.secondary" component="div" noWrap>
                  {r.support ? `운영진 ${String(r.hostNickname)}` : `게스트 ${String(r.guestNickname)} · 호스트 ${String(r.hostNickname)}`} · 메시지 {String(r.totalMessages)}개 (이 회원{" "}
                  {String(r.sentByUser)}개) · 마지막 {fmtDate(r.lastMessageAt)}
                </Typography>
                {r.lastMessagePreview && (
                  <Typography variant="caption" color="text.secondary" component="div" noWrap>
                    “{String(r.lastMessagePreview)}”
                  </Typography>
                )}
              </Box>
              <Stack direction="row" spacing={0.75} sx={{ flexShrink: 0 }}>
                <Button size="small" variant="outlined" onClick={() => openChat(r)}>
                  대화 보기
                </Button>
                <Button size="small" variant="contained" component={RouterLink} to={`/messages/${r.id}`}>
                  대화방으로 이동
                </Button>
              </Stack>
            </Stack>
          </Box>
        );
      case "reviews":
        return (
          <Item key={String(r.id)} title={`${r.roomTitle} · ★${r.rating}`} to={roomTo(r)} meta={fmtDate(r.createdAt)}>
            <Field label="내용" value={r.content as string} />
          </Item>
        );
      case "favorites":
        return (
          <Item key={String(r.id)} title={String(r.roomTitle)} to={roomTo(r)} meta={fmtDate(r.likedAt)}>
            <Field label="주소" value={r.address as string} />
            <Field label="월세" value={won(r.rentPrice)} />
          </Item>
        );
      case "inquiries":
        return (
          <Item key={String(r.id)} title={`[${r.category ?? "문의"}] ${r.title}`} meta={`${r.answeredAt ? "답변 완료" : "답변 대기"} · ${fmtDate(r.createdAt)}`}>
            <Field label="문의 내용" value={r.content as string} />
            <Field label="답변" value={(r.answer as string) || "아직 답변 없음"} />
            <Field label="답변 일시" value={r.answeredAt ? fmtDate(r.answeredAt) : null} />
          </Item>
        );
      case "bans":
        return (
          <Item key={String(r.id)} title={String(r.reason ?? "정지")} meta={`${r.active ? "진행 중" : "종료"} · ${fmtDate(r.bannedAt)}`}>
            <Field label="사유" value={r.reason as string} />
            <Field label="메모" value={r.memo as string} />
            <Field label="기간" value={`${fmtDate(r.bannedAt)} ~ ${r.endDate ? fmtDate(r.endDate) : "영구"}`} />
          </Item>
        );
      case "searches":
        return (
          <Item key={String(r.id)} title={String(r.keyword ?? `(${r.page} 조건 검색)`)} meta={`${r.page} · 결과 ${r.resultCount ?? "-"} · ${fmtDate(r.createdAt)}`}>
            <Field label="조건" value={String(r.params ?? "")} />
            <Field label="IP" value={r.ip as string} />
          </Item>
        );
      case "locations":
        return (
          <Item key={String(r.id)} title={`${Number(r.lat).toFixed(5)}, ${Number(r.lng).toFixed(5)}`} meta={`${r.accuracyM != null ? `±${Math.round(Number(r.accuracyM))}m · ` : ""}${fmtDate(r.createdAt)}`}>
            <Field label="IP" value={r.ip as string} />
            <Box>
              <Button size="small" href={`https://map.kakao.com/link/map/위치,${r.lat},${r.lng}`} target="_blank" rel="noopener noreferrer">지도에서 보기</Button>
            </Box>
          </Item>
        );
      case "aiConversations":
        return (
          <Box key={String(r.id)} sx={{ borderBottom: 1, borderColor: "divider" }}>
            <Stack direction="row" justifyContent="space-between" spacing={1} onClick={() => void openAiChat(r)} sx={{ py: 1, cursor: "pointer" }} data-testid="admin-ai-conversation">
              <Typography variant="body2" fontWeight={700} noWrap>
                ▸ {String(r.title ?? "새 대화")}
                {r.deletedAt && <Chip size="small" label="회원이 지움" sx={{ ml: 1, height: 18, fontSize: 11 }} />}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                질문 {String(r.questions)} · {usd(r.costMicros)} · {fmtDate(r.updatedAt)}
              </Typography>
            </Stack>
          </Box>
        );
      default:
        return null;
    }
  };
  const aiSum = (data?.aiSummary as Row[] | undefined)?.[0];

  return (
    <Box>
      <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>
        활동 내역 {data && <Typography component="span" variant="caption" color="text.secondary">· 보낸 메시지 {data.counts.messages ?? 0}개</Typography>}
      </Typography>
      {!data && loading && <CircularProgress size={22} />}
      {data && (
        <>
          <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" allowScrollButtonsMobile sx={{ minHeight: 40, "& .MuiTab-root": { minHeight: 40, py: 0.5 } }}>
            {TABS.map((t) => (
              <Tab
                key={t.key}
                value={t.key}
                label={
                  <Stack direction="row" spacing={0.75} alignItems="center">
                    <span>{t.label}</span>
                    <Chip size="small" label={data.counts[t.key] ?? 0} sx={{ height: 18, fontSize: 11 }} />
                  </Stack>
                }
              />
            ))}
          </Tabs>
          {tab === "aiConversations" && aiSum && (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1 }} data-testid="admin-ai-summary">
              <Chip size="small" label={`답변 ${aiSum.answers ?? 0}개`} />
              <Chip size="small" label={`토큰 입력 ${Number(aiSum.inputTokens ?? 0).toLocaleString()} · 출력 ${Number(aiSum.outputTokens ?? 0).toLocaleString()}`} />
              <Chip size="small" color="primary" variant="outlined" label={`누적 비용 ${usd(aiSum.costMicros)}`} />
              <Chip size="small" label={`오늘 ${aiSum.todayAnswers ?? 0}개 · ${usd(aiSum.todayCostMicros)}`} />
              {aiSum.lastUsedAt && <Chip size="small" label={`마지막 사용 ${fmtDate(aiSum.lastUsedAt)}`} />}
            </Stack>
          )}
          <Box sx={{ mt: 1, maxHeight: 480, overflowY: "auto", bgcolor: "#fff", borderRadius: 2, border: 1, borderColor: "divider", px: 1.5 }}>
            {rows.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                내역이 없습니다.
              </Typography>
            ) : (
              rows.map(render)
            )}
          </Box>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.75 }}>
            <Typography variant="caption" color="text.secondary">
              {rows.length}/{total}건 표시 · 항목을 누르면 전체 내용이 펼쳐집니다.
            </Typography>
            {total > rows.length && (
              <Button size="small" onClick={() => load(2000)} disabled={loading}>
                {loading ? "불러오는 중..." : "전체 보기"}
              </Button>
            )}
          </Stack>
        </>
      )}
      {error && (
        <Alert severity="warning" sx={{ mt: 1 }}>
          {error}
        </Alert>
      )}

      <Dialog open={Boolean(aiChat)} onClose={() => setAiChat(null)} maxWidth="md" fullWidth scroll="paper">
        <DialogTitle fontWeight={800}>
          {aiChat ? String(aiChat.row.title ?? "AI 대화") : ""}
          <Typography variant="caption" color="text.secondary" component="div">
            AI 비서 대화 · 질문 {aiChat ? String(aiChat.row.questions) : ""}개 · 비용 {aiChat ? usd(aiChat.row.costMicros) : ""}
            {aiChat?.row.deletedAt ? ` · 회원이 ${fmtDate(aiChat.row.deletedAt)}에 지움` : ""}
          </Typography>
        </DialogTitle>
        <DialogContent dividers sx={{ bgcolor: "#f6f8fc" }}>
          {!aiChat?.messages ? (
            <CircularProgress size={22} />
          ) : (
            <Stack spacing={1.5}>
              {aiChat.messages.map((m) => (
                <Box key={m.id} sx={{ alignSelf: m.role === "user" ? "flex-end" : "flex-start", maxWidth: "90%" }} data-testid="admin-ai-message">
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", textAlign: m.role === "user" ? "right" : "left" }}>
                    {m.role === "user" ? "회원" : `AI${m.model ? ` · ${m.model}` : ""}`} · {fmtDate(m.createdAt)}
                    {m.role !== "user" && ` · 입력 ${m.inputTokens.toLocaleString()} · 출력 ${m.outputTokens.toLocaleString()} 토큰 · ${usd(m.costMicros)}`}
                    {m.status !== "DONE" && ` · ${m.status === "PENDING" ? "만드는 중" : "오류"}`}
                  </Typography>
                  <Box
                    sx={{
                      px: 1.5, py: 1, borderRadius: 2, fontSize: 14, wordBreak: "break-word",
                      bgcolor: m.role === "user" ? "#0c51ff" : "#fff", color: m.role === "user" ? "#fff" : "text.primary",
                      border: m.role === "user" ? 0 : 1, borderColor: "divider", whiteSpace: m.role === "user" ? "pre-wrap" : "normal",
                    }}
                  >
                    {m.role === "user" ? m.content : <AiAnswerText text={m.content || ""} />}
                  </Box>
                  {m.files.length > 0 && (
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 0.5, justifyContent: m.role === "user" ? "flex-end" : "flex-start" }}>
                      {m.files.map((f) => (
                        <Chip key={f.id} size="small" variant="outlined" clickable onClick={() => void downloadAiFile(f)}
                          label={`${f.kind === "OUTPUT" ? "만든 파일" : "첨부"} · ${f.name} · ${Math.max(1, Math.round(f.size / 1024))}KB`} />
                      ))}
                    </Stack>
                  )}
                </Box>
              ))}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAiChat(null)}>닫기</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(chat)} onClose={() => setChat(null)} maxWidth="sm" fullWidth scroll="paper">
        <DialogTitle fontWeight={800}>
          {chat ? String(chat.row.roomTitle) : ""}
          <Typography variant="caption" color="text.secondary" component="div">
            게스트 {chat ? String(chat.row.guestNickname) : ""} · 호스트 {chat ? String(chat.row.hostNickname) : ""} · 파란 말풍선이 이 회원
          </Typography>
        </DialogTitle>
        <DialogContent dividers sx={{ bgcolor: "#f6f8fc" }}>
          {!chat?.messages ? (
            <CircularProgress size={22} />
          ) : chat.messages.length === 0 ? (
            <Typography color="text.secondary">메시지가 없습니다.</Typography>
          ) : (
            <Stack spacing={1}>
              {chat.messages.map((m) => (
                <Box key={m.id} sx={{ alignSelf: m.byUser ? "flex-end" : "flex-start", maxWidth: "80%" }}>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", textAlign: m.byUser ? "right" : "left" }}>
                    {m.sender} · {fmtDate(m.createdAt)}
                    {m.readAt ? " · 읽음" : ""}
                  </Typography>
                  <Box
                    sx={{
                      px: 1.5,
                      py: 1,
                      borderRadius: 2,
                      bgcolor: m.byUser ? "#0c51ff" : "#fff",
                      color: m.byUser ? "#fff" : "text.primary",
                      border: m.byUser ? 0 : 1,
                      borderColor: "divider",
                      whiteSpace: "pre-line",
                      wordBreak: "break-word",
                      fontSize: 14,
                    }}
                  >
                    {m.canceledAt && (
                      <Box component="span" sx={{ display: "block", fontSize: 11, fontWeight: 700, opacity: 0.8 }}>
                        전송 취소됨 · {new Date(m.canceledAt).toLocaleString("ko-KR")}
                      </Box>
                    )}
                    {m.content}
                  </Box>
                </Box>
              ))}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setChat(null)}>닫기</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
