// src/components/ScamWarning.tsx
// 대화에 플랫폼 밖 송금·연락 유도 표현이 보이면 주의 안내와 신고 버튼을 보여 준다.
import {
  Alert,
  AlertTitle,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useAuth } from "../auth/useAuth";
import { apiErrorMessage, createInquiry } from "../lib/community";
import { SCAM_TIPS } from "../lib/scamGuard";

type Props = {
  signals: string[];
  conversationId: number;
  roomId?: number;
  roomTitle?: string;
  counterpart?: string;
  onDismiss: () => void;
};

export default function ScamWarning({ signals, conversationId, roomId, roomTitle, counterpart, onDismiss }: Props) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      await createInquiry({
        name: user?.nickname || "회원",
        email: user?.username || "",
        category: "REPORT",
        title: `[사기 의심 신고] 대화 #${conversationId}${roomTitle ? ` · ${roomTitle}` : ""}`,
        content: [
          `대화 번호: ${conversationId}`,
          roomId ? `방 번호: ${roomId}` : "",
          counterpart ? `상대: ${counterpart}` : "",
          `감지된 표현: ${signals.join(", ")}`,
          detail.trim() ? `신고 내용: ${detail.trim()}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      });
      setDone(true);
      setOpen(false);
    } catch (err) {
      setError(apiErrorMessage(err, "신고를 보내지 못했습니다."));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Alert
        severity="warning"
        sx={{ mb: 2, borderRadius: 3 }}
        onClose={onDismiss}
        action={
          !done && (
            <Button color="inherit" size="small" onClick={() => setOpen(true)} sx={{ whiteSpace: "nowrap" }}>
              신고하기
            </Button>
          )
        }
      >
        <AlertTitle sx={{ fontWeight: 800 }}>거래 전에 한 번 더 확인하세요</AlertTitle>
        <Typography variant="body2" sx={{ mb: 0.5 }}>
          이 대화에서 사기에서 자주 보이는 표현이 있어요: <b>{signals.join(", ")}</b>
        </Typography>
        <Stack component="ul" sx={{ m: 0, pl: 2.5 }}>
          {SCAM_TIPS.map((t) => (
            <Typography component="li" variant="body2" key={t}>
              {t}
            </Typography>
          ))}
        </Stack>
        {done && (
          <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 700 }}>
            신고가 접수됐어요. 운영진이 확인할게요.
          </Typography>
        )}
      </Alert>
      <Dialog open={open} onClose={() => !sending && setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle fontWeight={800}>사기 의심 신고</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              운영진이 대화 기록을 확인하고 필요하면 이용을 제한합니다. 신고한 사실은 상대에게 알리지 않아요.
            </Typography>
            <TextField
              label="어떤 점이 의심스러웠나요? (선택)"
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              inputProps={{ maxLength: 800 }}
              multiline
              minRows={3}
            />
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setOpen(false)} disabled={sending}>
            닫기
          </Button>
          <Button variant="contained" color="warning" onClick={submit} disabled={sending}>
            {sending ? <CircularProgress size={20} color="inherit" /> : "신고 보내기"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
