// src/components/Safety/RoomSafetyCard.tsx
// 방 상세: 방이 있는 지역의 공공데이터 안전도
import { Alert, Box, Link, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import type { RoomSafety } from "../../lib/safety";
import { GradeRow, ScoreBadge } from "./SafetyBits";

export default function RoomSafetyCard({ safety }: { safety?: RoomSafety | null }) {
  if (!safety) {
    return (
      <Typography color="text.secondary">
        이 주소의 지역 안전도 정보를 찾지 못했습니다.
      </Typography>
    );
  }
  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} alignItems="center">
        <ScoreBadge score={safety.safetyScore} />
        <Box>
          <Typography variant="h6" fontWeight={800}>
            {safety.region} · {safety.level}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            인구 1만 명당 5대 범죄 {safety.crimesPer10k.toLocaleString()}건 (전국 {safety.scope === "SIDO" ? "시·도" : "시·군·구"} 중 {safety.crimeLevel})
          </Typography>
        </Box>
      </Stack>
      <Stack spacing={1}>
        <GradeRow label="범죄" grade={safety.crimeGrade} />
        <GradeRow label="생활안전" grade={safety.lifeSafetyGrade} />
        <GradeRow label="교통사고" grade={safety.trafficGrade} />
      </Stack>
      {safety.scope === "SIDO" && (
        <Alert severity="info" sx={{ py: 0 }}>
          주소에서 시·군·구를 찾지 못해 시·도 전체 값을 보여 드립니다.
        </Alert>
      )}
      <Typography variant="caption" color="text.secondary">
        행정안전부 지역안전지수(2025)와 경찰청 범죄 통계(2025), 주민등록 인구로 계산한 지역 단위 참고 지표입니다.
        건물이나 골목 단위의 안전을 뜻하지는 않습니다.{" "}
        <Link component={RouterLink} to="/safety-map">
          지역별로 보기
        </Link>
      </Typography>
    </Stack>
  );
}
