// src/pages/AdminUsers.tsx
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { Fragment, useEffect, useMemo, useState } from "react";
import EditIcon from "@mui/icons-material/Edit";
import SearchIcon from "@mui/icons-material/Search";
import RefreshIcon from "@mui/icons-material/Refresh";
import KeyIcon from "@mui/icons-material/Key";
import LockIcon from "@mui/icons-material/Lock";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";
import { banState, banStateChip, normalizeBan, remainingText, type BanRecord } from "../lib/adminBans";
import { api } from "../lib/api";
import { apiErrorMessage } from "../lib/community";
import { useAuth } from "../auth/useAuth";
import UserAvatar from "../components/UserAvatar";
import type { Roles, UserInfo } from "../auth/types";

interface BackendUser {
  id: number;
  username: string;
  nickname?: string;
  role?: string;
  roles?: string[];
  address?: string;
  phoneNumber?: string;
  lifeStyle?: string;
  signupDate?: string;
  hostIntroduction?: string;
  hostTermsAgreed?: boolean;
  demo?: boolean;
  profileImageUrl?: string | null;
  identityVerified?: boolean;
}

interface AdminUser extends UserInfo {
  demo?: boolean;
  identityVerified?: boolean;
}

const normalizeRole = (value: string): Roles =>
  value.toUpperCase() as Roles;

const extractRoles = (user: BackendUser): Roles[] => {
  if (user.roles?.length) {
    return Array.from(new Set(user.roles.map(normalizeRole)));
  }
  if (user.role) {
    return [normalizeRole(user.role)];
  }
  return [];
};

const mapBackendUser = (user: BackendUser): AdminUser => {
  const roles = extractRoles(user);
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    email: user.username,
    role: roles[0],
    roles,
    address: user.address,
    phoneNumber: user.phoneNumber,
    lifeStyle: user.lifeStyle,
    signupDate: user.signupDate,
    hostIntroduction: user.hostIntroduction,
    hostTermsAgreed: user.hostTermsAgreed,
    demo: Boolean(user.demo),
    profileImageUrl: user.profileImageUrl ?? null,
    identityVerified: Boolean(user.identityVerified),
  };
};

interface EditForm {
  nickname: string;
  address: string;
  phoneNumber: string;
  lifeStyle: string;
  hostIntroduction: string;
}

const ROLE_LABELS: Record<string, string> = { GUEST: "게스트", HOST: "호스트", ADMIN: "관리자" };

