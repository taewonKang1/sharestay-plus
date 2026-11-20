// 관리자: 답변 대기 문의와 의심 매물을 AI가 읽고 오늘 먼저 볼 것을 정리한다
import { Alert, Box, Button, Chip, CircularProgress, Link, Paper, Stack, Typography } from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { aiBriefing, aiEnabled, latestBriefing, type SavedBriefing } from "../../lib/ai";
import { apiErrorMessage } from "../../lib/community";
import AiLabel from "../AiLabel";

const COLOR = { HIGH: "error", MEDIUM: "warning", LOW: "default" } as const;
const LABEL = { HIGH: "긴급", MEDIUM: "보통", LOW: "낮음" } as const;

export default function AiBriefing({ onOpenInquiries }: { onOpenInquiries: () => void }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saved, setSaved] = useState<SavedBriefing | null>(null);
  const data = saved?.briefing ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void aiEnabled().then(setEnabled);
    latestBriefing().then(setSaved).catch(() => undefined);
  }, []);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setSaved(await aiBriefing());
    } catch (err) {
      setError(apiErrorMessage(err, "브리핑을 만들지 못했어요."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Paper sx={{ p: { xs: 2, md: 3 }, borderRadius: 3 }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }} sx={{ mb: 2 }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="h6" fontWeight={800}>AI 운영 브리핑</Typography>
          <Typography variant="body2" color="text.secondary">
            답변을 기다리는 문의와 의심 매물(중복 사진, 비정상적으로 싼 월세)을 읽고 먼저 처리할 순서를 정리해요.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <AutoAwesomeRoundedIcon />} disabled={busy || !enabled} onClick={() => void run()}>
          {busy ? "정리하는 중…" : data ? "다시 정리" : "브리핑 만들기"}
        </Button>
      </Stack>
      {enabled === false && (
        <Alert severity="info" sx={{ mb: 1.5 }}>AI가 꺼져 있어 새 브리핑은 만들 수 없어요. (API 키가 없거나 오늘 비용 상한에 닿았어요)</Alert>
      )}
      {error && <Alert severity="error">{error}</Alert>}
      {data && (
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <AiLabel text="AI 요약 · 처리 전 원문을 확인하세요" />
            {saved && (
              <Typography variant="caption" color="text.secondary" data-testid="briefing-saved-at">
                {new Date(saved.createdAt).toLocaleString("ko-KR")} 생성{saved.createdBy ? ` · ${saved.createdBy}` : ""} · 저장됨
              </Typography>
            )}
          </Stack>
          <Typography sx={{ whiteSpace: "pre-wrap", lineHeight: 1.7 }}>{data.summary}</Typography>
          {data.items.map((it, i) => (
            <Paper key={i} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Chip size="small" color={COLOR[it.priority] ?? "default"} label={LABEL[it.priority] ?? it.priority} />
                <Chip size="small" variant="outlined" label={it.kind === "ROOM" ? "매물" : "문의"} />
                <Typography fontWeight={700}>{it.title}</Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{it.reason}</Typography>
              {it.kind === "ROOM" ? (
                <Link component={RouterLink} to={`/rooms/${it.id}`} variant="body2">매물 보기 (#{it.id})</Link>
              ) : (
                <Link component="button" variant="body2" onClick={onOpenInquiries}>고객 문의 탭에서 보기 (#{it.id})</Link>
              )}
            </Paper>
          ))}
          {data.items.length === 0 && <Typography color="text.secondary">지금 먼저 처리할 일이 없어요.</Typography>}
        </Stack>
      )}
    </Paper>
  );
}
