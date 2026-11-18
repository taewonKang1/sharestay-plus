// src/components/Admin/SendStaffMessage.tsx
// 관리자 → 회원 1:1 메시지. 보내면 그 대화방(메시지 화면)으로 이동한다.
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from "@mui/material";
import ChatBubbleOutlineRoundedIcon from "@mui/icons-material/ChatBubbleOutlineRounded";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiErrorMessage, openSupportConversation } from "../../lib/community";

export default function SendStaffMessage({ userId, nickname }: { userId: number; nickname?: string | null }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async (withMessage: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const conv = await openSupportConversation(userId, withMessage ? text.trim() : undefined);
      navigate(`/messages/${conv.id}`);
    } catch (err) {
      setError(apiErrorMessage(err, "대화방을 열지 못했습니다."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button size="small" variant="outlined" startIcon={<ChatBubbleOutlineRoundedIcon />} onClick={() => setOpen(true)}>
        메시지 보내기
      </Button>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle fontWeight={800}>{nickname ? `${nickname}님에게 메시지` : "회원에게 메시지"}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            "ShareStay+ 운영진" 이름으로 1:1 대화방에 보냅니다. 회원의 메시지함에 바로 표시됩니다.
          </Typography>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="보낼 내용을 입력하세요"
            inputProps={{ maxLength: 1000 }}
          />
          {error && (
            <Alert severity="error" sx={{ mt: 1.5 }}>
              {error}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={busy}>
            취소
          </Button>
          <Button onClick={() => go(false)} disabled={busy}>
            대화방만 열기
          </Button>
          <Button variant="contained" onClick={() => go(true)} disabled={busy || !text.trim()}>
            보내고 대화방으로 이동
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
