// src/pages/AdminUsers.tsx
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import EditIcon from "@mui/icons-material/Edit";
import { api } from "../lib/api";
import { apiErrorMessage } from "../lib/community";
import { useAuth } from "../auth/useAuth";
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
}

interface AdminUser extends UserInfo {}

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

  const rows = useMemo(() => users, [users]);

  return (
    <>
      <Paper sx={{ p: { xs: 2, md: 3 }, borderRadius: 3, boxShadow: 4 }}>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          mb={3}
        >
          <Box>
            <Typography variant="h5" fontWeight={700}>
              회원 관리
            </Typography>
            <Typography variant="body2" color="text.secondary">
              전체 회원 정보를 조회하고 프로필과 권한(게스트·호스트·관리자)을 바꿀 수 있습니다. 권한 변경은 바로 적용됩니다.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            {pinStatus?.canManage && (
              <Button
                variant="contained"
                onClick={() => {
                  setPinForm({ current: "", next: "", confirm: "" });
                  setPinFormError(null);
                  setPinDialog(true);
                }}
              >
                {pinStatus.configured ? "권한 변경 비밀번호 변경" : "권한 변경 비밀번호 설정"}
              </Button>
            )}
            <Button variant="outlined" onClick={fetchUsers} disabled={loading}>
              새로고침
            </Button>
          </Stack>
        </Stack>
        {pinStatus && !pinStatus.configured && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            권한 변경 비밀번호가 아직 없습니다. {pinStatus.ownerUsername} 계정으로 먼저 설정해야 권한을 바꿀 수 있습니다.
          </Alert>
        )}

        {loading ? (
          <Box display="grid" sx={{ placeItems: "center" }} minHeight={200}>
            <CircularProgress />
          </Box>
        ) : error ? (
          <Typography color="error">{error}</Typography>
        ) : rows.length === 0 ? (
          <Typography>등록된 회원이 없습니다.</Typography>
        ) : (
          <Box sx={{ overflowX: "auto" }}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>회원</TableCell>
                  <TableCell>닉네임</TableCell>
                  <TableCell>역할</TableCell>
                  <TableCell>연락처</TableCell>
                  <TableCell>주소 (선택)</TableCell>
                  <TableCell>라이프스타일 (선택)</TableCell>
                  <TableCell>호스트 소개</TableCell>
                  <TableCell>가입일</TableCell>
                  <TableCell align="right">관리</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((user) => (
                  <TableRow key={user.id} hover>
                    <TableCell>
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Avatar sx={{ bgcolor: "primary.main" }}>
                          {user.nickname?.slice(0, 1)?.toUpperCase() ??
                            user.username.slice(0, 1).toUpperCase()}
                        </Avatar>
                        <Box>
                          <Typography fontWeight={600}>
                            {user.username}
                          </Typography>
                          {user.email && (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                            >
                              {user.email}
                            </Typography>
                          )}
                        </Box>
                      </Stack>
                    </TableCell>
                    <TableCell>{user.nickname ?? "-"}</TableCell>
                    <TableCell>
                      {isOwnerRow(user) ? (
                        <Chip label="관리자 (고정)" size="small" color="primary" />
                      ) : me?.email === user.username || me?.username === user.username ? (
                        <Chip label={`${ROLE_LABELS[user.roles[0]] ?? user.roles[0]} (나)`} size="small" color="secondary" />
                      ) : (
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Select
                            size="small"
                            value={user.roles[0] ?? "GUEST"}
                            onChange={(e) => handleRoleChange(user, e.target.value as Roles)}
                            disabled={roleSaving === Number(user.id)}
                            inputProps={{ "aria-label": `${user.username} 권한` }}
                            sx={{ minWidth: 110 }}
                          >
                            <MenuItem value="GUEST">게스트</MenuItem>
                            <MenuItem value="HOST">호스트</MenuItem>
                            <MenuItem value="ADMIN">관리자</MenuItem>
                          </Select>
                          {roleSaving === Number(user.id) && <CircularProgress size={18} />}
                        </Stack>
                      )}
                    </TableCell>
                    <TableCell>{user.phoneNumber ?? "-"}</TableCell>
                    <TableCell>{user.address ?? "-"}</TableCell>
                    <TableCell>
                      <Typography
                        variant="body2"
                        sx={{ whiteSpace: "pre-wrap" }}
                      >
                        {user.lifeStyle ?? "-"}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography
                        variant="body2"
                        sx={{ whiteSpace: "pre-wrap" }}
                      >
                        {user.hostIntroduction ?? "-"}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {user.signupDate
                        ? new Date(user.signupDate).toLocaleDateString()
                        : "-"}
                    </TableCell>
                    <TableCell align="right">
                      <IconButton
                        aria-label="회원 정보 수정"
                        onClick={() => handleOpenDialog(user)}
                        disabled={isOwnerRow(user) && !pinStatus?.canManage}
                      >
                        <EditIcon />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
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
