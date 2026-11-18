// src/components/Admin/UserInsightPanel.tsx
// 관리자: 회원 한 명의 접속 상태·접속 환경·활동·로그인 기록
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { apiErrorMessage } from "../../lib/community";

type LoginRow = {
  id: number;
  method: string;
  success: boolean;
  failReason?: string | null;
  ip?: string | null;
  country?: string | null;
  browser?: string | null;
  os?: string | null;
  device?: string | null;
  language?: string | null;
  userAgent?: string | null;
  createdAt: string;
};

type Insight = {
  presence: {
    online: boolean;
    lastSeenAt: string | null;
    client: Record<string, string> | null;
    pages: { path: string; title?: string; at: string }[];
  };
  account: { memberCode?: string; signupDate?: string; signupMethod?: string | null; identityVerified?: boolean; demo?: boolean };
  logins: LoginRow[];
  distinctIps: number;
  activity: Record<string, number>;
};

const fmt = (v?: string | null) => (v ? new Date(v).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "medium" }) : "-");

export function timeAgo(v?: string | null) {
  if (!v) return "기록 없음";
  const s = Math.max(0, (Date.now() - new Date(v).getTime()) / 1000);
  if (s < 60) return "방금 전";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}

const CLIENT_LABELS: [string, string][] = [
  ["ip", "IP 주소"],
  ["country", "국가"],
  ["path", "보고 있는 페이지"],
  ["title", "페이지 제목"],
  ["visible", "창이 앞에 있음"],
  ["device", "기기"],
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

const ACTIVITY_LABELS: [string, string][] = [
  ["rooms", "등록한 방"],
  ["applications", "입주 신청"],
  ["conversations", "대화방"],
  ["messages", "보낸 메시지"],
  ["reviews", "후기"],
  ["favorites", "찜"],
  ["inquiries", "고객 문의"],
  ["bans", "정지 이력"],
];

function show(key: string, v: string) {
  if (v === "true") return "예";
  if (v === "false") return "아니오";
  if (key === "theme") return v === "dark" ? "예" : "아니오";
  if (key === "sessionStart" || key === "updatedAt") return fmt(v);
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

export default function UserInsightPanel({ userId }: { userId: number }) {
  const [data, setData] = useState<Insight | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<Insight>(`/admin/users/${userId}/insight`)
        .then((r) => !cancelled && (setData(r.data), setError(null)))
        .catch((e) => !cancelled && setError(apiErrorMessage(e, "회원 정보를 불러오지 못했습니다.")));
    load();
    const t = window.setInterval(load, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [userId]);

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) return <CircularProgress size={22} sx={{ m: 2 }} />;

  const { presence, logins, activity } = data;
  const client = presence.client ?? {};
  const clientRows = CLIENT_LABELS.filter(([k]) => client[k] !== undefined && client[k] !== "");
  const failed = logins.filter((l) => !l.success).length;

  return (
    <Stack spacing={2.5} sx={{ py: 2, px: 1 }}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Chip
          size="small"
          label={presence.online ? "접속 중" : "접속 안 함"}
          sx={{
            fontWeight: 700,
            bgcolor: presence.online ? "rgba(22,163,74,0.12)" : "rgba(107,114,128,0.12)",
            color: presence.online ? "#15803d" : "#4b5563",
          }}
        />
        <Typography variant="body2" color="text.secondary">
          마지막 활동 {timeAgo(presence.lastSeenAt)} ({fmt(presence.lastSeenAt)})
        </Typography>
        {data.account.memberCode && <Chip size="small" variant="outlined" label={`회원번호 ${data.account.memberCode}`} />}
        {data.account.signupMethod === "GOOGLE" && <Chip size="small" variant="outlined" label="Google 가입" />}
        <Chip size="small" variant="outlined" label={`로그인한 IP ${data.distinctIps}곳`} />
        {failed > 0 && <Chip size="small" color="warning" label={`최근 로그인 실패 ${failed}회`} />}
      </Stack>

      <Section title="활동">
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(4, 1fr)" }, gap: 1 }}>
          {ACTIVITY_LABELS.map(([k, label]) => (
            <Box key={k} sx={{ p: 1.25, borderRadius: 2, bgcolor: "#fff", border: 1, borderColor: "divider" }}>
              <Typography variant="caption" color="text.secondary">
                {label}
              </Typography>
              <Typography fontWeight={800}>{activity[k] < 0 ? "-" : activity[k] ?? 0}</Typography>
            </Box>
          ))}
        </Box>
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

      {presence.pages.length > 0 && (
        <Section title="최근 본 페이지">
          <Stack spacing={0.5}>
            {presence.pages.slice(0, 15).map((p, i) => (
              <Stack key={`${p.at}-${i}`} direction="row" spacing={1.5}>
                <Typography variant="caption" color="text.secondary" sx={{ width: 140, flexShrink: 0 }}>
                  {fmt(p.at)}
                </Typography>
                <Typography variant="body2" noWrap title={p.title}>
                  {p.path}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Section>
      )}

      <Section title="로그인 기록 (최근 30건, 180일 보관)">
        {logins.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            기록이 없습니다. (이 기능을 넣은 뒤부터 쌓입니다)
          </Typography>
        ) : (
          <Box sx={{ overflowX: "auto" }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {["시각", "결과", "방법", "IP", "국가", "기기", "브라우저"].map((h) => (
                    <TableCell key={h} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                      {h}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {logins.map((l) => (
                  <TableRow key={l.id} title={l.userAgent ?? ""}>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>{fmt(l.createdAt)}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        color={l.success ? "success" : "error"}
                        variant="outlined"
                        label={l.success ? "성공" : l.failReason === "BANNED" ? "정지됨" : "실패"}
                      />
                    </TableCell>
                    <TableCell>{l.method === "GOOGLE" ? "Google" : "비밀번호"}</TableCell>
                    <TableCell sx={{ fontFamily: "monospace" }}>{l.ip ?? "-"}</TableCell>
                    <TableCell>{l.country ?? "-"}</TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>{[l.device, l.os].filter(Boolean).join(" · ") || "-"}</TableCell>
                    <TableCell>{l.browser ?? "-"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        )}
      </Section>
    </Stack>
  );
}
