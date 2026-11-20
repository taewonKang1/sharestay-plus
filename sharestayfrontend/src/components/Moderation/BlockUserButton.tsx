// 작은 '차단하기' 버튼 (방 상세 호스트, 룸메이트 글 작성자)
import { Button } from "@mui/material";
import { useBlockUser } from "./useBlockUser";

/** 작은 '차단하기' 버튼 (로그인 회원이 다른 사람을 볼 때만 보임) */
export default function BlockUserButton({ userId, nickname }: { userId?: number | null; nickname?: string | null }) {
  const { available, blocked, openDialog, dialog } = useBlockUser(userId, nickname);
  if (!available) return null;
  return (
    <>
      <Button size="small" color={blocked ? "primary" : "inherit"} onClick={openDialog} sx={{ color: blocked ? undefined : "text.secondary" }}>
        {blocked ? "차단 해제" : "차단하기"}
      </Button>
      {dialog}
    </>
  );
}
