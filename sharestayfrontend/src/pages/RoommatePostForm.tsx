// src/pages/RoommatePostForm.tsx
// 룸메이트 구해요 글 쓰기·수정
import {
  Alert, Box, Button, Chip, Container, MenuItem, Paper, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from "@mui/material";
import Grid from "@mui/material/Unstable_Grid2";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import { useAuth } from "../auth/useAuth";
import { parseLifestyle } from "../lib/compatibility";
import { provinceDistrictMap } from "../lib/regions";
import { apiErrorMessage } from "../lib/community";
import {
  createRoommatePost, fetchRoommatePost, KIND_HINT, KIND_LABEL, updateRoommatePost, type PostInput, type PostKind,
} from "../lib/roommates";

const LIFESTYLE = ["금연", "흡연", "조용한 생활", "사교적", "청소 자주", "요리 자주", "늦게 귀가", "일찍 기상", "운동 좋아함", "음악 감상", "게임", "독서"];
const AGES = ["", "20대", "30대", "40대", "50대 이상"];
const toMoney = (v: string) => {
  const n = Number(v.replace(/[,\s원₩]/g, ""));
  return v.trim() && Number.isFinite(n) ? Math.round(n) : null;
};

export default function RoommatePostForm() {
  const { code } = useParams();
  const editing = Boolean(code);
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = (user?.roles ?? (user?.role ? [user.role] : [])).includes("ADMIN");
  const [kind, setKind] = useState<PostKind>("TOGETHER");
  const [title, setTitle] = useState("");
  const [intro, setIntro] = useState("");
  const [regions, setRegions] = useState<string[]>([]);
  const [province, setProvince] = useState("서울");
  const [district, setDistrict] = useState("");
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [moveIn, setMoveIn] = useState("");
  const [stayMonths, setStayMonths] = useState("");
  const [myGender, setMyGender] = useState("");
  const [myAge, setMyAge] = useState("");
  const [preferredGender, setPreferredGender] = useState("");
  const [lifestyle, setLifestyle] = useState<string[]>(() => parseLifestyle(user?.lifeStyle).filter((t) => LIFESTYLE.includes(t)));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!code) return;
    fetchRoommatePost(code)
      .then((p) => {
        // 작성자 본인 또는 운영진만 수정할 수 있다
        if (!p.mine && !isAdmin) {
          navigate(`/roommates/${code}`, { replace: true });
          return;
        }
        setKind(p.kind);
        setTitle(p.title);
        setIntro(p.intro);
        setRegions(p.regions);
        setBudgetMin(p.budgetMin != null ? String(p.budgetMin) : "");
        setBudgetMax(p.budgetMax != null ? String(p.budgetMax) : "");
        setMoveIn(p.moveIn ?? "");
        setStayMonths(p.stayMonths ? String(p.stayMonths) : "");
        setMyGender(p.myGender ?? "");
        setMyAge(p.myAge ?? "");
        setPreferredGender(p.preferredGender ?? "");
        setLifestyle(p.lifestyle);
      })
      .catch((err) => setError(apiErrorMessage(err, "글을 불러오지 못했어요.")));
  }, [code, navigate, isAdmin]);

  const addRegion = () => {
    const r = [province, district].filter(Boolean).join(" ");
    if (!r || regions.includes(r) || regions.length >= 5) return;
    setRegions([...regions, r]);
  };

  const submit = async () => {
    setError(null);
    if (intro.trim().length < 20) return setError("자기소개를 20자 이상 써 주세요.");
    const input: PostInput = {
      kind, title: title.trim(), intro: intro.trim(), regions,
      budgetMin: toMoney(budgetMin), budgetMax: toMoney(budgetMax),
      moveIn: moveIn.trim() || null, stayMonths: stayMonths ? Number(stayMonths) : null,
      myGender: myGender || null, myAge: myAge || null, preferredGender: preferredGender || null, lifestyle,
    };
    setBusy(true);
    try {
      const p = editing ? await updateRoommatePost(code!, input) : await createRoommatePost(input);
      navigate(`/roommates/${p.code}`, { replace: true });
    } catch (err) {
      setError(apiErrorMessage(err, "글을 저장하지 못했어요."));
      setBusy(false);
    }
  };

  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <SiteHeader activePath="/roommates" />
      <Container maxWidth="md" sx={{ py: { xs: 3, md: 5 }, flex: 1 }}>
        <Typography variant="h4" fontWeight={800} sx={{ mb: 0.5 }}>{editing ? "글 수정" : "룸메이트 구하는 글 쓰기"}</Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          연락처·계좌번호는 쓰지 마세요. 연락은 사이트 메시지로 받을 수 있어요.
        </Typography>
        <Paper sx={{ p: { xs: 2.5, md: 4 }, borderRadius: 4 }}>
          <Stack spacing={3}>
            <Box>
              <Typography fontWeight={800} sx={{ mb: 1 }}>어떤 룸메이트를 찾나요?</Typography>
              <ToggleButtonGroup exclusive value={kind} onChange={(_, v) => v && setKind(v)} color="primary" sx={{ flexWrap: "wrap" }}>
                {(["TOGETHER", "NEED_ROOM"] as PostKind[]).map((k) => (
                  <ToggleButton key={k} value={k} sx={{ px: 2.5, fontWeight: 700 }}>{KIND_LABEL[k]}</ToggleButton>
                ))}
              </ToggleButtonGroup>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>{KIND_HINT[kind]}</Typography>
            </Box>
            <TextField label="제목" value={title} onChange={(e) => setTitle(e.target.value)} inputProps={{ maxLength: 100 }}
              placeholder="예: 마포·신촌 근처에서 같이 투룸 구할 여성 룸메이트 찾아요" fullWidth />
            <TextField label="자기소개" value={intro} onChange={(e) => setIntro(e.target.value)} multiline minRows={6}
              inputProps={{ maxLength: 2000 }} helperText={`${intro.length}/2000 · 직업·생활 시간·원하는 생활 방식을 적으면 좋아요`} fullWidth />

            <Box>
              <Typography fontWeight={800} sx={{ mb: 1 }}>희망 지역 (최대 5곳)</Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <TextField select size="small" label="시·도" value={province} onChange={(e) => { setProvince(e.target.value); setDistrict(""); }} sx={{ minWidth: 120 }}>
                  {Object.keys(provinceDistrictMap).map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}
                </TextField>
                <TextField select size="small" label="시·군·구" value={district} onChange={(e) => setDistrict(e.target.value)} sx={{ minWidth: 140 }}>
                  <MenuItem value="">전체</MenuItem>
                  {(provinceDistrictMap[province] ?? []).map((d) => <MenuItem key={d} value={d}>{d}</MenuItem>)}
                </TextField>
                <Button variant="outlined" onClick={addRegion} disabled={regions.length >= 5}>추가</Button>
              </Stack>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                {regions.length === 0 && <Typography variant="caption" color="text.secondary">비워 두면 '지역 무관'으로 보여요.</Typography>}
                {regions.map((r) => <Chip key={r} label={r} onDelete={() => setRegions(regions.filter((x) => x !== r))} />)}
              </Stack>
            </Box>

            <Grid container spacing={2}>
              <Grid xs={6}><TextField label="월 예산 최소 (원)" value={budgetMin} onChange={(e) => setBudgetMin(e.target.value)} placeholder="300,000" fullWidth inputProps={{ inputMode: "numeric" }} /></Grid>
              <Grid xs={6}><TextField label="월 예산 최대 (원)" value={budgetMax} onChange={(e) => setBudgetMax(e.target.value)} placeholder="600,000" fullWidth inputProps={{ inputMode: "numeric" }} /></Grid>
              <Grid xs={6}><TextField label="입주 시기" value={moveIn} onChange={(e) => setMoveIn(e.target.value)} placeholder="예: 12월 초, 바로 가능" fullWidth inputProps={{ maxLength: 40 }} /></Grid>
              <Grid xs={6}>
                <TextField select label="거주 기간" value={stayMonths} onChange={(e) => setStayMonths(e.target.value)} fullWidth>
                  <MenuItem value="">정하지 않음</MenuItem>
                  {[3, 6, 12, 24].map((m) => <MenuItem key={m} value={String(m)}>{m}개월 정도</MenuItem>)}
                </TextField>
              </Grid>
              <Grid xs={4}>
                <TextField select label="내 성별" value={myGender} onChange={(e) => setMyGender(e.target.value)} fullWidth>
                  <MenuItem value="">밝히지 않음</MenuItem><MenuItem value="FEMALE">여성</MenuItem><MenuItem value="MALE">남성</MenuItem>
                </TextField>
              </Grid>
              <Grid xs={4}>
                <TextField select label="내 연령대" value={myAge} onChange={(e) => setMyAge(e.target.value)} fullWidth>
                  {AGES.map((a) => <MenuItem key={a} value={a}>{a || "밝히지 않음"}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid xs={4}>
                <TextField select label="원하는 룸메이트" value={preferredGender} onChange={(e) => setPreferredGender(e.target.value)} fullWidth>
                  <MenuItem value="">상관없음</MenuItem><MenuItem value="FEMALE">여성</MenuItem><MenuItem value="MALE">남성</MenuItem>
                </TextField>
              </Grid>
            </Grid>

            <Box>
              <Typography fontWeight={800} sx={{ mb: 1 }}>내 생활 패턴 (생활 궁합 계산에 쓰여요)</Typography>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {LIFESTYLE.map((t) => {
                  const on = lifestyle.includes(t);
                  return (
                    <Chip key={t} label={t} clickable color={on ? "primary" : "default"} variant={on ? "filled" : "outlined"}
                      onClick={() => setLifestyle(on ? lifestyle.filter((x) => x !== t) : [...lifestyle, t])} />
                  );
                })}
              </Stack>
            </Box>

            {error && <Alert severity="error">{error}</Alert>}
            <Stack direction="row" spacing={1} justifyContent="flex-end">
              <Button onClick={() => navigate(-1)} disabled={busy}>취소</Button>
              <Button variant="contained" size="large" onClick={submit} disabled={busy || !title.trim() || !intro.trim()}>
                {editing ? "수정 완료" : "글 올리기"}
              </Button>
            </Stack>
          </Stack>
        </Paper>
      </Container>
      <SiteFooter />
    </Box>
  );
}
