// src/pages/AiChat.tsx
// 회원용 범용 AI 비서: 글쓰기·번역·요약·공부·생활 정보 등 일상 질문 + 사이트 방 검색.
import {
  Alert, Box, Button, Chip, CircularProgress, Container, IconButton, Paper, Stack, TextField, Tooltip, Typography,
} from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import AddCommentRoundedIcon from "@mui/icons-material/AddCommentRounded";
import { Fragment, useEffect, useRef, useState } from "react";
import SiteHeader from "../components/SiteHeader";
import AiLabel from "../components/AiLabel";
import { Linkified } from "../components/AiAssistant";
import { aiEnabled, aiGeneral, type AiTurn, type GeneralAnswer } from "../lib/ai";
import { apiErrorMessage } from "../lib/community";
import { useAuth } from "../auth/useAuth";

type Turn = AiTurn & { meta?: Omit<GeneralAnswer, "answer"> };

const keyFor = (userId?: number) => `sharestay.aiGeneral.${userId ?? "anon"}`;
const EXAMPLES = [
  "집주인에게 보낼 수리 요청 문자 정중하게 써 줘",
  "이 문장 자연스러운 영어로 바꿔 줘: 다음 주에 이사 갈 예정입니다",
  "자취생 일주일 장보기 목록과 간단한 식단 짜 줘",
  "강남역 근처 60만원 이하 방 찾아 줘",
];

const load = (key: string): Turn[] => {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
};

/** **굵게**, `코드`, 사이트 경로 링크 */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") && p.length > 4 ? (
          <strong key={i}><Linkified text={p.slice(2, -2)} /></strong>
        ) : p.startsWith("`") && p.endsWith("`") && p.length > 2 ? (
          <Box key={i} component="code" sx={{ bgcolor: "#eef1f7", px: 0.5, borderRadius: 0.5, fontSize: "0.9em" }}>{p.slice(1, -1)}</Box>
        ) : (
          <Linkified key={i} text={p} />
        )
      )}
    </>
  );
}

