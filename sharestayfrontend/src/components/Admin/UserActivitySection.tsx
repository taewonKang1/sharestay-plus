// src/components/Admin/UserActivitySection.tsx
// 관리자: 회원 활동 내역 (관리자 비밀번호가 있어야 열림, 한 번 맞히면 12시간 기억)
import { Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Tab, Tabs, Typography } from "@mui/material";
import LockOpenRoundedIcon from "@mui/icons-material/LockOpenRounded";
import { Link as RouterLink } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { apiErrorMessage } from "../../lib/community";
import { ADMIN_UNLOCK_EVENT, clearUnlock, getUnlockToken, unlockWithPin } from "../../lib/adminUnlock";
import PinInput, { type PinStatus } from "../PinInput";

type Row = Record<string, string | number | boolean | null>;
type Activity = { counts: Record<string, number> } & Record<string, Row[]>;

const TABS: { key: string; label: string }[] = [
  { key: "rooms", label: "등록한 방" },
  { key: "applications", label: "입주 신청" },
  { key: "conversations", label: "대화방" },
  { key: "reviews", label: "후기" },
  { key: "favorites", label: "찜" },
  { key: "inquiries", label: "고객 문의" },
  { key: "bans", label: "정지 이력" },
];

const fmt = (v: unknown) =>
  v ? new Date(String(v)).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }) : "-";
const roomLink = (r: Row, codeKey = "roomCode", idKey = "") => {
  const key = (r[codeKey] as string) || (idKey ? r[idKey] : null);
  return key ? `/rooms/${key}` : null;
};
const STATUS: Record<string, string> = { PENDING: "대기", ACCEPTED: "수락", REJECTED: "거절", CANCELLED: "취소" };

function Line({ title, to, meta, body }: { title: string; to?: string | null; meta: string; body?: string | null }) {
  return (
    <Box sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>
      <Stack direction="row" justifyContent="space-between" spacing={1}>
        {to ? (
          <Typography component={RouterLink} to={to} target="_blank" variant="body2" fontWeight={700} color="primary" sx={{ textDecoration: "none" }} noWrap>
            {title}
          </Typography>
        ) : (
          <Typography variant="body2" fontWeight={700} noWrap>
            {title}
          </Typography>
        )}
        <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
          {meta}
        </Typography>
      </Stack>
      {body && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, whiteSpace: "pre-line", wordBreak: "break-word" }}>
          {body}
        </Typography>
      )}
    </Box>
  );
}

function renderRow(tab: string, r: Row) {
  switch (tab) {
    case "rooms":
      return <Line key={String(r.id)} title={String(r.title)} to={roomLink(r, "code", "id")} meta={fmt(r.createdAt)} body={`${r.address ?? ""} · 월 ${Number(r.rentPrice ?? 0).toLocaleString()}원`} />;
    case "applications":
      return <Line key={String(r.id)} title={String(r.roomTitle)} to={roomLink(r)} meta={`${STATUS[String(r.status)] ?? r.status} · ${fmt(r.createdAt)}`} body={r.message as string} />;
    case "conversations":
      return <Line key={String(r.id)} title={String(r.roomTitle)} to={roomLink(r)} meta={`마지막 ${fmt(r.lastMessageAt)}`} body={`게스트 ${r.guestNickname} · 호스트 ${r.hostNickname} · 이 회원이 보낸 메시지 ${r.sentByUser}개`} />;
    case "reviews":
      return <Line key={String(r.id)} title={`${r.roomTitle} · ★${r.rating}`} to={roomLink(r)} meta={fmt(r.createdAt)} body={r.content as string} />;
    case "favorites":
      return <Line key={String(r.id)} title={String(r.roomTitle)} to={roomLink(r)} meta={fmt(r.likedAt)} />;
    case "inquiries":
      return <Line key={String(r.id)} title={`[${r.category ?? "문의"}] ${r.title}`} meta={`${r.answeredAt ? "답변 완료" : "답변 대기"} · ${fmt(r.createdAt)}`} />;
    case "bans":
      return <Line key={String(r.id)} title={String(r.reason ?? "정지")} meta={`${r.active ? "진행 중" : "종료"} · ${fmt(r.bannedAt)} ~ ${r.endDate ? fmt(r.endDate) : "영구"}`} />;
    default:
      return null;
  }
}

