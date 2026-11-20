// src/pages/Privacy.tsx
import { Box, Container, Paper, Stack, Typography } from "@mui/material";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";

const policies = [
  {
    title: "수집하는 개인정보 항목",
    body: "회사는 회원가입, 상담, 서비스 신청 등을 위해 다음과 같은 개인정보를 수집합니다. 필수 항목: 아이디, 비밀번호, 닉네임, 이메일. 선택 항목: 연락처, 선호 설정, 부가 정보. 서비스 이용 과정에서 자동으로 생성·수집되는 항목: 접속 IP 주소와 국가, 로그인 일시·방법·성공 여부, 브라우저·운영체제·기기 종류와 모델, 화면·창 크기, 언어, 시간대, 네트워크 종류, 방문한 페이지와 머문 시간, 유입 경로(이전 사이트, 광고 링크 정보). 이 정보는 부정 이용 방지, 계정 보호, 서비스 개선에 쓰며 로그인 기록은 180일 뒤 삭제합니다. 접속 이력(IP 주소·기기 종류)도 180일 보관합니다. 신고·분쟁 처리와 부정 이용 확인을 위해 운영진이 관리자 비밀번호 확인 후 회원의 활동 내역과 1:1 대화 내용을 열람할 수 있습니다. 방찾기·지도·룸메이트 화면에서 한 검색어와 검색 조건(결과 수, 접속 IP 포함)은 서비스 개선과 부정 이용 확인을 위해 기록합니다. 위치(GPS 좌표)는 지도에서 ‘내 위치’를 허용하고 위치 기록에 따로 동의한 경우에만 저장하며, 동의하지 않으면 지도 표시에만 쓰고 저장하지 않습니다. AI 비서 대화는 계정에 저장되며 회원이 지운 대화도 분쟁·부정 이용 확인을 위해 운영진이 열람할 수 있습니다. 입력 중인 내용, 카메라·마이크 정보는 수집하지 않습니다.",
  },
  {
    title: "개인정보의 수집 및 이용 목적",
    body: "서비스 제공에 관한 계약 이행 및 서비스 제공에 따른 요금정산, 회원 관리, 신규 서비스 개발 및 마케팅 목적, 민원 처리 등을 위해 개인정보를 활용합니다.",
  },
  {
    title: "AI 기능과 처리 위탁",
    body: "회사는 AI 도우미(질문 답변), 방 등록 초안 작성(사진 분석), 룸메이트 궁합 설명, 생활 약속서 다듬기, 운영 브리핑, 회원 간 메시지의 사기 위험 점검에 Anthropic(미국)의 Claude AI를 사용합니다. 이를 위해 AI에 입력한 질문과 보고 있는 화면 주소, 올린 방 사진, 생활 패턴과 글 내용, 약속서와 방 정보, 고객 문의 내용, 회원끼리 주고받은 메시지 본문이 Anthropic으로 전송되어 답변 생성에만 쓰입니다. 메시지 점검 결과(위험 사유)는 해당 메시지에 함께 저장되며 메시지를 지우거나 탈퇴하면 함께 삭제됩니다. AI 답변은 틀릴 수 있으며 법률·계약 판단을 대신하지 않습니다.",
  },
  {
    title: "개인정보의 보유 및 이용기간",
    body: "회사는 이용자의 개인정보를 원칙적으로 수집 및 이용 목적이 달성되면 지체 없이 파기합니다. 단, 관련 법령에 따라 일정 기간 보관할 필요가 있는 경우 해당 기간 동안 보관합니다.",
  },
  {
    title: "개인정보의 파기 절차 및 방법",
    body: "전자적 파일 형태의 정보는 복구 및 재생이 되지 않도록 기술적인 방법을 이용하여 삭제하며, 종이에 출력된 개인정보는 분쇄기로 분쇄하거나 소각을 통하여 파기합니다.",
  },
];

export default function Privacy() {
  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh" }}>
      <SiteHeader />
      <Container maxWidth="md" sx={{ py: { xs: 6, md: 8 } }}>
        <Paper
          sx={{
            p: { xs: 3, md: 5 },
            borderRadius: 4,
            boxShadow: "0 24px 48px rgba(15, 40, 105, 0.08)",
            bgcolor: "white",
          }}
        >
          <Stack spacing={3}>
            <Typography variant="h4" fontWeight={800}>
              개인정보처리방침
            </Typography>
            <Typography color="text.secondary">
              ShareStay+는 이용자의 개인정보를 소중히 여기며, 안전하고 투명하게
              처리하기 위해 최선을 다하고 있습니다.
            </Typography>
            {policies.map((policy) => (
              <Stack spacing={1.5} key={policy.title}>
                <Typography variant="h6" fontWeight={700}>
                  {policy.title}
                </Typography>
                <Typography color="text.secondary">{policy.body}</Typography>
              </Stack>
            ))}
            <Typography variant="body2" color="text.secondary">
              ※ 본 방침은 2026년 1월 1일부터 적용됩니다.
            </Typography>
          </Stack>
        </Paper>
      </Container>
      <SiteFooter />
    </Box>
  );
}
