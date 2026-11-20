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
  MenuItem,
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
import { api } from "../lib/api";
import { clearUnlock, getUnlockToken } from "../lib/adminUnlock";
import AdminPinDialog from "../components/Admin/AdminPinDialog";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";

type Draft = { id: number; draft: string | null; answeredByAi: boolean };
const AUTO_LABEL: Record<string, string> = {
  OFF: "끔 (운영진이 직접 답변)",
  DRAFT: "새 문의가 오면 AI 초안만 자동으로 만들기",
  SEND: "새 문의가 오면 AI가 바로 답변 보내기",
};

export default function AdminInquiries() {
  const [filter, setFilter] = useState<"OPEN" | "ANSWERED" | "ALL">("OPEN");
  const [items, setItems] = useState<SupportInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SupportInquiry | null>(null);
  const [answer, setAnswer] = useState("");
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [drafting, setDrafting] = useState(false);
  const [autoMode, setAutoMode] = useState<string>("OFF");
  const [pendingMode, setPendingMode] = useState<string | null>(null);
  const [aiMsg, setAiMsg] = useState<string | null>(null);

  const loadDrafts = useCallback(() => {
    api
      .get<Draft[]>("/admin/ai/inquiries/drafts")
      .then((r) => setDrafts(Object.fromEntries(r.data.map((d) => [d.id, d]))))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    loadDrafts();
    api.get<{ mode: string }>("/admin/ai/inquiries/auto").then((r) => setAutoMode(r.data.mode)).catch(() => undefined);
  }, [loadDrafts]);

  const changeAuto = async (mode: string, token: string) => {
    try {
      const { data } = await api.put<{ mode: string }>("/admin/ai/inquiries/auto", { mode }, { headers: { "X-Admin-Unlock": token } });
      setAutoMode(data.mode);
      setAiMsg(`자동 답변: ${AUTO_LABEL[data.mode]}`);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 401 || status === 403) {
        clearUnlock();
        setPendingMode(mode);
      } else setAiMsg(apiErrorMessage(err, "설정을 바꾸지 못했습니다."));
    }
  };
  const requestAuto = (mode: string) => {
    const t = getUnlockToken();
    if (t) void changeAuto(mode, t);
    else setPendingMode(mode);
  };

  const makeDraft = async () => {
    if (!selected) return;
    setDrafting(true);
    try {
      const { data } = await api.post<{ draft: string }>(`/admin/ai/inquiries/${selected.id}/draft`, null, { timeout: 120000 });
      setAnswer(data.draft);
      setDrafts((d) => ({ ...d, [selected.id]: { id: selected.id, draft: data.draft, answeredByAi: false } }));
    } catch (err) {
      alert(apiErrorMessage(err, "AI 초안을 만들지 못했습니다."));
    } finally {
      setDrafting(false);
    }
  };
  const draftAll = async () => {
    try {
      const { data } = await api.post<{ started: number }>("/admin/ai/inquiries/draft-open");
      setAiMsg(data.started > 0 ? `답변 대기 문의 ${data.started}개의 AI 초안을 만드는 중입니다. 잠시 뒤 목록을 새로 보면 반영됩니다.` : "초안을 만들 답변 대기 문의가 없습니다.");
      if (data.started > 0) window.setTimeout(loadDrafts, 20000);
    } catch (err) {
      setAiMsg(apiErrorMessage(err, "AI 초안을 시작하지 못했습니다."));
    }
  };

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
    setAnswer(q.answer ?? drafts[q.id]?.draft ?? "");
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
      <Card variant="outlined" sx={{ p: 2, mb: 2, borderColor: "#d9ccff", bgcolor: "#faf8ff" }} data-testid="inquiry-ai-panel">
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "center" }}>
          <AutoAwesomeRoundedIcon sx={{ color: "#7c4dff" }} />
          <Box sx={{ flex: 1 }}>
            <Typography fontWeight={800}>AI 답변</Typography>
            <Typography variant="caption" color="text.secondary">
              운영진 AI 비서 모델이 문의를 읽고(필요하면 방 정보 확인) 답변을 씁니다. 문의 내용은 외부 입력이라 회원 정보 같은 관리자 데이터는 보지 않아요. AI 비서 화면에서 "답변 대기 문의 처리해 줘"라고 해도 됩니다.
            </Typography>
          </Box>
          <TextField select size="small" label="자동 답변" value={autoMode} onChange={(e) => requestAuto(e.target.value)} sx={{ minWidth: 300 }} data-testid="inquiry-auto-mode">
            {Object.entries(AUTO_LABEL).map(([k, v]) => (
              <MenuItem key={k} value={k}>{v}</MenuItem>
            ))}
          </TextField>
          <Button variant="outlined" onClick={draftAll} sx={{ whiteSpace: "nowrap" }}>대기 문의 전체 초안</Button>
        </Stack>
        {autoMode === "SEND" && <Alert severity="warning" sx={{ mt: 1 }}>새 문의에 AI 답변이 운영진 확인 없이 바로 나갑니다. 답변 완료 탭에서 "AI 자동 답변" 표시로 확인하세요.</Alert>}
        {aiMsg && <Alert severity="info" sx={{ mt: 1 }} onClose={() => setAiMsg(null)}>{aiMsg}</Alert>}
      </Card>
      <AdminPinDialog
        open={Boolean(pendingMode)}
        purpose="고객 문의 자동 답변 설정 변경"
        onClose={() => setPendingMode(null)}
        onUnlocked={(t) => {
          const m = pendingMode;
          setPendingMode(null);
          if (m) void changeAuto(m, t);
        }}
      />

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
                    {drafts[q.id]?.answeredByAi && <Chip size="small" variant="outlined" color="secondary" label="AI 자동 답변" />}
                    {q.status !== "ANSWERED" && drafts[q.id]?.draft && <Chip size="small" variant="outlined" color="secondary" label="AI 초안" />}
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
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Button variant="outlined" color="secondary" startIcon={drafting ? <CircularProgress size={16} /> : <AutoAwesomeRoundedIcon />} onClick={makeDraft} disabled={drafting} data-testid="inquiry-ai-draft">
                  {drafting ? "AI가 쓰는 중…" : answer.trim() ? "AI로 다시 쓰기" : "AI 답변 초안"}
                </Button>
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
