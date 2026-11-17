// src/components/Safety/SafetyBits.tsx
// 안전도 점수 원형 표시와 등급 줄
import { Box, Stack, Tooltip, Typography } from "@mui/material";
import { safetyColor } from "../../lib/safety";

export function ScoreBadge({ score, size = 64 }: { score: number; size?: number }) {
  const color = safetyColor(score);
  return (
    <Box
      role="img"
      aria-label={`안전도 ${score}점`}
      sx={{
        width: size,
        height: size,
        borderRadius: "50%",
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        background: `conic-gradient(${color} ${score * 3.6}deg, #e9edf5 0deg)`,
      }}
    >
      <Box
        sx={{
          width: size - 12,
          height: size - 12,
          borderRadius: "50%",
          bgcolor: "background.paper",
          display: "grid",
          placeItems: "center",
        }}
      >
        <Typography fontWeight={800} sx={{ fontSize: size * 0.3, color, lineHeight: 1 }}>
          {score}
        </Typography>
      </Box>
    </Box>
  );
}

const GRADE_HELP = "행정안전부 지역안전지수. 같은 단위(시도끼리, 시군구끼리) 안에서 1등급이 가장 안전합니다.";

export function GradeRow({ label, grade }: { label: string; grade: number }) {
  return (
    <Stack direction="row" alignItems="center" spacing={1.5}>
      <Typography variant="body2" color="text.secondary" sx={{ width: 72, flexShrink: 0 }}>
        {label}
      </Typography>
      <Tooltip title={GRADE_HELP}>
        <Stack direction="row" spacing={0.5} aria-label={`${label} ${grade}등급 (5단계 중)`} role="img">
          {[1, 2, 3, 4, 5].map((g) => (
            <Box
              key={g}
              sx={{
                width: 18,
                height: 8,
                borderRadius: 4,
                bgcolor: g >= grade ? safetyColor(((5 - grade) / 4) * 100) : "#e9edf5",
              }}
            />
          ))}
        </Stack>
      </Tooltip>
      <Typography variant="body2" fontWeight={700}>
        {grade}등급
      </Typography>
    </Stack>
  );
}
