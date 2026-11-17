// src/pages/SafetyRegions.tsx
// 전국 시도·시군구 지역 안전도 (공공데이터)
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Container,
  Link,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import { ScoreBadge } from "../components/Safety/SafetyBits";
import { fetchSafetyList, safetyColor, SIDO_OPTIONS, SIDO_SHORT, type SafetyListResponse } from "../lib/safety";

// 시군구 단위 지역안전지수가 없는 곳 (세종: 단일 시, 제주: 행정시)
const NO_SIGUNGU = ["세종", "제주"];

export default function SafetyRegions() {
  const [params, setParams] = useSearchParams();
  const sido = params.get("sido") ?? "";
  const [order, setOrder] = useState<"safest" | "riskiest">("safest");
  const [data, setData] = useState<SafetyListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchSafetyList({ sido: sido || undefined, order, limit: 300 })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch(() => !cancelled && setError("안전도 정보를 불러오지 못했습니다."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [sido, order]);

  useEffect(() => {
    document.title = "지역 안전도 | ShareStay+";
  }, []);

  const pick = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set("sido", value);
    else next.delete("sido");
    setParams(next, { replace: true });
  };

  const s = data?.sources;

  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh" }}>
      <SiteHeader activePath="/safety-map" />
      <Container maxWidth="lg" sx={{ py: { xs: 4, md: 6 } }}>
        <Stack spacing={3}>
          <Box>
            <Typography variant="h4" fontWeight={800}>
              지역 안전도
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              공공데이터로 계산한 시·도와 시·군·구의 안전도입니다. 점수가 높을수록 안전합니다.
            </Typography>
          </Box>

          <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} role="group" aria-label="지역 선택">
            <Chip label="전국 시·도" clickable color={!sido ? "primary" : "default"} variant={!sido ? "filled" : "outlined"} onClick={() => pick("")} />
            {SIDO_OPTIONS.filter((x) => !NO_SIGUNGU.includes(x)).map((x) => (
              <Chip key={x} label={x} clickable color={sido === x ? "primary" : "default"} variant={sido === x ? "filled" : "outlined"} onClick={() => pick(x)} />
            ))}
          </Stack>

          <ToggleButtonGroup
            size="small"
            exclusive
            value={order}
            onChange={(_, v) => v && setOrder(v)}
            aria-label="정렬"
          >
            <ToggleButton value="safest">안전한 순</ToggleButton>
            <ToggleButton value="riskiest">주의 필요 순</ToggleButton>
          </ToggleButtonGroup>

          {error && <Alert severity="error">{error}</Alert>}
          {loading ? (
            <Box sx={{ display: "grid", placeItems: "center", minHeight: 240 }}>
              <CircularProgress />
            </Box>
          ) : (
            data && (
              <TableContainer component={Paper} sx={{ borderRadius: 3 }}>
                <Table size="small" aria-label="지역 안전도 표">
                  <TableHead>
                    <TableRow>
                      <TableCell>지역</TableCell>
                      <TableCell align="center">안전도</TableCell>
                      <TableCell align="center">범죄</TableCell>
                      <TableCell align="center" sx={{ display: { xs: "none", sm: "table-cell" } }}>생활안전</TableCell>
                      <TableCell align="center" sx={{ display: { xs: "none", sm: "table-cell" } }}>교통사고</TableCell>
                      <TableCell align="right">1만 명당 5대 범죄</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.districts.map((d) => (
                      <TableRow key={d.district} hover>
                        <TableCell>
                          {d.sigungu || NO_SIGUNGU.includes(SIDO_SHORT[d.sido]) ? (
                            d.district
                          ) : (
                            <Link component="button" onClick={() => pick(SIDO_SHORT[d.sido] ?? d.sido)}>
                              {d.district}
                            </Link>
                          )}
                        </TableCell>
                        <TableCell align="center">
                          <Stack direction="row" justifyContent="center">
                            <ScoreBadge score={d.safetyScore} size={36} />
                          </Stack>
                        </TableCell>
                        <TableCell align="center" sx={{ color: safetyColor(((5 - d.crimeGrade) / 4) * 100), fontWeight: 700 }}>
                          {d.crimeGrade}등급
                        </TableCell>
                        <TableCell align="center" sx={{ display: { xs: "none", sm: "table-cell" } }}>{d.lifeSafetyGrade}등급</TableCell>
                        <TableCell align="center" sx={{ display: { xs: "none", sm: "table-cell" } }}>{d.trafficGrade}등급</TableCell>
                        <TableCell align="right">{d.crimesPer10k.toLocaleString()}건</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )
          )}

          <Paper sx={{ p: 3, borderRadius: 3 }}>
            <Typography fontWeight={800} gutterBottom>
              계산 방법과 출처
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.8 }}>
              안전도(0~100) = 범죄 분야 등급 40% + 인구 1만 명당 5대 범죄(살인·강도·성범죄·절도·폭력) 발생 건수 30% +
              생활안전 등급 15% + 교통사고 등급 15%. 등급은 같은 단위(시·도끼리, 시·군·구끼리) 안의 상대 비교이며, 지역
              단위 참고 지표라 건물이나 골목 단위의 안전을 뜻하지는 않습니다. 2026년 행정구역 개편(인천 제물포구·영종구·서해구·검단구,
              전남광주통합특별시)은 2025년 통계의 기존 구역 값으로 보여 드립니다.
            </Typography>
            <Stack component="ul" sx={{ pl: 2.5, mt: 1.5, mb: 0 }} spacing={0.5}>
              {s?.safetyIndex && (
                <li>
                  <Link href={s.safetyIndex.url} target="_blank" rel="noopener noreferrer">
                    {s.safetyIndex.title} ({s.safetyIndex.year})
                  </Link>{" "}
                  · {s.safetyIndex.license}
                </li>
              )}
              {s?.crime && (
                <li>
                  <Link href={s.crime.url} target="_blank" rel="noopener noreferrer">
                    {s.crime.title} ({s.crime.year})
                  </Link>
                </li>
              )}
              {s?.population && (
                <li>
                  <Link href={s.population.url} target="_blank" rel="noopener noreferrer">
                    {s.population.title} ({s.population.month})
                  </Link>
                </li>
              )}
            </Stack>
          </Paper>

          <Box>
            <Link component={RouterLink} to="/RoomMap">
              지도에서 방 찾기 →
            </Link>
          </Box>
        </Stack>
      </Container>
      <SiteFooter />
    </Box>
  );
}
