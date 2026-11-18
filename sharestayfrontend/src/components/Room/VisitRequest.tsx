// src/components/Room/VisitRequest.tsx
// 방문(또는 영상 통화) 일정 요청: 희망 시간을 정리해 호스트에게 메시지로 보낸다.
import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import EventAvailableOutlinedIcon from "@mui/icons-material/EventAvailableOutlined";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/useAuth";
import { apiErrorMessage, startConversation } from "../../lib/community";

const pad = (n: number) => String(n).padStart(2, "0");
const toLocalInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
const describe = (v: string) => {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return `${d.getMonth() + 1}월 ${d.getDate()}일(${WEEK[d.getDay()]}) ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function VisitRequestButton({ roomId, roomTitle }: { roomId: number; roomTitle: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [slots, setSlots] = useState<string[]>(["", ""]);
  const [videoOk, setVideoOk] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const now = new Date();
  now.setMinutes(0, 0, 0);
  now.setHours(now.getHours() + 1);
  const minValue = toLocalInput(now);

  const openDialog = () => {
    if (!user) {
      if (window.confirm("로그인이 필요합니다. 로그인 페이지로 이동할까요?")) {
        navigate("/login", { state: { from: `/rooms/${roomId}` } });
      }
      return;
    }
    setError(null);
    setOpen(true);
  };

  const submit = async () => {
    const chosen = slots.filter(Boolean);
    if (chosen.length === 0) {
      setError("희망 시간을 하나 이상 골라 주세요.");
      return;
    }
    if (chosen.some((v) => new Date(v).getTime() < Date.now())) {
      setError("지난 시간은 고를 수 없어요.");
      return;
    }
    const lines = [
      `[방문 일정 요청] ${roomTitle}`,
      ...chosen.map((v, i) => `${i + 1}순위: ${describe(v)}`),
      videoOk ? "직접 방문이 어렵다면 영상 통화로 방을 보여 주셔도 좋아요." : "",
      note.trim() ? `메모: ${note.trim()}` : "",
      "가능한 시간을 답장으로 알려 주세요.",
    ].filter(Boolean);
    setSending(true);
    setError(null);
    try {
      const conv = await startConversation(roomId, lines.join("\n"));
      setOpen(false);
      navigate(`/messages/${conv.id}`);
    } catch (err) {
      setError(apiErrorMessage(err, "요청을 보내지 못했습니다."));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Button
        fullWidth
        variant="outlined"
        startIcon={<EventAvailableOutlinedIcon />}
        sx={{ borderRadius: 999, py: 1, whiteSpace: "nowrap" }}
        onClick={openDialog}
      >
        방문 요청
      </Button>
      <Dialog open={open} onClose={() => !sending && setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle fontWeight={800}>방문 일정 요청</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              계약 전에는 꼭 방을 직접 보세요. 희망 시간을 두 개까지 고르면 호스트에게 메시지로 전달돼요.
            </Typography>
            {slots.map((v, i) => (
              <TextField
                key={i}
                type="datetime-local"
                label={`${i + 1}순위 희망 시간${i === 0 ? "" : " (선택)"}`}
                value={v}
                onChange={(e) => setSlots((prev) => prev.map((p, j) => (j === i ? e.target.value : p)))}
                inputProps={{ min: minValue, step: 1800 }}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
            ))}
            <FormControlLabel
              control={<Checkbox checked={videoOk} onChange={(e) => setVideoOk(e.target.checked)} />}
              label="직접 방문이 어려우면 영상 통화 확인도 괜찮아요"
            />
            <TextField
              label="메모 (선택)"
              placeholder="예: 퇴근 후라 저녁 시간이 편해요"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              inputProps={{ maxLength: 300 }}
              multiline
              minRows={2}
            />
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setOpen(false)} disabled={sending}>
            닫기
          </Button>
          <Button variant="contained" onClick={submit} disabled={sending}>
            {sending ? <CircularProgress size={20} color="inherit" /> : "요청 보내기"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
