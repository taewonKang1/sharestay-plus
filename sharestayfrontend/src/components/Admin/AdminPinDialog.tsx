// src/components/Admin/AdminPinDialog.tsx
// 관리자 비밀번호(숫자 4자리) 확인 창. 맞으면 12시간 동안 기억하고 onUnlocked(token)을 부른다.
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { apiErrorMessage } from "../../lib/community";
import { unlockWithPin } from "../../lib/adminUnlock";
import PinInput, { type PinStatus } from "../PinInput";

type Props = {
  open: boolean;
  onClose: () => void;
  onUnlocked: (token: string) => void;
  /** 무엇을 열려는지 (안내 문구) */
  purpose?: string;
};

export default function AdminPinDialog({ open, onClose, onUnlocked, purpose }: Props) {
  const [pin, setPin] = useState("");
  const [status, setStatus] = useState<PinStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPin("");
      setStatus("idle");
      setMessage(null);
    }
  }, [open]);

  const submit = async (value: string) => {
    setStatus("checking");
    try {
      const token = await unlockWithPin(value);
      setStatus("success");
      window.setTimeout(() => onUnlocked(token), 900);
    } catch (err) {
      setMessage(apiErrorMessage(err, "관리자 비밀번호가 올바르지 않습니다."));
      setStatus("error");
      setPin("");
    }
  };

  const busy = status === "checking" || status === "success";
  return (
    <Dialog open={open} onClose={() => !busy && onClose()} maxWidth="xs" fullWidth>
      <DialogTitle fontWeight={800}>관리자 비밀번호 확인</DialogTitle>
      <DialogContent>
        {purpose && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {purpose}
          </Typography>
        )}
        <PinInput
          value={pin}
          onChange={(v) => {
            setPin(v);
            if (status === "error") setStatus("idle");
          }}
          onComplete={submit}
          status={status}
          label="관리자 비밀번호"
          message={message ?? "맞으면 12시간 동안 다시 묻지 않습니다."}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          취소
        </Button>
      </DialogActions>
    </Dialog>
  );
}
