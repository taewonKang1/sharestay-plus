// src/components/Safety/HomeSafetySection.tsx
// 홈: 시도를 골라 안전한 시군구 상위 3곳을 보여 준다
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Stack,
  Typography,
} from "@mui/material";
import Grid from "@mui/material/Unstable_Grid2";
import LocationOn from "@mui/icons-material/LocationOn";
import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { fetchSafetyList, sourceLine, type SafetyListResponse } from "../../lib/safety";
import { GradeRow, ScoreBadge } from "./SafetyBits";

const QUICK_SIDO = ["서울", "경기", "부산", "인천", "대구", "대전", "광주"];

export default function HomeSafetySection() {
  const [sido, setSido] = useState("서울");
  const [data, setData] = useState<SafetyListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchSafetyList({ sido, order: "safest", limit: 3 })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch(() => !cancelled && setError("안전도 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [sido]);

  return (
    <Stack spacing={3}>
      <Stack spacing={1.5} alignItems="center">
        <Typography variant="h4" fontWeight={800} textAlign="center">
          {sido} 안전한 동네 TOP 3
        </Typography>
        <Typography variant="body2" color="text.secondary" textAlign="center" maxWidth={560}>
          행정안전부 지역안전지수와 경찰청 범죄 통계로 계산한 지역별 안전도입니다.
        </Typography>
        <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} justifyContent="center" role="group" aria-label="시도 선택">
          {QUICK_SIDO.map((s) => (
            <Chip
              key={s}
              label={s}
              clickable
              color={s === sido ? "primary" : "default"}
              variant={s === sido ? "filled" : "outlined"}
              onClick={() => setSido(s)}
              aria-pressed={s === sido}
            />
          ))}
        </Stack>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}
      {loading ? (
        <Box sx={{ display: "grid", placeItems: "center", minHeight: 200 }}>
          <CircularProgress />
        </Box>
      ) : (
        data && (
          <Grid container spacing={3}>
            {data.districts.map((d, i) => (
              <Grid xs={12} md={4} key={d.district}>
                <Card sx={{ borderRadius: 3, height: "100%", boxShadow: "0 18px 36px rgba(12, 31, 89, 0.08)" }}>
                  <CardContent sx={{ p: 3, display: "grid", gap: 2 }}>
                    <Stack direction="row" alignItems="center" spacing={2}>
                      <ScoreBadge score={d.safetyScore} size={56} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="overline" color="text.secondary">
                          {i + 1}위
                        </Typography>
                        <Typography variant="h6" fontWeight={700} noWrap>
                          {d.district}
                        </Typography>
                      </Box>
                    </Stack>
                    <Divider />
                    <Stack spacing={1}>
                      <GradeRow label="범죄" grade={d.crimeGrade} />
                      <GradeRow label="생활안전" grade={d.lifeSafetyGrade} />
                      <GradeRow label="교통사고" grade={d.trafficGrade} />
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      인구 1만 명당 5대 범죄{" "}
                      <Typography component="span" fontWeight={700} color="text.primary">
                        {d.crimesPer10k.toLocaleString()}건
                      </Typography>
                    </Typography>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        )
      )}

      <Typography variant="caption" color="text.secondary" textAlign="center">
        {sourceLine(data?.sources)}
      </Typography>
      <Box textAlign="center">
        <Button
          variant="outlined"
          sx={{ color: "#0c51ff", px: 4, borderRadius: 999 }}
          startIcon={<LocationOn />}
          component={RouterLink}
          to="/safety-map"
        >
          전국 지역 안전도 보기
        </Button>
      </Box>
    </Stack>
  );
}
