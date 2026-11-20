// src/components/AiAssistant.tsx
// 모든 화면 오른쪽 아래의 "AI에게 물어보기": 사이트 이용, 지금 보고 있는 방, 안전 수칙 등을 바로 답한다.
import { Box, Button, Chip, CircularProgress, Fab, IconButton, Link, Paper, Stack, TextField, Typography } from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import { Fragment, useEffect, useRef, useState } from "react";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { aiChat, aiEnabled, type AiTurn } from "../lib/ai";
import { apiErrorMessage } from "../lib/community";
import AiLabel from "./AiLabel";

const KEY = "sharestay.aiChat";
const HIDE_ON = ["/login", "/signup", "/admin", "/ai"];
const QUICK = ["방은 어떻게 구하나요?", "계약 전에 뭘 확인해야 해요?", "보증금 사기를 피하려면?", "방은 어떻게 등록하나요?"];

const load = (): AiTurn[] => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
};

/** 답변 속 "/rooms" 같은 사이트 경로를 링크로 */
export function Linkified({ text }: { text: string }) {
  const parts = text.split(/(\/(?:rooms|RoomMap|roommates|list-room|move-in|safety|guide|contact|profile|messages)[A-Za-z0-9/?=&_-]*)/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Link key={i} component={RouterLink} to={p} fontWeight={700}>{p}</Link>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        )
      )}
    </>
  );
}

export default function AiAssistant() {
  const location = useLocation();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<AiTurn[]>(load);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void aiEnabled().then(setEnabled);
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(turns.slice(-20)));
    } catch {
      /* 저장 못 해도 대화는 된다 */
    }
    bottom.current?.scrollIntoView({ block: "end" });
  }, [turns, open]);

  if (!enabled || HIDE_ON.some((p) => location.pathname.startsWith(p))) return null;

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    const next: AiTurn[] = [...turns, { role: "user", content: question }];
    setTurns(next);
    setInput("");
    setBusy(true);
    setError(null);
    try {
      const answer = await aiChat(next.slice(-12), location.pathname + location.search);
      setTurns([...next, { role: "assistant", content: answer }]);
    } catch (err) {
      setError(apiErrorMessage(err, "AI가 지금 답하지 못했어요."));
      setTurns(turns);
      setInput(question);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!open && (
        <Fab
          variant="extended"
          color="primary"
          onClick={() => setOpen(true)}
          aria-label="AI에게 물어보기"
          sx={{ position: "fixed", right: { xs: 16, md: 24 }, bottom: { xs: 16, md: 24 }, zIndex: 1300, fontWeight: 800, background: "linear-gradient(135deg,#2563eb,#7c3aed)" }}
        >
          <AutoAwesomeRoundedIcon sx={{ mr: 1 }} />
          AI에게 물어보기
        </Fab>
      )}
      {open && (
        <Paper
          elevation={12}
          role="dialog"
          aria-label="AI 도우미"
          sx={{
            position: "fixed",
            zIndex: 1300,
            right: { xs: 8, sm: 24 },
            left: { xs: 8, sm: "auto" },
            bottom: { xs: 8, sm: 24 },
            width: { sm: 380 },
            height: { xs: "75vh", sm: 560 },
            borderRadius: 3,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <Stack direction="row" alignItems="center" sx={{ px: 2, py: 1.25, color: "#fff", background: "linear-gradient(135deg,#2563eb,#7c3aed)" }}>
            <AutoAwesomeRoundedIcon sx={{ mr: 1 }} />
            <Box sx={{ flex: 1 }}>
              <Typography fontWeight={800}>ShareStay+ AI 도우미</Typography>
              <Typography variant="caption" sx={{ opacity: 0.9 }}>사이트 이용, 이 방, 계약 안전 수칙을 물어보세요</Typography>
            </Box>
            <IconButton aria-label="닫기" onClick={() => setOpen(false)} sx={{ color: "#fff" }}>
              <CloseRoundedIcon />
            </IconButton>
          </Stack>

          <Box sx={{ flex: 1, overflowY: "auto", p: 1.5, bgcolor: "#f8fafc" }}>
            {turns.length === 0 && (
              <Stack spacing={1}>
                <Typography variant="body2" color="text.secondary">
                  안녕하세요! 궁금한 걸 물어보면 바로 답해 드려요. 지금 보고 있는 방에 대해서도 물어볼 수 있어요.
                </Typography>
                <Stack direction="row" flexWrap="wrap" useFlexGap gap={0.75}>
                  {QUICK.map((q) => (
                    <Chip key={q} label={q} variant="outlined" onClick={() => void ask(q)} />
                  ))}
                </Stack>
              </Stack>
            )}
            <Stack spacing={1.25}>
              {turns.map((t, i) => (
                <Box key={i} sx={{ alignSelf: t.role === "user" ? "flex-end" : "flex-start", maxWidth: "88%" }}>
                  {t.role === "assistant" && <Box sx={{ mb: 0.5 }}><AiLabel /></Box>}
                  <Box
                    sx={{
                      px: 1.5,
                      py: 1,
                      borderRadius: 2,
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                      fontSize: 14,
                      lineHeight: 1.6,
                      bgcolor: t.role === "user" ? "primary.main" : "#fff",
                      color: t.role === "user" ? "primary.contrastText" : "text.primary",
                      border: t.role === "user" ? 0 : "1px solid #e9d5ff",
                    }}
                  >
                    {t.role === "assistant" ? <Linkified text={t.content} /> : t.content}
                  </Box>
                </Box>
              ))}
              {busy && (
                <Stack direction="row" spacing={1} alignItems="center" sx={{ color: "text.secondary" }}>
                  <CircularProgress size={16} />
                  <Typography variant="body2">답을 쓰는 중…</Typography>
                </Stack>
              )}
              {error && <Typography variant="body2" color="error">{error}</Typography>}
              <div ref={bottom} />
            </Stack>
          </Box>

          <Box component="form" onSubmit={(e) => { e.preventDefault(); void ask(input); }} sx={{ p: 1.25, borderTop: 1, borderColor: "divider" }}>
            <Stack direction="row" spacing={1} alignItems="flex-end">
              <TextField
                size="small"
                fullWidth
                multiline
                maxRows={3}
                placeholder="궁금한 것을 입력하세요"
                value={input}
                inputProps={{ maxLength: 500, "aria-label": "AI에게 질문" }}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void ask(input);
                  }
                }}
              />
              <IconButton type="submit" color="primary" disabled={busy || !input.trim()} aria-label="보내기">
                <SendRoundedIcon />
              </IconButton>
            </Stack>
            <Stack direction="row" justifyContent="space-between" sx={{ mt: 0.5 }}>
              <Typography variant="caption" color="text.secondary">
                AI 답변은 틀릴 수 있어요. 질문은 답변을 위해 AI(Anthropic)로 보내져요.
              </Typography>
              {turns.length > 0 && (
                <Button size="small" sx={{ minWidth: 0, p: 0, fontSize: 12 }} onClick={() => { setTurns([]); setError(null); }}>
                  새 대화
                </Button>
              )}
            </Stack>
          </Box>
        </Paper>
      )}
    </>
  );
}
