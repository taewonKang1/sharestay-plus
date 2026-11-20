// src/components/Admin/ActivityLogs.tsx
// 관리자: 검색 기록 · 위치 기록 (관리자 비밀번호 필요)
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogContent, DialogTitle, Link, MenuItem, Paper, Stack, Tab, Table, TableBody,
  TableCell, TableHead, TableRow, Tabs, TextField, Typography,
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
type VisitorData = { total: number; rows: Row[] };
const WHO: Record<string, string> = { "": "회원+비회원", guest: "비회원만", member: "회원만" };

function Empty({ text }: { text: string }) {
  return <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: "center" }}>{text}</Typography>;
}
const PAGES: Record<string, string> = { rooms: "방찾기", map: "지도", roommates: "룸메이트", home: "첫 화면" };

const whoLabel = (r: Row) =>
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
  const [tab, setTab] = useState<"visitors" | "search" | "location">("visitors");
  const [who, setWho] = useState("");
  const [vid, setVid] = useState<string | null>(null);
  const [visitors, setVisitors] = useState<VisitorData | null>(null);
  const [detail, setDetail] = useState<Row | null>(null);
  const [pages, setPages] = useState<Row[] | null>(null);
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
      const common = { days, who: who || undefined, visitorId: vid || undefined };
      if (tab === "visitors") {
        const { data } = await api.get<VisitorData>("/admin/logs/visitors", { ...h, params: { q: q || undefined, days, who: who || undefined, limit: 300 } });
        setVisitors(data);
      } else if (tab === "search") {
        const { data } = await api.get<SearchData>("/admin/logs/search", { ...h, params: { ...common, q: q || undefined, page: page || undefined, limit: 500 } });
        setSearch(data);
      } else {
        const { data } = await api.get<LocData>("/admin/logs/location", { ...h, params: { ...common, limit: 500 } });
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
  }, [token, tab, q, page, days, who, vid]);

  const openVisitor = async (r: Row) => {
    setDetail(r);
    setPages(null);
    try {
      const { data } = await api.get<Row[]>(`/admin/logs/visitors/${encodeURIComponent(String(r.visitorId))}/pages`, { headers: { "X-Admin-Unlock": token ?? "" } });
      setPages(data);
    } catch {
      setPages([]);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, tab, days, page, who, vid]);

  return (
    <Paper sx={{ p: { xs: 2, md: 3 }, borderRadius: 3 }} data-testid="activity-logs">
      <Typography variant="h6" fontWeight={800}>검색·위치 기록</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        비회원을 포함한 모든 방문자의 기기·접속 정보와 본 화면, 방찾기·지도·룸메이트·첫 화면에서 한 검색, 지도에서 위치 기록에 동의한 방문자의 위치입니다. 회원별 기록은 회원 관리 → 회원 줄을 펼친 활동 내역에서도 볼 수 있습니다.
      </Typography>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 1.5 }}>
        <Tab value="visitors" label={`방문자${visitors ? ` (${visitors.total})` : ""}`} />
        <Tab value="search" label={`검색 기록${search ? ` (${search.total})` : ""}`} />
        <Tab value="location" label={`위치 기록${loc ? ` (${loc.total})` : ""}`} />
      </Tabs>
      {vid && (
        <Alert severity="info" sx={{ mb: 1 }} action={<Button size="small" onClick={() => setVid(null)}>전체 보기</Button>}>
          방문자 {vid.slice(0, 8)}의 기록만 보는 중
        </Alert>
      )}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mb: 1.5 }}>
        <TextField size="small" select label="누구" value={who} onChange={(e) => setWho(e.target.value)} sx={{ minWidth: 130 }}>
          {Object.entries(WHO).map(([k, v]) => <MenuItem key={k} value={k}>{v}</MenuItem>)}
        </TextField>
        {tab === "visitors" && (
          <TextField size="small" label="IP·기기·유입·화면" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void load()} />
        )}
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
      {loading && !search && !loc && !visitors && <CircularProgress size={24} />}

      {tab === "visitors" && visitors && (visitors.rows.length === 0 ? <Empty text="이 기간에 기록된 방문자가 없어요. (이번 업데이트 이후 방문부터 쌓여요)" /> : (
        <Box sx={{ overflowX: "auto", maxHeight: 560 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>{["마지막 방문", "누구", "기기", "IP·국가", "유입", "본 화면", "검색", "위치", ""].map((h) => <TableCell key={h} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{h}</TableCell>)}</TableRow>
            </TableHead>
            <TableBody>
              {visitors.rows.map((r) => (
                <TableRow key={String(r.visitorId)} hover data-testid="visitor-row" sx={{ cursor: "pointer" }} onClick={() => void openVisitor(r)}>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{fmtDate(r.lastSeen)}</TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>
                    {r.userId ? <Chip size="small" color="primary" variant="outlined" label={`회원 ${r.nickname ?? ""}`} /> : <Chip size="small" label={`비회원 ${String(r.visitorId).slice(0, 8)}`} />}
                  </TableCell>
                  <TableCell sx={{ fontSize: 12 }}>{[r.deviceName, r.os, r.browser].filter(Boolean).join(" · ")}</TableCell>
                  <TableCell sx={{ fontSize: 12, whiteSpace: "nowrap" }}>{r.ip}{r.country ? ` (${r.country})` : ""}</TableCell>
                  <TableCell sx={{ fontSize: 12, maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.utm || r.referrer || "직접 방문"}</TableCell>
                  <TableCell>{r.pageViews ?? 0}</TableCell>
                  <TableCell>{r.searches ?? 0}</TableCell>
                  <TableCell>{r.locations ?? 0}</TableCell>
                  <TableCell><Button size="small">자세히</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      ))}

      {tab === "search" && search && search.rows.length === 0 && <Empty text="이 조건의 검색 기록이 없어요." />}
      {tab === "search" && search && search.rows.length > 0 && (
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
                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                      {r.visitorId ? <Link component="button" onClick={() => setVid(String(r.visitorId))}>{whoLabel(r)}</Link> : whoLabel(r)}
                    </TableCell>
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

      {tab === "location" && loc && loc.rows.length === 0 && (
        <Empty text="아직 위치 기록이 없어요. 지도에서 '내 위치'를 허용하고 '기록 동의'를 누른 방문자의 위치만 저장돼요." />
      )}
      {tab === "location" && loc && loc.rows.length > 0 && (
        <Box sx={{ overflowX: "auto", maxHeight: 560 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>{["시각", "누가", "좌표", "오차", "IP", "지도"].map((h) => <TableCell key={h} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{h}</TableCell>)}</TableRow>
            </TableHead>
            <TableBody>
              {loc.rows.map((r) => (
                <TableRow key={String(r.id)} data-testid="location-log-row">
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{fmtDate(r.createdAt)}</TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>
                      {r.visitorId ? <Link component="button" onClick={() => setVid(String(r.visitorId))}>{whoLabel(r)}</Link> : whoLabel(r)}
                    </TableCell>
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

      <Dialog open={!!detail} onClose={() => setDetail(null)} fullWidth maxWidth="md">
        <DialogTitle>{detail?.userId ? `회원 ${detail?.nickname ?? ""} (${detail?.memberCode ?? ""})` : `비회원 방문자 ${String(detail?.visitorId ?? "").slice(0, 8)}`}</DialogTitle>
        <DialogContent dividers>
          {detail && (
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 0.75, mb: 2, fontSize: 13 }}>
              {([
                ["처음 방문", fmtDate(detail.firstSeen)], ["마지막 방문", fmtDate(detail.lastSeen)], ["IP", `${detail.ip ?? ""} ${detail.country ? `(${detail.country})` : ""}`],
                ["기기", [detail.deviceName, detail.os, detail.browser].filter(Boolean).join(" · ")], ["화면 크기", detail.screen], ["언어·시간대", [detail.language, detail.timezone].filter(Boolean).join(" · ")],
                ["네트워크", detail.network], ["유입 경로", detail.referrer || "직접 방문"], ["광고(UTM)", detail.utm], ["처음 연 화면", detail.landing], ["마지막 화면", detail.lastPath],
                ["방문자 ID", detail.visitorId],
              ] as [string, unknown][]).filter(([, v]) => v).map(([k, v]) => (
                <Box key={k}><Typography component="span" variant="caption" color="text.secondary" sx={{ mr: 1 }}>{k}</Typography>{String(v)}</Box>
              ))}
            </Box>
          )}
          <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
            <Button size="small" variant="outlined" onClick={() => { setVid(String(detail?.visitorId)); setTab("search"); setDetail(null); }}>검색 기록 {detail?.searches ?? 0}</Button>
            <Button size="small" variant="outlined" onClick={() => { setVid(String(detail?.visitorId)); setTab("location"); setDetail(null); }}>위치 기록 {detail?.locations ?? 0}</Button>
          </Stack>
          <Typography variant="subtitle2" fontWeight={800} sx={{ mt: 1 }}>본 화면</Typography>
          {!pages ? <CircularProgress size={20} /> : pages.length === 0 ? <Empty text="저장된 화면 이동 기록이 없어요." /> : (
            <Table size="small">
              <TableBody>
                {pages.map((p, i) => (
                  <TableRow key={i}>
                    <TableCell sx={{ whiteSpace: "nowrap", width: 170 }}>{fmtDate(p.createdAt)}</TableCell>
                    <TableCell>{p.title ? `${p.title} ` : ""}<Typography component="span" variant="caption" color="text.secondary">{p.path}</Typography></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>
      </Dialog>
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
