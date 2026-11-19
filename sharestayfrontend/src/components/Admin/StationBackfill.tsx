// src/components/Admin/StationBackfill.tsx
// 관리자: 가까운 지하철역 정보가 없는 방을 카카오 지도로 찾아 채운다 (이 브라우저에서 차례대로 실행)
import { Alert, Button, LinearProgress, Paper, Stack, Typography } from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { apiErrorMessage } from "../../lib/community";
import { lookupAddress, nearestStation } from "../../lib/geo";

type Missing = { id: number; address: string; latitude: number | null; longitude: number | null };

export default function StationBackfill() {
  const [remaining, setRemaining] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  const refresh = useCallback(async () => {
    const { data } = await api.get<{ remaining: number; rooms: Missing[] }>("/admin/rooms/missing-station", { params: { limit: 1 } });
    setRemaining(data.remaining);
  }, []);
  useEffect(() => {
    refresh().catch(() => undefined);
  }, [refresh]);

  const run = async () => {
    setRunning(true);
    setError(null);
    stop.current = false;
    try {
      for (;;) {
        const { data } = await api.get<{ remaining: number; rooms: Missing[] }>("/admin/rooms/missing-station", { params: { limit: 100 } });
        setRemaining(data.remaining);
        if (!data.rooms.length || stop.current) break;
        for (const r of data.rooms) {
          if (stop.current) break;
          let lat = r.latitude, lng = r.longitude;
          if (lat == null || lng == null) {
            const info = await lookupAddress(r.address);
            lat = info?.lat ?? null;
            lng = info?.lng ?? null;
          }
          const st = lat != null && lng != null ? await nearestStation(lat, lng) : null;
          // 역을 못 찾아도 '없음'으로 저장해 다시 묻지 않는다
          await api.put(`/admin/rooms/${r.id}/station`, { station: st?.name ?? null, distanceM: st?.distanceM ?? null });
          setDone((d) => d + 1);
          setRemaining((x) => (x == null ? x : Math.max(0, x - 1)));
          await new Promise((res) => setTimeout(res, 120));
        }
      }
    } catch (err) {
      setError(apiErrorMessage(err, "역 정보를 채우다 멈췄습니다. 다시 누르면 이어서 합니다."));
    } finally {
      setRunning(false);
      refresh().catch(() => undefined);
    }
  };

  return (
    <Paper sx={{ p: 2, borderRadius: 3 }}>
      <Stack spacing={1}>
        <Typography variant="h6" fontWeight={800}>가까운 지하철역 정보 채우기</Typography>
        <Typography variant="body2" color="text.secondary">
          새로 등록·수정하는 방은 자동으로 채워집니다. 예전 방은 아래 버튼으로 한 번에 채우세요. 이 창을 열어 둔 동안 진행되고,
          멈춰도 다시 누르면 이어서 합니다.
        </Typography>
        <Typography variant="body2" fontWeight={700}>
          남은 방: {remaining ?? "…"}개 {done > 0 && `· 이번에 채운 방 ${done}개`}
        </Typography>
        {running && <LinearProgress />}
        {error && <Alert severity="error">{error}</Alert>}
        <Stack direction="row" spacing={1}>
          <Button variant="contained" disabled={running || remaining === 0} onClick={run}>
            {remaining === 0 ? "모두 채움" : "역 정보 채우기"}
          </Button>
          {running && (
            <Button onClick={() => (stop.current = true)}>멈추기</Button>
          )}
        </Stack>
      </Stack>
    </Paper>
  );
}
