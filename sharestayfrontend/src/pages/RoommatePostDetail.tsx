// src/pages/RoommatePostDetail.tsx
import {
  Alert, Box, Button, Chip, CircularProgress, Container, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Paper,
  Stack, TextField, Typography,
} from "@mui/material";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ChatBubbleOutlineRoundedIcon from "@mui/icons-material/ChatBubbleOutlineRounded";
import { useEffect, useState } from "react";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import UserAvatar from "../components/UserAvatar";
import { useAuth } from "../auth/useAuth";
import { compatibilityColor, computeCompatibility } from "../lib/compatibility";
import { apiErrorMessage, formatDateTime } from "../lib/community";
import {
  budgetLabel, contactRoommatePost, fetchRoommatePost, GENDER_LABEL, KIND_HINT, KIND_LABEL, setRoommatePostStatus,
  type RoommatePost,
} from "../lib/roommates";
import DummyBadge from "../components/DummyBadge";
import AiCompatCard from "../components/Roommates/AiCompatCard";
import AdminModerationMenu from "../components/Moderation/AdminModerationMenu";
import HiddenBanner from "../components/Moderation/HiddenBanner";
import BlockUserButton from "../components/Moderation/BlockUserButton";
import { isAdminUser } from "../lib/moderation";

export default function RoommatePostDetail() {
  const { code = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [post, setPost] = useState<RoommatePost | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchRoommatePost(code)
      .then((p) => {
        setPost(p);
        document.title = `${p.title} | 룸메이트 찾기 · ShareStay+`;
      })
      .catch((err) => setError(apiErrorMessage(err, "글을 찾을 수 없어요.")));
  }, [code]);

  const compat = post && user && !post.mine
    ? computeCompatibility(user.lifeStyle, post.lifestyle.length ? post.lifestyle : post.authorLifestyle)
    : null;

  const contact = async () => {
    if (!post) return;
    setBusy(true);
    try {
      const conv = await contactRoommatePost(post.code, text.trim());
      navigate(`/messages/${conv.id}`);
    } catch (err) {
      setError(apiErrorMessage(err, "연락하지 못했어요."));
      setBusy(false);
    }
  };

  const changeStatus = async (status: "OPEN" | "CLOSED" | "DELETED") => {
    if (!post) return;
    if (status === "DELETED" && !window.confirm("이 글을 삭제할까요? 주고받은 대화는 남아 있어요.")) return;
    try {
      const p = await setRoommatePostStatus(post.code, status);
      if (status === "DELETED") navigate("/roommates?kind=MINE", { replace: true });
      else setPost(p);
    } catch (err) {
      setError(apiErrorMessage(err, "바꾸지 못했어요."));
    }
  };

  const row = (label: string, value?: string | null) =>
    value ? (
      <Stack direction="row" spacing={2}>
        <Typography variant="body2" color="text.secondary" sx={{ width: 96, flexShrink: 0 }}>{label}</Typography>
        <Typography variant="body2" fontWeight={600}>{value}</Typography>
      </Stack>
    ) : null;

  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <SiteHeader activePath="/roommates" />
      <Container maxWidth="md" sx={{ py: { xs: 3, md: 5 }, flex: 1 }}>
        <Button component={RouterLink} to="/roommates" startIcon={<ArrowBackRoundedIcon />} sx={{ mb: 2 }}>룸메이트 찾기</Button>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {!post ? (
          !error && <Stack alignItems="center" py={8}><CircularProgress /></Stack>
        ) : (
          <Paper sx={{ p: { xs: 2.5, md: 4 }, borderRadius: 4 }}>
            <Stack spacing={2.5}>
              <HiddenBanner hidden={post.hidden} reason={post.hiddenReason} />
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
                <Chip label={KIND_LABEL[post.kind]} color={post.kind === "TOGETHER" ? "primary" : "secondary"} />
                {post.status !== "OPEN" && <Chip label="모집 마감" />}
                {compat && (
                  <Chip label={`나와의 생활 궁합 ${compat.score}%`} sx={{ bgcolor: compatibilityColor(compat.level), color: "#fff", fontWeight: 800 }} />
                )}
                {isAdminUser(user) && (
                  <Box sx={{ ml: "auto" }}>
                    <AdminModerationMenu
                      type="roommate-post"
                      id={post.code}
                      hidden={post.hidden}
                      editTo={`/roommates/${post.code}/edit`}
                      onHiddenChange={(hidden, hiddenReason) => setPost((prev) => (prev ? { ...prev, hidden, hiddenReason } : prev))}
                      onDeleted={() => navigate("/roommates", { replace: true })}
                    />
                  </Box>
                )}
              </Stack>
              <Box>
                <Typography variant="h5" fontWeight={800}>{post.title}<DummyBadge /></Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{KIND_HINT[post.kind]}</Typography>
              </Box>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <UserAvatar name={post.authorNickname} src={post.authorProfileImageUrl} size={44} />
                <Box>
                  <Typography fontWeight={700}>{post.authorNickname ?? "회원"}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {[post.myAge, post.myGender && post.myGender !== "ANY" ? GENDER_LABEL[post.myGender] : null, `수정 ${formatDateTime(post.updatedAt)}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </Typography>
                </Box>
                <Box sx={{ flex: 1 }} />
                {!post.mine && <BlockUserButton userId={post.authorId} nickname={post.authorNickname} />}
              </Stack>
              <Divider />
              <Stack spacing={1}>
                {row("월 예산", budgetLabel(post.budgetMin, post.budgetMax))}
                {row("희망 지역", post.regions.join(", ") || "지역 무관")}
                {row("입주 시기", post.moveIn)}
                {row("거주 기간", post.stayMonths ? `${post.stayMonths}개월 정도` : null)}
                {row("원하는 룸메이트", post.preferredGender ? GENDER_LABEL[post.preferredGender] : null)}
              </Stack>
              {post.lifestyle.length > 0 && (
                <Box>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>생활 패턴</Typography>
                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    {post.lifestyle.map((t) => (
                      <Chip key={t} size="small" label={t} color={compat?.matched.includes(t) ? "success" : "default"} variant={compat?.matched.includes(t) ? "filled" : "outlined"} />
                    ))}
                  </Stack>
                  {compat && compat.conflicts.length > 0 && (
                    <Typography variant="caption" color="warning.dark" sx={{ display: "block", mt: 0.75 }}>
                      다른 점: {compat.conflicts.map((c) => `나는 ${c.mine}, 상대는 ${c.room}`).join(" / ")}
                    </Typography>
                  )}
                </Box>
              )}
              {user && !post.mine && <AiCompatCard code={post.code} />}
              <Divider />
              <Typography sx={{ whiteSpace: "pre-wrap", lineHeight: 1.8 }}>{post.intro}</Typography>
              <Alert severity="info" icon={false} sx={{ borderRadius: 2 }}>
                처음 만날 때는 공개된 장소에서 만나고, 계약 전 보증금·월세를 먼저 보내 달라는 요구는 거절하세요.
                대화는 사이트 메시지로 하면 사기 의심 문구를 알려 드려요.
              </Alert>
              {post.mine ? (
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  <Button variant="contained" component={RouterLink} to={`/roommates/${post.code}/edit`}>수정하기</Button>
                  {post.status === "OPEN" ? (
                    <Button variant="outlined" onClick={() => changeStatus("CLOSED")}>모집 마감</Button>
                  ) : (
                    <Button variant="outlined" onClick={() => changeStatus("OPEN")}>다시 모집</Button>
                  )}
                  <Button color="error" onClick={() => changeStatus("DELETED")}>삭제</Button>
                </Stack>
              ) : post.status === "OPEN" ? (
                <Button
                  size="large"
                  variant="contained"
                  startIcon={<ChatBubbleOutlineRoundedIcon />}
                  onClick={() => (user ? setOpen(true) : navigate("/login"))}
                >
                  {user ? "메시지로 연락하기" : "로그인하고 연락하기"}
                </Button>
              ) : (
                <Typography color="text.secondary">모집이 끝난 글이에요.</Typography>
              )}
            </Stack>
          </Paper>
        )}
      </Container>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle fontWeight={800}>{post?.authorNickname ?? "작성자"}님에게 연락</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            간단한 자기소개와 생활 패턴, 원하는 지역·예산을 적어 보내면 답을 받기 쉬워요.
          </Typography>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="안녕하세요! 글 보고 연락드려요. 저는…"
            inputProps={{ maxLength: 1000 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={busy}>취소</Button>
          <Button variant="contained" onClick={contact} disabled={busy || text.trim().length < 2}>보내고 대화방으로</Button>
        </DialogActions>
      </Dialog>
      <SiteFooter />
    </Box>
  );
}
