// src/pages/AdminInquiries.tsx
// 관리자: 고객 문의 확인 및 답변
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Divider,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import {
  answerInquiry,
  apiErrorMessage,
  fetchAllInquiries,
  formatDateTime,
  inquiryCategoryLabels,
  type SupportInquiry,
} from "../lib/community";

export default function AdminInquiries() {
  const [filter, setFilter] = useState<"OPEN" | "ANSWERED" | "ALL">("OPEN");
  const [items, setItems] = useState<SupportInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SupportInquiry | null>(null);
  const [answer, setAnswer] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAllInquiries(filter === "ALL" ? undefined : filter);
      setItems(data);
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err, "문의 목록을 불러오지 못했습니다."));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  const select = (q: SupportInquiry) => {
    setSelected(q);
    setAnswer(q.answer ?? "");
  };

  const save = async () => {
    if (!selected || !answer.trim()) return;
    setSaving(true);
    try {
      const updated = await answerInquiry(selected.id, answer.trim());
      setSelected(updated);
      setItems((prev) =>
        filter === "OPEN" ? prev.filter((q) => q.id !== updated.id) : prev.map((q) => (q.id === updated.id ? updated : q))
      );
    } catch (err) {
      alert(apiErrorMessage(err, "답변을 저장하지 못했습니다."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Tabs value={filter} onChange={(_, v) => { setFilter(v); setSelected(null); }} sx={{ mb: 2 }}>
        <Tab value="OPEN" label="답변 대기" />
        <Tab value="ANSWERED" label="답변 완료" />
        <Tab value="ALL" label="전체" />
      </Tabs>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "360px 1fr" }, gap: 2 }}>
        <Card variant="outlined" sx={{ maxHeight: 600, overflowY: "auto" }}>
          {loading ? (
            <Stack alignItems="center" py={4}>
              <CircularProgress size={28} />
            </Stack>
          ) : error ? (
            <Alert severity="error">{error}</Alert>
          ) : items.length === 0 ? (
            <Typography color="text.secondary" sx={{ p: 2 }}>
              해당하는 문의가 없습니다.
            </Typography>
          ) : (
            <Stack divider={<Divider />}>
              {items.map((q) => (
                <Box
                  key={q.id}
                  onClick={() => select(q)}
                  sx={{
                    p: 1.5,
                    cursor: "pointer",
                    bgcolor: selected?.id === q.id ? "rgba(12,81,255,0.08)" : undefined,
                    "&:hover": { bgcolor: "rgba(12,81,255,0.04)" },
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" spacing={1} alignItems="center">
                    <Typography fontWeight={700} noWrap>
                      #{q.id} {q.title}
                    </Typography>
                    <Chip
                      size="small"
                      label={q.status === "ANSWERED" ? "완료" : "대기"}
                      color={q.status === "ANSWERED" ? "success" : "warning"}
                    />
                  </Stack>
                  <Typography variant="caption" color="text.secondary">
                    {inquiryCategoryLabels[q.category] ?? q.category} · {q.name} · {formatDateTime(q.createdAt)}
                  </Typography>
                </Box>
              ))}
            </Stack>
          )}
        </Card>

        <Card variant="outlined" sx={{ p: 2.5 }}>
          {!selected ? (
            <Typography color="text.secondary">왼쪽에서 문의를 선택하세요.</Typography>
          ) : (
            <Stack spacing={2}>
              <Box>
                <Typography variant="h6" fontWeight={800}>
                  {selected.title}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {inquiryCategoryLabels[selected.category] ?? selected.category} · {selected.name} ({selected.email}) ·{" "}
                  {selected.userId ? `회원 #${selected.userId}` : "비회원"} · {formatDateTime(selected.createdAt)}
                </Typography>
              </Box>
              <Typography whiteSpace="pre-line" sx={{ p: 2, bgcolor: "#f8f9fb", borderRadius: 2 }}>
                {selected.content}
              </Typography>
              {selected.category === "PASSWORD_RESET" && (
                <Alert severity="info">
                  비밀번호 재설정 요청입니다. 본인 확인 후 회원 관리에서 계정을 확인하고, 안내 내용을 답변으로 남기거나 이메일로
                  회신하세요.
                </Alert>
              )}
              <TextField
                label="답변"
                multiline
                minRows={5}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                inputProps={{ maxLength: 3000 }}
                helperText={
                  selected.userId
                    ? "회원은 고객센터 > 내 문의 내역에서 답변을 확인합니다."
                    : `비회원 문의입니다. 답변 저장 후 ${selected.email}로 직접 회신해 주세요.`
                }
              />
              <Stack direction="row" spacing={1} alignItems="center">
                <Button variant="contained" onClick={save} disabled={saving || !answer.trim()}>
                  {saving ? <CircularProgress size={20} color="inherit" /> : selected.answer ? "답변 수정" : "답변 등록"}
                </Button>
                {selected.answeredAt && (
                  <Typography variant="caption" color="text.secondary">
                    마지막 답변 {formatDateTime(selected.answeredAt)}
                  </Typography>
                )}
              </Stack>
            </Stack>
          )}
        </Card>
      </Box>
    </Box>
  );
}
