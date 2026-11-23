// src/pages/AdminBans.tsx
// 관리자: 회원 이용 정지 관리 (왼쪽 회원 찾기·정지 목록 / 오른쪽 선택한 회원 처리)
import {
  Alert,
  Autocomplete,
  Avatar,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Divider,
  List,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Paper,
  Snackbar,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import Grid from "@mui/material/Unstable_Grid2";
import BlockIcon from "@mui/icons-material/Block";
import HistoryIcon from "@mui/icons-material/History";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import UserAvatar from "../components/UserAvatar";
import { apiErrorMessage } from "../lib/community";
import { banState, banStateChip, formatDateTime, remainingText, type BanRecord, normalizeBan } from "../lib/adminBans";

interface BanHistoryRecord {
  historyId: number;
  banId: number;
  userId: number;
  action: string;
  reason: string;
  endDate?: string | null;
  memo?: string | null;
  createdAt: string;
}

interface User {
  id: number;
  username: string;
  nickname?: string;
  role?: string;
  profileImageUrl?: string | null;
}

type Duration = "1d" | "7d" | "30d" | "permanent" | "custom";

const DURATION_LABELS: Record<Exclude<Duration, "custom">, string> = {
  "1d": "1일",
  "7d": "7일",
  "30d": "30일",
  permanent: "영구",
};

const ACTION_LABELS: Record<string, { label: string; color: "error" | "success" | "warning" | "default" }> = {
  CREATE: { label: "정지", color: "error" },
  BAN: { label: "정지", color: "error" },
  REBAN: { label: "재정지", color: "error" },
  UNBAN: { label: "해제", color: "success" },
  UPDATE: { label: "수정", color: "warning" },
  AUTO_EXPIRE: { label: "자동 해제", color: "success" },
  AUTO_OWNER_RELEASE: { label: "최고관리자 자동 해제", color: "success" },
};

const toLocalInput = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

const OWNER = "admin@test.com";

export default function AdminBans() {
  const [users, setUsers] = useState<User[]>([]);
  const [allBans, setAllBans] = useState<BanRecord[]>([]);
  const [autoReleased, setAutoReleased] = useState<BanHistoryRecord[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [currentBan, setCurrentBan] = useState<BanRecord | null>(null);
  const [historyLog, setHistoryLog] = useState<BanHistoryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState<Duration>("7d");
  const [customEnd, setCustomEnd] = useState("");
  const [memo, setMemo] = useState("");
  const [unbanReason, setUnbanReason] = useState("");

  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const selectedUser = selectedUserId ? userById.get(selectedUserId) ?? null : null;
  const isOwner = selectedUser?.username.toLowerCase() === OWNER;

  const activeBans = useMemo(
    () =>
      allBans
        .filter((b) => banState(b) === "active" || banState(b) === "permanent")
        .sort((a, b) => new Date(b.bannedAt).getTime() - new Date(a.bannedAt).getTime()),
    [allBans]
  );
  const counts = useMemo(() => {
    const c = { active: 0, permanent: 0 };
    for (const b of allBans) {
      const s = banState(b);
      if (s === "active") c.active++;
      if (s === "permanent") c.permanent++;
    }
    return c;
  }, [allBans]);

  const fetchUsers = async () => {
    const { data } = await api.get<User[]>("/users");
    setUsers(data);
  };
  const fetchAllBans = async () => {
    // 목록 조회 때 서버가 기간 지난 정지를 먼저 자동 해제하므로, 해제 목록은 그다음에 불러온다
    const { data } = await api.get<BanRecord[]>("/bans");
    setAllBans(data.map(normalizeBan));
    const auto = await api.get<BanHistoryRecord[]>("/bans/auto-released", { params: { days: 30 } }).catch(() => ({ data: [] }));
    setAutoReleased(auto.data);
  };

  const loadUser = async (userId: number) => {
    setLoading(true);
    setError(null);
    try {
      const [bansRes, historyRes] = await Promise.all([
        api.get<BanRecord[]>(`/bans/users/${userId}`),
        api.get<BanHistoryRecord[]>(`/bans/users/${userId}/history`).catch(() => ({ data: [] as BanHistoryRecord[] })),
      ]);
      const latest = bansRes.data.map(normalizeBan).sort((a, b) => b.banId - a.banId)[0] ?? null;
      setCurrentBan(latest);
      setHistoryLog([...historyRes.data].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
      const activeNow = latest && banState(latest) !== "none";
      setReason(activeNow ? latest.reason ?? "" : "");
      setMemo(activeNow ? latest.memo ?? "" : "");
      if (activeNow && latest.endDate) {
        setDuration("custom");
        setCustomEnd(toLocalInput(new Date(latest.endDate)));
      } else {
        setDuration(activeNow ? "permanent" : "7d");
        setCustomEnd("");
      }
      setUnbanReason("");
    } catch {
      setError("정지 정보를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchUsers();
    void fetchAllBans();
  }, []);

  useEffect(() => {
    if (selectedUserId) void loadUser(selectedUserId);
    else {
      setCurrentBan(null);
      setHistoryLog([]);
    }
  }, [selectedUserId]);

  const endDateValue = (): string | null => {
    const now = Date.now();
    switch (duration) {
      case "1d":
        return toLocalInput(new Date(now + 86400000));
      case "7d":
        return toLocalInput(new Date(now + 7 * 86400000));
      case "30d":
        return toLocalInput(new Date(now + 30 * 86400000));
      case "permanent":
        return null;
      default:
        return customEnd || null;
    }
  };

  const isActiveNow = currentBan ? ["active", "permanent"].includes(banState(currentBan)) : false;

  const refresh = async () => {
    if (selectedUserId) await loadUser(selectedUserId);
    await fetchAllBans();
  };

  const submitBan = async () => {
    if (!selectedUserId) return;
    if (!reason.trim()) {
      setError("정지 사유를 입력해 주세요.");
      return;
    }
    if (duration === "custom" && !customEnd) {
      setError("종료 일시를 입력하거나 기간을 골라 주세요.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = { reason: reason.trim(), expireAt: endDateValue(), memo, active: true };
      if (currentBan) await api.patch(`/bans/${currentBan.banId}`, payload);
      else await api.post(`/bans/users/${selectedUserId}`, payload);
      await refresh();
      setToast(isActiveNow ? "정지 내용을 수정했습니다." : "이용을 정지했습니다.");
    } catch (err) {
      setError(apiErrorMessage(err, "정지를 저장하지 못했습니다."));
    } finally {
      setSaving(false);
    }
  };

  const submitUnban = async () => {
    if (!currentBan) return;
    if (!unbanReason.trim()) {
      setError("해제 사유를 입력해 주세요.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.patch(`/bans/${currentBan.banId}`, {
        reason: unbanReason.trim(),
        expireAt: currentBan.endDate ?? null,
        memo: currentBan.memo ?? "",
        active: false,
      });
      await refresh();
      setToast("정지를 해제했습니다.");
    } catch (err) {
      setError(apiErrorMessage(err, "정지를 해제하지 못했습니다."));
    } finally {
      setSaving(false);
    }
  };

  const userLabel = (u?: User | null) => (u ? `${u.nickname ?? u.username}` : "");

  return (
    <Stack spacing={2.5}>
      {/* 요약 */}
      <Grid container spacing={2}>
        {[
          { label: "기간 정지 중", value: counts.active, color: "#e6a100" },
          { label: "영구 정지", value: counts.permanent, color: "#d64545" },
          { label: "자동 해제 (최근 30일)", value: autoReleased.length, color: "#1b9e5a" },
        ].map((s) => (
          <Grid key={s.label} xs={12} sm={4}>
            <Card variant="outlined" sx={{ p: 2, borderRadius: 3, borderLeft: `4px solid ${s.color}` }}>
              <Typography variant="body2" color="text.secondary">
                {s.label}
              </Typography>
              <Typography variant="h4" fontWeight={800}>
                {s.value}
              </Typography>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2.5} alignItems="flex-start">
        {/* 왼쪽: 회원 찾기 + 정지 목록 */}
        <Grid xs={12} md={4}>
          <Paper variant="outlined" sx={{ borderRadius: 3, overflow: "hidden" }}>
            <Box sx={{ p: 2 }}>
              <Typography fontWeight={800} gutterBottom>
                회원 찾기
              </Typography>
              <Autocomplete
                size="small"
                options={users}
                value={selectedUser}
                onChange={(_, v) => setSelectedUserId(v?.id ?? null)}
                getOptionLabel={(u) => `${u.nickname ?? u.username} · ${u.username}`}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                renderInput={(params) => <TextField {...params} placeholder="닉네임 또는 이메일" />}
              />
            </Box>
            <Divider />
            <Box sx={{ px: 2, pt: 1.5, pb: 0.5 }}>
              <Typography fontWeight={800}>정지된 회원 {activeBans.length}명</Typography>
            </Box>
            {activeBans.length === 0 ? (
              <Typography color="text.secondary" sx={{ px: 2, pb: 2 }}>
                정지된 회원이 없습니다.
              </Typography>
            ) : (
              <List dense disablePadding sx={{ maxHeight: 420, overflowY: "auto" }}>
                {activeBans.map((b) => {
                  const u = userById.get(b.userId);
                  const chip = banStateChip(b);
                  return (
                    <ListItemButton
                      key={b.banId}
                      selected={selectedUserId === b.userId}
                      onClick={() => setSelectedUserId(b.userId)}
                    >
                      <ListItemAvatar sx={{ minWidth: 44 }}>
                        <Avatar sx={{ width: 32, height: 32, bgcolor: chip.bg, fontSize: 14 }}>
                          {(u?.nickname ?? u?.username ?? "?").slice(0, 1)}
                        </Avatar>
                      </ListItemAvatar>
                      <ListItemText
                        primary={u ? userLabel(u) : `회원 #${b.userId}`}
                        secondary={`${remainingText(b)} · ${b.reason}`}
                        primaryTypographyProps={{ fontWeight: 700, noWrap: true }}
                        secondaryTypographyProps={{ noWrap: true }}
                      />
                      <Chip size="small" label={chip.label} color={chip.color} sx={{ ml: 1 }} />
                    </ListItemButton>
                  );
                })}
              </List>
            )}
            <Divider />
            <Box sx={{ px: 2, pt: 1.5, pb: 0.5 }}>
              <Typography fontWeight={800}>자동 해제 {autoReleased.length}건</Typography>
              <Typography variant="caption" color="text.secondary">
                정지 기간이 끝나면 1분 안에 자동으로 풀리고 여기에 남습니다 (최근 30일).
              </Typography>
            </Box>
            {autoReleased.length === 0 ? (
              <Typography color="text.secondary" sx={{ px: 2, pb: 2 }}>
                최근 자동 해제된 회원이 없습니다.
              </Typography>
            ) : (
              <List dense disablePadding sx={{ maxHeight: 300, overflowY: "auto" }}>
                {autoReleased.map((h) => {
                  const u = userById.get(h.userId);
                  return (
                    <ListItemButton
                      key={h.historyId}
                      selected={selectedUserId === h.userId}
                      onClick={() => setSelectedUserId(h.userId)}
                    >
                      <ListItemAvatar sx={{ minWidth: 44 }}>
                        <Avatar sx={{ width: 32, height: 32, bgcolor: "#1b9e5a", fontSize: 14 }}>
                          {(u?.nickname ?? u?.username ?? "?").slice(0, 1)}
                        </Avatar>
                      </ListItemAvatar>
                      <ListItemText
                        primary={u ? userLabel(u) : `회원 #${h.userId}`}
                        secondary={`${formatDateTime(h.createdAt)} 해제 · ${h.reason}`}
                        primaryTypographyProps={{ fontWeight: 700, noWrap: true }}
                        secondaryTypographyProps={{ noWrap: true }}
                      />
                      <Chip size="small" label="자동 해제" color="success" variant="outlined" sx={{ ml: 1 }} />
                    </ListItemButton>
                  );
                })}
              </List>
            )}
          </Paper>
        </Grid>

        {/* 오른쪽: 선택한 회원 */}
        <Grid xs={12} md={8}>
          {!selectedUser ? (
            <Paper variant="outlined" sx={{ p: 4, borderRadius: 3, textAlign: "center" }}>
              <BlockIcon sx={{ fontSize: 40, color: "text.disabled" }} />
              <Typography fontWeight={700} sx={{ mt: 1 }}>
                왼쪽에서 회원을 고르세요
              </Typography>
              <Typography variant="body2" color="text.secondary">
                현재 정지 상태와 이력을 보고 정지·수정·해제할 수 있습니다.
              </Typography>
            </Paper>
          ) : (
            <Stack spacing={2}>
              {/* 상태 헤더 */}
              <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
                <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap>
                  <UserAvatar name={selectedUser.nickname ?? selectedUser.username} src={selectedUser.profileImageUrl} size={48} />
                  <Box sx={{ flex: 1, minWidth: 180 }}>
                    <Typography variant="h6" fontWeight={800}>
                      {userLabel(selectedUser)}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {selectedUser.username} · 회원 #{selectedUser.id}
                    </Typography>
                  </Box>
                  {loading ? (
                    <CircularProgress size={22} />
                  ) : currentBan && banState(currentBan) !== "none" ? (
                    <Stack alignItems="flex-end">
                      <Chip label={banStateChip(currentBan).label} color={banStateChip(currentBan).color} />
                      <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5 }}>
                        {remainingText(currentBan)}
                      </Typography>
                    </Stack>
                  ) : (
                    <Chip label="정상 이용 중" color="success" variant="outlined" />
                  )}
                </Stack>
                {currentBan && banState(currentBan) !== "none" && (
                  <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, bgcolor: "#fff6f4" }}>
                    <Typography variant="body2">
                      <b>사유</b> {currentBan.reason}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      시작 {formatDateTime(currentBan.bannedAt)} · 종료{" "}
                      {currentBan.endDate ? formatDateTime(currentBan.endDate) : "없음 (영구)"}
                    </Typography>
                    {currentBan.memo && (
                      <Typography variant="body2" color="text.secondary">
                        메모 {currentBan.memo}
                      </Typography>
                    )}
                  </Box>
                )}
              </Paper>

              {error && (
                <Alert severity="error" onClose={() => setError(null)}>
                  {error}
                </Alert>
              )}

              {isOwner ? (
                <Alert severity="info">{OWNER} 계정은 최고 관리자라 이용 정지할 수 없습니다.</Alert>
              ) : (
                <Grid container spacing={2}>
                  {/* 정지 / 수정 */}
                  <Grid xs={12} lg={isActiveNow ? 7 : 12}>
                    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3, height: "100%" }}>
                      <Typography fontWeight={800} gutterBottom>
                        {isActiveNow ? "정지 내용 수정" : "이용 정지"}
                      </Typography>
                      <Stack spacing={2}>
                        <TextField
                          label="정지 사유 (회원에게 안내됩니다)"
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          size="small"
                          required
                          fullWidth
                        />
                        <Box>
                          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                            기간
                          </Typography>
                          <ToggleButtonGroup
                            size="small"
                            exclusive
                            value={duration}
                            onChange={(_, v) => v && setDuration(v)}
                            sx={{ flexWrap: "wrap" }}
                          >
                            {(Object.keys(DURATION_LABELS) as Array<keyof typeof DURATION_LABELS>).map((k) => (
                              <ToggleButton key={k} value={k} sx={{ px: 2 }}>
                                {DURATION_LABELS[k]}
                              </ToggleButton>
                            ))}
                            <ToggleButton value="custom" sx={{ px: 2 }}>
                              직접 지정
                            </ToggleButton>
                          </ToggleButtonGroup>
                          {duration === "custom" ? (
                            <TextField
                              type="datetime-local"
                              size="small"
                              value={customEnd}
                              onChange={(e) => setCustomEnd(e.target.value)}
                              sx={{ mt: 1.5, display: "block" }}
                              inputProps={{ "aria-label": "종료 일시" }}
                            />
                          ) : (
                            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                              {duration === "permanent"
                                ? "해제할 때까지 계속 정지됩니다."
                                : `종료 예정: ${formatDateTime(endDateValue())}`}
                            </Typography>
                          )}
                        </Box>
                        <TextField
                          label="관리자 메모 (선택, 회원에게 보이지 않음)"
                          value={memo}
                          onChange={(e) => setMemo(e.target.value)}
                          size="small"
                          multiline
                          minRows={2}
                          fullWidth
                        />
                        <Box>
                          <Button
                            variant="contained"
                            color={isActiveNow ? "primary" : "error"}
                            onClick={submitBan}
                            disabled={saving || loading}
                            startIcon={!isActiveNow ? <BlockIcon /> : undefined}
                          >
                            {isActiveNow ? "수정 저장" : "정지하기"}
                          </Button>
                        </Box>
                      </Stack>
                    </Paper>
                  </Grid>

                  {/* 해제 */}
                  {isActiveNow && (
                    <Grid xs={12} lg={5}>
                      <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3, height: "100%", bgcolor: "#f6fbf7" }}>
                        <Typography fontWeight={800} gutterBottom>
                          정지 해제
                        </Typography>
                        <Stack spacing={2}>
                          <TextField
                            label="해제 사유"
                            value={unbanReason}
                            onChange={(e) => setUnbanReason(e.target.value)}
                            size="small"
                            required
                            fullWidth
                            multiline
                            minRows={2}
                          />
                          <Box>
                            <Button variant="outlined" color="success" onClick={submitUnban} disabled={saving || loading}>
                              해제하기
                            </Button>
                          </Box>
                        </Stack>
                      </Paper>
                    </Grid>
                  )}
                </Grid>
              )}

              {/* 이력 */}
              <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                  <HistoryIcon fontSize="small" color="action" />
                  <Typography fontWeight={800}>처리 이력</Typography>
                </Stack>
                {historyLog.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    이력이 없습니다.
                  </Typography>
                ) : (
                  <Stack divider={<Divider flexItem />} spacing={1.25}>
                    {historyLog.map((h) => {
                      const a = ACTION_LABELS[h.action] ?? { label: h.action, color: "default" as const };
                      return (
                        <Stack key={h.historyId} direction="row" spacing={1.5} alignItems="flex-start">
                          <Chip size="small" label={a.label} color={a.color} sx={{ minWidth: 56 }} />
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant="body2" fontWeight={600}>
                              {h.reason}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {formatDateTime(h.createdAt)}
                              {h.endDate ? ` · 종료 ${formatDateTime(h.endDate)}` : ""}
                              {h.memo ? ` · 메모: ${h.memo}` : ""}
                            </Typography>
                          </Box>
                        </Stack>
                      );
                    })}
                  </Stack>
                )}
              </Paper>
            </Stack>
          )}
        </Grid>
      </Grid>
      <Snackbar open={Boolean(toast)} autoHideDuration={2500} onClose={() => setToast(null)} message={toast} />
    </Stack>
  );
}
