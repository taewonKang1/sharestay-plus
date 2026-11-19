// 시연용 사이트: 화면의 방·회원·후기·게시글은 모두 더미 데이터라는 표시
import { Box, Chip } from "@mui/material";

export const DUMMY_NOTICE = "시연용 사이트입니다 · 화면의 방, 회원, 후기, 게시글은 모두 실제가 아닌 더미 데이터예요";

export default function DummyBadge({ size = "small" }: { size?: "small" | "medium" }) {
  return (
    <Chip
      component="span"
      size={size}
      label="더미 데이터"
      sx={{ ml: 1, verticalAlign: "middle", bgcolor: "#fff4e5", color: "#b45309", border: "1px solid #fcd34d", fontWeight: 700, borderRadius: 999 }}
    />
  );
}

/** 모든 화면 맨 위에 붙는 띠 */
export function DummyBanner() {
  return (
    <Box
      role="note"
      sx={{ bgcolor: "#fff4e5", color: "#92400e", borderBottom: "1px solid #fcd34d", textAlign: "center", fontSize: 12.5, fontWeight: 600, py: 0.5, px: 2, lineHeight: 1.4 }}
    >
      {DUMMY_NOTICE}
    </Box>
  );
}
