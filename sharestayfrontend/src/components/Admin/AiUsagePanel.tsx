// 관리자: AI 실시간 사용량 (10초마다 새로고침)과 하루 비용 상한
import {
  Alert, Box, Button, Chip, FormControlLabel, InputAdornment, LinearProgress, Paper, Radio, RadioGroup, Stack, Table, TableBody,
  TableCell, TableHead, TableRow, TextField, Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { apiErrorMessage } from "../../lib/community";
import { clearUnlock, getUnlockToken } from "../../lib/adminUnlock";
import AdminPinDialog from "./AdminPinDialog";

type Usage = {
  day: string;
  capUsd: number;
  todayUsd: number;
  paused: boolean;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  byFeature: { feature: string; model?: string; calls: number; usd: number; inputTokens: number; outputTokens: number }[];
  days: { day: string; calls: number; usd: number }[];
  monthUsd: number;
  keyConfigured: boolean;
  enabled: boolean;
  model: string;
  generalModel: string;
  adminModel: string;
  gameModel?: string;
  byModel: { model: string; calls: number; inputTokens: number; outputTokens: number; usd: number }[];
  models: { id: string; label: string; note: string; inputUsdPerMTok: number; outputUsdPerMTok: number }[];
  lastChangedBy?: string | null;
};

/** 모델·하루 한도 바꾸기 (관리자 비밀번호 확인 후 저장) */
function AiSettingsCard({ u, onSaved }: { u: Usage; onSaved: (u: Usage) => void }) {
  const [model, setModel] = useState(u.model);
  const [generalModel, setGeneralModel] = useState(u.generalModel);
  const [adminModel, setAdminModel] = useState(u.adminModel);
  const [gameModel, setGameModel] = useState(u.gameModel ?? "qwen3.8-27b");
  const [cap, setCap] = useState(String(u.capUsd));
  const [pinOpen, setPinOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const capNum = Number(cap);
  const capValid = Number.isFinite(capNum) && capNum >= 0.1 && capNum <= 100;
  const changed = model !== u.model || generalModel !== u.generalModel || adminModel !== u.adminModel || gameModel !== (u.gameModel ?? "qwen3.8-27b") || (capValid && Math.abs(capNum - u.capUsd) > 0.001);

  const save = async (token: string) => {
    setSaving(true);
    setMsg(null);
    try {
      const { data } = await api.put<Usage>("/admin/ai/settings", { model, generalModel, adminModel, gameModel, dailyCapUsd: capNum }, { headers: { "X-Admin-Unlock": token } });
      onSaved(data);
      setMsg({ ok: true, text: "저장했어요. 바로 적용됩니다." });
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 401 || status === 403) {
        clearUnlock();
        setPinOpen(true);
      } else {
        setMsg({ ok: false, text: apiErrorMessage(err, "저장하지 못했어요.") });
      }
    } finally {
      setSaving(false);
    }
  };
  const submit = () => {
    const token = getUnlockToken();
    if (token) void save(token);
    else setPinOpen(true);
  };
  const est = (id: string) => {
    const m = u.models.find((x) => x.id === id);
    // 질문 1회 ≈ 입력 2,000 + 출력 400 토큰 가정
    return m ? (2000 * m.inputUsdPerMTok + 400 * m.outputUsdPerMTok) / 1e6 : 0;
  };

  const picker = (value: string, onChange: (v: string) => void) => (
      <RadioGroup value={value} onChange={(e) => onChange(e.target.value)}>
        {u.models.map((m) => (
          <FormControlLabel
            key={m.id}
            value={m.id}
            control={<Radio size="small" />}
            label={
              <Box>
                <Typography fontWeight={700} component="span">{m.label}</Typography>
                <Typography variant="body2" color="text.secondary" component="span"> · {m.note}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                  100만 토큰당 입력 ${m.inputUsdPerMTok} / 출력 ${m.outputUsdPerMTok} · 질문 1회 약 ${est(m.id).toFixed(4)} (약 {Math.max(1, Math.round(est(m.id) * 1400))}원)
                </Typography>
              </Box>
            }
            sx={{ alignItems: "flex-start", mb: 0.75, "& .MuiRadio-root": { pt: 0.25 } }}
          />
        ))}
      </RadioGroup>
  );

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, mt: 2.5 }}>
      <Typography fontWeight={800} sx={{ mb: 1 }}>AI 설정</Typography>
      <Typography variant="body2" fontWeight={700} sx={{ mb: 0.25 }}>사이트 AI 기능 모델</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
        AI에게 물어보기(떠 있는 도우미), 방 설명 초안, 궁합 설명, 약속서 다듬기, 메시지 사기 확인, 운영 브리핑
      </Typography>
      {picker(model, setModel)}
      <Typography variant="body2" fontWeight={700} sx={{ mt: 2, mb: 0.25 }}>범용 AI 비서 모델</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
        회원이 일상 질문에 쓰는 AI 비서 화면(/ai)
      </Typography>
      {picker(generalModel, setGeneralModel)}
      <Typography variant="body2" fontWeight={700} sx={{ mt: 2, mb: 0.25 }}>운영진 AI 비서 모델</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
        관리자가 /ai 에서 쓰는 AI 비서. 파일 첨부와 모든 도구·스킬(웹 검색·코드 실행·엑셀·워드 등)을 AI가 알아서 쓰고, 횟수 제한은 없어요(하루 비용 한도만 적용). 복잡한 작업은 Sonnet·Opus가 더 잘해요.
      </Typography>
      {picker(adminModel, setAdminModel)}
      <Typography variant="body2" fontWeight={700} sx={{ mt: 2, mb: 0.25 }}>미니게임 AI 모델</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
        좀비 하우스(/game/)의 무전기 관리인 한마디·보너스 미션. 로그인 없이 누구나 쓰므로 비용 없는 Qwen을 권장해요(IP당 10분 30회 제한).
      </Typography>
      {picker(gameModel, setGameModel)}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }} sx={{ mt: 1 }}>
        <TextField
          size="small"
          label="하루 비용 한도"
          type="number"
          value={cap}
          onChange={(e) => setCap(e.target.value)}
          error={!capValid}
          helperText={capValid ? `약 ${Math.round(capNum * 1400).toLocaleString()}원 · 한국 시간 자정에 초기화` : "$0.1 ~ $100 사이로 입력하세요"}
          InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
          inputProps={{ min: 0.1, max: 100, step: 0.5 }}
          sx={{ width: { sm: 220 } }}
        />
        <Box sx={{ flex: 1 }} />
        <Button variant="contained" disabled={!changed || !capValid || saving} onClick={submit}>
          {saving ? "저장 중…" : "저장 (관리자 비밀번호 확인)"}
        </Button>
      </Stack>
      {[[model, u.model], [generalModel, u.generalModel], [adminModel, u.adminModel], [gameModel, u.gameModel ?? "qwen3.8-27b"]].some(([next, cur]) => next !== cur && !CHEAP_MODELS.includes(next)) && (
        <Alert severity="warning" sx={{ mt: 1.5 }}>
          더 비싼 모델은 같은 하루 한도에서 처리할 수 있는 질문 수가 줄어요. 한도를 함께 확인해 주세요.
        </Alert>
      )}
      {msg && <Alert severity={msg.ok ? "success" : "error"} sx={{ mt: 1.5 }}>{msg.text}</Alert>}
      {u.lastChangedBy && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>마지막 변경: {u.lastChangedBy}</Typography>}
      <GithubSkills />
      <AdminPinDialog
        open={pinOpen}
        purpose="AI 모델·하루 한도 변경"
        onClose={() => setPinOpen(false)}
        onUnlocked={(t) => {
          setPinOpen(false);
          void save(t);
        }}
      />
    </Paper>
  );
}

