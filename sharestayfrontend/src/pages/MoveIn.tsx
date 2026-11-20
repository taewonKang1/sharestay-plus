// src/pages/MoveIn.tsx
// 입주 준비: 수락된 신청의 호스트와 지원자가 함께 쓰는 화면
import {
  Alert, Box, Button, Checkbox, Chip, CircularProgress, Container, Divider, IconButton, Link, Paper, Stack, Step, StepLabel,
  Stepper, TextField, Typography,
} from "@mui/material";
import Grid from "@mui/material/Unstable_Grid2";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import { api } from "../lib/api";
import { apiErrorMessage, formatDateTime } from "../lib/community";
import { roomPath } from "../types/room";
import { aiAgreement, aiEnabled } from "../lib/ai";
import AiLabel from "../components/AiLabel";

type CheckState = Record<string, { done: boolean; by?: string; at?: string }>;
type Bills = { headcount: number; items: { name: string; amount: number }[] };
type Plan = {
  applicationId: number;
  roomId: number;
  roomCode?: string | null;
  roomTitle: string;
  roomAddress: string;
  rentPrice: number;
  deposit: number;
  maintenanceFee?: number | null;
  maintenanceIncluded?: boolean | null;
  hostNickname: string | null;
  guestNickname: string;
  iAmHost: boolean;
  hopedMoveIn?: string | null;
  checklist: CheckState;
  moveInDate: string | null;
  agreement: string;
  hostAgreedAt: string | null;
  guestAgreedAt: string | null;
  bills: Bills | null;
  updatedAt: string;
  updatedBy?: string | null;
};

const CHECKS: { group: string; items: { key: string; label: string; help: string; link?: { href: string; text: string } }[] }[] = [
  {
    group: "계약 전 확인",
    items: [
      { key: "visit", label: "직접 방문해 방과 공용 공간을 확인했어요", help: "사진과 실제가 같은지, 수압·곰팡이·잠금장치를 봅니다." },
      { key: "registry_address", label: "등기부등본 주소가 계약 주소와 같아요", help: "표제부 주소(동·호수까지)를 계약서와 맞춰 봅니다.", link: { href: "https://www.iros.go.kr", text: "인터넷등기소에서 열람 (700원)" } },
      { key: "registry_owner", label: "갑구 소유자가 집주인 신분증과 같은 사람이에요", help: "대리인이면 위임장과 인감증명서를 확인합니다." },
      { key: "registry_trust", label: "소유자가 신탁회사가 아니에요", help: "신탁회사 소유면 신탁원부와 신탁사 동의 없이는 계약하면 안 됩니다." },
      { key: "registry_mortgage", label: "을구 근저당(빚) 규모를 확인했어요", help: "근저당 + 보증금이 집값의 70%를 넘으면 위험 신호입니다." },
      { key: "sublease_consent", label: "다시 빌려주는 방(전대)이면 집주인 동의서를 받았어요", help: "룸쉐어에서 가장 흔한 문제입니다. 세입자가 방을 다시 빌려줄 때는 집주인의 서면 동의가 꼭 필요해요." },
    ],
  },
  {
    group: "계약할 때",
    items: [
      { key: "contract_written", label: "계약서(또는 약정서)를 쓰고 사본을 나눠 가졌어요", help: "월세·보증금·기간·관리비·퇴실 시 정산 방법을 적습니다." },
      { key: "deposit_account", label: "보증금은 계약서에 적힌 임대인 명의 계좌로만 보내요", help: "다른 사람 명의 계좌나 '먼저 가계약금'을 재촉하면 사기를 의심하세요." },
    ],
  },
  {
    group: "입주 후",
    items: [
      { key: "move_in_report", label: "전입신고를 했어요", help: "입주 후 14일 안에. 정부24에서 온라인으로 할 수 있어요.", link: { href: "https://www.gov.kr", text: "정부24" } },
      { key: "fixed_date", label: "확정일자를 받았어요", help: "보증금을 지키는 장치입니다. 전입신고할 때 함께 받을 수 있어요.", link: { href: "https://www.iros.go.kr", text: "인터넷등기소 확정일자" } },
    ],
  },
];
const ALL_KEYS = CHECKS.flatMap((g) => g.items.map((i) => i.key));
const DEFAULT_BILLS: Bills = {
  headcount: 2,
  items: [
    { name: "관리비", amount: 0 },
    { name: "전기", amount: 0 },
    { name: "가스", amount: 0 },
    { name: "수도", amount: 0 },
    { name: "인터넷", amount: 0 },
  ],
};

