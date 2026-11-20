// 룸메이트 글: 나와 글쓴이의 생활 패턴을 AI가 비교해 잘 맞는 점과 미리 정할 점을 알려 준다
import { Alert, Box, Button, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import { useEffect, useState } from "react";
import { aiCompat, aiEnabled, type Compat } from "../../lib/ai";
import { apiErrorMessage } from "../../lib/community";
import AiLabel from "../AiLabel";

export default function AiCompatCard({ code }: { code: string }) {
  const [enabled, setEnabled] = useState(false);
  const [data, setData] = useState<Compat | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void aiEnabled().then(setEnabled);
  }, []);
  if (!enabled) return null;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setData(await aiCompat(code));
    } catch (err) {
      setError(apiErrorMessage(err, "궁합 설명을 만들지 못했어요."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, borderColor: "#e9d5ff", bgcolor: "#faf5ff" }}>
      {!data ? (
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
          <Box sx={{ flex: 1 }}>
            <Typography fontWeight={800}>AI 궁합 설명</Typography>
            <Typography variant="body2" color="text.secondary">내 생활 패턴과 이 글을 비교해 잘 맞는 점, 연락 전에 물어볼 점을 알려 드려요.</Typography>
          </Box>
          <Button variant="contained" startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <AutoAwesomeRoundedIcon />} disabled={busy} onClick={() => void run()}
            sx={{ background: "linear-gradient(135deg,#2563eb,#7c3aed)", whiteSpace: "nowrap" }}>
            {busy ? "비교하는 중…" : "궁합 설명 보기"}
          </Button>
        </Stack>
      ) : (
        <Stack spacing={1}>
          <AiLabel />
          <Typography fontWeight={800}>{data.summary}</Typography>
          {data.good.length > 0 && (
            <Box>
              <Typography variant="body2" fontWeight={700} color="success.dark">잘 맞을 것 같은 점</Typography>
              {data.good.map((g) => <Typography key={g} variant="body2">· {g}</Typography>)}
            </Box>
          )}
          {data.discuss.length > 0 && (
            <Box>
              <Typography variant="body2" fontWeight={700} color="warning.dark">연락할 때 물어보면 좋은 점</Typography>
              {data.discuss.map((g) => <Typography key={g} variant="body2">· {g}</Typography>)}
            </Box>
          )}
        </Stack>
      )}
      {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
    </Paper>
  );
}