const FEATURE: Record<string, string> = {
  chat: "AI에게 물어보기",
  "room-draft": "방 등록 초안",
  compat: "룸메이트 궁합",
  agreement: "약속서 다듬기",
  briefing: "운영 브리핑",
  general: "AI 비서(범용)",
  "admin-chat": "AI 비서(운영진)",
  "scam-check": "메시지 사기 점검",
  game: "미니게임 무전기 관리인",
};
const usd = (v: number) => `$${v.toFixed(v < 1 ? 4 : 2)}`;
const krw = (v: number) => `약 ${Math.round(v * 1400).toLocaleString()}원`;

/** 이 모델로 바꿀 때는 비용 경고를 띄우지 않는다 */
const CHEAP_MODELS = ["claude-haiku-5-5", "qwen3.8-27b"];

export default function AiUsagePanel() {
  const [u, setU] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState<Date | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .get<Usage>("/admin/ai/usage")
        .then(({ data }) => {
          if (!alive) return;
          setU(data);
          setAt(new Date());
          setError(null);
        })
        .catch((err) => {
          if (alive) setError(apiErrorMessage(err, "사용량을 불러오지 못했어요."));
        });
    void load();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 10000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!u) return <LinearProgress />;

  const modelLabel = (id: string) => u.models.find((x) => x.id === id)?.label ?? id;
  const pct = u.paused || u.capUsd <= 0 ? 100 : Math.min(100, (u.todayUsd / u.capUsd) * 100);
  const status = !u.keyConfigured
    ? { label: "API 키 없음 · 꺼짐", color: "default" as const }
    : u.paused
      ? { label: "오늘 한도 도달 · 자정까지 멈춤", color: "error" as const }
      : { label: "작동 중", color: "success" as const };
  const maxDay = Math.max(...u.days.map((d) => d.usd), u.capUsd * 0.1);

  return (
    <Paper sx={{ p: { xs: 2, md: 3 }, borderRadius: 3 }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }} sx={{ mb: 2 }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="h6" fontWeight={800}>AI 실시간 사용량</Typography>
          <Typography variant="caption" color="text.secondary">
            사이트 {modelLabel(u.model)} · AI 비서 {modelLabel(u.generalModel)} · 운영진 {modelLabel(u.adminModel)} · 게임 {modelLabel(u.gameModel ?? "qwen3.8-27b")} · 오늘({u.day}, 한국 시간) · 10초마다 갱신{at ? ` · 마지막 ${at.toLocaleTimeString()}` : ""}
          </Typography>
        </Box>
        <Chip label={status.label} color={status.color} sx={{ fontWeight: 700 }} />
      </Stack>

      {!u.keyConfigured && (
        <Alert severity="info" sx={{ mb: 2 }}>
          API 키가 아직 등록되지 않았어요. Render → 백엔드 서비스 → Environment에 <b>ANTHROPIC_API_KEY</b>를 넣으면 자동으로 켜집니다.
        </Alert>
      )}

      <Stack direction="row" justifyContent="space-between" alignItems="baseline" flexWrap="wrap" useFlexGap>
        <Typography variant="h4" fontWeight={800} color={u.paused ? "error.main" : "text.primary"}>
          {usd(u.todayUsd)}
          <Typography component="span" color="text.secondary" sx={{ ml: 1 }}>/ 하루 상한 {usd(u.capUsd)}</Typography>
        </Typography>
        <Typography color="text.secondary">{krw(u.todayUsd)}</Typography>
      </Stack>
      <LinearProgress
        variant="determinate"
        value={pct}
        color={pct >= 100 ? "error" : pct >= 80 ? "warning" : "primary"}
        sx={{ height: 10, borderRadius: 5, my: 1 }}
        aria-label="오늘 사용 비용"
      />
      <Typography variant="body2" color="text.secondary">
        오늘 {u.calls.toLocaleString()}회 호출 · 입력 {u.inputTokens.toLocaleString()} / 출력 {u.outputTokens.toLocaleString()} 토큰 · 이번 달 {usd(u.monthUsd)}
      </Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
        상한에 닿으면 모든 AI 기능이 자정(한국 시간)까지 멈추고 다른 기능은 그대로 동작해요. 비용은 토큰 수 × 정가로 계산한 추정치라 실제 청구서와 조금 다를 수 있어요.
      </Typography>

      {u.byFeature.length > 0 && (
        <Table size="small" sx={{ mt: 2 }}>
          <TableHead>
            <TableRow>
              <TableCell>기능</TableCell>
              <TableCell align="right">호출</TableCell>
              <TableCell align="right">토큰 (입력/출력)</TableCell>
              <TableCell align="right">비용</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {[...u.byFeature].sort((a, b) => b.usd - a.usd).map((f) => (
              <TableRow key={`${f.feature}-${f.model}`}>
                <TableCell>
                  {FEATURE[f.feature] ?? f.feature}
                  {f.model && <Typography component="span" variant="caption" color="text.secondary"> · {modelLabel(f.model)}</Typography>}
                </TableCell>
                <TableCell align="right">{f.calls.toLocaleString()}</TableCell>
                <TableCell align="right">{f.inputTokens.toLocaleString()} / {f.outputTokens.toLocaleString()}</TableCell>
                <TableCell align="right">{usd(f.usd)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {u.byModel?.length > 0 && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="body2" fontWeight={700} sx={{ mb: 0.5 }}>오늘 실제로 답한 모델 (API 응답 기준)</Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>모델</TableCell>
                <TableCell align="right">호출</TableCell>
                <TableCell align="right">토큰 (입력/출력)</TableCell>
                <TableCell align="right">비용</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {u.byModel.map((m) => (
                <TableRow key={m.model}>
                  <TableCell>{modelLabel(m.model)}</TableCell>
                  <TableCell align="right">{m.calls}</TableCell>
                  <TableCell align="right">{m.inputTokens.toLocaleString()} / {m.outputTokens.toLocaleString()}</TableCell>
                  <TableCell align="right">{usd(m.usd)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}

      <AiSettingsCard key={`${u.model}-${u.generalModel}-${u.adminModel}-${u.gameModel}-${u.capUsd}`} u={u} onSaved={setU} />

      {u.days.length > 0 && (
        <Box sx={{ mt: 2.5 }}>
          <Typography variant="body2" fontWeight={700} sx={{ mb: 1 }}>최근 14일</Typography>
          <Stack spacing={0.5}>
            {u.days.slice(-14).map((d) => (
              <Stack key={d.day} direction="row" spacing={1} alignItems="center">
                <Typography variant="caption" sx={{ width: 44, color: "text.secondary" }}>{d.day.slice(5)}</Typography>
                <Box sx={{ flex: 1, bgcolor: "#eef2f7", borderRadius: 1, height: 12 }}>
                  <Box sx={{ width: `${Math.min(100, (d.usd / maxDay) * 100)}%`, bgcolor: d.usd >= u.capUsd ? "error.main" : "primary.main", height: 12, borderRadius: 1 }} />
                </Box>
                <Typography variant="caption" sx={{ width: 110, textAlign: "right" }}>{usd(d.usd)} · {d.calls}회</Typography>
              </Stack>
            ))}
          </Stack>
        </Box>
      )}
    </Paper>
  );
}

type GhResult = { source?: string; at?: string; error?: string; skills?: { name: string; result: string }[] };

/** GitHub(anthropics/skills)의 공식 예제 스킬을 운영진 AI 비서용으로 등록 */
function GithubSkills() {
  const [res, setRes] = useState<GhResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.get<GhResult>("/admin/ai/skills/github").then((r) => setRes(r.data)).catch(() => undefined);
  }, []);
  const run = async (token: string) => {
    setBusy(true);
    setErr(null);
    try {
      const { data } = await api.post<GhResult>("/admin/ai/skills/github", null, { headers: { "X-Admin-Unlock": token }, timeout: 180000 });
      setRes(data);
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if (status === 401 || status === 403) {
        clearUnlock();
        setPinOpen(true);
      } else setErr(apiErrorMessage(e, "가져오지 못했어요."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Box sx={{ mt: 2, pt: 2, borderTop: 1, borderColor: "divider" }} data-testid="github-skills">
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="body2" fontWeight={700}>GitHub 스킬 (anthropics/skills)</Typography>
          <Typography variant="caption" color="text.secondary">
            사내 글쓰기(internal-comms), 테마(theme-factory), 웹 화면(frontend-design), 포스터 디자인(canvas-design)을 운영진 AI 비서에 등록해요. 서버가 켜질 때 없는 것만 자동으로 등록돼요.
          </Typography>
        </Box>
        <Button
          variant="outlined"
          size="small"
          disabled={busy}
          onClick={() => {
            const t = getUnlockToken();
            if (t) void run(t);
            else setPinOpen(true);
          }}
        >
          {busy ? "가져오는 중…" : "GitHub에서 가져오기"}
        </Button>
      </Stack>
      {res?.skills && (
        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
          {res.skills.map((k) => (
            <Chip key={k.name} size="small" variant="outlined" color={k.result.startsWith("실패") ? "error" : "default"} label={`${k.name}: ${k.result}`} />
          ))}
        </Stack>
      )}
      {res?.error && !err && (
        <Alert severity="warning" sx={{ mt: 1 }}>
          마지막 자동 등록이 실패했어요: {res.error}. "GitHub에서 가져오기"로 다시 시도할 수 있어요.
        </Alert>
      )}
      {!res?.skills && !res?.error && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>아직 등록 결과가 없어요 (서버가 켜진 뒤 자동 등록 중이거나 아직 시도하지 않았어요).</Typography>
      )}
      {err && <Alert severity="error" sx={{ mt: 1 }}>{err}</Alert>}
      <AdminPinDialog
        open={pinOpen}
        purpose="GitHub 스킬 등록"
        onClose={() => setPinOpen(false)}
        onUnlocked={(t) => {
          setPinOpen(false);
          void run(t);
        }}
      />
    </Box>
  );
}
