// src/components/Admin/UserInsightPanel.tsx
// 관리자: 회원 한 명의 접속 상태(바로 보임) + 접속 환경·IP 이력·로그인 기록·활동 내역(관리자 비밀번호 필요)
import { Alert, Box, Button, Chip, CircularProgress, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import LockOpenRoundedIcon from "@mui/icons-material/LockOpenRounded";
import { Fragment, useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { apiErrorMessage } from "../../lib/community";
import { ADMIN_UNLOCK_EVENT, clearUnlock, getUnlockToken } from "../../lib/adminUnlock";
import UserActivitySection from "./UserActivitySection";
import AdminPinDialog from "./AdminPinDialog";
import SendStaffMessage from "./SendStaffMessage";
import { fmtDate, timeAgo } from "./format";

type LoginRow = {
  id: number;
  method: string;
  success: boolean;
  failReason?: string | null;
  ip?: string | null;
  country?: string | null;
  browser?: string | null;
  deviceName?: string | null;
  userAgent?: string | null;
  createdAt: string;
};

type AccessRow = {
  id: number;
  ip: string | null;
  country: string | null;
  deviceName: string | null;
  browser: string | null;
  os: string | null;
  userAgent: string | null;
  cpuArch?: string | null;
  cpuCores?: number | null;
  memoryGb?: number | null;
  screenResolution?: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  hits: number;
};

type Summary = { online: boolean; lastSeenAt: string | null; memberCode?: string | null; signupMethod?: string | null };
type Connection = {
  client: Record<string, string> | null;
  pages: { path: string; title?: string; at: string }[];
  accessHistory: AccessRow[];
  distinctIps: number;
  logins: LoginRow[];
};

const CLIENT_LABELS: [string, string][] = [
  ["ip", "IP 주소"],
  ["country", "국가"],
  ["deviceName", "기기"],
  ["path", "보고 있는 페이지"],
  ["title", "페이지 제목"],
  ["visible", "창이 앞에 있음"],
  ["uaModel", "기기 모델"],
  ["os", "운영체제"],
  ["uaPlatformVersion", "OS 버전"],
  ["browser", "브라우저"],
  ["uaBrands", "브라우저 버전"],
  ["uaArch", "CPU 구조"],
  ["platform", "플랫폼"],
  ["cores", "CPU 코어"],
  ["memoryGb", "메모리(GB, 근사)"],
  ["touchPoints", "터치 지점 수"],
  ["screen", "화면 해상도"],
  ["viewport", "창 크기"],
  ["pixelRatio", "픽셀 배율"],
  ["colorDepth", "색 깊이"],
  ["orientation", "화면 방향"],
  ["theme", "다크 모드"],
  ["reducedMotion", "움직임 줄이기"],
  ["standalone", "앱으로 설치해 실행"],
  ["language", "언어"],
  ["languages", "선호 언어"],
  ["timezone", "시간대"],
  ["tzOffset", "UTC 차이(시간)"],
  ["network", "네트워크"],
  ["downlinkMbps", "속도(Mbps, 근사)"],
  ["rttMs", "지연(ms, 근사)"],
  ["saveData", "데이터 절약 모드"],
  ["cookies", "쿠키 허용"],
  ["doNotTrack", "추적 거부(DNT)"],
  ["referrer", "들어온 경로"],
  ["landing", "처음 연 페이지"],
  ["utm", "광고 링크 정보"],
  ["sessionStart", "이번 방문 시작"],
  ["pageViews", "이번 방문 페이지 수"],
  ["updatedAt", "마지막 보고"],
  ["userAgent", "User-Agent"],
];

function show(key: string, v: string) {
  if (v === "true") return "예";
  if (v === "false") return "아니오";
  if (key === "theme") return v === "dark" ? "예" : "아니오";
  if (key === "sessionStart" || key === "updatedAt") return fmtDate(v);
  return v;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box>
      <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

const head = (cols: string[]) => (
  <TableHead>
    <TableRow>
      {cols.map((h) => (
        <TableCell key={h} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
          {h}
        </TableCell>
      ))}
    </TableRow>
  </TableHead>
);

export default function UserInsightPanel({ userId, nickname, withdrawn }: { userId: number; nickname?: string | null; withdrawn?: boolean }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [conn, setConn] = useState<Connection | null>(null);
  const [openDevice, setOpenDevice] = useState<number | null>(null);
  const [token, setToken] = useState<string | null>(() => getUnlockToken());
  const [askOpen, setAskOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // 비밀번호 없이 보이는 요약 (30초마다)
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<Summary>(`/admin/users/${userId}/insight`)
        .then((r) => !cancelled && setSummary(r.data))
        .catch(() => undefined);
    load();
    const t = window.setInterval(load, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [userId]);

  // 잠그기 / 다른 곳에서 잠금 해제
  useEffect(() => {
    const sync = () => setToken(getUnlockToken());
    window.addEventListener(ADMIN_UNLOCK_EVENT, sync);
    return () => window.removeEventListener(ADMIN_UNLOCK_EVENT, sync);
  }, []);

  const loadConnection = useCallback(
    async (tk: string) => {
      setLoading(true);
      setError(null);
      try {
        const { data } = await api.get<Connection>(`/admin/users/${userId}/connection`, { headers: { "X-Admin-Unlock": tk } });
        setConn(data);
      } catch (err) {
        clearUnlock();
        setConn(null);
        setError(apiErrorMessage(err, "관리자 비밀번호를 다시 입력해 주세요."));
      } finally {
        setLoading(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    if (token) void loadConnection(token);
    else setConn(null);
  }, [token, loadConnection]);

  const client = conn?.client ?? {};
  const clientRows = CLIENT_LABELS.filter(([k]) => client[k] !== undefined && client[k] !== "");
  const failed = conn?.logins.filter((l) => !l.success).length ?? 0;

  return (
    <Stack spacing={2.5} sx={{ py: 2, px: 1 }}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        {summary ? (
          <>
            <Chip
              size="small"
              label={summary.online ? "접속 중" : "접속 안 함"}
              sx={{
                fontWeight: 700,
                bgcolor: summary.online ? "rgba(22,163,74,0.12)" : "rgba(107,114,128,0.12)",
                color: summary.online ? "#15803d" : "#4b5563",
              }}
            />
            <Typography variant="body2" color="text.secondary">
              마지막 활동 {timeAgo(summary.lastSeenAt)} ({fmtDate(summary.lastSeenAt)})
            </Typography>
            {summary.memberCode && <Chip size="small" variant="outlined" label={`회원번호 ${summary.memberCode}`} />}
            {summary.signupMethod === "GOOGLE" && <Chip size="small" variant="outlined" label="Google 가입" />}
          </>
        ) : (
          <CircularProgress size={18} />
        )}
        {conn && <Chip size="small" variant="outlined" label={`접속한 IP ${conn.distinctIps}곳`} />}
        {failed > 0 && <Chip size="small" color="warning" label={`최근 로그인 실패 ${failed}회`} />}
        {!withdrawn && <SendStaffMessage userId={userId} nickname={nickname} />}
      </Stack>

      {!token ? (
        <Box sx={{ p: 2, borderRadius: 2, border: "1px dashed", borderColor: "divider", bgcolor: "#fff" }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
            <Button variant="contained" startIcon={<LockOpenRoundedIcon />} onClick={() => setAskOpen(true)}>
              상세 정보 보기
            </Button>
            <Typography variant="body2" color="text.secondary">
              상세정보는 관리자 비밀번호를 입력해야 볼 수 있습니다.
            </Typography>
          </Stack>
        </Box>
      ) : (
        <>
          {loading && !conn && <CircularProgress size={22} />}
          {conn && (
            <>
              <Section title={`IP·기기 접속 이력 (${conn.accessHistory.length}건)`}>
                {conn.accessHistory.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    아직 기록이 없습니다. 이 회원이 사이트를 열면 IP와 기기가 저장됩니다.
                  </Typography>
                ) : (
                  <Box sx={{ overflowX: "auto", maxHeight: 360, bgcolor: "#fff", border: 1, borderColor: "divider", borderRadius: 2 }}>
                    <Table size="small" stickyHeader>
                      {head(["기기", "IP", "국가", "브라우저 · OS", "처음 접속", "마지막 접속", "횟수", ""])}
                      <TableBody>
                        {conn.accessHistory.map((a) => (
                          <Fragment key={a.id}>
                          <TableRow title={a.userAgent ?? ""}>
                            <TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{a.deviceName ?? "-"}</TableCell>
                            <TableCell sx={{ fontFamily: "monospace", whiteSpace: "nowrap" }}>{a.ip ?? "-"}</TableCell>
                            <TableCell>{a.country ?? "-"}</TableCell>
                            <TableCell sx={{ whiteSpace: "nowrap" }}>{[a.browser, a.os].filter(Boolean).join(" · ") || "-"}</TableCell>
                            <TableCell sx={{ whiteSpace: "nowrap" }}>{fmtDate(a.firstSeenAt)}</TableCell>
                            <TableCell sx={{ whiteSpace: "nowrap" }}>{fmtDate(a.lastSeenAt)}</TableCell>
                            <TableCell>{a.hits}</TableCell>
                            <TableCell sx={{ whiteSpace: "nowrap" }}>
                              <Button size="small" onClick={() => setOpenDevice((v) => (v === a.id ? null : a.id))}>
                                {openDevice === a.id ? "접기" : "기기정보 상세 보기"}
                              </Button>
                            </TableCell>
                          </TableRow>
                          {openDevice === a.id && (
                            <TableRow>
                              <TableCell colSpan={8} sx={{ bgcolor: "#f8fafc" }}>
                                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "140px 1fr" }, rowGap: 0.75, columnGap: 2, py: 0.5 }}>
                                  {(
                                    [
                                      ["CPU 구조", a.cpuArch],
                                      ["CPU 코어", a.cpuCores != null ? `${a.cpuCores}개` : null],
                                      ["메모리 (근사)", a.memoryGb != null ? `약 ${a.memoryGb}GB${a.memoryGb >= 8 ? " 이상" : ""}` : null],
                                      ["화면 해상도", a.screenResolution],
                                      ["User-Agent", a.userAgent],
                                    ] as [string, string | null | undefined][]
                                  ).map(([k, v]) => (
                                    <Fragment key={k}>
                                      <Typography variant="body2" color="text.secondary" fontWeight={700}>{k}</Typography>
                                      <Typography variant="body2" sx={{ wordBreak: "break-all", fontFamily: k === "User-Agent" ? "monospace" : undefined }}>
                                        {v ?? "브라우저가 알려 주지 않음"}
                                      </Typography>
                                    </Fragment>
                                  ))}
                                </Box>
                                <Typography variant="caption" color="text.secondary">
                                  메모리는 브라우저가 0.25~8GB 단위로 반올림해 알려 주는 값이고(8GB가 상한), 사파리·파이어폭스는 메모리·CPU 구조를 알려 주지 않습니다.
                                </Typography>
                              </TableCell>
                            </TableRow>
                          )}
                          </Fragment>
                        ))}
                      </TableBody>
                    </Table>
                  </Box>
                )}
              </Section>

              <Section title="접속 환경 (가장 최근)">
                {clientRows.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    서버가 다시 시작된 뒤로 이 회원의 접속이 없습니다.
                  </Typography>
                ) : (
                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, columnGap: 2, rowGap: 0.75 }}>
                    {clientRows.map(([k, label]) => (
                      <Box key={k} sx={{ gridColumn: k === "userAgent" ? { md: "1 / -1" } : undefined, minWidth: 0 }}>
                        <Typography variant="caption" color="text.secondary">
                          {label}
                        </Typography>
                        <Typography variant="body2" sx={{ wordBreak: "break-all" }}>
                          {show(k, client[k])}
                        </Typography>
                      </Box>
                    ))}
                  </Box>
                )}
              </Section>

              {conn.pages.length > 0 && (
                <Section title="최근 본 페이지">
                  <Stack spacing={0.5}>
                    {conn.pages.map((p, i) => (
                      <Stack key={`${p.at}-${i}`} direction="row" spacing={1.5}>
                        <Typography variant="caption" color="text.secondary" sx={{ width: 140, flexShrink: 0 }}>
                          {fmtDate(p.at)}
                        </Typography>
                        <Typography variant="body2" noWrap title={p.title}>
                          {p.path}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                </Section>
              )}

              <Section title={`로그인 기록 (최근 ${conn.logins.length}건, 180일 보관)`}>
                {conn.logins.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    기록이 없습니다. 아이디·비밀번호나 Google로 로그인할 때 남습니다.
                  </Typography>
                ) : (
                  <Box sx={{ overflowX: "auto", maxHeight: 320, bgcolor: "#fff", border: 1, borderColor: "divider", borderRadius: 2 }}>
                    <Table size="small" stickyHeader>
                      {head(["시각", "결과", "방법", "기기", "IP", "국가", "브라우저"])}
                      <TableBody>
                        {conn.logins.map((l) => (
                          <TableRow key={l.id} title={l.userAgent ?? ""}>
                            <TableCell sx={{ whiteSpace: "nowrap" }}>{fmtDate(l.createdAt)}</TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                color={l.success ? "success" : "error"}
                                variant="outlined"
                                label={l.success ? "성공" : l.failReason === "BANNED" ? "정지됨" : "실패"}
                              />
                            </TableCell>
                            <TableCell>{l.method === "GOOGLE" ? "Google" : "비밀번호"}</TableCell>
                            <TableCell sx={{ whiteSpace: "nowrap" }}>{l.deviceName ?? "-"}</TableCell>
                            <TableCell sx={{ fontFamily: "monospace" }}>{l.ip ?? "-"}</TableCell>
                            <TableCell>{l.country ?? "-"}</TableCell>
                            <TableCell>{l.browser ?? "-"}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </Box>
                )}
              </Section>

              <UserActivitySection userId={userId} token={token} />
            </>
          )}
        </>
      )}
      {error && <Alert severity="warning">{error}</Alert>}

      <AdminPinDialog
        open={askOpen}
        onClose={() => setAskOpen(false)}
        purpose="이 회원의 접속 환경, IP 이력, 활동 내역, 대화 내용을 봅니다."
        onUnlocked={(tk) => {
          setAskOpen(false);
          setToken(tk);
        }}
      />
    </Stack>
  );
}
