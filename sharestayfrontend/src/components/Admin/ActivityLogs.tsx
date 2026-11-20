// src/components/Admin/ActivityLogs.tsx
// 관리자: 검색 기록 · 위치 기록 (관리자 비밀번호 필요)
import {
  Alert, Box, Button, Chip, CircularProgress, Link, MenuItem, Paper, Stack, Tab, Table, TableBody, TableCell, TableHead,
  TableRow, Tabs, TextField, Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { apiErrorMessage } from "../../lib/community";
import { clearUnlock, getUnlockToken } from "../../lib/adminUnlock";
import AdminPinDialog from "./AdminPinDialog";
import { fmtDate } from "./format";

type Row = Record<string, string | number | null>;
type SearchData = { total: number; topKeywords: { keyword: string; count: number }[]; rows: Row[] };
type LocData = { total: number; rows: Row[] };
const PAGES: Record<string, string> = { rooms: "방찾기", map: "지도", roommates: "룸메이트", home: "첫 화면" };

const who = (r: Row) =>
  r.userId ? `${r.nickname ?? "회원"} (${r.memberCode ?? `#${r.userId}`})` : `비회원 ${String(r.visitorId ?? "").slice(0, 8) || r.ip || ""}`;

function paramsText(p: string | number | null) {
  if (!p) return "";
  try {
    const o = JSON.parse(String(p)) as Record<string, unknown>;
    return Object.entries(o).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join("/") : String(v)}`).join(" · ");
  } catch {
    return String(p);
  }
}

export default function ActivityLogs() {
  const [tab, setTab] = useState<"search" | "location">("search");
  const [token, setToken] = useState<string | null>(() => getUnlockToken());
  const [pinOpen, setPinOpen] = useState(!getUnlockToken());
  const [q, setQ] = useState("");
  const [page, setPage] = useState("");
  const [days, setDays] = useState(30);
  const [search, setSearch] = useState<SearchData | null>(null);
  const [loc, setLoc] = useState<LocData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const h = { headers: { "X-Admin-Unlock": token } };
      if (tab === "search") {
        const { data } = await api.get<SearchData>("/admin/logs/search", { ...h, params: { q: q || undefined, page: page || undefined, days, limit: 500 } });
        setSearch(data);
      } else {
        const { data } = await api.get<LocData>("/admin/logs/location", { ...h, params: { days, limit: 500 } });
        setLoc(data);
      }
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 403) {
        clearUnlock();
        setToken(null);
        setPinOpen(true);
      } else setError(apiErrorMessage(err, "기록을 불러오지 못했습니다."));
    } finally {
      setLoading(false);
    }
  }, [token, tab, q, page, days]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, tab, days, page]);

  return (
    <Paper sx={{ p: { xs: 2, md: 3 }, borderRadius: 3 }} data-testid="activity-logs">
      <Typography variant="h6" fontWeight={800}>검색·위치 기록</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        방찾기·지도·룸메이트·첫 화면에서 한 검색과, 지도에서 "내 위치"를 허용한 방문자의 위치입니다. 회원별 기록은 회원 관리 → 활동 내역에서도 볼 수 있습니다.
      </Typography>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 1.5 }}>
        <Tab value="search" label={`검색 기록${search ? ` (${search.total})` : ""}`} />
        <Tab value="location" label={`위치 기록${loc ? ` (${loc.total})` : ""}`} />
      </Tabs>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mb: 1.5 }}>
        {tab === "search" && (
          <>
            <TextField size="small" label="검색어·조건" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void load()} />
            <TextField size="small" select label="화면" value={page} onChange={(e) => setPage(e.target.value)} sx={{ minWidth: 130 }}>
              <MenuItem value="">전체</MenuItem>
              {Object.entries(PAGES).map(([k, v]) => <MenuItem key={k} value={k}>{v}</MenuItem>)}
            </TextField>
          </>
        )}
        <TextField size="small" select label="기간" value={days} onChange={(e) => setDays(Number(e.target.value))} sx={{ minWidth: 110 }}>
          {[1, 7, 30, 90, 365].map((d) => <MenuItem key={d} value={d}>{d === 1 ? "오늘" : `${d}일`}</MenuItem>)}
        </TextField>
        <Button variant="outlined" onClick={() => void load()} disabled={!token || loading}>{loading ? "불러오는 중…" : "조회"}</Button>
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {!token && <Alert severity="info">관리자 비밀번호를 입력하면 기록을 볼 수 있습니다.</Alert>}
      {loading && !search && !loc && <CircularProgress size={24} />}

      {tab === "search" && search && (
        <>
          {search.topKeywords.length > 0 && (
            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
              <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5, alignSelf: "center" }}>많이 찾은 말</Typography>
              {search.topKeywords.map((k) => <Chip key={k.keyword} size="small" label={`${k.keyword} ${k.count}`} onClick={() => setQ(k.keyword)} />)}
            </Stack>
          )}
          <Box sx={{ overflowX: "auto", maxHeight: 560 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>{["시각", "화면", "누가", "검색어", "조건", "결과"].map((h) => <TableCell key={h} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{h}</TableCell>)}</TableRow>
              </TableHead>
              <TableBody>
                {search.rows.map((r) => (
                  <TableRow key={String(r.id)} data-testid="search-log-row">
                    <TableCell sx={{ whiteSpace: "nowrap" }}>{fmtDate(r.createdAt)}</TableCell>
                    <TableCell>{PAGES[String(r.page)] ?? r.page}</TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>{who(r)}</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>{r.keyword ?? ""}</TableCell>
                    <TableCell sx={{ fontSize: 12, color: "text.secondary", minWidth: 220 }}>{paramsText(r.params)}</TableCell>
                    <TableCell>{r.resultCount ?? ""}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        </>
      )}

      {tab === "location" && loc && (
        <Box sx={{ overflowX: "auto", maxHeight: 560 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>{["시각", "누가", "좌표", "오차", "IP", "지도"].map((h) => <TableCell key={h} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{h}</TableCell>)}</TableRow>
            </TableHead>
            <TableBody>
              {loc.rows.map((r) => (
                <TableRow key={String(r.id)} data-testid="location-log-row">
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{fmtDate(r.createdAt)}</TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{who(r)}</TableCell>
                  <TableCell>{Number(r.lat).toFixed(5)}, {Number(r.lng).toFixed(5)}</TableCell>
                  <TableCell>{r.accuracyM != null ? `±${Math.round(Number(r.accuracyM))}m` : ""}</TableCell>
                  <TableCell sx={{ fontSize: 12 }}>{r.ip}</TableCell>
                  <TableCell>
                    <Link href={`https://map.kakao.com/link/map/위치,${r.lat},${r.lng}`} target="_blank" rel="noopener noreferrer">지도에서 보기</Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}

      <AdminPinDialog
        open={pinOpen}
        purpose="검색·위치 기록 보기"
        onClose={() => setPinOpen(false)}
        onUnlocked={(t) => {
          setPinOpen(false);
          setToken(t);
        }}
      />
    </Paper>
  );
}
