// src/pages/Roommates.tsx
// 룸메이트 구해요: 방이 없어도 같이 살 사람·같이 방 구할 사람을 찾는다
import { logSearch } from "../lib/activityLog";
import {
  Alert, Box, Button, Chip, CircularProgress, Container, MenuItem, Paper, Stack, Tab, Tabs, TextField, Typography,
} from "@mui/material";
import Grid from "@mui/material/Unstable_Grid2";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import { useEffect, useMemo, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import PostCard from "../components/Roommates/PostCard";
import { useAuth } from "../auth/useAuth";
import { computeCompatibility } from "../lib/compatibility";
import { provinceDistrictMap } from "../lib/regions";
import { apiErrorMessage } from "../lib/community";
import { fetchMyRoommatePosts, fetchRoommatePosts, type PostKind, type RoommatePost } from "../lib/roommates";

const BUDGETS = [
  { v: 0, label: "예산 전체" },
  { v: 300000, label: "30만원 이하" },
  { v: 500000, label: "50만원 이하" },
  { v: 700000, label: "70만원 이하" },
  { v: 1000000, label: "100만원 이하" },
];

export default function Roommates() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [posts, setPosts] = useState<RoommatePost[] | null>(null);
  const [mine, setMine] = useState<RoommatePost[]>([]);
  const [error, setError] = useState<string | null>(null);
  const kind = (params.get("kind") as PostKind | "MINE" | null) ?? "ALL";
  const province = params.get("province") ?? "";
  const district = params.get("district") ?? "";
  const budget = Number(params.get("budget") || 0);
  const gender = params.get("gender") ?? "";
  const sort = params.get("sort") ?? (user?.lifeStyle ? "compat" : "recent");

  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k === "province") next.delete("district");
    setParams(next, { replace: true });
  };

  useEffect(() => {
    fetchRoommatePosts()
      .then(setPosts)
      .catch((err) => setError(apiErrorMessage(err, "글을 불러오지 못했어요.")));
  }, []);
  useEffect(() => {
    if (user) fetchMyRoommatePosts().then(setMine).catch(() => undefined);
  }, [user]);

  const shown = useMemo(() => {
    const source = kind === "MINE" ? mine : posts ?? [];
    const region = [province, district].filter(Boolean).join(" ");
    const list = source
      .filter((p) => kind === "ALL" || kind === "MINE" || p.kind === kind)
      .filter((p) => !region || p.regions.length === 0 || p.regions.some((r) => r.startsWith(region) || region.startsWith(r)))
      .filter((p) => !budget || p.budgetMin == null || p.budgetMin <= budget)
      .filter((p) => !gender || !p.myGender || p.myGender === "ANY" || p.myGender === gender)
      .map((p) => ({ p, compat: user && !p.mine ? computeCompatibility(user.lifeStyle, p.lifestyle.length ? p.lifestyle : p.authorLifestyle) : null }));
    if (sort === "compat") list.sort((a, b) => (b.compat?.score ?? -1) - (a.compat?.score ?? -1));
    return list;
  }, [posts, mine, kind, province, district, budget, gender, sort, user]);

  // 검색 기록: 조건이 바뀌고 1.5초 동안 그대로면 남긴다
  useEffect(() => {
    if (!posts || kind === "MINE") return;
    const t = window.setTimeout(() => logSearch("roommates", null, { kind, province, district, budget, gender, sort }, shown.length), 1500);
    return () => window.clearTimeout(t);
  }, [posts, kind, province, district, budget, gender, sort, shown.length]);

  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <SiteHeader activePath="/roommates" />
      <Container maxWidth="lg" sx={{ py: { xs: 4, md: 6 }, flex: 1 }}>
        <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "flex-end" }} spacing={2} sx={{ mb: 3 }}>
          <Box>
            <Typography variant="h4" fontWeight={800}>룸메이트 찾기</Typography>
            <Typography color="text.secondary">
              방이 없어도 괜찮아요. 같이 방을 구할 사람, 빈방에 들어갈 룸메이트를 생활 궁합으로 찾아보세요.
            </Typography>
          </Box>
          <Button component={RouterLink} to="/roommates/new" variant="contained" startIcon={<EditRoundedIcon />} sx={{ flexShrink: 0 }}>
            룸메이트 구하는 글 쓰기
          </Button>
        </Stack>

        <Paper sx={{ p: 2, borderRadius: 3, mb: 3 }}>
          <Tabs value={kind} onChange={(_, v) => set("kind", v === "ALL" ? null : v)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 1.5 }}>
            <Tab value="ALL" label="전체" />
            <Tab value="TOGETHER" label="같이 방 구해요" />
            <Tab value="NEED_ROOM" label="들어갈 방 찾아요" />
            {user && <Tab value="MINE" label={`내 글 ${mine.length}`} />}
          </Tabs>
          <Grid container spacing={1.5}>
            <Grid xs={6} md={2.5}>
              <TextField select fullWidth size="small" label="시·도" value={province} onChange={(e) => set("province", e.target.value)}>
                <MenuItem value="">전체</MenuItem>
                {Object.keys(provinceDistrictMap).map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}
              </TextField>
            </Grid>
            <Grid xs={6} md={2.5}>
              <TextField select fullWidth size="small" label="시·군·구" value={district} disabled={!province} onChange={(e) => set("district", e.target.value)}>
                <MenuItem value="">전체</MenuItem>
                {(provinceDistrictMap[province] ?? []).map((d) => <MenuItem key={d} value={d}>{d}</MenuItem>)}
              </TextField>
            </Grid>
            <Grid xs={6} md={2.5}>
              <TextField select fullWidth size="small" label="월 예산" value={budget} onChange={(e) => set("budget", Number(e.target.value) ? String(e.target.value) : null)}>
                {BUDGETS.map((b) => <MenuItem key={b.v} value={b.v}>{b.label}</MenuItem>)}
              </TextField>
            </Grid>
            <Grid xs={6} md={2}>
              <TextField select fullWidth size="small" label="글쓴이 성별" value={gender} onChange={(e) => set("gender", e.target.value)}>
                <MenuItem value="">전체</MenuItem>
                <MenuItem value="FEMALE">여성</MenuItem>
                <MenuItem value="MALE">남성</MenuItem>
              </TextField>
            </Grid>
            <Grid xs={12} md={2.5}>
              <TextField select fullWidth size="small" label="정렬" value={sort} onChange={(e) => set("sort", e.target.value)}>
                <MenuItem value="compat" disabled={!user?.lifeStyle}>생활 궁합 높은 순</MenuItem>
                <MenuItem value="recent">최신 순</MenuItem>
              </TextField>
            </Grid>
          </Grid>
          {user && !user.lifeStyle && (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              <RouterLink to="/lifestyle">내 생활 패턴</RouterLink>을 등록하면 글마다 생활 궁합 점수가 보여요.
            </Typography>
          )}
        </Paper>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {!posts ? (
          <Stack alignItems="center" py={8}><CircularProgress /></Stack>
        ) : shown.length === 0 ? (
          <Paper sx={{ p: 5, borderRadius: 3, textAlign: "center" }}>
            <Typography fontWeight={700}>조건에 맞는 글이 아직 없어요.</Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>먼저 글을 올려 두면 맞는 사람이 연락할 수 있어요.</Typography>
            <Button component={RouterLink} to="/roommates/new" variant="outlined">글 쓰기</Button>
          </Paper>
        ) : (
          <>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
              <Typography variant="body2" color="text.secondary">{shown.length}개의 글</Typography>
              {kind !== "MINE" && <Chip size="small" variant="outlined" label="모집 중인 글만" />}
            </Stack>
            <Grid container spacing={2}>
              {shown.map(({ p, compat }) => (
                <Grid key={p.id} xs={12} sm={6} md={4}>
                  <PostCard post={p} compat={compat} />
                </Grid>
              ))}
            </Grid>
          </>
        )}
      </Container>
      <SiteFooter />
    </Box>
  );
}
