// src/components/Admin/GuestVisitors.tsx
// 관리자: 비회원 방문자(로그인 없이 사이트를 보고 있는 사람) 목록. IP 등이 있어 관리자 비밀번호 필요
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogContent, DialogTitle, IconButton, Stack, Table, TableBody,
  TableCell, TableHead, TableRow, Typography,
} from "@mui/material";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import { Fragment, useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { apiErrorMessage } from "../../lib/community";
import { ADMIN_UNLOCK_EVENT, clearUnlock, getUnlockToken } from "../../lib/adminUnlock";
import AdminPinDialog from "./AdminPinDialog";
import { fmtDate, timeAgo } from "./format";

type Visitor = {
  visitorId: string;
  online: boolean;
  lastSeenAt: string;
  firstSeenAt: string | null;
  client: Record<string, string>;
  pages: { path: string; title?: string; at: string }[];
};

export default function GuestVisitors({ guestOnline }: { guestOnline: number }) {
  const [open, setOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [token, setToken] = useState<string | null>(() => getUnlockToken());
  const [rows, setRows] = useState<Visitor[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setToken(getUnlockToken());
    window.addEventListener(ADMIN_UNLOCK_EVENT, sync);
    return () => window.removeEventListener(ADMIN_UNLOCK_EVENT, sync);
  }, []);

  const load = useCallback(async (t: string) => {
    setError(null);
    try {
      const { data } = await api.get<{ visitors: Visitor[] }>("/admin/presence/visitors", { headers: { "X-Admin-Unlock": t } });
      setRows(data.visitors);
    } catch (err) {
      if ((err as { response?: { status?: number } }).response?.status === 403) {
        clearUnlock();
        setToken(null);
      }
      setError(apiErrorMessage(err, "방문자 목록을 불러오지 못했습니다."));
    }
  }, []);

  useEffect(() => {
    if (!open || !token) return;
    void load(token);
    const t = window.setInterval(() => void load(token), 30_000);
    return () => window.clearInterval(t);
  }, [open, token, load]);

  const show = () => {
    if (token) setOpen(true);
    else setPinOpen(true);
  };

  return (
    <>
      <Button size="small" variant="text" onClick={show} sx={{ minWidth: 0, px: 0.75 }}>
        비회원 {guestOnline}명 보기
      </Button>
      <AdminPinDialog
        open={pinOpen}
        purpose="비회원 방문자 정보(IP·기기·본 페이지)"
        onClose={() => setPinOpen(false)}
        onUnlocked={(t) => {
          setToken(t);
          setPinOpen(false);
          setOpen(true);
        }}
      />
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="lg" fullWidth>
        <DialogTitle fontWeight={800} sx={{ pr: 6 }}>
          비회원 방문자 (최근 24시간)
          <IconButton aria-label="닫기" onClick={() => setOpen(false)} sx={{ position: "absolute", right: 12, top: 12 }}>
            <CloseRoundedIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            로그인하지 않고 사이트를 연 브라우저입니다. 브라우저마다 무작위 방문자 번호가 붙고, 서버 메모리에만 하루 동안 보관됩니다.
            로그인하면 회원 접속으로 넘어갑니다.
          </Typography>
          {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
          {!rows ? (
            <Stack alignItems="center" py={4}><CircularProgress size={26} /></Stack>
          ) : rows.length === 0 ? (
            <Typography color="text.secondary" py={3} textAlign="center">최근 24시간 동안 비회원 방문자가 없습니다.</Typography>
          ) : (
            <Box sx={{ overflowX: "auto", border: 1, borderColor: "divider", borderRadius: 2 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    {["상태", "방문자", "기기", "IP", "국가", "브라우저 · OS", "지금 보는 페이지", "처음 방문", "마지막 활동", ""].map((h) => (
                      <TableCell key={h} sx={{ fontWeight: 800, whiteSpace: "nowrap" }}>{h}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((v) => (
                    <Fragment key={v.visitorId}>
                      <TableRow hover>
                        <TableCell>
                          <Chip size="small" label={v.online ? "접속 중" : "나감"} sx={{ bgcolor: v.online ? "#dcfce7" : "#f3f4f6", color: v.online ? "#166534" : "#6b7280", fontWeight: 700 }} />
                        </TableCell>
                        <TableCell sx={{ fontFamily: "monospace" }}>{v.visitorId}</TableCell>
                        <TableCell sx={{ whiteSpace: "nowrap", fontWeight: 700 }}>{v.client.deviceName ?? "-"}</TableCell>
                        <TableCell sx={{ fontFamily: "monospace", whiteSpace: "nowrap" }}>{v.client.ip ?? "-"}</TableCell>
                        <TableCell>{v.client.country ?? "-"}</TableCell>
                        <TableCell sx={{ whiteSpace: "nowrap" }}>{[v.client.browser, v.client.os].filter(Boolean).join(" · ") || "-"}</TableCell>
                        <TableCell sx={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={v.client.path}>
                          {v.client.title || v.client.path || "-"}
                        </TableCell>
                        <TableCell sx={{ whiteSpace: "nowrap" }}>{v.firstSeenAt ? fmtDate(v.firstSeenAt) : "-"}</TableCell>
                        <TableCell sx={{ whiteSpace: "nowrap" }}>{timeAgo(v.lastSeenAt)}</TableCell>
                        <TableCell>
                          <Button size="small" onClick={() => setExpanded((e) => (e === v.visitorId ? null : v.visitorId))}>
                            {expanded === v.visitorId ? "접기" : "상세"}
                          </Button>
                        </TableCell>
                      </TableRow>
                      {expanded === v.visitorId && (
                        <TableRow>
                          <TableCell colSpan={10} sx={{ bgcolor: "#f8fafc" }}>
                            <Stack direction={{ xs: "column", md: "row" }} spacing={3}>
                              <Box sx={{ flex: 1, display: "grid", gridTemplateColumns: "130px 1fr", rowGap: 0.5, columnGap: 1.5 }}>
                                {(
                                  [
                                    ["CPU 구조", v.client.uaArch],
                                    ["CPU 코어", v.client.cores && `${v.client.cores}개`],
                                    ["메모리 (근사)", v.client.memoryGb && `약 ${v.client.memoryGb}GB`],
                                    ["화면 해상도", v.client.screen],
                                    ["창 크기", v.client.viewport],
                                    ["언어 · 시간대", [v.client.language, v.client.timezone].filter(Boolean).join(" · ")],
                                    ["네트워크", v.client.network],
                                    ["유입 경로", v.client.referrer || v.client.landing],
                                    ["User-Agent", v.client.userAgent],
                                  ] as [string, string | undefined][]
                                ).map(([k, val]) => (
                                  <Fragment key={k}>
                                    <Typography variant="body2" color="text.secondary" fontWeight={700}>{k}</Typography>
                                    <Typography variant="body2" sx={{ wordBreak: "break-all" }}>{val || "-"}</Typography>
                                  </Fragment>
                                ))}
                              </Box>
                              <Box sx={{ flex: 1 }}>
                                <Typography variant="body2" fontWeight={800} sx={{ mb: 0.5 }}>본 페이지 (최근 순)</Typography>
                                {v.pages.length === 0 ? (
                                  <Typography variant="body2" color="text.secondary">-</Typography>
                                ) : (
                                  v.pages.map((p, i) => (
                                    <Typography key={i} variant="body2" sx={{ wordBreak: "break-all" }}>
                                      <Box component="span" sx={{ color: "text.secondary", mr: 1 }}>{timeAgo(p.at)}</Box>
                                      {p.title ? `${p.title} · ` : ""}{p.path}
                                    </Typography>
                                  ))
                                )}
                              </Box>
                            </Stack>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </Box>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