export default function UserActivitySection({ userId }: { userId: number }) {
  const [data, setData] = useState<Activity | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState("rooms");
  const [askOpen, setAskOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [status, setStatus] = useState<PinStatus>("idle");
  const [pinMessage, setPinMessage] = useState<string | null>(null);

  const load = useCallback(
    async (token: string) => {
      setLoading(true);
      setError(null);
      try {
        const { data } = await api.get<Activity>(`/admin/users/${userId}/activity`, { headers: { "X-Admin-Unlock": token } });
        setData(data);
      } catch (err) {
        clearUnlock();
        setData(null);
        setError(apiErrorMessage(err, "활동 내역을 불러오지 못했습니다. 관리자 비밀번호를 다시 입력해 주세요."));
      } finally {
        setLoading(false);
      }
    },
    [userId]
  );

  // 저장된 비밀번호가 있으면 바로 연다
  useEffect(() => {
    const token = getUnlockToken();
    if (token) void load(token);
    const onLock = () => !getUnlockToken() && setData(null);
    window.addEventListener(ADMIN_UNLOCK_EVENT, onLock);
    return () => window.removeEventListener(ADMIN_UNLOCK_EVENT, onLock);
  }, [load]);

  const open = () => {
    const token = getUnlockToken();
    if (token) return void load(token);
    setPin("");
    setStatus("idle");
    setPinMessage(null);
    setAskOpen(true);
  };

  const submit = async (value: string) => {
    setStatus("checking");
    try {
      const token = await unlockWithPin(value);
      setStatus("success");
      window.setTimeout(() => {
        setAskOpen(false);
        void load(token);
      }, 900);
    } catch (err) {
      setPinMessage(apiErrorMessage(err, "비밀번호가 올바르지 않습니다."));
      setStatus("error");
      setPin("");
    }
  };

  const rows = data ? (data[tab] as Row[] | undefined) ?? [] : [];

  return (
    <Box>
      <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>
        활동 내역
      </Typography>
      {!data ? (
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Button variant="outlined" startIcon={loading ? <CircularProgress size={16} /> : <LockOpenRoundedIcon />} onClick={open} disabled={loading}>
            활동 내역 보기
          </Button>
          <Typography variant="caption" color="text.secondary">
            관리자 비밀번호(숫자 4자리)가 필요합니다. 한 번 입력하면 12시간 동안 기억합니다.
          </Typography>
        </Stack>
      ) : (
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
          <Box sx={{ mt: 1, maxHeight: 320, overflowY: "auto", bgcolor: "#fff", borderRadius: 2, border: 1, borderColor: "divider", px: 1.5 }}>
            {rows.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                내역이 없습니다.
              </Typography>
            ) : (
              rows.map((r) => renderRow(tab, r))
            )}
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
            보낸 메시지 {data.counts.messages ?? 0}개 · 각 목록은 최근 50건까지. 대화 내용 자체는 보여 주지 않습니다.
          </Typography>
        </>
      )}
      {error && (
        <Alert severity="warning" sx={{ mt: 1 }}>
          {error}
        </Alert>
      )}

      <Dialog open={askOpen} onClose={() => status !== "checking" && setAskOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle fontWeight={800}>관리자 비밀번호 확인</DialogTitle>
        <DialogContent>
          <PinInput
            value={pin}
            onChange={(v) => {
              setPin(v);
              if (status === "error") setStatus("idle");
            }}
            onComplete={submit}
            status={status}
            label="권한 변경 비밀번호"
            message={pinMessage ?? "맞으면 12시간 동안 다시 묻지 않습니다."}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAskOpen(false)} disabled={status === "checking" || status === "success"}>
            취소
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
