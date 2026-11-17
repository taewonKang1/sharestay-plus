// src/components/Profile/ProfileSections.tsx
// 프로필: 내 신청 내역, 받은 룸메이트 신청, 보안 설정(비밀번호 변경), 호스트 지표
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import {
  apiErrorMessage,
  applicationStatusColors,
  applicationStatusLabels,
  changeApplicationStatus,
  changePassword,
  fetchHostStats,
  fetchMyApplications,
  fetchReceivedApplications,
  formatDateTime,
  formatResponseTime,
  type ApplicationStatus,
  type HostStats,
  type RoommateApplication,
} from "../../lib/community";

function SectionCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <Card sx={{ borderRadius: 3, boxShadow: "0 12px 28px rgba(12,31,89,0.12)" }}>
      <Box sx={{ px: 3, py: 2.5, bgcolor: "#f7f9ff" }}>
        <Typography variant="h5" fontWeight={800}>
          {title}
        </Typography>
        {subtitle && (
          <Typography variant="body2" color="text.secondary">
            {subtitle}
          </Typography>
        )}
      </Box>
      <CardContent sx={{ p: 3 }}>{children}</CardContent>
    </Card>
  );
}

const Loading = () => (
  <Stack alignItems="center" py={4}>
    <CircularProgress />
  </Stack>
);

/** 게스트: 내가 보낸 입주 신청 */
export function MyApplicationsSection() {
  const [items, setItems] = useState<RoommateApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await fetchMyApplications());
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err, "신청 내역을 불러오지 못했습니다."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const cancel = async (app: RoommateApplication) => {
    if (!window.confirm(`'${app.roomTitle}' 입주 신청을 취소할까요?`)) return;
    try {
      const updated = await changeApplicationStatus(app.id, "CANCELLED");
      setItems((prev) => prev.map((a) => (a.id === app.id ? updated : a)));
    } catch (err) {
      alert(apiErrorMessage(err, "신청을 취소하지 못했습니다."));
    }
  };

  return (
    <SectionCard title="신청 내역" subtitle="룸메이트 입주 신청 현황을 확인하세요.">
      {loading ? (
        <Loading />
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : items.length === 0 ? (
        <Stack spacing={1.5} alignItems="flex-start">
          <Typography color="text.secondary">아직 보낸 입주 신청이 없습니다.</Typography>
          <Button component={RouterLink} to="/rooms" variant="outlined" sx={{ borderRadius: 999 }}>
            방 둘러보기
          </Button>
        </Stack>
      ) : (
        <Stack spacing={2} divider={<Divider flexItem />}>
          {items.map((app) => (
            <Stack key={app.id} spacing={1}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                <Typography
                  component={RouterLink}
                  to={`/rooms/${app.roomId}`}
                  fontWeight={800}
                  color="inherit"
                  sx={{ textDecoration: "none", "&:hover": { textDecoration: "underline" } }}
                >
                  {app.roomTitle}
                </Typography>
                <Chip size="small" label={applicationStatusLabels[app.status]} color={applicationStatusColors[app.status]} />
              </Stack>
              <Typography variant="caption" color="text.secondary">
                {app.roomAddress} · 호스트 {app.hostNickname ?? "-"} · {formatDateTime(app.createdAt)}
                {app.moveInDate ? ` · 희망 입주 ${app.moveInDate}` : ""}
              </Typography>
              <Typography variant="body2" whiteSpace="pre-line" color="text.secondary">
                {app.message}
              </Typography>
              {app.hostNote && (
                <Alert severity={app.status === "ACCEPTED" ? "success" : "info"} sx={{ py: 0 }}>
                  호스트 메모: {app.hostNote}
                </Alert>
              )}
              {app.status === "PENDING" && (
                <Box>
                  <Button size="small" color="inherit" onClick={() => cancel(app)}>
                    신청 취소
                  </Button>
                </Box>
              )}
              {app.status === "ACCEPTED" && (
                <Typography variant="body2" color="success.main">
                  입주가 수락되었습니다. 입주 후 방 상세 페이지에서 후기를 남길 수 있어요.
                </Typography>
              )}
            </Stack>
          ))}
        </Stack>
      )}
    </SectionCard>
  );
}

