// src/pages/Messages.tsx
// 방 문의 1:1 메시지함 (게스트 ↔ 호스트)
import NotificationSettings from "../components/NotificationSettings";
import { startVisiblePolling } from "../lib/visiblePolling";
import {
  Alert,
  Badge,
  Box,
  Button,
  CircularProgress,
  Container,
  Divider,
  IconButton,
  List,
  ListItemButton,
  ListItemAvatar,
  ListItemText,
  Paper,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import SendIcon from "@mui/icons-material/Send";
import HomeWorkOutlinedIcon from "@mui/icons-material/HomeWorkOutlined";
import ChatBubbleOutlineIcon from "@mui/icons-material/ChatBubbleOutline";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { Menu, MenuItem } from "@mui/material";
import { useBlockUser } from "../components/Moderation/useBlockUser";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";
import UserAvatar from "../components/UserAvatar";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import ScamWarning from "../components/ScamWarning";
import { detectScamSignals } from "../lib/scamGuard";
import {
  apiErrorMessage,
  cancelMessage,
  MESSAGE_CANCEL_WINDOW_MS,
  fetchConversation,
  fetchConversations,
  fetchMessages,
  formatDateTime,
  formatRelative,
  sendMessage,
  type ChatMessage,
  type Conversation,
} from "../lib/community";
import { roomPath } from "../types/room";

const LIST_POLL_MS = 15000;
const THREAD_POLL_MS = 5000;

export default function Messages() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const activeId = conversationId ? Number(conversationId) : null;
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastCountRef = useRef(0);

  // 관리자가 관리자 페이지에서 남의 대화방으로 들어오면 목록에 없으므로 따로 불러온다
  const [extra, setExtra] = useState<Conversation | null>(null);
  const listed = useMemo(() => conversations.find((c) => c.id === activeId) ?? null, [conversations, activeId]);
  useEffect(() => {
    if (!activeId || listed || listLoading) return;
    let cancelled = false;
    fetchConversation(activeId)
      .then((c) => !cancelled && setExtra(c))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeId, listed, listLoading]);
  const active = listed ?? (extra && extra.id === activeId ? extra : null);
  const watching = Boolean(active && active.participant === false);

  // 상대가 보낸 메시지에서만 사기 위험 표현을 찾는다
  const flagged = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const m of messages) {
      if (m.mine || m.fromStaff || m.canceled) continue;
      const s = detectScamSignals(m.content);
      if (m.aiRisk) s.push(`AI 판단 ${m.aiRisk}`);
      if (s.length) map.set(m.id, s);
    }
    return map;
  }, [messages]);
  const threadSignals = useMemo(() => Array.from(new Set(Array.from(flagged.values()).flat())), [flagged]);
  const [dismissedWarning, setDismissedWarning] = useState<number | null>(null);
  const draftSignals = useMemo(() => detectScamSignals(draft), [draft]);

  const loadList = useCallback(async (silent = false) => {
    if (!silent) setListLoading(true);
    try {
      setConversations(await fetchConversations());
      setListError(null);
    } catch (err) {
      if (!silent) setListError(apiErrorMessage(err, "대화 목록을 불러오지 못했습니다."));
    } finally {
      if (!silent) setListLoading(false);
    }
  }, []);

  const loadThread = useCallback(
    async (silent = false) => {
      if (!activeId) return;
      if (!silent) setThreadLoading(true);
      try {
        const data = await fetchMessages(activeId);
        setMessages(data);
        setThreadError(null);
        // 읽음 처리 후 목록의 안 읽음 수도 맞춘다
        setConversations((prev) =>
          prev.map((c) => (c.id === activeId ? { ...c, unreadCount: 0 } : c))
        );
      } catch (err) {
        if (!silent) setThreadError(apiErrorMessage(err, "메시지를 불러오지 못했습니다."));
      } finally {
        if (!silent) setThreadLoading(false);
      }
    },
    [activeId]
  );

  useEffect(() => {
    loadList();
    return startVisiblePolling(() => loadList(true), LIST_POLL_MS);
  }, [loadList]);

  useEffect(() => {
    setMessages([]);
    lastCountRef.current = 0;
    if (!activeId) return;
    loadThread();
    return startVisiblePolling(() => loadThread(true), THREAD_POLL_MS);
  }, [activeId, loadThread]);

  // 새 메시지가 오면 맨 아래로 스크롤
  useEffect(() => {
    if (messages.length !== lastCountRef.current) {
      lastCountRef.current = messages.length;
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages]);

  const handleSend = async () => {
    const content = draft.trim();
    if (!activeId || !content || sending) return;
    setSending(true);
    try {
      const msg = await sendMessage(activeId, content);
      setMessages((prev) => [...prev, msg]);
      setDraft("");
      setConversations((prev) =>
        [...prev]
          .map((c) =>
            c.id === activeId
              ? { ...c, lastMessagePreview: content, lastMessageAt: msg.createdAt }
              : c
          )
          .sort(
            (a, b) =>
              new Date(b.lastMessageAt ?? b.createdAt).getTime() -
              new Date(a.lastMessageAt ?? a.createdAt).getTime()
          )
      );
    } catch (err) {
      alert(apiErrorMessage(err, "메시지를 보내지 못했습니다."));
    } finally {
      setSending(false);
    }
  };

  const [canceling, setCanceling] = useState<number | null>(null);
  const canCancel = (m: ChatMessage) =>
    m.mine && !m.canceled && Date.now() - new Date(m.createdAt).getTime() < MESSAGE_CANCEL_WINDOW_MS;
  const handleCancel = async (m: ChatMessage) => {
    if (!activeId || canceling) return;
    if (!window.confirm("이 메시지를 전송 취소할까요?\n상대방 화면에서도 '전송 취소된 메시지입니다'로 바뀝니다.")) return;
    setCanceling(m.id);
    try {
      const updated = await cancelMessage(activeId, m.id);
      setMessages((prev) => prev.map((x) => (x.id === m.id ? updated : x)));
      loadList(true);
    } catch (err) {
      alert(apiErrorMessage(err, "전송 취소하지 못했습니다."));
    } finally {
      setCanceling(null);
    }
  };

  const showList = !isMobile || !activeId;
  const showThread = !isMobile || Boolean(activeId);

  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh" }}>
      <SiteHeader activePath="/messages" />
      <Container maxWidth="lg" sx={{ py: { xs: 3, md: 6 } }}>
        <Typography variant="h4" fontWeight={800} sx={{ mb: 1 }}>
          메시지
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          방 문의와 룸메이트 대화를 한곳에서 확인하세요.
        </Typography>
        <Box sx={{ mb: 2 }}>
          <NotificationSettings compact />
        </Box>

        <Paper
          sx={{
            borderRadius: 4,
            overflow: "hidden",
            display: "flex",
            height: { xs: "calc(100vh - 220px)", md: 640 },
            minHeight: 480,
            boxShadow: "0 24px 48px rgba(15, 40, 105, 0.08)",
          }}
        >
          {showList && (
            <Box
              sx={{
                width: { xs: "100%", md: 340 },
                borderRight: { md: "1px solid" },
                borderColor: { md: "divider" },
                overflowY: "auto",
                flexShrink: 0,
              }}
            >
              {listLoading ? (
                <Stack alignItems="center" py={6}>
                  <CircularProgress size={28} />
                </Stack>
              ) : listError ? (
                <Alert severity="error" sx={{ m: 2 }}>
                  {listError}
                </Alert>
              ) : conversations.length === 0 ? (
                <Stack alignItems="center" spacing={1.5} py={8} px={3} textAlign="center">
                  <ChatBubbleOutlineIcon color="disabled" sx={{ fontSize: 48 }} />
                  <Typography fontWeight={700}>아직 대화가 없습니다</Typography>
                  <Typography variant="body2" color="text.secondary">
                    방 상세 페이지에서 &lsquo;문의하기&rsquo;를 누르면 호스트와 대화를 시작할 수 있어요.
                  </Typography>
                  <Button component={RouterLink} to="/rooms" variant="outlined" sx={{ borderRadius: 999 }}>
                    방 둘러보기
                  </Button>
                </Stack>
              ) : (
                <List disablePadding>
                  {conversations.map((c) => (
                    <ListItemButton
                      key={c.id}
                      selected={c.id === activeId}
                      onClick={() => navigate(`/messages/${c.id}`)}
                      sx={{ py: 1.5, alignItems: "flex-start" }}
                    >
                      <ListItemAvatar>
                        <Badge color="error" badgeContent={c.unreadCount} max={99}>
                          <UserAvatar
                            name={c.counterpartNickname}
                            src={c.counterpartProfileImageUrl}
                            color={c.iAmHost ? "secondary.main" : "primary.main"}
                          />
                        </Badge>
                      </ListItemAvatar>
                      <ListItemText
                        primary={
                          <Stack direction="row" justifyContent="space-between" spacing={1}>
                            <Typography fontWeight={c.unreadCount ? 800 : 600} noWrap>
                              {c.counterpartNickname}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" flexShrink={0}>
                              {formatRelative(c.lastMessageAt ?? c.createdAt)}
                            </Typography>
                          </Stack>
                        }
                        secondary={
                          <>
                            <Typography component="span" variant="caption" color="primary" display="block" noWrap>
                              {c.support ? (c.iAmHost ? `${c.guestNickname}님 · ` : "") : c.postCode ? "" : c.iAmHost ? "내 방 문의 · " : ""}
                              {c.roomTitle}
                            </Typography>
                            <Typography component="span" variant="body2" color="text.secondary" display="block" noWrap>
                              {c.lastMessagePreview ?? "대화를 시작해 보세요."}
                            </Typography>
                          </>
                        }
                      />
                    </ListItemButton>
                  ))}
                </List>
              )}
            </Box>
          )}

          {showThread && (
            <Box sx={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
              {!activeId ? (
                <Stack flex={1} alignItems="center" justifyContent="center" spacing={1} color="text.secondary">
                  <ChatBubbleOutlineIcon sx={{ fontSize: 56 }} color="disabled" />
                  <Typography>왼쪽에서 대화를 선택하세요.</Typography>
                </Stack>
              ) : (
                <>
                  <Stack
                    direction="row"
                    alignItems="center"
                    spacing={1.5}
                    sx={{ px: 2, py: 1.5, borderBottom: "1px solid", borderColor: "divider" }}
                  >
                    {isMobile && (
                      <IconButton onClick={() => navigate("/messages")} aria-label="목록으로">
                        <ArrowBackIcon />
                      </IconButton>
                    )}
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography fontWeight={800} noWrap>
                        {active?.counterpartNickname ?? "대화"}
                      </Typography>
                      {active && (
                        <Typography variant="caption" color="text.secondary" noWrap display="block">
                          {active.support
                            ? active.iAmHost
                              ? `운영진 1:1 대화 · ${active.guestNickname}님에게`
                              : "운영진 1:1 대화"
                            : watching
                            ? `관리자 보기 · ${active.roomTitle}`
                            : active.postCode
                            ? active.roomTitle
                            : `${active.iAmHost ? "내 방에 온 문의" : "호스트와의 대화"} · ${active.roomTitle}`}
                        </Typography>
                      )}
                    </Box>
                    {active && !active.roomId && active.postCode && (
                      <Button size="small" component={RouterLink} to={`/roommates/${active.postCode}`}>
                        글 보기
                      </Button>
                    )}
                    {active && active.roomId && (
                      <Button
                        size="small"
                        startIcon={<HomeWorkOutlinedIcon />}
                        component={RouterLink}
                        to={roomPath({ code: active.roomCode, roomId: active.roomId })}
                      >
                        방 보기
                      </Button>
                    )}
                    {active && active.participant !== false && !active.support && (
                      <ConversationMenu
                        key={active.id}
                        userId={active.iAmHost ? active.guestId : active.hostUserId}
                        nickname={active.counterpartNickname}
                      />
                    )}
                  </Stack>

                  {!active?.support && messages.some((m) => m.fromStaff) && (
                    <Alert severity="success" icon={false} sx={{ borderRadius: 0, borderBottom: "1px solid #86efac", bgcolor: "#ecfdf3", py: 0.25 }}>
                      <Typography variant="body2" fontWeight={800} color="success.dark">
                        ✓ ShareStay+ 운영진이 이 대화에 참여했습니다
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        운영진이 보낸 메시지는 초록색으로 표시되고, 운영진 회원번호가 함께 나옵니다.
                      </Typography>
                    </Alert>
                  )}

                  <Box sx={{ flex: 1, overflowY: "auto", px: { xs: 1.5, md: 3 }, py: 2, bgcolor: "#f8faff" }}>
                    {threadLoading ? (
                      <Stack alignItems="center" py={6}>
                        <CircularProgress size={28} />
                      </Stack>
                    ) : threadError ? (
                      <Alert severity="error">{threadError}</Alert>
                    ) : messages.length === 0 ? (
                      <Typography color="text.secondary" textAlign="center" py={6}>
                        첫 메시지를 보내 보세요.
                      </Typography>
                    ) : (
                      <Stack spacing={1.25}>
                        {activeId && threadSignals.length > 0 && dismissedWarning !== activeId && (
                          <ScamWarning
                            signals={threadSignals}
                            conversationId={activeId}
                            roomId={active?.roomId ?? undefined}
                            roomTitle={active?.roomTitle}
                            counterpart={active?.counterpartNickname}
                            onDismiss={() => setDismissedWarning(activeId)}
                          />
                        )}
                        {messages.map((m) => (
                          <Stack key={m.id} alignItems={m.mine ? "flex-end" : "flex-start"}>
                            {(m.fromStaff || (!m.mine && watching)) && (
                              <Typography variant="caption" sx={{ px: 0.5, mb: 0.25, fontWeight: 700, color: m.fromStaff ? "success.dark" : "text.secondary" }}>
                                {m.fromStaff
                                  ? `✓ ShareStay+ 운영진${m.staffCode ? ` · 회원번호 ${m.staffCode}` : ""}`
                                  : m.senderNickname}
                              </Typography>
                            )}
                            <Box
                              sx={{
                                maxWidth: "78%",
                                px: 1.75,
                                py: 1.1,
                                borderRadius: 3,
                                borderTopRightRadius: m.mine ? 6 : undefined,
                                borderTopLeftRadius: m.mine ? undefined : 6,
                                // 운영진 메시지는 보낸 사람과 상관없이 초록색으로 구분
                                bgcolor: m.fromStaff ? "#ecfdf3" : m.mine ? "primary.main" : "#fff",
                                border: m.fromStaff ? "1px solid #86efac" : undefined,
                                color: m.fromStaff ? "#14532d" : m.mine ? "primary.contrastText" : "text.primary",
                                boxShadow: m.mine && !m.fromStaff ? "none" : "0 2px 8px rgba(15,40,105,0.08)",
                                whiteSpace: "pre-wrap",
                                wordBreak: "break-word",
                                ...(m.canceled && {
                                  bgcolor: "#f1f3f7",
                                  border: "1px dashed #c5cbd6",
                                  color: "text.secondary",
                                  boxShadow: "none",
                                  fontStyle: "italic",
                                }),
                              }}
                            >
                              {m.canceled ? (
                                m.content ? (
                                  // 관리자에게만 원문이 온다
                                  <>
                                    <Typography component="span" variant="caption" sx={{ display: "block", fontWeight: 700, fontStyle: "normal" }}>
                                      전송 취소됨 · 원문 (관리자만 보임)
                                    </Typography>
                                    {m.content}
                                  </>
                                ) : (
                                  "전송 취소된 메시지입니다."
                                )
                              ) : (
                                m.content
                              )}
                            </Box>
                            {flagged.has(m.id) && (
                              <Typography variant="caption" sx={{ mt: 0.25, px: 0.5, color: "warning.dark", fontWeight: 700 }}>
                                ⚠ 주의: {flagged.get(m.id)!.join(", ")}
                              </Typography>
                            )}
                            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.25, px: 0.5 }}>
                              {formatDateTime(m.createdAt)}
                              {m.mine && !m.canceled && (m.readAt ? " · 읽음" : "")}
                              {canCancel(m) && (
                                <>
                                  {" · "}
                                  <Box
                                    component="button"
                                    type="button"
                                    onClick={() => handleCancel(m)}
                                    disabled={canceling === m.id}
                                    sx={{
                                      border: 0,
                                      p: 0,
                                      bgcolor: "transparent",
                                      color: "error.main",
                                      font: "inherit",
                                      cursor: "pointer",
                                      textDecoration: "underline",
                                    }}
                                  >
                                    {canceling === m.id ? "취소 중…" : "전송 취소"}
                                  </Box>
                                </>
                              )}
                            </Typography>
                          </Stack>
                        ))}
                        <div ref={bottomRef} />
                      </Stack>
                    )}
                  </Box>

                  <Divider />
                  {draftSignals.length > 0 && (
                    <Typography variant="caption" sx={{ px: 2, pt: 1, color: "warning.dark" }} role="status">
                      송금·외부 연락 관련 내용이 있어요. 계약 전 입금 요구나 외부 메신저 이동은 사기에 자주 쓰여요.
                    </Typography>
                  )}
                  <Stack direction="row" spacing={1} sx={{ p: 1.5 }} alignItems="flex-end">
                    <TextField
                      fullWidth
                      multiline
                      maxRows={4}
                      size="small"
                      placeholder={
                        watching || (active?.support && active.iAmHost)
                          ? "운영진 이름으로 보냅니다 (Enter 전송, Shift+Enter 줄바꿈)"
                          : "메시지를 입력하세요 (Enter 전송, Shift+Enter 줄바꿈)"
                      }
                      value={draft}
                      inputProps={{ maxLength: 1000 }}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          handleSend();
                        }
                      }}
                    />
                    <Button
                      variant="contained"
                      onClick={handleSend}
                      disabled={!draft.trim() || sending}
                      sx={{ borderRadius: 999, minWidth: 0, px: 2.5, py: 1 }}
                      aria-label="보내기"
                    >
                      {sending ? <CircularProgress size={20} color="inherit" /> : <SendIcon fontSize="small" />}
                    </Button>
                  </Stack>
                </>
              )}
            </Box>
          )}
        </Paper>
      </Container>
      <SiteFooter />
    </Box>
  );
}

/** 대화방 머리의 더보기 메뉴: 상대 차단·차단 해제 */
function ConversationMenu({ userId, nickname }: { userId: number; nickname?: string | null }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { available, blocked, openDialog, dialog } = useBlockUser(userId, nickname);
  if (!available) return null;
  return (
    <>
      <IconButton size="small" aria-label="더보기" onClick={(e) => setAnchor(e.currentTarget)}>
        <MoreVertIcon />
      </IconButton>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        <MenuItem
          onClick={() => {
            setAnchor(null);
            openDialog();
          }}
          sx={{ color: blocked ? undefined : "error.main" }}
        >
          {blocked ? "차단 해제" : "차단하기"}
        </MenuItem>
      </Menu>
      {dialog}
    </>
  );
}