const dday = (date: string | null) => {
  if (!date) return null;
  const d = Math.ceil((new Date(date + "T00:00:00").getTime() - new Date(new Date().toDateString()).getTime()) / 86400000);
  return d > 0 ? `D-${d}` : d === 0 ? "오늘 입주" : `입주 ${-d}일째`;
};

export default function MoveIn() {
  const { applicationId = "" } = useParams();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agreementDraft, setAgreementDraft] = useState("");
  const [editingAgreement, setEditingAgreement] = useState(false);
  const [bills, setBills] = useState<Bills>(DEFAULT_BILLS);
  const [billsSaved, setBillsSaved] = useState(true);
  const [aiOn, setAiOn] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiChanges, setAiChanges] = useState<string[] | null>(null);
  useEffect(() => {
    void aiEnabled().then(setAiOn);
  }, []);
  const suggestAgreement = async () => {
    setAiBusy(true);
    setError(null);
    try {
      const s = await aiAgreement(applicationId);
      setAgreementDraft(s.text);
      setAiChanges(s.changes);
      setEditingAgreement(true);
    } catch (err) {
      setError(apiErrorMessage(err, "AI 제안을 만들지 못했어요."));
    } finally {
      setAiBusy(false);
    }
  };

  const apply = useCallback((p: Plan) => {
    setPlan(p);
    setAgreementDraft(p.agreement);
    if (p.bills?.items?.length) setBills({ headcount: p.bills.headcount ?? 2, items: p.bills.items });
  }, []);

  useEffect(() => {
    api
      .get<Plan>(`/move-in/${applicationId}`)
      .then(({ data }) => apply(data))
      .catch((err) => setError(apiErrorMessage(err, "입주 준비 정보를 불러오지 못했어요.")));
  }, [applicationId, apply]);

  // 저장은 하나씩 차례대로 (빠르게 여러 개를 눌러도 앞의 변경이 덮이지 않게)
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const call = (fn: () => Promise<{ data: Plan }>) => {
    const run = queue.current.then(async () => {
      setError(null);
      try {
        const { data } = await fn();
        apply(data);
        return true;
      } catch (err) {
        setError(apiErrorMessage(err, "저장하지 못했어요."));
        return false;
      }
    });
    queue.current = run;
    return run;
  };

  const doneCount = plan ? ALL_KEYS.filter((k) => plan.checklist?.[k]?.done).length : 0;
  const bothAgreed = Boolean(plan?.hostAgreedAt && plan?.guestAgreedAt);
  const step = !plan ? 0 : plan.moveInDate && bothAgreed ? (plan.checklist?.move_in_report?.done ? 4 : 3) : bothAgreed ? 2 : doneCount >= 6 ? 1 : 0;
  const total = bills.items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const perPerson = useMemo(() => Math.ceil(total / Math.max(1, bills.headcount) / 10) * 10, [total, bills.headcount]);
  const myAgreed = plan ? (plan.iAmHost ? plan.hostAgreedAt : plan.guestAgreedAt) : null;
  const otherAgreed = plan ? (plan.iAmHost ? plan.guestAgreedAt : plan.hostAgreedAt) : null;
  const otherName = plan ? (plan.iAmHost ? plan.guestNickname : plan.hostNickname ?? "호스트") : "";

  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <SiteHeader />
      <Container maxWidth="md" sx={{ py: { xs: 3, md: 5 }, flex: 1 }}>
        <Typography variant="h4" fontWeight={800}>입주 준비</Typography>
        {error && <Alert severity="error" sx={{ my: 2 }}>{error}</Alert>}
        {!plan ? (
          !error && <Stack alignItems="center" py={8}><CircularProgress /></Stack>
        ) : (
          <Stack spacing={3} sx={{ mt: 1 }}>
            <Box>
              <Typography color="text.secondary">
                <Link component={RouterLink} to={roomPath({ code: plan.roomCode, roomId: plan.roomId })} fontWeight={700}>{plan.roomTitle}</Link>
                {" · "}호스트 {plan.hostNickname ?? "-"} · 입주자 {plan.guestNickname}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                두 사람이 같은 화면을 함께 봐요. 마지막 수정: {plan.updatedBy ? `${plan.updatedBy} · ` : ""}{formatDateTime(plan.updatedAt)}
              </Typography>
            </Box>

            <Paper sx={{ p: 2.5, borderRadius: 3, overflowX: "auto" }}>
              <Stepper activeStep={step} alternativeLabel>
                {["계약 전 확인", "약속서 동의", "입주일 확정", "입주 완료"].map((l) => (
                  <Step key={l}><StepLabel>{l}</StepLabel></Step>
                ))}
              </Stepper>
            </Paper>

            {/* 확인 목록 */}
            <Paper sx={{ p: { xs: 2, md: 3 }, borderRadius: 3 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="h6" fontWeight={800}>안전 확인 목록</Typography>
                <Chip label={`${doneCount}/${ALL_KEYS.length} 완료`} color={doneCount === ALL_KEYS.length ? "success" : "default"} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                둘 중 누가 체크해도 함께 보여요. 보증금을 보내기 전에 '계약 전 확인'을 모두 마치세요.
              </Typography>
              {CHECKS.map((g) => (
                <Box key={g.group} sx={{ mb: 2 }}>
                  <Typography fontWeight={800} color="primary" sx={{ mb: 0.5 }}>{g.group}</Typography>
                  {g.items.map((it) => {
                    const st = plan.checklist?.[it.key];
                    return (
                      <Stack key={it.key} direction="row" spacing={1} alignItems="flex-start" sx={{ py: 0.75 }}>
                        <Checkbox
                          checked={Boolean(st?.done)}
                          onChange={(e) => {
                            const done = e.target.checked; // 저장 차례를 기다리는 동안 값이 바뀌지 않게 지금 읽어 둔다
                            void call(() => api.put(`/move-in/${applicationId}/checklist`, { key: it.key, done }));
                          }}
                          sx={{ mt: -0.75 }}
                          inputProps={{ "aria-label": it.label }}
                        />
                        <Box sx={{ flex: 1 }}>
                          <Typography fontWeight={600} sx={{ textDecoration: st?.done ? "line-through" : "none", color: st?.done ? "text.secondary" : "text.primary" }}>
                            {it.label}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                            {it.help}
                            {it.link && (
                              <>
                                {" "}
                                <Link href={it.link.href} target="_blank" rel="noopener noreferrer">
                                  {it.link.text} <OpenInNewRoundedIcon sx={{ fontSize: 12, verticalAlign: "middle" }} />
                                </Link>
                              </>
                            )}
                          </Typography>
                          {st?.done && st.by && (
                            <Typography variant="caption" color="success.dark">✓ {st.by} · {st.at ? formatDateTime(st.at) : ""}</Typography>
                          )}
                        </Box>
                      </Stack>
                    );
                  })}
                </Box>
              ))}
            </Paper>

            {/* 약속서 */}
            <Paper sx={{ p: { xs: 2, md: 3 }, borderRadius: 3 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }} spacing={1}>
                <Typography variant="h6" fontWeight={800}>셰어 생활 약속서</Typography>
                <Chip label={bothAgreed ? "두 사람 모두 동의" : `동의 ${(plan.hostAgreedAt ? 1 : 0) + (plan.guestAgreedAt ? 1 : 0)}/2`} color={bothAgreed ? "success" : "default"} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                함께 살면서 지킬 규칙이에요. 누구든 고칠 수 있고, 고치면 두 사람 모두 다시 동의해야 해요.
              </Typography>
              {editingAgreement && aiChanges && (
                <Alert severity="info" icon={false} sx={{ mb: 1.5, bgcolor: "#faf5ff", border: "1px solid #e9d5ff" }}>
                  <AiLabel text="AI 제안 · 저장 전에 두 사람이 읽어 보세요" />
                  {aiChanges.map((c) => <Typography key={c} variant="body2" sx={{ mt: 0.5 }}>· {c}</Typography>)}
                </Alert>
              )}
              {editingAgreement ? (
                <TextField multiline minRows={10} fullWidth value={agreementDraft} onChange={(e) => setAgreementDraft(e.target.value)} inputProps={{ maxLength: 4000 }} />
              ) : (
                <Box sx={{ whiteSpace: "pre-wrap", bgcolor: "#f8fafc", border: 1, borderColor: "divider", borderRadius: 2, p: 2, lineHeight: 1.8 }}>{plan.agreement}</Box>
              )}
              <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap alignItems="center">
                {editingAgreement ? (
                  <>
                    <Button variant="contained" onClick={async () => { if (await call(() => api.put(`/move-in/${applicationId}/agreement`, { text: agreementDraft }))) { setEditingAgreement(false); setAiChanges(null); } }}>저장</Button>
                    <Button onClick={() => { setAgreementDraft(plan.agreement); setEditingAgreement(false); setAiChanges(null); }}>취소</Button>
                  </>
                ) : (
                  <>
                    <Button variant={myAgreed ? "outlined" : "contained"} color={myAgreed ? "inherit" : "primary"} onClick={() => call(() => api.post(`/move-in/${applicationId}/agree`, { agree: !myAgreed }))}>
                      {myAgreed ? "동의 취소" : "이 내용에 동의합니다"}
                    </Button>
                    <Button onClick={() => setEditingAgreement(true)}>내용 고치기</Button>
                    {aiOn && (
                      <Button onClick={() => void suggestAgreement()} disabled={aiBusy} startIcon={aiBusy ? <CircularProgress size={14} /> : undefined}>
                        {aiBusy ? "AI가 다듬는 중…" : "✨ AI로 우리에게 맞게 다듬기"}
                      </Button>
                    )}
                  </>
                )}
                <Typography variant="caption" color="text.secondary">
                  나: {myAgreed ? `동의 (${formatDateTime(myAgreed)})` : "아직"} · {otherName}: {otherAgreed ? `동의 (${formatDateTime(otherAgreed)})` : "아직"}
                </Typography>
              </Stack>
            </Paper>

            {/* 입주일 */}
            <Paper sx={{ p: { xs: 2, md: 3 }, borderRadius: 3 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                <Typography variant="h6" fontWeight={800}>입주일</Typography>
                {dday(plan.moveInDate) && <Chip color="primary" label={dday(plan.moveInDate)} />}
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
                <TextField
                  type="date"
                  label="입주일"
                  InputLabelProps={{ shrink: true }}
                  value={plan.moveInDate ?? ""}
                  onChange={(e) => {
                    const date = e.target.value;
                    void call(() => api.put(`/move-in/${applicationId}/date`, { date }));
                  }}
                />
                {plan.hopedMoveIn && <Typography variant="body2" color="text.secondary">신청할 때 희망: {plan.hopedMoveIn}</Typography>}
              </Stack>
            </Paper>

            {/* 공과금 나누기 */}
            <Paper sx={{ p: { xs: 2, md: 3 }, borderRadius: 3 }}>
              <Typography variant="h6" fontWeight={800}>공과금 나누기</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                매달 평균 금액을 넣으면 한 사람이 낼 돈을 계산해요. 돈은 사이트에서 주고받지 않아요.
                {" "}월세 {plan.rentPrice.toLocaleString()}원 · 보증금 {plan.deposit.toLocaleString()}원
                {plan.maintenanceIncluded ? " · 관리비 월세 포함" : plan.maintenanceFee ? ` · 관리비 ${plan.maintenanceFee.toLocaleString()}원` : ""}
              </Typography>
              <Grid container spacing={1.5}>
                {bills.items.map((it, i) => (
                  <Grid key={i} xs={12} sm={6}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <TextField size="small" label="항목" value={it.name} sx={{ width: 120 }}
                        onChange={(e) => { const items = [...bills.items]; items[i] = { ...it, name: e.target.value }; setBills({ ...bills, items }); setBillsSaved(false); }} />
                      <TextField size="small" label="월 금액 (원)" value={it.amount ? it.amount.toLocaleString() : ""} sx={{ flex: 1 }} inputProps={{ inputMode: "numeric" }}
                        onChange={(e) => { const items = [...bills.items]; items[i] = { ...it, amount: Number(e.target.value.replace(/[^\d]/g, "")) || 0 }; setBills({ ...bills, items }); setBillsSaved(false); }} />
                      <IconButton aria-label="항목 삭제" size="small" onClick={() => { setBills({ ...bills, items: bills.items.filter((_, j) => j !== i) }); setBillsSaved(false); }}>
                        <DeleteOutlineRoundedIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  </Grid>
                ))}
              </Grid>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }} sx={{ mt: 2 }}>
                <Button size="small" disabled={bills.items.length >= 12} onClick={() => { setBills({ ...bills, items: [...bills.items, { name: "", amount: 0 }] }); setBillsSaved(false); }}>+ 항목 추가</Button>
                <TextField size="small" type="number" label="나눌 사람 수" value={bills.headcount} sx={{ width: 130 }} inputProps={{ min: 1, max: 10 }}
                  onChange={(e) => { setBills({ ...bills, headcount: Math.max(1, Math.min(10, Number(e.target.value) || 1)) }); setBillsSaved(false); }} />
                <Box sx={{ flex: 1 }} />
                <Button variant="contained" disabled={billsSaved} onClick={async () => { if (await call(() => api.put(`/move-in/${applicationId}/bills`, bills))) setBillsSaved(true); }}>
                  {billsSaved ? "저장됨" : "저장"}
                </Button>
              </Stack>
              <Divider sx={{ my: 2 }} />
              <Stack direction="row" justifyContent="space-between" alignItems="baseline">
                <Typography color="text.secondary">합계 {total.toLocaleString()}원 ÷ {bills.headcount}명</Typography>
                <Typography variant="h5" fontWeight={800} color="primary">1인 월 {perPerson.toLocaleString()}원</Typography>
              </Stack>
            </Paper>
          </Stack>
        )}
      </Container>
      <SiteFooter />
    </Box>
  );
}
