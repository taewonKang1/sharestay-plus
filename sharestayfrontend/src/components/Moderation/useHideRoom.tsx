// 회원의 '이 방 숨기기' + "숨겼어요 · 되돌리기" 안내
import { Button, Snackbar } from "@mui/material";
import { useCallback, useState } from "react";
import { apiErrorMessage } from "../../lib/community";
import { hideRoomForMe, unhideRoomForMe } from "../../lib/moderation";

interface Options {
  /** 숨긴 직후 (목록에서 빼기 등) */
  onHidden?: (roomId: number) => void;
  /** 되돌리기 후 (목록에 다시 넣기 등) */
  onRestored?: (roomId: number) => void;
}

export function useHideRoom({ onHidden, onRestored }: Options = {}) {
  const [lastRoomId, setLastRoomId] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const hide = useCallback(
    async (roomId: number) => {
      try {
        await hideRoomForMe(roomId);
        setLastRoomId(roomId);
        setMessage("숨겼어요");
        onHidden?.(roomId);
      } catch (err) {
        setLastRoomId(null);
        setMessage(apiErrorMessage(err, "숨기지 못했어요."));
      }
    },
    [onHidden]
  );

  const undo = useCallback(async () => {
    const id = lastRoomId;
    setMessage(null);
    if (id == null) return;
    try {
      await unhideRoomForMe(id);
      onRestored?.(id);
      setLastRoomId(null);
    } catch (err) {
      setMessage(apiErrorMessage(err, "되돌리지 못했어요."));
    }
  }, [lastRoomId, onRestored]);

  const snackbar = (
    <Snackbar
      open={message !== null}
      autoHideDuration={6000}
      onClose={(_, reason) => reason !== "clickaway" && setMessage(null)}
      message={message}
      anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      action={
        lastRoomId != null && message === "숨겼어요" ? (
          <Button color="inherit" size="small" onClick={undo} sx={{ fontWeight: 800 }}>
            되돌리기
          </Button>
        ) : undefined
      }
    />
  );

  return { hide, snackbar };
}
