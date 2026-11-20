// src/components/Profile/HiddenAndBlockedSection.tsx
// 프로필: 내가 숨긴 방, 내가 차단한 사용자 (각각 해제 가능)
import { Alert, Box, Button, CircularProgress, Divider, Paper, Stack, Typography } from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import UserAvatar from "../UserAvatar";
import { apiErrorMessage, formatDateTime } from "../../lib/community";
import {
  fetchBlockedUsers,
  fetchHiddenRooms,
  unblockUser,
  unhideRoomForMe,
  type BlockedUser,
  type HiddenRoom,
} from "../../lib/moderation";
import { roomPath } from "../../types/room";

export default function HiddenAndBlockedSection() {
  const [rooms, setRooms] = useState<HiddenRoom[]>([]);
  const [blocks, setBlocks] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([fetchHiddenRooms(), fetchBlockedUsers()])
      .then(([r, b]) => {
        setRooms(r);
        setBlocks(b);
        setError(null);
      })
      .catch((err) => setError(apiErrorMessage(err, "목록을 불러오지 못했어요.")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const unhide = async (roomId: number) => {
    try {
      await unhideRoomForMe(roomId);
      setRooms((prev) => prev.filter((r) => r.roomId !== roomId));
    } catch (err) {
      setError(apiErrorMessage(err, "숨김을 풀지 못했어요."));
    }
  };

  const unblock = async (b: BlockedUser) => {
    if (!window.confirm(`${b.nickname}님 차단을 풀까요?`)) return;
    try {
      await unblockUser(b.userId);
      setBlocks((prev) => prev.filter((x) => x.userId !== b.userId));
    } catch (err) {
      setError(apiErrorMessage(err, "차단을 풀지 못했어요."));
    }
  };

  return (
    <Paper sx={{ p: { xs: 3, md: 4 }, borderRadius: 4, boxShadow: "0 24px 48px rgba(15, 40, 105, 0.08)" }}>
      <Stack spacing={3}>
        {error && <Alert severity="error">{error}</Alert>}
        <Box>
          <Typography variant="h5" fontWeight={800}>
            숨긴 방
          </Typography>
          <Typography variant="body2" color="text.secondary">
            '이 방 숨기기'를 누른 방이에요. 방 목록·지도·검색에서 보이지 않아요.
          </Typography>
        </Box>
        {loading ? (
          <Stack alignItems="center" py={3}>
            <CircularProgress size={28} />
          </Stack>
        ) : rooms.length === 0 ? (
          <Typography color="text.secondary">숨긴 방이 없어요.</Typography>
        ) : (
          <Stack spacing={1.5}>
            {rooms.map((r) => (
              <Paper key={r.roomId} variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography fontWeight={700} noWrap>
                      {r.title}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" noWrap>
                      {[r.address, `${formatDateTime(r.createdAt)} 숨김`].filter(Boolean).join(" · ")}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1}>
                    <Button size="small" component={RouterLink} to={roomPath({ code: r.code, roomId: r.roomId })}>
                      방 보기
                    </Button>
                    <Button size="small" variant="outlined" onClick={() => unhide(r.roomId)}>
                      숨김 풀기
                    </Button>
                  </Stack>
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}

        <Divider />

        <Box>
          <Typography variant="h5" fontWeight={800}>
            차단한 사용자
          </Typography>
          <Typography variant="body2" color="text.secondary">
            차단한 사용자의 방과 룸메이트 글은 내 목록에 나오지 않고, 서로 새 메시지를 보낼 수 없어요.
          </Typography>
        </Box>
        {loading ? null : blocks.length === 0 ? (
          <Typography color="text.secondary">차단한 사용자가 없어요.</Typography>
        ) : (
          <Stack spacing={1.5}>
            {blocks.map((b) => (
              <Paper key={b.userId} variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <UserAvatar name={b.nickname} src={b.profileImageUrl} size={36} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography fontWeight={700} noWrap>
                      {b.nickname}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {formatDateTime(b.createdAt)} 차단
                    </Typography>
                  </Box>
                  <Button size="small" variant="outlined" onClick={() => unblock(b)}>
                    차단 해제
                  </Button>
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}
