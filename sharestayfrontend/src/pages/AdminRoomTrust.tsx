// src/pages/AdminRoomTrust.tsx
// 관리자: 사진 중복 의심 매물 확인
import { Alert, Box, Button, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { api } from "../lib/api";
import { apiErrorMessage } from "../lib/community";
import StationBackfill from "../components/Admin/StationBackfill";

type Suspect = { id: number; title: string; address: string; hostNickname?: string | null };

export default function AdminRoomTrust() {
  const [items, setItems] = useState<Suspect[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<Suspect[]>("/admin/rooms/duplicate-suspects")
      .then(({ data }) => {
        setItems(Array.isArray(data) ? data : []);
        setError(null);
      })
      .catch((err) => setError(apiErrorMessage(err, "목록을 불러오지 못했습니다.")))
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const clear = async (id: number) => {
    try {
      await api.delete(`/admin/rooms/${id}/duplicate-suspect`);
      setItems((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(apiErrorMessage(err, "해제하지 못했습니다."));
    }
  };

  return (
    <Stack spacing={2}>
      <StationBackfill />
      <Box>
        <Typography variant="h6" fontWeight={800}>
          사진 중복 의심 매물
        </Typography>
        <Typography variant="body2" color="text.secondary">
          다른 호스트의 매물 사진과 거의 같은 사진이 올라오면 자동으로 이 목록에 올라와요. 매물 도용인지 확인하고,
          문제가 없으면 '문제없음'으로 정리하세요. 운영진 확인 매물 배지는 각 방 상세의 '관리자 확인 도구'에서 지정합니다.
        </Typography>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {loading ? (
        <Stack alignItems="center" py={4}>
          <CircularProgress size={28} />
        </Stack>
      ) : items.length === 0 ? (
        <Paper sx={{ p: 3, borderRadius: 3 }}>
          <Typography color="text.secondary">확인할 매물이 없어요.</Typography>
        </Paper>
      ) : (
        items.map((s) => (
          <Paper key={s.id} sx={{ p: 2, borderRadius: 3 }}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography fontWeight={800}>
                  #{s.id} {s.title}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {s.address} · 호스트 {s.hostNickname ?? "-"}
                </Typography>
              </Box>
              <Stack direction="row" spacing={1}>
                <Button size="small" variant="outlined" component={RouterLink} to={`/rooms/${s.id}`}>
                  방 보기
                </Button>
                <Button size="small" color="inherit" onClick={() => clear(s.id)}>
                  문제없음
                </Button>
              </Stack>
            </Stack>
          </Paper>
        ))
      )}
    </Stack>
  );
}
