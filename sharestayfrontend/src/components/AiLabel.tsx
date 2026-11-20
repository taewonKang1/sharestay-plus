// AI가 만든 내용이라는 표시
import { Chip } from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";

export default function AiLabel({ text = "AI 답변 · 틀릴 수 있어요" }: { text?: string }) {
  return (
    <Chip
      size="small"
      icon={<AutoAwesomeRoundedIcon sx={{ fontSize: 14 }} />}
      label={text}
      sx={{ bgcolor: "#f3e8ff", color: "#6b21a8", fontWeight: 700, "& .MuiChip-icon": { color: "#7c3aed" } }}
    />
  );
}
