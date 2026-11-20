// 방 등록: 올린 사진으로 AI가 제목·설명·옵션 초안을 쓴다. 적용은 호스트가 직접 누른다.
import { Alert, Box, Button, Chip, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import { useEffect, useState } from "react";
import { aiEnabled, aiRoomDraft, type RoomDraft } from "../lib/ai";
import { apiErrorMessage } from "../lib/community";
import AiLabel from "./AiLabel";

type Props = {
  files: File[];
  info: () => { type?: string; address?: string; rentPrice?: number; notes?: string };
  onApply: (d: RoomDraft) => void;
};

export default function AiRoomDraft({ files, info, onApply }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<RoomDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    void aiEnabled().then(setEnabled);
  }, []);
  if (!enabled) return null;

  const run = async () => {
    setBusy(true);
    setError(null);
    setApplied(false);
    try {
      setDraft(await aiRoomDraft(files, info()));
    } catch (err) {
      setError(apiErrorMessage(err, "AI 초안을 만들지 못했어요."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ mt: 2, p: 2, borderRadius: 2, borderColor: "#e9d5ff", bgcolor: "#faf5ff" }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
        <Box sx={{ flex: 1 }}>
          <Typography fontWeight={800}>사진으로 AI 초안 쓰기</Typography>
          <Typography variant="body2" color="text.secondary">
            올린 사진(최대 4장)을 보고 제목·설명·옵션을 제안해요. 사진에 보이는 것만 쓰고, 적용은 직접 눌러야 해요.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <AutoAwesomeRoundedIcon />}
          disabled={busy || files.length === 0}
          onClick={() => void run()}
          sx={{ background: "linear-gradient(135deg,#2563eb,#7c3aed)", whiteSpace: "nowrap" }}
        >
          {busy ? "사진 보는 중…" : files.length === 0 ? "사진을 먼저 올려 주세요" : "AI 초안 만들기"}
        </Button>
      </Stack>
      {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
      {draft && (
        <Box sx={{ mt: 2, p: 1.5, bgcolor: "#fff", borderRadius: 2, border: "1px solid #e9d5ff" }}>
          <AiLabel text="AI 초안 · 사실과 다르면 고쳐 주세요" />
          <Typography fontWeight={800} sx={{ mt: 1 }}>{draft.title}</Typography>
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", mt: 0.5 }}>{draft.description}</Typography>
          {draft.options.length > 0 && (
            <Stack direction="row" flexWrap="wrap" useFlexGap gap={0.5} sx={{ mt: 1 }}>
              {draft.options.map((o) => <Chip key={o} size="small" label={o} />)}
            </Stack>
          )}
          {draft.tips.length > 0 && (
            <Alert severity="info" sx={{ mt: 1.5 }}>
              <Typography variant="body2" fontWeight={700}>등록 전에 확인해 보세요</Typography>
              {draft.tips.map((t) => <Typography key={t} variant="body2">· {t}</Typography>)}
            </Alert>
          )}
          <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
            <Button variant="contained" disabled={applied} onClick={() => { onApply(draft); setApplied(true); }}>
              {applied ? "적용했어요" : "제목·설명·옵션에 적용"}
            </Button>
            <Button onClick={() => setDraft(null)}>닫기</Button>
          </Stack>
        </Box>
      )}
    </Paper>
  );
}
