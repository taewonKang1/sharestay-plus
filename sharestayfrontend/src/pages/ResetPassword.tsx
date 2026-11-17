// src/pages/ResetPassword.tsx
// 메일 링크(/reset-password?token=...)로 새 비밀번호 설정
import { Alert, Box, Button, CircularProgress, Container, Paper, Stack, TextField, Typography } from "@mui/material";
import { useEffect, useState, type FormEvent } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import { apiErrorMessage } from "../lib/community";
import { confirmPasswordReset } from "../lib/passwordReset";

const RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,64}$/;

export default function ResetPassword() {
  const [params] = useSearchParams();
  // 토큰은 처음 한 번 읽고 주소창에서 지운다 (기록·화면 공유로 새지 않도록)
  const [token] = useState(() => params.get("token") ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const ruleOk = RULE.test(password);
  const same = password === confirm;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ruleOk || !same) return;
    setSubmitting(true);
    setError(null);
    try {
      setDone(await confirmPasswordReset(token, password));
    } catch (err) {
      setError(apiErrorMessage(err, "비밀번호를 바꾸지 못했습니다. 다시 시도해 주세요."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh" }}>
      <SiteHeader />
      <Container maxWidth="sm" sx={{ py: { xs: 6, md: 8 } }}>
        <Paper sx={{ p: { xs: 3, md: 4 }, borderRadius: 4, boxShadow: "0 24px 48px rgba(15, 40, 105, 0.08)" }}>
          {done ? (
            <Stack spacing={2} textAlign="center">
              <Typography variant="h5" fontWeight={800}>
                비밀번호를 바꿨습니다
              </Typography>
              <Typography color="text.secondary">{done}</Typography>
              <Button variant="contained" component={RouterLink} to="/login">
                로그인하기
              </Button>
            </Stack>
          ) : !token ? (
            <Stack spacing={2} textAlign="center">
              <Typography variant="h5" fontWeight={800}>
                링크가 올바르지 않습니다
              </Typography>
              <Typography color="text.secondary">메일의 버튼을 다시 눌러 주시거나 재설정을 새로 요청해 주세요.</Typography>
              <Button variant="contained" component={RouterLink} to="/forgot-password">
                재설정 다시 요청
              </Button>
            </Stack>
          ) : (
            <Stack component="form" spacing={3} onSubmit={submit}>
              <Stack spacing={1} textAlign="center">
                <Typography variant="h5" fontWeight={800}>
                  새 비밀번호 설정
                </Typography>
                <Typography color="text.secondary">영문과 숫자를 포함해 8~64자로 입력해 주세요.</Typography>
              </Stack>
              <TextField
                label="새 비밀번호"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={password.length > 0 && !ruleOk}
                helperText={password.length > 0 && !ruleOk ? "영문과 숫자를 포함해 8~64자로 입력해 주세요." : " "}
                inputProps={{ maxLength: 64 }}
                required
                fullWidth
              />
              <TextField
                label="새 비밀번호 확인"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                error={confirm.length > 0 && !same}
                helperText={confirm.length > 0 && !same ? "비밀번호가 서로 다릅니다." : " "}
                inputProps={{ maxLength: 64 }}
                required
                fullWidth
              />
              {error && (
                <Alert
                  severity="error"
                  action={
                    <Button color="inherit" size="small" component={RouterLink} to="/forgot-password">
                      다시 요청
                    </Button>
                  }
                >
                  {error}
                </Alert>
              )}
              <Button type="submit" variant="contained" size="large" disabled={submitting || !ruleOk || !same}>
                {submitting ? <CircularProgress size={22} color="inherit" /> : "비밀번호 바꾸기"}
              </Button>
            </Stack>
          )}
        </Paper>
      </Container>
      <SiteFooter />
    </Box>
  );
}
