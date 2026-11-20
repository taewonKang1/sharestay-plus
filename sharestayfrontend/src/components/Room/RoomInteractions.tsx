// src/components/Room/RoomInteractions.tsx
// 방 상세: 룸메이트 신청, 호스트 문의, 생활 규칙, 후기, 호스트 통계
import UserAvatar from "../UserAvatar";
import VisitRequestButton from "./VisitRequest";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Rating,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import RuleIcon from "@mui/icons-material/RuleOutlined";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/useAuth";
import {
  apiErrorMessage,
  applicationStatusColors,
  applicationStatusLabels,
  applyForRoom,
  changeApplicationStatus,
  createReview,
  deleteReview,
  fetchHostStats,
  fetchMyApplicationForRoom,
  fetchReviewEligibility,
  fetchRoomReviews,
  formatDateTime,
  formatResponseTime,
  startConversation,
  type HostStats,
  type RoomReviews,
  type RoommateApplication,
} from "../../lib/community";
import AdminModerationMenu from "../Moderation/AdminModerationMenu";
import HiddenBanner from "../Moderation/HiddenBanner";
import { isAdminUser } from "../../lib/moderation";

type ContactProps = {
  roomId: number;
  roomTitle: string;
  hostUserId?: number | null;
};

/** 우측 요약 카드의 "룸메이트에게 연락하기 / 문의하기" 버튼 영역 */
export function RoomContactActions({ roomId, roomTitle, hostUserId }: ContactProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isOwner = Boolean(user && hostUserId && user.id === hostUserId);

  const [application, setApplication] = useState<RoommateApplication | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyMessage, setApplyMessage] = useState("");
  const [moveInDate, setMoveInDate] = useState("");
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const [inquiryOpen, setInquiryOpen] = useState(false);
  const [inquiryMessage, setInquiryMessage] = useState("");
  const [inquiring, setInquiring] = useState(false);
  const [inquiryError, setInquiryError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || isOwner) {
      setApplication(null);
      return;
    }
    fetchMyApplicationForRoom(roomId)
      .then(setApplication)
      .catch(() => setApplication(null));
  }, [user, roomId, isOwner]);

  const requireLogin = () => {
    if (user) return true;
    if (window.confirm("로그인이 필요합니다. 로그인 페이지로 이동할까요?")) {
      navigate("/login", { state: { from: `/rooms/${roomId}` } });
    }
    return false;
  };

  const activeApplication =
    application && (application.status === "PENDING" || application.status === "ACCEPTED")
      ? application
      : null;

  const openApply = () => {
    if (!requireLogin()) return;
    setApplyError(null);
    if (!applyMessage) {
      setApplyMessage(
        user?.lifeStyle
          ? `안녕하세요! ${roomTitle}에 입주를 희망합니다.\n저는 ${user.lifeStyle}`
          : `안녕하세요! ${roomTitle}에 입주를 희망합니다.\n간단한 자기소개: `
      );
    }
    setApplyOpen(true);
  };

  const submitApply = async () => {
    if (!applyMessage.trim()) {
      setApplyError("신청 메시지를 입력해 주세요.");
      return;
    }
    setApplying(true);
    setApplyError(null);
    try {
      const created = await applyForRoom({
        roomId,
        message: applyMessage.trim(),
        moveInDate: moveInDate.trim() || undefined,
      });
      setApplication(created);
      setApplyOpen(false);
      alert("입주 신청을 보냈습니다. 호스트가 확인하면 프로필 > 신청 내역에서 결과를 볼 수 있어요.");
    } catch (err) {
      setApplyError(apiErrorMessage(err, "신청을 보내지 못했습니다."));
    } finally {
      setApplying(false);
    }
  };

  const cancelApply = async () => {
    if (!application || !window.confirm("입주 신청을 취소할까요?")) return;
    try {
      setApplication(await changeApplicationStatus(application.id, "CANCELLED"));
    } catch (err) {
      alert(apiErrorMessage(err, "신청을 취소하지 못했습니다."));
    }
  };

  const openInquiry = () => {
    if (!requireLogin()) return;
    setInquiryError(null);
    setInquiryOpen(true);
  };

  const submitInquiry = async () => {
    setInquiring(true);
    setInquiryError(null);
    try {
      const conv = await startConversation(roomId, inquiryMessage.trim() || undefined);
      setInquiryOpen(false);
      setInquiryMessage("");
      navigate(`/messages/${conv.id}`);
    } catch (err) {
      setInquiryError(apiErrorMessage(err, "문의를 시작하지 못했습니다."));
    } finally {
      setInquiring(false);
    }
  };

  if (isOwner) {
    return (
      <Stack spacing={1.5}>
        <Alert severity="info" sx={{ borderRadius: 3 }}>
          내가 등록한 방입니다. 받은 신청과 문의는 프로필·메시지에서 확인하세요.
        </Alert>
        <Button fullWidth variant="contained" sx={{ borderRadius: 999, py: 1.2 }} onClick={() => navigate("/profile?section=roommate")}>
          받은 룸메이트 신청 보기
        </Button>
        <Button fullWidth variant="outlined" sx={{ borderRadius: 999, py: 1.2 }} onClick={() => navigate("/messages")}>
          받은 문의 보기
        </Button>
        <Button fullWidth variant="text" onClick={() => navigate(`/edit-room/${roomId}`)}>
          방 정보 수정
        </Button>
      </Stack>
    );
  }

  return (
    <>
      <Stack spacing={1}>
        {activeApplication ? (
          <Box sx={{ p: 1.5, borderRadius: 3, bgcolor: "rgba(12,81,255,0.06)" }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
              <Typography fontWeight={700}>내 입주 신청</Typography>
              <Chip
                size="small"
                label={applicationStatusLabels[activeApplication.status]}
                color={applicationStatusColors[activeApplication.status]}
              />
            </Stack>
            <Typography variant="caption" color="text.secondary">
              {formatDateTime(activeApplication.createdAt)} 신청
            </Typography>
            {activeApplication.hostNote && (
              <Typography variant="body2" sx={{ mt: 1 }}>
                호스트 메모: {activeApplication.hostNote}
              </Typography>
            )}
            {activeApplication.status === "PENDING" && (
              <Button size="small" color="inherit" onClick={cancelApply} sx={{ mt: 1 }}>
                신청 취소
              </Button>
            )}
          </Box>
        ) : (
          <Button fullWidth variant="contained" sx={{ borderRadius: 999, py: 1.1 }} onClick={openApply}>
            룸메이트에게 연락하기
          </Button>
        )}
        {/* 문의·방문 요청은 한 줄에 나란히 (카드 높이 줄이기) */}
        <Stack direction="row" spacing={1}>
          <Button fullWidth variant="outlined" sx={{ borderRadius: 999, py: 1, whiteSpace: "nowrap" }} onClick={openInquiry}>
            문의하기
          </Button>
          <VisitRequestButton roomId={roomId} roomTitle={roomTitle} />
        </Stack>
      </Stack>

      <Dialog open={applyOpen} onClose={() => !applying && setApplyOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle fontWeight={800}>룸메이트 입주 신청</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              호스트에게 나를 소개하고 입주 의사를 전달하세요. 호스트가 수락하면 메시지로 입주 일정을 조율할 수 있어요.
            </Typography>
            <TextField
              label="자기소개 및 신청 메시지"
              multiline
              minRows={5}
              value={applyMessage}
              onChange={(e) => setApplyMessage(e.target.value)}
              inputProps={{ maxLength: 1000 }}
              helperText={`${applyMessage.length}/1000`}
              required
            />
            <TextField
              label="희망 입주 시기 (선택)"
              placeholder="예: 12월 초, 즉시 입주 가능"
              value={moveInDate}
              onChange={(e) => setMoveInDate(e.target.value)}
              inputProps={{ maxLength: 100 }}
            />
            {applyError && <Alert severity="error">{applyError}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setApplyOpen(false)} disabled={applying}>
            닫기
          </Button>
          <Button variant="contained" onClick={submitApply} disabled={applying}>
            {applying ? <CircularProgress size={20} color="inherit" /> : "신청 보내기"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={inquiryOpen} onClose={() => !inquiring && setInquiryOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle fontWeight={800}>호스트에게 문의하기</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              관리비, 입주 가능 날짜, 방 상태 등 궁금한 점을 물어보세요. 답장은 메시지함에서 확인할 수 있어요.
            </Typography>
            <TextField
              label="문의 내용"
              placeholder="예: 관리비에 인터넷 요금이 포함되어 있나요?"
              multiline
              minRows={4}
              value={inquiryMessage}
              onChange={(e) => setInquiryMessage(e.target.value)}
              inputProps={{ maxLength: 1000 }}
              helperText="비워 두면 대화방만 열립니다."
            />
            {inquiryError && <Alert severity="error">{inquiryError}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setInquiryOpen(false)} disabled={inquiring}>
            닫기
          </Button>
          <Button variant="contained" onClick={submitInquiry} disabled={inquiring}>
            {inquiring ? <CircularProgress size={20} color="inherit" /> : "보내고 대화방 열기"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

/** 생활 규칙 (줄바꿈/쉼표로 항목 구분) */
export function HouseRulesList({ rules }: { rules?: string | null }) {
  const items = (rules ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-•*\d.)\s]+/, "").trim())
    .filter(Boolean);

  if (items.length === 0) {
    return <Typography color="text.secondary">호스트가 아직 생활 규칙을 등록하지 않았습니다. 궁금한 점은 문의하기로 물어보세요.</Typography>;
  }
  return (
    <Stack spacing={1.25}>
      {items.map((item, idx) => (
        <Stack key={`${idx}-${item}`} direction="row" spacing={1.25} alignItems="flex-start">
          <RuleIcon color="primary" fontSize="small" sx={{ mt: "2px" }} />
          <Typography>{item}</Typography>
        </Stack>
      ))}
    </Stack>
  );
}

/** 호스트 평점/응답률/응답시간 */
export function HostStatsRow({ hostUserId }: { hostUserId?: number | null }) {
  const [stats, setStats] = useState<HostStats | null>(null);

  useEffect(() => {
    if (!hostUserId) return;
    fetchHostStats(hostUserId).then(setStats).catch(() => setStats(null));
  }, [hostUserId]);

  if (!hostUserId) return null;
  const items = [
    {
      label: "평점",
      value: stats && stats.reviewCount > 0 ? `★ ${stats.ratingAverage.toFixed(1)}` : "—",
      helper: stats ? `후기 ${stats.reviewCount}개` : "",
    },
    {
      label: "응답률",
      value: stats?.responseRate != null ? `${stats.responseRate}%` : "—",
      helper: stats ? `문의 ${stats.conversationCount}건` : "",
    },
    {
      label: "응답 시간",
      value: formatResponseTime(stats?.averageResponseMinutes),
      helper: "첫 답장 평균",
    },
  ];
  return (
    <Box
      sx={{
        mt: 2,
        p: 2,
        borderRadius: 3,
        bgcolor: "#f5f8ff",
        display: "grid",
        gridTemplateColumns: "repeat(3, 1fr)",
        gap: 1,
      }}
    >
      {items.map((it) => (
        <Stack key={it.label} spacing={0.25} alignItems="center" textAlign="center">
          <Typography variant="caption" color="text.secondary">
            {it.label}
          </Typography>
          <Typography fontWeight={800} color="primary">
            {it.value}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {it.helper}
          </Typography>
        </Stack>
      ))}
    </Box>
  );
}

/** 후기 목록 + 작성 */
export function RoomReviewsSection({ roomId }: { roomId: number }) {
  const { user } = useAuth();
  const [data, setData] = useState<RoomReviews | null>(null);
  const [loading, setLoading] = useState(true);
  const [canReview, setCanReview] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [rating, setRating] = useState<number | null>(5);
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fetchRoomReviews(roomId));
    } catch {
      setData({ average: 0, count: 0, reviews: [] });
    } finally {
      setLoading(false);
    }
    if (user) {
      try {
        const e = await fetchReviewEligibility(roomId);
        setCanReview(e.canReview);
        setReason(e.reason ?? null);
      } catch {
        setCanReview(false);
      }
    } else {
      setCanReview(false);
      setReason(null);
    }
  }, [roomId, user]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async () => {
    if (!rating) {
      setError("별점을 선택해 주세요.");
      return;
    }
    if (!content.trim()) {
      setError("후기 내용을 입력해 주세요.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createReview({ roomId, rating, content: content.trim() });
      setContent("");
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "후기를 등록하지 못했습니다."));
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (id: number) => {
    if (!window.confirm("후기를 삭제할까요?")) return;
    try {
      await deleteReview(id);
      await load();
    } catch (err) {
      alert(apiErrorMessage(err, "후기를 삭제하지 못했습니다."));
    }
  };

  if (loading && !data) {
    return (
      <Stack alignItems="center" py={3}>
        <CircularProgress size={24} />
      </Stack>
    );
  }

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={1.5} alignItems="center">
        <Typography variant="h4" fontWeight={800} color="primary">
          {data && data.count > 0 ? data.average.toFixed(1) : "—"}
        </Typography>
        <Stack>
          <Rating value={data?.average ?? 0} precision={0.5} readOnly />
          <Typography variant="caption" color="text.secondary">
            후기 {data?.count ?? 0}개
          </Typography>
        </Stack>
      </Stack>

      {canReview ? (
        <Box sx={{ p: 2, borderRadius: 3, border: "1px solid", borderColor: "divider" }}>
          <Stack spacing={1.5}>
            <Stack direction="row" spacing={1} alignItems="center">
              <CheckCircleOutlineIcon color="success" fontSize="small" />
              <Typography fontWeight={700}>입주 후기를 남겨 주세요</Typography>
            </Stack>
            <Rating value={rating} onChange={(_, v) => setRating(v)} />
            <TextField
              multiline
              minRows={3}
              placeholder="방 상태, 호스트와의 생활, 주변 환경은 어땠나요?"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              inputProps={{ maxLength: 1000 }}
            />
            {error && <Alert severity="error">{error}</Alert>}
            <Box>
              <Button variant="contained" onClick={submit} disabled={submitting}>
                {submitting ? <CircularProgress size={20} color="inherit" /> : "후기 등록"}
              </Button>
            </Box>
          </Stack>
        </Box>
      ) : (
        <Typography variant="body2" color="text.secondary">
          {user
            ? reason ?? "입주 신청이 수락된 사용자만 후기를 남길 수 있습니다."
            : "후기는 입주 신청이 수락된 회원만 작성할 수 있습니다."}
        </Typography>
      )}

      {data && data.reviews.length > 0 && <Divider />}
      <Stack spacing={2}>
        {data?.reviews.map((r) => (
          <Box key={r.id}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={1} alignItems="center">
                <UserAvatar name={r.authorNickname} src={r.authorProfileImageUrl} size={28} />
                <Typography fontWeight={700}>{r.authorNickname}</Typography>
                <Rating value={r.rating} size="small" readOnly />
              </Stack>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="caption" color="text.secondary">
                  {formatDateTime(r.createdAt)}
                </Typography>
                {isAdminUser(user) ? (
                  <AdminModerationMenu
                    type="review"
                    id={r.id}
                    hidden={r.hidden}
                    onHiddenChange={() => load()}
                    onDeleted={() => load()}
                  />
                ) : (
                  r.mine && (
                    <Button size="small" color="inherit" onClick={() => remove(r.id)}>
                      삭제
                    </Button>
                  )
                )}
              </Stack>
            </Stack>
            {r.hidden && (
              <Box sx={{ mt: 1 }}>
                <HiddenBanner hidden reason={r.hiddenReason} />
              </Box>
            )}
            <Typography whiteSpace="pre-line" sx={{ mt: 0.5 }}>
              {r.content}
            </Typography>
          </Box>
        ))}
      </Stack>
    </Stack>
  );
}