/** 호스트: 받은 룸메이트 신청 관리 */
export function ReceivedApplicationsSection() {
  const navigate = useNavigate();
  const [items, setItems] = useState<RoommateApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"PENDING" | "ALL">("PENDING");
  const [decision, setDecision] = useState<{ app: RoommateApplication; status: ApplicationStatus } | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await fetchReceivedApplications());
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err, "받은 신청을 불러오지 못했습니다."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(
    () => (filter === "PENDING" ? items.filter((a) => a.status === "PENDING") : items),
    [items, filter]
  );
  const pendingCount = items.filter((a) => a.status === "PENDING").length;

  const confirmDecision = async () => {
    if (!decision) return;
    setSaving(true);
    try {
      const updated = await changeApplicationStatus(decision.app.id, decision.status, note.trim() || undefined);
      setItems((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setDecision(null);
      setNote("");
    } catch (err) {
      alert(apiErrorMessage(err, "처리하지 못했습니다."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard title="룸메이트 신청" subtitle="내 방에 들어온 입주 신청을 검토하고 수락·거절하세요.">
      <Tabs value={filter} onChange={(_, v) => setFilter(v)} sx={{ mb: 2 }}>
        <Tab value="PENDING" label={`검토 대기 (${pendingCount})`} />
        <Tab value="ALL" label={`전체 (${items.length})`} />
      </Tabs>
      {loading ? (
        <Loading />
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : visible.length === 0 ? (
        <Typography color="text.secondary">
          {filter === "PENDING" ? "검토할 신청이 없습니다." : "아직 받은 신청이 없습니다."}
        </Typography>
      ) : (
        <Stack spacing={2} divider={<Divider flexItem />}>
          {visible.map((app) => (
            <Stack key={app.id} spacing={1}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                <Box>
                  <Typography fontWeight={800}>{app.applicantNickname}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {app.roomTitle} · {formatDateTime(app.createdAt)}
                    {app.moveInDate ? ` · 희망 입주 ${app.moveInDate}` : ""}
                  </Typography>
                </Box>
                <Chip size="small" label={applicationStatusLabels[app.status]} color={applicationStatusColors[app.status]} />
              </Stack>
              <Typography variant="body2" whiteSpace="pre-line">
                {app.message}
              </Typography>
              {app.applicantLifeStyle && (
                <Typography variant="caption" color="text.secondary">
                  생활 패턴: {app.applicantLifeStyle}
                </Typography>
              )}
              {app.hostNote && (
                <Typography variant="caption" color="text.secondary">
                  내 메모: {app.hostNote}
                </Typography>
              )}
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {app.status === "PENDING" && (
                  <>
                    <Button size="small" variant="contained" onClick={() => setDecision({ app, status: "ACCEPTED" })}>
                      수락
                    </Button>
                    <Button size="small" variant="outlined" color="error" onClick={() => setDecision({ app, status: "REJECTED" })}>
                      거절
                    </Button>
                  </>
                )}
                <Button size="small" component={RouterLink} to={`/rooms/${app.roomId}`}>
                  방 보기
                </Button>
                <Button
                  size="small"
                  onClick={() => navigate("/messages")}
                >
                  메시지함
                </Button>
              </Stack>
            </Stack>
          ))}
        </Stack>
      )}

      <Dialog open={Boolean(decision)} onClose={() => !saving && setDecision(null)} fullWidth maxWidth="xs">
        <DialogTitle fontWeight={800}>
          {decision?.status === "ACCEPTED" ? "입주 신청 수락" : "입주 신청 거절"}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {decision?.app.applicantNickname}님에게 전할 메모를 남길 수 있어요. (선택)
          </Typography>
          <TextField
            fullWidth
            multiline
            minRows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            inputProps={{ maxLength: 500 }}
            placeholder={decision?.status === "ACCEPTED" ? "예: 입주 일정 조율을 위해 메시지 주세요." : "예: 이번에는 다른 분과 함께하게 되었어요."}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDecision(null)} disabled={saving}>
            닫기
          </Button>
          <Button
            variant="contained"
            color={decision?.status === "ACCEPTED" ? "primary" : "error"}
            onClick={confirmDecision}
            disabled={saving}
          >
            {decision?.status === "ACCEPTED" ? "수락하기" : "거절하기"}
          </Button>
        </DialogActions>
      </Dialog>
    </SectionCard>
  );
}

/** 보안 설정: 비밀번호 변경 */
export function SecuritySection() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(false);
    if (next !== confirm) {
      setError("새 비밀번호가 서로 일치하지 않습니다.");
      return;
    }
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/[0-9]/.test(next)) {
      setError("새 비밀번호는 영문과 숫자를 포함해 8자 이상으로 입력해 주세요.");
      return;
    }
    setSaving(true);
    try {
      await changePassword(current, next);
      setDone(true);
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      setError(apiErrorMessage(err, "비밀번호를 변경하지 못했습니다."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard title="보안 설정" subtitle="비밀번호를 주기적으로 변경해 계정을 안전하게 지키세요.">
      <Box component="form" onSubmit={submit} sx={{ maxWidth: 420 }}>
        <Stack spacing={2}>
          <TextField
            label="현재 비밀번호"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
          <TextField
            label="새 비밀번호"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            helperText="영문과 숫자를 포함해 8~64자"
            required
          />
          <TextField
            label="새 비밀번호 확인"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
          {error && <Alert severity="error">{error}</Alert>}
          {done && <Alert severity="success">비밀번호가 변경되었습니다. 다음 로그인부터 새 비밀번호를 사용하세요.</Alert>}
          <Box>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? <CircularProgress size={20} color="inherit" /> : "비밀번호 변경"}
            </Button>
          </Box>
          <Typography variant="caption" color="text.secondary">
            Google 계정으로 가입한 경우 비밀번호는 Google 계정에서 관리됩니다.
          </Typography>
        </Stack>
      </Box>
    </SectionCard>
  );
}

/** 호스트 지표 (평점·응답률·응답시간) */
export function HostStatsGrid({ hostUserId }: { hostUserId: number }) {
  const [stats, setStats] = useState<HostStats | null>(null);
  useEffect(() => {
    fetchHostStats(hostUserId).then(setStats).catch(() => setStats(null));
  }, [hostUserId]);

  const items = [
    {
      label: "평점",
      value: stats && stats.reviewCount > 0 ? stats.ratingAverage.toFixed(1) : "—",
      helper: stats ? `후기 ${stats.reviewCount}개` : "불러오는 중",
    },
    {
      label: "응답률",
      value: stats?.responseRate != null ? `${stats.responseRate}%` : "—",
      helper: stats ? `받은 문의 ${stats.conversationCount}건` : "",
    },
    {
      label: "응답시간",
      value: formatResponseTime(stats?.averageResponseMinutes),
      helper: stats ? `검토 대기 신청 ${stats.pendingApplications}건` : "",
    },
  ];

  return (
    <Box
      sx={{
        bgcolor: "#f5f8ff",
        borderRadius: 2,
        p: 2,
        display: "grid",
        gridTemplateColumns: { xs: "1fr", sm: "repeat(3, 1fr)" },
        gap: 2,
      }}
    >
      {items.map((stat) => (
        <Stack key={stat.label} spacing={0.5}>
          <Typography variant="overline" color="text.secondary">
            {stat.label}
          </Typography>
          <Typography variant="h5" fontWeight={800} color="primary">
            {stat.value}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {stat.helper}
          </Typography>
        </Stack>
      ))}
    </Box>
  );
}