export default function AdminUsers() {
  const { user: me } = useAuth();
  const [roleSaving, setRoleSaving] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState<EditForm>({
    nickname: "",
    address: "",
    phoneNumber: "",
    lifeStyle: "",
    hostIntroduction: "",
  });

  const fetchUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<BackendUser[]>("/users");
      setUsers(data.map(mapBackendUser));
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "사용자 목록을 불러오지 못했습니다.";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const [pinStatus, setPinStatus] = useState<{ configured: boolean; canManage: boolean; ownerUsername: string } | null>(null);
  const [pinDialog, setPinDialog] = useState(false);
  const [pinForm, setPinForm] = useState({ current: "", next: "", confirm: "" });
  const [pinFormError, setPinFormError] = useState<string | null>(null);
  const [pinSaving, setPinSaving] = useState(false);

  const loadPinStatus = async () => {
    try {
      const { data } = await api.get<{ configured: boolean; canManage: boolean; ownerUsername: string }>(
        "/admin/users/role-pin"
      );
      setPinStatus(data);
    } catch {
      setPinStatus(null);
    }
  };

  useEffect(() => {
    loadPinStatus();
  }, []);

  const isOwnerRow = (u: AdminUser) =>
    Boolean(pinStatus?.ownerUsername) && u.username.toLowerCase() === pinStatus?.ownerUsername.toLowerCase();

  const digits4 = (v: string) => v.replace(/\D/g, "").slice(0, 4);

  const savePin = async () => {
    if (pinForm.next.length !== 4 || pinForm.next !== pinForm.confirm) {
      setPinFormError("새 비밀번호 숫자 4자리를 똑같이 두 번 입력해 주세요.");
      return;
    }
    setPinSaving(true);
    setPinFormError(null);
    try {
      await api.put("/admin/users/role-pin", {
        currentPin: pinStatus?.configured ? pinForm.current : undefined,
        newPin: pinForm.next,
      });
      setPinDialog(false);
      setToast("권한 변경 비밀번호를 저장했습니다.");
      loadPinStatus();
    } catch (err) {
      setPinFormError(apiErrorMessage(err, "비밀번호를 저장하지 못했습니다."));
    } finally {
      setPinSaving(false);
    }
  };

  const [roleRequest, setRoleRequest] = useState<{ user: AdminUser; role: Roles } | null>(null);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const handleRoleChange = (target: AdminUser, nextRole: Roles) => {
    const current = target.roles[0] ?? "GUEST";
    if (nextRole === current) return;
    setPin("");
    setPinError(null);
    setRoleRequest({ user: target, role: nextRole });
  };

  const submitRoleChange = async () => {
    if (!roleRequest || !/^\d{4}$/.test(pin)) return;
    const { user: target, role: nextRole } = roleRequest;
    setRoleSaving(Number(target.id));
    setPinError(null);
    try {
      const { data } = await api.patch<BackendUser>(`/admin/users/${target.id}/role`, { role: nextRole, pin });
      const updated = mapBackendUser({ ...data, id: data.id ?? Number(target.id) });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, role: updated.role, roles: updated.roles } : u)));
      setToast(`${target.nickname ?? target.username}님의 권한을 ${ROLE_LABELS[nextRole]}(으)로 바꿨습니다.`);
      setRoleRequest(null);
    } catch (err) {
      setPinError(apiErrorMessage(err, "권한을 바꾸지 못했습니다."));
      setPin("");
    } finally {
      setRoleSaving(null);
    }
  };

  const handleOpenDialog = (user: AdminUser) => {
    setSelectedUser(user);
    setForm({
      nickname: user.nickname ?? "",
      address: user.address ?? "",
      phoneNumber: user.phoneNumber ?? "",
      lifeStyle: user.lifeStyle ?? "",
      hostIntroduction: user.hostIntroduction ?? "",
    });
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setSelectedUser(null);
    setForm({
      nickname: "",
      address: "",
      phoneNumber: "",
      lifeStyle: "",
      hostIntroduction: "",
    });
  };

  type EditableTextField =
    | "nickname"
    | "address"
    | "phoneNumber"
    | "lifeStyle"
    | "hostIntroduction";

  const handleChange =
    (field: EditableTextField) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setForm((prev) => ({ ...prev, [field]: event.target.value }));
    };

  const handleSave = async () => {
    if (!selectedUser) return;
    setIsSaving(true);
    try {
      await api.put(`/users/${selectedUser.username}`, form);
      setUsers((prev) =>
        prev.map((user) =>
          user.id === selectedUser.id
            ? {
                ...user,
                nickname: form.nickname,
                address: form.address,
                phoneNumber: form.phoneNumber,
                lifeStyle: form.lifeStyle,
              }
            : user
        )
      );
      handleCloseDialog();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "사용자 정보를 저장하는 중 오류가 발생했습니다.";
      alert(message);
    } finally {
      setIsSaving(false);
    }
  };

  // ---------- 목록 보기: 검색·필터·정렬·페이지 ----------
  const [bans, setBans] = useState<BanRecord[]>([]);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | Roles | "BANNED">("ALL");
  const [hideDemo, setHideDemo] = useState(true);
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [expanded, setExpanded] = useState<number | null>(null);

  useEffect(() => {
    api
      .get<BanRecord[]>("/bans")
      .then(({ data }) => setBans(data.map(normalizeBan)))
      .catch(() => setBans([]));
  }, [users]);

  const banByUser = useMemo(() => {
    const m = new Map<number, BanRecord>();
    for (const b of bans) {
      const prev = m.get(b.userId);
      if (!prev || b.banId > prev.banId) m.set(b.userId, b);
    }
    return m;
  }, [bans]);

  const AUTO_DEMO = "@sharestay.demo";
  const isDemo = (u: AdminUser) => Boolean(u.demo) || u.username.endsWith(AUTO_DEMO);
  const [demoSaving, setDemoSaving] = useState<number | null>(null);

  const toggleDemo = async (target: AdminUser, next: boolean) => {
    setDemoSaving(Number(target.id));
    try {
      await api.patch(`/admin/users/${target.id}/demo`, { demo: next });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, demo: next } : u)));
      setToast(
        next
          ? `${target.nickname ?? target.username}님을 데모 계정으로 지정했습니다.${hideDemo ? " '데모 계정 숨기기'를 끄면 다시 보입니다." : ""}`
          : `${target.nickname ?? target.username}님의 데모 계정 지정을 해제했습니다.`
      );
      if (next && hideDemo) setExpanded(null);
    } catch (err) {
      alert(apiErrorMessage(err, "데모 계정 지정을 바꾸지 못했습니다."));
    } finally {
      setDemoSaving(null);
    }
  };
  const [verifySaving, setVerifySaving] = useState<number | null>(null);
  const toggleIdentity = async (target: AdminUser, next: boolean) => {
    setVerifySaving(Number(target.id));
    try {
      await api.patch(`/admin/users/${target.id}/identity-verified`, { verified: next });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, identityVerified: next } : u)));
      setToast(
        next
          ? `${target.nickname ?? target.username}님에게 '본인 확인 호스트' 배지를 달았습니다.`
          : `${target.nickname ?? target.username}님의 본인 확인 배지를 뗐습니다.`
      );
    } catch (err) {
      alert(apiErrorMessage(err, "본인 확인 표시를 바꾸지 못했습니다."));
    } finally {
      setVerifySaving(null);
    }
  };
  const isBanned = (u: AdminUser) => ["active", "permanent"].includes(banState(banByUser.get(Number(u.id))));

  const baseUsers = useMemo(() => (hideDemo ? users.filter((u) => !isDemo(u)) : users), [users, hideDemo]);
  const counts = useMemo(() => {
    const c = { ALL: baseUsers.length, GUEST: 0, HOST: 0, ADMIN: 0, BANNED: 0 };
    for (const u of baseUsers) {
      const r = (u.roles[0] ?? "GUEST") as "GUEST" | "HOST" | "ADMIN";
      if (r in c) c[r]++;
      if (isBanned(u)) c.BANNED++;
    }
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUsers, banByUser]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = baseUsers.filter((u) => {
      if (roleFilter === "BANNED" ? !isBanned(u) : roleFilter !== "ALL" && (u.roles[0] ?? "GUEST") !== roleFilter) return false;
      if (!q) return true;
      return [u.username, u.nickname, u.phoneNumber, u.address].some((v) => v?.toLowerCase().includes(q));
    });
    return [...list].sort((a, b) =>
      sort === "name"
        ? (a.nickname ?? a.username).localeCompare(b.nickname ?? b.username, "ko")
        : new Date(b.signupDate ?? 0).getTime() - new Date(a.signupDate ?? 0).getTime() || Number(b.id) - Number(a.id)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUsers, query, roleFilter, sort, banByUser]);

  useEffect(() => setPage(0), [query, roleFilter, hideDemo, sort]);
  const pageRows = rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

  const roleColor: Record<string, string> = { GUEST: "#5b6475", HOST: "#0c51ff", ADMIN: "#7b2ff7" };
  const filterChips: { key: "ALL" | Roles | "BANNED"; label: string }[] = [
    { key: "ALL", label: "전체" },
    { key: "GUEST", label: "게스트" },
    { key: "HOST", label: "호스트" },
    { key: "ADMIN", label: "관리자" },
    { key: "BANNED", label: "정지 중" },
  ];

  return (
    <>
      <Paper sx={{ p: { xs: 2, md: 3 }, borderRadius: 3, boxShadow: 4 }}>
        {/* 제목 + 동작 */}
        <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={1.5} mb={2.5}>
          <Box>
            <Typography variant="h5" fontWeight={800}>
              회원 관리
            </Typography>
            <Typography variant="body2" color="text.secondary">
              역할은 표에서 바로 바꿀 수 있습니다. 바꿀 때 권한 변경 비밀번호(숫자 4자리)를 확인합니다.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            {pinStatus?.canManage && (
              <Button
                variant="outlined"
                startIcon={<KeyIcon />}
                onClick={() => {
                  setPinForm({ current: "", next: "", confirm: "" });
                  setPinFormError(null);
                  setPinDialog(true);
                }}
              >
                {pinStatus.configured ? "비밀번호 변경" : "비밀번호 설정"}
              </Button>
            )}
            <Button variant="outlined" onClick={fetchUsers} disabled={loading} startIcon={<RefreshIcon />}>
              새로고침
            </Button>
          </Stack>
        </Stack>
        {pinStatus && !pinStatus.configured && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            권한 변경 비밀번호가 아직 없습니다. {pinStatus.ownerUsername} 계정으로 먼저 설정해야 권한을 바꿀 수 있습니다.
          </Alert>
        )}

        {/* 필터 */}
        <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} mb={2} role="group" aria-label="회원 구분">
          {filterChips.map((f) => (
            <Chip
              key={f.key}
              clickable
              onClick={() => setRoleFilter(f.key)}
              color={roleFilter === f.key ? (f.key === "BANNED" ? "error" : "primary") : "default"}
              variant={roleFilter === f.key ? "filled" : "outlined"}
              label={`${f.label} ${counts[f.key as keyof typeof counts]}`}
              aria-pressed={roleFilter === f.key}
            />
          ))}
        </Stack>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "center" }} mb={2}>
          <TextField
            size="small"
            placeholder="닉네임, 이메일, 연락처로 찾기"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            sx={{ flex: 1, maxWidth: { md: 420 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            }}
            inputProps={{ "aria-label": "회원 검색" }}
          />
          <Select size="small" value={sort} onChange={(e) => setSort(e.target.value as "recent" | "name")} inputProps={{ "aria-label": "정렬" }} sx={{ minWidth: 140 }}>
            <MenuItem value="recent">최근 가입순</MenuItem>
            <MenuItem value="name">이름순</MenuItem>
          </Select>
          <FormControlLabel
            control={<Switch checked={hideDemo} onChange={(e) => setHideDemo(e.target.checked)} />}
            label={`데모 계정 숨기기 (${users.filter(isDemo).length}명)`}
          />
        </Stack>

        {loading ? (
          <Box display="grid" sx={{ placeItems: "center" }} minHeight={200}>
            <CircularProgress />
          </Box>
        ) : error ? (
          <Alert severity="error">{error}</Alert>
        ) : rows.length === 0 ? (
          <Typography color="text.secondary" sx={{ py: 4, textAlign: "center" }}>
            조건에 맞는 회원이 없습니다.
          </Typography>
        ) : (
          <>
            <TableContainer sx={{ border: 1, borderColor: "divider", borderRadius: 2 }}>
              <Table size="small" aria-label="회원 목록">
                <TableHead sx={{ bgcolor: "#f6f8fc" }}>
                  <TableRow>
                    <TableCell sx={{ width: 40 }} />
                    <TableCell sx={{ fontWeight: 700 }}>회원</TableCell>
                    <TableCell sx={{ fontWeight: 700, width: 170 }}>역할</TableCell>
                    <TableCell sx={{ fontWeight: 700, width: 110 }}>상태</TableCell>
                    <TableCell sx={{ fontWeight: 700, display: { xs: "none", md: "table-cell" } }}>연락처</TableCell>
                    <TableCell sx={{ fontWeight: 700, display: { xs: "none", sm: "table-cell" } }}>가입일</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700, width: 64 }}>
                      수정
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {pageRows.map((user) => {
                    const id = Number(user.id);
                    const ban = banByUser.get(id);
                    const state = banStateChip(ban);
                    const mine = me?.email === user.username || me?.username === user.username;
                    const open = expanded === id;
                    const role = user.roles[0] ?? "GUEST";
                    return (
                      <Fragment key={user.id}>
                        <TableRow hover sx={{ "& > td": { borderBottom: open ? "none" : undefined } }}>
                          <TableCell>
                            <IconButton size="small" aria-label={open ? "상세 접기" : "상세 보기"} aria-expanded={open} onClick={() => setExpanded(open ? null : id)}>
                              {open ? <KeyboardArrowUpIcon fontSize="small" /> : <KeyboardArrowDownIcon fontSize="small" />}
                            </IconButton>
                          </TableCell>
                          <TableCell>
                            <Stack direction="row" spacing={1.5} alignItems="center">
                              <UserAvatar name={user.nickname ?? user.username} src={user.profileImageUrl} size={36} color={roleColor[role] ?? "primary.main"} />
                              <Box sx={{ minWidth: 0 }}>
                                <Stack direction="row" spacing={0.75} alignItems="center">
                                  <Typography fontWeight={700} noWrap>
                                    {user.nickname ?? "-"}
                                  </Typography>
                                  {mine && <Chip label="나" size="small" sx={{ height: 20 }} />}
                                  {isDemo(user) && <Chip label="데모" size="small" variant="outlined" sx={{ height: 20 }} />}
                                  {user.username.endsWith("@withdrawn.sharestay") && (
                                    <Chip label="탈퇴" size="small" color="default" sx={{ height: 20 }} />
                                  )}
                                </Stack>
                                <Typography variant="caption" color="text.secondary" noWrap component="div">
                                  {user.username}
                                </Typography>
                              </Box>
                            </Stack>
                          </TableCell>
                          <TableCell>
                            {isOwnerRow(user) ? (
                              <Chip icon={<LockIcon />} label="관리자 (고정)" size="small" color="primary" />
                            ) : mine ? (
                              <Chip label={ROLE_LABELS[role] ?? role} size="small" />
                            ) : (
                              <Stack direction="row" spacing={1} alignItems="center">
                                <Select
                                  size="small"
                                  value={role}
                                  onChange={(e) => handleRoleChange(user, e.target.value as Roles)}
                                  disabled={roleSaving === id}
                                  inputProps={{ "aria-label": `${user.username} 권한` }}
                                  sx={{ minWidth: 110, fontSize: 14 }}
                                >
                                  <MenuItem value="GUEST">게스트</MenuItem>
                                  <MenuItem value="HOST">호스트</MenuItem>
                                  <MenuItem value="ADMIN">관리자</MenuItem>
                                </Select>
                                {roleSaving === id && <CircularProgress size={18} />}
                              </Stack>
                            )}
                          </TableCell>
                          <TableCell>
                            <Tooltip title={ban && banState(ban) !== "none" ? `${ban.reason} · ${remainingText(ban)}` : ""}>
                              <Chip size="small" label={state.label} color={state.color} variant={state.color === "success" ? "outlined" : "filled"} />
                            </Tooltip>
                          </TableCell>
                          <TableCell sx={{ display: { xs: "none", md: "table-cell" }, whiteSpace: "nowrap" }}>{user.phoneNumber ?? "-"}</TableCell>
                          <TableCell sx={{ display: { xs: "none", sm: "table-cell" }, whiteSpace: "nowrap" }}>
                            {user.signupDate ? new Date(user.signupDate).toLocaleDateString("ko-KR") : "-"}
                          </TableCell>
                          <TableCell align="right">
                            <IconButton
                              size="small"
                              aria-label="회원 정보 수정"
                              onClick={() => handleOpenDialog(user)}
                              disabled={isOwnerRow(user) && !pinStatus?.canManage}
                            >
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell colSpan={7} sx={{ py: 0, bgcolor: "#fafbfd" }}>
                            <Collapse in={open} timeout="auto" unmountOnExit>
                              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, gap: 2, py: 2, px: 1 }}>
                                {[
                                  { label: "주소", value: user.address },
                                  { label: "연락처", value: user.phoneNumber },
                                  { label: "라이프스타일", value: user.lifeStyle },
                                  { label: "호스트 소개", value: user.hostIntroduction },
                                  {
                                    label: "이용 정지",
                                    value:
                                      ban && banState(ban) !== "none"
                                        ? `${state.label} · ${ban.reason} (${remainingText(ban)})`
                                        : "없음",
                                  },
                                  { label: "회원 번호", value: `#${user.id}` },
                                ].map((f) => (
                                  <Box key={f.label}>
                                    <Typography variant="caption" color="text.secondary">
                                      {f.label}
                                    </Typography>
                                    <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                                      {f.value || "-"}
                                    </Typography>
                                  </Box>
                                ))}
                              </Box>
                              <Divider />
                              <Stack direction="row" alignItems="center" spacing={1} sx={{ py: 1, px: 1 }}>
                                <FormControlLabel
                                  control={
                                    <Switch
                                      size="small"
                                      checked={isDemo(user)}
                                      disabled={user.username.endsWith(AUTO_DEMO) || isOwnerRow(user) || demoSaving === id}
                                      onChange={(e) => toggleDemo(user, e.target.checked)}
                                    />
                                  }
                                  label="데모 계정으로 지정"
                                />
                                <Typography variant="caption" color="text.secondary">
                                  {user.username.endsWith(AUTO_DEMO)
                                    ? "자동 생성된 데모 계정이라 항상 데모로 표시됩니다."
                                    : isOwnerRow(user)
                                    ? "최고 관리자 계정은 지정할 수 없습니다."
                                    : "지정하면 '데모 계정 숨기기'가 켜져 있을 때 목록에서 숨겨집니다."}
                                </Typography>
                              </Stack>
                              {user.roles?.includes("HOST") && (
                                <Stack direction="row" alignItems="center" spacing={1} sx={{ pb: 1, px: 1 }}>
                                  <FormControlLabel
                                    control={
                                      <Switch
                                        size="small"
                                        color="success"
                                        checked={Boolean(user.identityVerified)}
                                        disabled={verifySaving === id}
                                        onChange={(e) => toggleIdentity(user, e.target.checked)}
                                      />
                                    }
                                    label="본인 확인 호스트"
                                  />
                                  <Typography variant="caption" color="text.secondary">
                                    신분증·연락처를 운영진이 확인했으면 켜 주세요. 이 호스트의 방 상세에 배지가 표시됩니다.
                                  </Typography>
                                </Stack>
                              )}
                            </Collapse>
                          </TableCell>
                        </TableRow>
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
            <TablePagination
              component="div"
              count={rows.length}
              page={page}
              onPageChange={(_, p) => setPage(p)}
              rowsPerPage={rowsPerPage}
              onRowsPerPageChange={(e) => {
                setRowsPerPage(Number(e.target.value));
                setPage(0);
              }}
              rowsPerPageOptions={[10, 25, 50]}
              labelRowsPerPage="페이지당"
              labelDisplayedRows={({ from, to, count }) => `${count}명 중 ${from}–${to}`}
            />
          </>
        )}
      </Paper>
      <Dialog
        open={dialogOpen}
        onClose={handleCloseDialog}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>회원 정보 수정</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <TextField
              label="닉네임"
              value={form.nickname}
              onChange={handleChange("nickname")}
              fullWidth
            />
            <TextField
              label="연락처"
              value={form.phoneNumber}
              onChange={handleChange("phoneNumber")}
              fullWidth
            />
            <TextField
              label="주소 (선택)"
              value={form.address}
              onChange={handleChange("address")}
              fullWidth
            />
            <TextField
              label="라이프스타일 (선택)"
              value={form.lifeStyle}
              onChange={handleChange("lifeStyle")}
              multiline
              minRows={3}
              fullWidth
            />
            {(selectedUser?.roles.includes("HOST") || selectedUser?.roles.includes("ADMIN")) && (
              <TextField
                label="호스트 소개"
                value={form.hostIntroduction}
                onChange={handleChange("hostIntroduction")}
                multiline
                minRows={3}
                fullWidth
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseDialog} disabled={isSaving}>
            취소
          </Button>
          <Button onClick={handleSave} variant="contained" disabled={isSaving}>
            {isSaving ? "저장 중..." : "저장"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={Boolean(roleRequest)} onClose={() => setRoleRequest(null)} maxWidth="xs" fullWidth>
        <DialogTitle fontWeight={800}>권한 변경 확인</DialogTitle>
        <DialogContent>
          {roleRequest && (
            <Typography sx={{ mb: 2 }}>
              <b>{roleRequest.user.nickname ?? roleRequest.user.username}</b>님의 권한을{" "}
              {ROLE_LABELS[roleRequest.user.roles[0] ?? "GUEST"]}에서 <b>{ROLE_LABELS[roleRequest.role]}</b>(으)로 바꿉니다. 바로
              적용됩니다.
            </Typography>
          )}
          <TextField
            autoFocus
            fullWidth
            label="권한 변경 비밀번호 (숫자 4자리)"
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitRoleChange();
            }}
            inputProps={{ inputMode: "numeric", maxLength: 4, autoComplete: "off", "aria-label": "권한 변경 비밀번호" }}
            error={Boolean(pinError)}
            helperText={pinError ?? " "}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRoleRequest(null)}>취소</Button>
          <Button
            variant="contained"
            onClick={submitRoleChange}
            disabled={pin.length !== 4 || roleSaving !== null}
          >
            {roleSaving !== null ? <CircularProgress size={20} color="inherit" /> : "변경"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={pinDialog} onClose={() => setPinDialog(false)} maxWidth="xs" fullWidth>
        <DialogTitle fontWeight={800}>
          {pinStatus?.configured ? "권한 변경 비밀번호 변경" : "권한 변경 비밀번호 설정"}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              관리자가 회원 권한을 바꿀 때 입력하는 숫자 4자리입니다. 이 비밀번호는 {pinStatus?.ownerUsername} 계정만 바꿀 수
              있습니다.
            </Typography>
            {pinStatus?.configured && (
              <TextField
                label="현재 비밀번호"
                type="password"
                value={pinForm.current}
                onChange={(e) => setPinForm((f) => ({ ...f, current: digits4(e.target.value) }))}
                inputProps={{ inputMode: "numeric", maxLength: 4, autoComplete: "off" }}
              />
            )}
            <TextField
              label="새 비밀번호 (숫자 4자리)"
              type="password"
              value={pinForm.next}
              onChange={(e) => setPinForm((f) => ({ ...f, next: digits4(e.target.value) }))}
              inputProps={{ inputMode: "numeric", maxLength: 4, autoComplete: "off" }}
            />
            <TextField
              label="새 비밀번호 확인"
              type="password"
              value={pinForm.confirm}
              onChange={(e) => setPinForm((f) => ({ ...f, confirm: digits4(e.target.value) }))}
              inputProps={{ inputMode: "numeric", maxLength: 4, autoComplete: "off" }}
            />
            {pinFormError && <Alert severity="error">{pinFormError}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPinDialog(false)}>취소</Button>
          <Button variant="contained" onClick={savePin} disabled={pinSaving}>
            {pinSaving ? <CircularProgress size={20} color="inherit" /> : "저장"}
          </Button>
        </DialogActions>
      </Dialog>
      <Snackbar open={Boolean(toast)} autoHideDuration={2500} onClose={() => setToast(null)} message={toast} />
    </>
  );
}
