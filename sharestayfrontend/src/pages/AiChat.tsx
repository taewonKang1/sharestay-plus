// src/pages/AiChat.tsx
// AI 비서: 질문은 서버에 저장되고 답변은 서버가 백그라운드에서 만든다 → 다른 화면으로 가도 완성되면 여기 남는다.
// 운영진은 첨부파일, 도구(웹 검색·웹 페이지 읽기·코드 실행·방 검색·사이트 통계), 스킬(엑셀·워드·발표자료·PDF 등)을 쓸 수 있다.
import {
  Alert, Box, Button, Chip, CircularProgress, Container, Drawer, IconButton, List, ListItemButton,
  ListItemText, Paper, Stack, TextField, Tooltip, Typography, useMediaQuery, useTheme,
} from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import AddCommentRoundedIcon from "@mui/icons-material/AddCommentRounded";
import AttachFileRoundedIcon from "@mui/icons-material/AttachFileRounded";
import BuildRoundedIcon from "@mui/icons-material/BuildRounded";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import ForumRoundedIcon from "@mui/icons-material/ForumRounded";
import InsertDriveFileOutlinedIcon from "@mui/icons-material/InsertDriveFileOutlined";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import SiteHeader from "../components/SiteHeader";
import AiLabel from "../components/AiLabel";
import { AiAnswerText } from "../components/AiText";
import {
  aiChatOptions, aiConversation, aiConversations, aiDeleteConversation, aiDownloadFile, aiSend, aiUploadFile,
  type AiChatMsg, type AiChatOptions, type AiConversation, type AiConversationSummary, type AiFileInfo,
} from "../lib/ai";
import { apiErrorMessage, formatRelative } from "../lib/community";
import { useAuth } from "../auth/useAuth";

const MEMBER_EXAMPLES = [
  "집주인에게 보낼 수리 요청 문자 정중하게 써 줘",
  "이 문장 자연스러운 영어로 바꿔 줘: 다음 주에 이사 갈 예정입니다",
  "자취생 일주일 장보기 목록과 간단한 식단 짜 줘",
  "강남역 근처 60만원 이하 방 찾아 줘",
  "오늘 서울 날씨와 이번 주 전세사기 관련 뉴스 찾아 줘",
];
const ADMIN_EXAMPLES = [
  "오늘 운영 현황을 정리해서 보고서로 써 줘",
  "보증금 사기 주의 공지문을 회원용으로 써 줘",
  "전세사기 관련 최신 제도 변화를 웹에서 찾아 요약해 줘",
  "서울 방 중 싼 순서 10개를 엑셀 파일로 만들어 줘",
  "답변 대기 문의와 30일 안의 대기 중 입주 신청을 정리해 줘",
];
const PREF_KEY = "sharestay.aiPrefs.v2";

const sizeLabel = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

function FileChip({ f, onDelete }: { f: AiFileInfo; onDelete?: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Chip
      size="small"
      variant={f.kind === "OUTPUT" ? "filled" : "outlined"}
      color={f.kind === "OUTPUT" ? "secondary" : "default"}
      icon={busy ? <CircularProgress size={12} /> : f.kind === "OUTPUT" ? <DownloadRoundedIcon /> : <InsertDriveFileOutlinedIcon />}
      label={`${f.name} · ${sizeLabel(f.size)}`}
      onClick={
        onDelete
          ? undefined
          : async () => {
              setBusy(true);
              try {
                await aiDownloadFile(f);
              } finally {
                setBusy(false);
              }
            }
      }
      onDelete={onDelete}
      sx={{ maxWidth: "100%" }}
      data-testid={f.kind === "OUTPUT" ? "ai-output-file" : "ai-attachment"}
    />
  );
}

