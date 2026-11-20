// 회원 차단·차단 해제 (확인 창 포함). 버튼이나 메뉴 항목에서 같이 쓴다
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from "@mui/material";
import { useEffect, useState } from "react";
import { useAuth } from "../../auth/useAuth";
import { apiErrorMessage } from "../../lib/community";
import { blockUser, fetchBlockedUsers, unblockUser } from "../../lib/moderation";

export function useBlockUser(userId?: number | null, nickname?: string | null) {
  const { user } = useAuth();
  const [blocked, setBlocked] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 로그인했고, 상대가 있고, 내가 아닐 때만 쓸 수 있다
  const available = Boolean(user && userId && user.id !== userId);

  useEffect(() => {
    if (!available || !userId) return;
    let cancelled = false;
    fetchBlockedUsers()
      .then((list) => !cancelled && setBlocked(list.some((b) => b.userId === userId)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [available, userId]);

  const confirm = async () => {
    if (!userId) return;
    setBusy(true);
    setError(null);
    try {
      if (blocked) await unblockUser(userId);
      else await blockUser(userId);
      setBlocked(!blocked);
      setDialogOpen(false);
    } catch (err) {
      setError(apiErrorMessage(err, "처리하지 못했어요."));
    } finally {
      setBusy(false);
    }
  };

  const name = nickname ? `${nickname}님` : "이 사용자";
  const dialog = (
    <Dialog open={dialogOpen} onClose={() => !busy && setDialogOpen(false)} fullWidth maxWidth="xs">
      <DialogTitle fontWeight={800}>{blocked ? `${name} 차단을 풀까요?` : `${name}을 차단할까요?`}</DialogTitle>
      <DialogContent>
        <DialogContentText>
          {blocked
            ? "차단을 풀면 다시 이 사용자의 방과 글이 보이고, 서로 메시지를 보낼 수 있어요."
            : "차단하면 이 사용자의 방과 룸메이트 글이 내 목록·검색·지도에서 빠지고, 서로 새 메시지를 보낼 수 없어요. 상대에게 알림은 가지 않아요."}
        </DialogContentText>
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setDialogOpen(false)} disabled={busy}>취소</Button>
        <Button variant="contained" color={blocked ? "primary" : "error"} onClick={confirm} disabled={busy}>
          {blocked ? "차단 풀기" : "차단하기"}
        </Button>
      </DialogActions>
    </Dialog>
  );

  const openDialog = () => {
    setError(null);
    setDialogOpen(true);
  };

  return { available, blocked, openDialog, dialog };
}
