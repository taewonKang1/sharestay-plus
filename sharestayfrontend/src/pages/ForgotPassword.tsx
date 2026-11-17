// src/pages/ForgotPassword.tsx
// 비밀번호 찾기: 메일 발송이 켜져 있으면 재설정 링크 메일, 아니면 운영진 문의로 접수
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useState, type FormEvent } from "react";
import { Link as RouterLink } from "react-router-dom";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import { apiErrorMessage, createInquiry } from "../lib/community";
import { fetchResetStatus, requestPasswordReset } from "../lib/passwordReset";

const footnote = (
  <Typography variant="caption" color="text.secondary" textAlign="center">
    로그인한 상태라면 프로필 &gt; 보안 설정에서 바로 비밀번호를 바꿀 수 있어요. Google 계정으로 가입했다면 Google 로그인을
    이용해 주세요.
  </Typography>
);

function EmailResetForm({ onFallback }: { onFallback: () => void }) {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      setDone(await requestPasswordReset(email.trim()));
    } catch (err) {
      setError(apiErrorMessage(err, "요청을 보내지 못했습니다. 잠시 후 다시 시도해 주세요."));
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <Stack spacing={2} textAlign="center">
        <Typography variant="h5" fontWeight={800}>
          메일을 확인해 주세요
        </Typography>
        <Typography color="text.secondary">{done}</Typography>
        <Typography variant="body2" color="text.secondary">
          링크는 30분 동안 한 번만 쓸 수 있어요. 몇 분이 지나도 메일이 없다면 스팸함을 확인해 주세요.
        </Typography>
        <Button variant="contained" component={RouterLink} to="/login">
          로그인 페이지로 돌아가기
        </Button>
        <Button variant="text" onClick={onFallback}>
          메일이 오지 않나요? 운영진에게 요청하기
        </Button>
      </Stack>
    );
  }

  return (
    <Stack component="form" spacing={3} onSubmit={submit}>
      <Stack spacing={1} textAlign="center">
        <Typography variant="h5" fontWeight={800}>
          비밀번호를 잊으셨나요?
        </Typography>
        <Typography color="text.secondary">
          가입한 이메일 주소를 입력하시면 새 비밀번호를 설정할 수 있는 링크를 보내 드립니다.
        </Typography>
      </Stack>
      <TextField
        label="가입 이메일 주소"
        type="email"
        autoComplete="email"
        placeholder="example@sharestay.kr"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        inputProps={{ maxLength: 120 }}
        required
        fullWidth
      />
      {error && <Alert severity="error">{error}</Alert>}
      <Button type="submit" variant="contained" size="large" disabled={submitting}>
        {submitting ? <CircularProgress size={22} color="inherit" /> : "재설정 링크 받기"}
      </Button>
      {footnote}
      <Button variant="text" component={RouterLink} to="/login">
        로그인 페이지로 돌아가기
      </Button>
    </Stack>
  );
}

function InquiryResetForm() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [detail, setDetail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await createInquiry({
        name: name.trim() || "비밀번호 재설정 요청",
        email: email.trim(),
        category: "PASSWORD_RESET",
        title: `비밀번호 재설정 요청 (${email.trim()})`,
        content:
          `가입 이메일: ${email.trim()}\n` +
          (detail.trim() ? `본인 확인 정보: ${detail.trim()}` : "본인 확인 정보: (미입력)"),
      });
      setDone(true);
    } catch (err) {
      setError(apiErrorMessage(err, "요청을 접수하지 못했습니다. 잠시 후 다시 시도해 주세요."));
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <Stack spacing={2} textAlign="center">
        <Typography variant="h5" fontWeight={800}>
          재설정 요청이 접수되었습니다
        </Typography>
        <Typography color="text.secondary">
          운영진이 본인 확인 후 <strong>{email}</strong>(으)로 재설정 방법을 안내드립니다. 영업일 기준 1~2일 정도 걸릴 수
          있어요.
        </Typography>
        <Button variant="contained" component={RouterLink} to="/login">
          로그인 페이지로 돌아가기
        </Button>
      </Stack>
    );
  }

  return (
    <Stack component="form" spacing={3} onSubmit={submit}>
      <Stack spacing={1} textAlign="center">
        <Typography variant="h5" fontWeight={800}>
          운영진에게 재설정 요청
        </Typography>
        <Typography color="text.secondary">
          가입하신 이메일 주소를 남기시면 운영진이 본인 확인 후 비밀번호 재설정을 도와드립니다.
        </Typography>
      </Stack>
      <TextField
        label="가입 이메일 주소"
        type="email"
        placeholder="example@sharestay.kr"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        inputProps={{ maxLength: 120 }}
        required
        fullWidth
      />
      <TextField
        label="이름 또는 닉네임 (선택)"
        value={name}
        onChange={(e) => setName(e.target.value)}
        inputProps={{ maxLength: 50 }}
        fullWidth
      />
      <TextField
        label="본인 확인에 도움이 되는 정보 (선택)"
        placeholder="예: 가입 시 등록한 휴대폰 번호 뒷자리, 최근 등록한 방 이름"
        value={detail}
        onChange={(e) => setDetail(e.target.value)}
        inputProps={{ maxLength: 500 }}
        multiline
        minRows={2}
        fullWidth
      />
      {error && <Alert severity="error">{error}</Alert>}
      <Button type="submit" variant="contained" size="large" disabled={submitting}>
        {submitting ? <CircularProgress size={22} color="inherit" /> : "재설정 요청 보내기"}
      </Button>
      {footnote}
      <Button variant="text" component={RouterLink} to="/login">
        로그인 페이지로 돌아가기
      </Button>
    </Stack>
  );
}

export default function ForgotPassword() {
  const [mode, setMode] = useState<"loading" | "email" | "inquiry">("loading");

  useEffect(() => {
    fetchResetStatus()
      .then((enabled) => setMode(enabled ? "email" : "inquiry"))
      .catch(() => setMode("inquiry"));
  }, []);

  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh" }}>
      <SiteHeader />
      <Container maxWidth="sm" sx={{ py: { xs: 6, md: 8 } }}>
        <Paper
          sx={{
            p: { xs: 3, md: 4 },
            borderRadius: 4,
            boxShadow: "0 24px 48px rgba(15, 40, 105, 0.08)",
          }}
        >
          {mode === "loading" ? (
            <Stack alignItems="center" py={4}>
              <CircularProgress />
            </Stack>
          ) : mode === "email" ? (
            <EmailResetForm onFallback={() => setMode("inquiry")} />
          ) : (
            <InquiryResetForm />
          )}
        </Paper>
      </Container>
      <SiteFooter />
    </Box>
  );
}