/** 간단한 마크다운: 코드 블록, 제목(#), 목록은 그대로 줄바꿈 유지 */
function Answer({ text }: { text: string }) {
  const blocks = text.split(/```[a-zA-Z0-9]*\n?/);
  return (
    <>
      {blocks.map((b, i) =>
        i % 2 === 1 ? (
          <Box
            key={i}
            component="pre"
            sx={{ bgcolor: "#1e2433", color: "#e8ecf5", p: 1.5, borderRadius: 1.5, overflowX: "auto", fontSize: 13, my: 1, whiteSpace: "pre" }}
          >
            {b.replace(/\n$/, "")}
          </Box>
        ) : (
          <Fragment key={i}>
            {b.split("\n").map((line, j, arr) => {
              const h = line.match(/^#{1,4}\s+(.*)$/);
              return h ? (
                <Typography key={j} fontWeight={800} sx={{ mt: 1 }}><Inline text={h[1]} /></Typography>
              ) : (
                <Fragment key={j}>
                  <Inline text={line} />
                  {j < arr.length - 1 && <br />}
                </Fragment>
              );
            })}
          </Fragment>
        )
      )}
    </>
  );
}

export default function AiChat() {
  const { user } = useAuth();
  const KEY = keyFor(user?.id);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [turns, setTurns] = useState<Turn[]>(() => load(KEY));
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const bottom = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.title = "AI 비서 | ShareStay+";
    void aiEnabled().then(setEnabled);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(turns.slice(-40)));
    } catch {
      /* 저장 못 해도 대화는 된다 */
    }
    bottom.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [turns, busy, KEY]);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    const next: Turn[] = [...turns, { role: "user", content: question }];
    setTurns(next);
    setInput("");
    setBusy(true);
    setError(null);
    try {
      const res = await aiGeneral(next.slice(-20).map(({ role, content }) => ({ role, content })));
      const { answer, ...meta } = res;
      setTurns([...next, { role: "assistant", content: answer, meta }]);
    } catch (err) {
      setError(apiErrorMessage(err, "AI가 지금 답하지 못했어요."));
      setTurns(turns);
      setInput(question);
    } finally {
      setBusy(false);
    }
  };

  const copy = async (i: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(i);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      /* 복사 실패는 무시 */
    }
  };

  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <SiteHeader activePath="/ai" />
      <Container maxWidth="md" sx={{ py: { xs: 2, md: 4 }, flex: 1, display: "flex", flexDirection: "column" }}>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
          <AutoAwesomeRoundedIcon sx={{ color: "#7c4dff" }} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h5" fontWeight={800}>AI 비서</Typography>
            <Typography variant="body2" color="text.secondary">
              글쓰기·번역·요약·공부·생활 정보 무엇이든 물어보세요. 사이트의 방도 찾아 드려요.
            </Typography>
          </Box>
          {turns.length > 0 && (
            <Button startIcon={<AddCommentRoundedIcon />} onClick={() => { setTurns([]); setError(null); }} disabled={busy} sx={{ flexShrink: 0 }}>
              새 대화
            </Button>
          )}
        </Stack>

        {enabled === false && (
          <Alert severity="info" sx={{ mb: 2 }}>지금은 AI를 쓸 수 없어요. (준비 중이거나 오늘 사용 한도에 닿았어요)</Alert>
        )}

        <Paper sx={{ flex: 1, p: { xs: 1.5, md: 2.5 }, borderRadius: 3, display: "flex", flexDirection: "column", minHeight: 420 }}>
          <Box sx={{ flex: 1, overflowY: "auto", maxHeight: { xs: "60vh", md: "62vh" }, pr: 0.5 }} aria-live="polite">
            {turns.length === 0 ? (
              <Stack spacing={1.5} alignItems="center" justifyContent="center" sx={{ height: "100%", py: 6, textAlign: "center" }}>
                <Typography fontWeight={700}>이렇게 물어보세요</Typography>
                <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1} justifyContent="center">
                  {EXAMPLES.map((q) => (
                    <Chip key={q} label={q} variant="outlined" onClick={() => ask(q)} disabled={!enabled || busy} sx={{ maxWidth: "100%" }} />
                  ))}
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  인터넷 검색은 못 해서 오늘 뉴스·실시간 시세는 몰라요. 사이트의 방·회원 정보는 시연용 더미 데이터예요.
                </Typography>
              </Stack>
            ) : (
              <Stack spacing={2}>
                {turns.map((t, i) =>
                  t.role === "user" ? (
                    <Box key={i} sx={{ alignSelf: "flex-end", maxWidth: "85%", bgcolor: "primary.main", color: "#fff", px: 1.75, py: 1.25, borderRadius: 2.5, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                      {t.content}
                    </Box>
                  ) : (
                    <Box key={i} sx={{ alignSelf: "flex-start", maxWidth: "100%", width: "100%" }}>
                      <Box sx={{ bgcolor: "#f6f3ff", border: "1px solid #e4dcff", px: 1.75, py: 1.25, borderRadius: 2.5, lineHeight: 1.75, wordBreak: "break-word" }}>
                        <Answer text={t.content} />
                      </Box>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
                        <AiLabel />
                        {t.meta?.modelLabel && <Chip size="small" variant="outlined" label={t.meta.modelLabel} data-testid="answer-model" />}
                        {t.meta?.costUsd !== undefined && (
                          <Typography variant="caption" color="text.secondary" data-testid="answer-usage">
                            입력 {t.meta.inputTokens?.toLocaleString()} · 출력 {t.meta.outputTokens?.toLocaleString()} 토큰 · ${t.meta.costUsd.toFixed(5)}
                          </Typography>
                        )}
                        <Tooltip title={copied === i ? "복사했어요" : "답변 복사"}>
                          <IconButton size="small" onClick={() => copy(i, t.content)} aria-label="답변 복사">
                            <ContentCopyRoundedIcon fontSize="inherit" />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </Box>
                  )
                )}
                {busy && (
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ color: "text.secondary" }}>
                    <CircularProgress size={16} /> <Typography variant="body2">생각하는 중…</Typography>
                  </Stack>
                )}
              </Stack>
            )}
            <div ref={bottom} />
          </Box>

          {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}

          <Stack direction="row" spacing={1} alignItems="flex-end" sx={{ mt: 1.5 }}>
            <TextField
              fullWidth
              multiline
              maxRows={8}
              placeholder={enabled === false ? "지금은 사용할 수 없어요" : "무엇이든 물어보세요 (Enter 보내기 · Shift+Enter 줄바꿈)"}
              value={input}
              disabled={!enabled}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void ask(input);
                }
              }}
              inputProps={{ maxLength: 4000, "aria-label": "AI에게 보낼 질문" }}
            />
            <IconButton color="primary" onClick={() => ask(input)} disabled={!enabled || busy || !input.trim()} aria-label="보내기" sx={{ mb: 0.5 }}>
              <SendRoundedIcon />
            </IconButton>
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ mt: 0.75 }}>
            하루 30회까지 · 대화는 이 기기에만 저장돼요 · 개인정보(주민번호·비밀번호·계좌번호)는 적지 마세요
          </Typography>
        </Paper>
      </Container>
    </Box>
  );
}
