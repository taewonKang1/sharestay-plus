// 미니게임 난이도 설정 (운영진 전용). 항목·범위는 서버가 정하고, 여기서는 입력 칸만 그린다.
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Paper,
  Slider,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { apiErrorMessage } from "../../lib/community";

type Field = {
  key: string;
  group: string;
  label: string;
  help: string;
  type: "num" | "list";
  min: number;
  max: number;
  step: number;
  def: number;
  size: number;
};

type Values = Record<string, number | number[]>;

type ConfigResponse = {
  game: string;
  title: string;
  fields: Field[];
  values: Values;
  updatedAt: string | null;
  updatedBy: string | null;
};

const GAMES = [
  { key: "zombie", title: "좀비 하우스", href: "/game/" },
  { key: "racing", title: "칼치기 러시", href: "/game/race/" },
];

function clamp(f: Field, v: number) {
  if (Number.isNaN(v)) return f.def;
  return Math.min(f.max, Math.max(f.min, v));
}

function NumField({ f, value, onChange }: { f: Field; value: number; onChange: (v: number) => void }) {
  const changed = Math.abs(value - f.def) > 1e-9;
  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={1}>
        <Typography variant="body2" fontWeight={600} sx={{ flex: 1 }}>
          {f.label}
        </Typography>
        {changed && <Chip size="small" color="warning" label={`기본 ${f.def}`} onClick={() => onChange(f.def)} />}
        <TextField
          size="small"
          type="number"
          value={value}
          inputProps={{ min: f.min, max: f.max, step: f.step, "aria-label": f.label }}
          onChange={(e) => onChange(clamp(f, parseFloat(e.target.value)))}
          sx={{ width: 110 }}
        />
      </Stack>
      <Slider
        size="small"
        value={value}
        min={f.min}
        max={f.max}
        step={f.step}
        onChange={(_e, v) => onChange(v as number)}
        valueLabelDisplay="auto"
        aria-label={f.label}
      />
      {f.help && (
        <Typography variant="caption" color="text.secondary">
          {f.help} · 범위 {f.min}~{f.max}
        </Typography>
      )}
    </Box>
  );
}

function ListField({ f, value, onChange }: { f: Field; value: number[]; onChange: (v: number[]) => void }) {
  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={1} mb={1}>
        <Typography variant="body2" fontWeight={600} sx={{ flex: 1 }}>
          {f.label}
        </Typography>
        <Button size="small" onClick={() => onChange(value.map(() => f.def))}>
          모두 {f.def}
        </Button>
      </Stack>
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(84px, 1fr))", gap: 1 }}>
        {value.map((v, i) => (
          <TextField
            key={i}
            size="small"
            type="number"
            label={`${i + 1}일`}
            value={v}
            inputProps={{ min: f.min, max: f.max, step: f.step }}
            onChange={(e) => {
              const next = value.slice();
              next[i] = clamp(f, parseFloat(e.target.value));
              onChange(next);
            }}
          />
        ))}
      </Box>
      {f.help && (
        <Typography variant="caption" color="text.secondary">
          {f.help} · 범위 {f.min}~{f.max}
        </Typography>
      )}
    </Box>
  );
}

export default function GameConfigPanel() {
  const [game, setGame] = useState("zombie");
  const [cfg, setCfg] = useState<ConfigResponse | null>(null);
  const [values, setValues] = useState<Values>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setCfg(null);
    setMsg(null);
    api
      .get<ConfigResponse>(`/admin/game-config/${game}`)
      .then((r) => {
        if (!alive) return;
        setCfg(r.data);
        setValues(r.data.values);
      })
      .catch((e) => alive && setMsg({ ok: false, text: apiErrorMessage(e, "요청에 실패했어요.") }));
    return () => {
      alive = false;
    };
  }, [game]);

  const groups = useMemo(() => {
    const m = new Map<string, Field[]>();
    (cfg?.fields ?? []).forEach((f) => m.set(f.group, [...(m.get(f.group) ?? []), f]));
    return [...m.entries()];
  }, [cfg]);

  const dirty = cfg ? JSON.stringify(values) !== JSON.stringify(cfg.values) : false;

  const save = async () => {
    setBusy(true);
    try {
      const { data } = await api.put<ConfigResponse>(`/admin/game-config/${game}`, values);
      setCfg(data);
      setValues(data.values);
      setMsg({ ok: true, text: "저장했어요. 게임을 새로 시작하면 적용됩니다." });
    } catch (e) {
      setMsg({ ok: false, text: apiErrorMessage(e, "요청에 실패했어요.") });
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!window.confirm("이 게임의 난이도를 모두 기본값으로 되돌릴까요?")) return;
    setBusy(true);
    try {
      const { data } = await api.delete<ConfigResponse>(`/admin/game-config/${game}`);
      setCfg(data);
      setValues(data.values);
      setMsg({ ok: true, text: "기본값으로 되돌렸어요." });
    } catch (e) {
      setMsg({ ok: false, text: apiErrorMessage(e, "요청에 실패했어요.") });
    } finally {
      setBusy(false);
    }
  };

  const current = GAMES.find((g) => g.key === game)!;

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "center" }}>
        <ToggleButtonGroup exclusive size="small" value={game} onChange={(_e, v) => v && setGame(v)}>
          {GAMES.map((g) => (
            <ToggleButton key={g.key} value={g.key}>
              {g.title}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Box sx={{ flex: 1 }} />
        <Button size="small" href={current.href} target="_blank" rel="noopener">
          게임 열기
        </Button>
        <Button size="small" color="inherit" onClick={reset} disabled={busy || !cfg}>
          기본값으로
        </Button>
        <Button variant="contained" onClick={save} disabled={busy || !dirty}>
          저장
        </Button>
      </Stack>

      <Typography variant="body2" color="text.secondary">
        배율 1 = 기본. 저장하면 모든 플레이어의 다음 판부터 적용됩니다.
        {cfg?.updatedAt && ` 마지막 변경: ${new Date(cfg.updatedAt).toLocaleString("ko-KR")}${cfg.updatedBy ? ` (${cfg.updatedBy})` : ""}`}
      </Typography>

      {msg && <Alert severity={msg.ok ? "success" : "error"}>{msg.text}</Alert>}

      {groups.map(([group, fs]) => (
        <Paper key={group} variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle1" fontWeight={700} mb={1}>
            {group}
          </Typography>
          <Divider sx={{ mb: 2 }} />
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, columnGap: 4, rowGap: 2 }}>
            {fs.map((f) =>
              f.type === "list" ? (
                <Box key={f.key} sx={{ gridColumn: "1 / -1" }}>
                  <ListField f={f} value={(values[f.key] as number[]) ?? []} onChange={(v) => setValues({ ...values, [f.key]: v })} />
                </Box>
              ) : (
                <NumField key={f.key} f={f} value={(values[f.key] as number) ?? f.def} onChange={(v) => setValues({ ...values, [f.key]: v })} />
              ),
            )}
          </Box>
        </Paper>
      ))}
    </Stack>
  );
}