function MessageView({ m, onCopy, copied }: {
  m: AiChatMsg;
  onCopy: () => void;
  copied: boolean;
}) {
  if (m.role === "user") {
    return (
      <Stack alignItems="flex-end" spacing={0.5}>
        {m.attachments.length > 0 && (
          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap justifyContent="flex-end">
            {m.attachments.map((f) => <FileChip key={f.id} f={f} />)}
          </Stack>
        )}
        {m.content && (
          <Box sx={{ maxWidth: "85%", bgcolor: "primary.main", color: "#fff", px: 1.75, py: 1.25, borderRadius: 2.5, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
            {m.content}
          </Box>
        )}
      </Stack>
    );
  }
  if (m.status === "PENDING") {
    return (
      <Stack direction="row" spacing={1} alignItems="center" sx={{ color: "text.secondary" }} data-testid="ai-pending">
        <CircularProgress size={16} />
        <Typography variant="body2">
          {m.activity || "생각하는 중"}… <Typography component="span" variant="caption">(다른 화면으로 가도 계속 만들어요)</Typography>
        </Typography>
      </Stack>
    );
  }
  if (m.status === "ERROR") {
    return <Alert severity="error" data-testid="ai-error">{m.content}</Alert>;
  }
  return (
    <Box data-testid="ai-answer">
      <Box sx={{ bgcolor: "#f6f3ff", border: "1px solid #e4dcff", px: 1.75, py: 1.25, borderRadius: 2.5, lineHeight: 1.75, wordBreak: "break-word", overflowX: "auto" }}>
        <AiAnswerText text={m.content ?? ""} />
      </Box>
      {m.outputs.length > 0 && (
        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 0.75 }}>
          {m.outputs.map((f) => <FileChip key={f.id} f={f} />)}
        </Stack>
      )}
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
        <AiLabel />
        {m.modelLabel && <Chip size="small" variant="outlined" label={m.modelLabel} data-testid="answer-model" />}
        {m.costUsd !== undefined && (
          <Typography variant="caption" color="text.secondary" data-testid="answer-usage">
            입력 {m.inputTokens?.toLocaleString()} · 출력 {m.outputTokens?.toLocaleString()} 토큰 · ${m.costUsd.toFixed(5)}
          </Typography>
        )}
        <Tooltip title={copied ? "복사했어요" : "답변 복사"}>
          <IconButton size="small" onClick={onCopy} aria-label="답변 복사">
            <ContentCopyRoundedIcon fontSize="inherit" />
          </IconButton>
        </Tooltip>
      </Stack>
    </Box>
  );
}

