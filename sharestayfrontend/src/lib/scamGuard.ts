// src/lib/scamGuard.ts
// 메시지에서 사기 위험 신호(플랫폼 밖 송금·연락 유도)를 찾는다. 서버 부하 없이 화면에서만 검사한다.

type Rule = { label: string; pattern: RegExp };

const RULES: Rule[] = [
  { label: "계좌번호", pattern: /\d{2,6}-\d{2,6}-\d{2,8}|계좌\s*번호|계좌로|입금\s*계좌/ },
  { label: "선입금·가계약금 요구", pattern: /선입금|먼저\s*입금|가계약금|예약금|계약금\s*(먼저|부터)|입금\s*(해|하)\s*(주|줘)/ },
  { label: "급한 송금 재촉", pattern: /(오늘|지금|바로)\s*(안에|까지)?\s*(입금|송금|이체)|다른\s*사람.{0,10}(먼저|계약)/ },
  { label: "외부 메신저로 이동", pattern: /카톡\s*(아이디|id|ID)|카카오톡\s*(아이디|id|ID)|오픈\s*채팅|open\.kakao\.com|텔레그램|라인\s*(아이디|id|ID)|위챗/ },
  { label: "상품권·가상화폐 결제", pattern: /상품권|기프트\s*카드|문화상품권|비트코인|코인으로|USDT|테더/ },
  { label: "방 보지 않고 계약 유도", pattern: /(방|집)\s*(안|못)\s*보(고|셔도)|사진(만|으로)\s*(보고|계약)|해외(에|라서)?\s*(있|거주)/ },
];

export function detectScamSignals(text?: string | null): string[] {
  if (!text) return [];
  const found = RULES.filter((r) => r.pattern.test(text)).map((r) => r.label);
  return Array.from(new Set(found));
}

export const SCAM_TIPS = [
  "계약 전에는 방을 직접 보고, 집주인 신분과 등기부등본을 확인하세요.",
  "입금은 계약서를 쓴 뒤 등기부상 집주인 명의 계좌로만 하세요.",
  "대화는 ShareStay+ 메시지 안에서 이어가야 문제가 생겼을 때 기록이 남아요.",
];