/** embedded: 관리자 대시보드 안에 넣을 때 (머리말 없이) */
export default function AiChat({ embedded = false }: { embedded?: boolean } = {}) {
  const { user } = useAuth();
  const userId = user?.id;
  const theme = useTheme();
  const wide = useMediaQuery(theme.breakpoints.up("md"));
  const [params, setSearch] = useSearchParams();
  // 다른 주소 값(예: 관리자 화면의 tab)은 그대로 두고 c 만 바꾼다
  const setParams = useCallback(
    (next: { c?: string }, opts?: { replace?: boolean }) =>
      setSearch((prev) => {
        const p = new URLSearchParams(prev);
        if (next.c) p.set("c", next.c);
        else p.delete("c");
        return p;
      }, opts),
    [setSearch]
  );
  const currentId = Number(params.get("c")) || null;

  const [opts, setOpts] = useState<AiChatOptions | null>(null);
  const [list, setList] = useState<AiConversationSummary[]>([]);
  const [conv, setConv] = useState<AiConversation | null>(null);
  const [input, setInput] = useState("");
  const [attached, setAttached] = useState<AiFileInfo[]>([]);
  const [uploading, setUploading] = useState(0);
  const [tools, setTools] = useState<string[]>(["rooms"]);
  const [skills, setSkills] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [drawer, setDrawer] = useState(false);
  const bottom = useRef<HTMLDivElement | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const lastCount = useRef(0);
  const prefsLoaded = useRef(false);

  const pending = conv?.messages.some((m) => m.status === "PENDING") ?? false;
  const anyPending = pending || list.some((c) => c.pending);

  useEffect(() => {
    document.title = "AI 비서 | ShareStay+";
  }, []);

  // 로그인 정보가 준비된 뒤 불러온다. 막 로그인한 직후 실패하면 한 번 더 시도
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const load = (retry: boolean) =>
      aiChatOptions()
      .then((o) => {
        if (cancelled) return;
        setError(null);
        setOpts(o);
        try {
          const saved = JSON.parse(localStorage.getItem(PREF_KEY) || "null") as { tools?: string[]; skills?: string[] } | null;
          const toolIds = new Set(o.tools.map((t) => t.id));
          const skillIds = new Set(o.skills.map((s) => s.id));
          setTools((saved?.tools ?? o.defaultTools).filter((t) => toolIds.has(t)));
          setSkills((saved?.skills ?? []).filter((s) => skillIds.has(s)));
        } catch {
          setTools(o.defaultTools);
        }
        prefsLoaded.current = true;
      })
      .catch((err) => {
        if (cancelled) return;
        if (retry) window.setTimeout(() => void load(false), 1500);
        else setError(apiErrorMessage(err, "AI 비서를 불러오지 못했어요."));
      });
    void load(true);
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!prefsLoaded.current) return; // 불러오기 전 기본값으로 덮어쓰지 않게
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify({ tools, skills }));
    } catch {
      /* 저장 못 해도 된다 */
    }
  }, [tools, skills]);

  const refreshList = useCallback(() => aiConversations().then(setList).catch(() => undefined), []);
  useEffect(() => {
    if (userId) void refreshList();
  }, [refreshList, userId]);

  useEffect(() => {
    if (!currentId) {
      setConv(null);
      return;
    }
    if (!userId) return;
    aiConversation(currentId)
      .then(setConv)
      .catch((err) => {
        setError(apiErrorMessage(err, "대화를 불러오지 못했어요."));
        setParams({}, { replace: true });
      });
  }, [currentId, setParams, userId]);

  // 답변을 기다리는 동안 2초마다 새로 읽는다 (서버가 백그라운드에서 채운다)
  useEffect(() => {
    if (!anyPending) return;
    const t = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (currentId && pending) aiConversation(currentId).then(setConv).catch(() => undefined);
      void refreshList();
    }, 2000);
    return () => window.clearInterval(t);
  }, [anyPending, pending, currentId, refreshList]);

  useEffect(() => {
    const n = conv?.messages.length ?? 0;
    const last = conv?.messages[n - 1];
    if (n !== lastCount.current || last?.status !== "PENDING") bottom.current?.scrollIntoView({ block: "end", behavior: "smooth" });
    lastCount.current = n;
  }, [conv]);

  const open = (id: number | null) => {
    setError(null);
    setDrawer(false);
    setParams(id ? { c: String(id) } : {});
  };

  const send = async (q: string) => {
    const text = q.trim();
    if ((!text && attached.length === 0) || busy || pending || uploading > 0) return;
    setBusy(true);
    setError(null);
    try {
      const c = await aiSend({ conversationId: currentId, text, attachmentIds: attached.map((f) => f.id), tools, skills });
      setConv(c);
      setInput("");
      setAttached([]);
      if (c.id !== currentId) setParams({ c: String(c.id) });
      void refreshList();
    } catch (err) {
      setError(apiErrorMessage(err, "보내지 못했어요."));
    } finally {
      setBusy(false);
    }
  };

  const pickFiles = async (picked: FileList | null) => {
    if (!picked || !opts) return;
    const arr = Array.from(picked).slice(0, Math.max(0, (opts.maxFiles ?? 5) - attached.length));
    for (const file of arr) {
      if (file.size > opts.maxFileMb * 1024 * 1024) {
        setError(`${file.name}: 파일은 ${opts.maxFileMb}MB 이하만 올릴 수 있어요.`);
        continue;
      }
      setUploading((n) => n + 1);
      try {
        const info = await aiUploadFile(file);
        setAttached((a) => [...a, info]);
      } catch (err) {
        setError(apiErrorMessage(err, `${file.name}을(를) 올리지 못했어요.`));
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (fileInput.current) fileInput.current.value = "";
  };

  const remove = async (id: number) => {
    if (!window.confirm("이 대화를 삭제할까요? 붙인 파일과 만든 파일도 함께 지워져요.")) return;
    try {
      await aiDeleteConversation(id);
      if (id === currentId) open(null);
      void refreshList();
    } catch (err) {
      setError(apiErrorMessage(err, "삭제하지 못했어요."));
    }
  };

  const copy = async (m: AiChatMsg) => {
    try {
      await navigator.clipboard.writeText(m.content ?? "");
      setCopied(m.id);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      /* 복사 실패는 무시 */
    }
  };

  const examples = opts?.admin ? ADMIN_EXAMPLES : MEMBER_EXAMPLES;
  const enabled = opts?.enabled ?? false;

  const sidebar = (
    <Box sx={{ width: { xs: 280, md: "100%" }, p: 1.5 }}>
      <Button fullWidth variant="contained" startIcon={<AddCommentRoundedIcon />} onClick={() => open(null)} sx={{ mb: 1.5 }}>
        새 대화
      </Button>
      <Typography variant="caption" color="text.secondary" sx={{ px: 1 }}>대화 목록 (내 계정에 저장)</Typography>
      <List dense sx={{ maxHeight: { md: "62vh" }, overflowY: "auto" }} data-testid="ai-conversation-list">
        {list.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>아직 대화가 없어요.</Typography>}
        {list.map((c) => (
          <ListItemButton key={c.id} selected={c.id === currentId} onClick={() => open(c.id)} sx={{ borderRadius: 1.5, pr: 0.5 }}>
            <ListItemText
              primary={c.title}
              secondary={c.pending ? "답변 만드는 중…" : formatRelative(c.updatedAt)}
              primaryTypographyProps={{ noWrap: true, fontWeight: c.id === currentId ? 700 : 500 }}
              secondaryTypographyProps={{ color: c.pending ? "secondary" : "text.secondary" }}
            />
            {c.pending ? (
              <CircularProgress size={14} sx={{ ml: 0.5 }} />
            ) : (
              <IconButton size="small" aria-label="대화 삭제" onClick={(e) => { e.stopPropagation(); void remove(c.id); }}>
                <DeleteOutlineRoundedIcon fontSize="inherit" />
              </IconButton>
            )}
          </ListItemButton>
        ))}
      </List>
    </Box>
  );

  return (
    <Box sx={embedded ? { display: "flex", flexDirection: "column", minHeight: 640 } : { bgcolor: "#f4f6fb", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      {!embedded && <SiteHeader activePath="/ai" />}
      <Container maxWidth={embedded ? false : "lg"} disableGutters={embedded} sx={{ py: embedded ? 0 : { xs: 2, md: 3 }, flex: 1, display: "flex", flexDirection: "column" }}>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
          {!wide && (
            <IconButton onClick={() => setDrawer(true)} aria-label="대화 목록 열기">
              <ForumRoundedIcon />
            </IconButton>
          )}
          <AutoAwesomeRoundedIcon sx={{ color: "#7c4dff" }} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h5" fontWeight={800}>AI 비서{opts?.admin ? " · 운영진" : ""}</Typography>
            <Typography variant="body2" color="text.secondary">
              {opts?.admin
                ? "관리자 데이터·사이트 통계·웹 검색·코드 실행·스킬(엑셀·워드·발표자료·PDF·GitHub 스킬)을 AI가 알아서 써요. 파일도 붙일 수 있어요."
                : "글쓰기·번역·요약·공부·생활 정보 무엇이든 물어보세요. 사이트의 방도 찾아 드려요."}
              {opts && ` · ${opts.modelLabel}`}
            </Typography>
          </Box>
        </Stack>

        {opts && !enabled && (
          <Alert severity="info" sx={{ mb: 2 }}>지금은 AI를 쓸 수 없어요. (준비 중이거나 오늘 사용 한도에 닿았어요) 저장된 대화는 볼 수 있어요.</Alert>
        )}

        <Stack direction="row" spacing={2} sx={{ flex: 1, minHeight: 0 }}>
          {wide && <Paper sx={{ width: 260, flexShrink: 0, borderRadius: 3, alignSelf: "flex-start" }}>{sidebar}</Paper>}
          {!wide && <Drawer open={drawer} onClose={() => setDrawer(false)}>{sidebar}</Drawer>}

          <Paper sx={{ flex: 1, minWidth: 0, p: { xs: 1.5, md: 2.5 }, borderRadius: 3, display: "flex", flexDirection: "column", minHeight: 480 }}>
            <Box sx={{ flex: 1, overflowY: "auto", maxHeight: { xs: "58vh", md: "62vh" }, pr: 0.5 }} aria-live="polite">
              {!conv || conv.messages.length === 0 ? (
                <Stack spacing={1.5} alignItems="center" justifyContent="center" sx={{ height: "100%", py: 6, textAlign: "center" }}>
                  <Typography fontWeight={700}>이렇게 물어보세요</Typography>
                  <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1} justifyContent="center">
                    {examples.map((q) => (
                      <Chip key={q} label={q} variant="outlined" onClick={() => send(q)} disabled={!enabled || busy} sx={{ maxWidth: "100%" }} />
                    ))}
                  </Stack>
                  <Typography variant="caption" color="text.secondary">
                    답변은 서버에서 만들어 저장돼요. 보내 놓고 다른 화면으로 가도 완성되면 대화 목록에 남아 있어요.
                    사이트의 방·회원 정보는 시연용 더미 데이터예요.
                  </Typography>
                </Stack>
              ) : (
                <Stack spacing={2}>
                  {conv.messages.map((m) => (
                    <MessageView key={m.id} m={m} onCopy={() => copy(m)} copied={copied === m.id} />
                  ))}
                </Stack>
              )}
              <div ref={bottom} />
            </Box>

            {error && <Alert severity="error" sx={{ mt: 1.5 }} onClose={() => setError(null)}>{error}</Alert>}

            {opts?.admin && (
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }} alignItems="center">
                {attached.map((f) => <FileChip key={f.id} f={f} onDelete={() => setAttached((a) => a.filter((x) => x.id !== f.id))} />)}
                {uploading > 0 && <Chip size="small" icon={<CircularProgress size={12} />} label={`올리는 중 ${uploading}개`} />}
                <Tooltip title={`검색·웹 페이지 읽기·방 검색·사이트 통계·코드 실행과 스킬 ${opts.skills.length}개(엑셀·워드·발표자료·PDF·GitHub 스킬)를 AI가 필요할 때 알아서 써요`}>
                  <Chip size="small" color="primary" variant="outlined" icon={<BuildRoundedIcon />} label="모든 도구·스킬 자동 사용" data-testid="ai-auto-tools" />
                </Tooltip>
              </Stack>
            )}

            <Stack direction="row" spacing={0.5} alignItems="flex-end" flexWrap={{ xs: "wrap", sm: "nowrap" }} useFlexGap sx={{ mt: 1.5 }}>
              {opts?.admin && (
                <Stack direction="row" spacing={0.25} sx={{ width: { xs: "100%", sm: "auto" } }}>
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    hidden
                    onChange={(e) => void pickFiles(e.target.files)}
                    accept="image/*,.pdf,.txt,.md,.csv,.tsv,.json,.xml,.html,.xlsx,.xls,.docx,.pptx,.py,.js,.ts,.java,.sql,.log,.yaml,.yml"
                    data-testid="ai-file-input"
                  />
                  <Tooltip title={`파일 첨부 (최대 ${opts.maxFiles ?? 5}개, 개당 ${opts.maxFileMb}MB)`}>
                    <span>
                      <IconButton onClick={() => fileInput.current?.click()} disabled={!enabled || attached.length >= (opts.maxFiles ?? 5)} aria-label="파일 첨부" sx={{ mb: 0.5 }}>
                        <AttachFileRoundedIcon />
                      </IconButton>
                    </span>
                  </Tooltip>
                </Stack>
              )}
              <TextField
                sx={{ flex: 1, minWidth: 0 }}
                multiline
                maxRows={10}
                placeholder={!enabled ? "지금은 사용할 수 없어요" : pending ? "답변을 만드는 중이에요…" : "무엇이든 물어보세요 (Enter 보내기 · Shift+Enter 줄바꿈)"}
                value={input}
                disabled={!enabled}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
                inputProps={{ maxLength: opts?.admin ? 30000 : 4000, "aria-label": "AI에게 보낼 질문" }}
              />
              <IconButton
                color="primary"
                onClick={() => send(input)}
                disabled={!enabled || busy || pending || uploading > 0 || (!input.trim() && attached.length === 0)}
                aria-label="보내기"
                sx={{ mb: 0.5 }}
              >
                {busy ? <CircularProgress size={22} /> : <SendRoundedIcon />}
              </IconButton>
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.75 }}>
              {opts?.dailyLimit ? `하루 ${opts.dailyLimit}회까지 · ` : "횟수 제한 없음 · "}대화는 내 계정에 저장돼요 · 개인정보(주민번호·비밀번호·계좌번호)는 적지 마세요
            </Typography>
          </Paper>
        </Stack>
      </Container>

    </Box>
  );
}
