// src/pages/About.tsx
// 서비스 소개
import { Box, Button, Container, Paper, Stack, Typography } from "@mui/material";
import Grid from "@mui/material/Unstable_Grid2";
import SearchIcon from "@mui/icons-material/Search";
import HowToRegIcon from "@mui/icons-material/HowToReg";
import ChatIcon from "@mui/icons-material/ChatBubbleOutline";
import StarIcon from "@mui/icons-material/StarOutline";
import { Link as RouterLink } from "react-router-dom";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";

const steps = [
  {
    icon: <SearchIcon fontSize="large" color="primary" />,
    title: "조건으로 찾기",
    body: "지역, 가격, 방 유형, 편의시설, 생활 패턴으로 나에게 맞는 방과 룸메이트를 찾습니다.",
  },
  {
    icon: <ChatIcon fontSize="large" color="primary" />,
    title: "호스트에게 문의",
    body: "궁금한 점은 1:1 메시지로 바로 물어보고, 응답률과 응답 시간으로 호스트를 확인합니다.",
  },
  {
    icon: <HowToRegIcon fontSize="large" color="primary" />,
    title: "입주 신청",
    body: "자기소개와 희망 입주 시기를 담아 신청하고, 호스트의 수락·거절 결과를 바로 확인합니다.",
  },
  {
    icon: <StarIcon fontSize="large" color="primary" />,
    title: "검증된 후기",
    body: "입주가 수락된 사람만 후기를 남길 수 있어 믿을 수 있는 평가만 쌓입니다.",
  },
];

export default function About() {
  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh" }}>
      <SiteHeader />
      <Box sx={{ bgcolor: "#0c51ff", color: "white", py: { xs: 8, md: 12 }, px: 2, textAlign: "center" }}>
        <Typography variant="h3" fontWeight={800} sx={{ fontSize: { xs: 32, md: 48 } }}>
          ShareStay+
        </Typography>
        <Typography sx={{ mt: 2, opacity: 0.9, fontSize: { xs: 17, md: 20 } }}>
          안전하고 효율적인 룸메이트 매칭을 위한 룸쉐어 플랫폼
        </Typography>
      </Box>

      <Container maxWidth="lg" sx={{ py: { xs: 6, md: 8 } }}>
        <Paper sx={{ p: { xs: 3, md: 5 }, borderRadius: 4, mb: 6 }}>
          <Typography variant="h5" fontWeight={800} gutterBottom>
            왜 만들었나요?
          </Typography>
          <Typography color="text.secondary" sx={{ lineHeight: 1.9 }}>
            자취방과 룸메이트 구하기는 커뮤니티 게시글이나 지인 소개 같은 비공식 경로에 의존하는 경우가 많아 신뢰성과 안전성
            문제가 있었고, 원하는 조건으로 방과 룸메이트를 찾기도 어려웠습니다. ShareStay+는 위치, 가격, 조건, 룸메이트의
            라이프스타일을 기준으로 방과 룸메이트를 쉽게 찾고, 문의부터 입주 신청, 후기까지 한곳에서 이어지도록 만든 서비스입니다.
            대학생과 직장인처럼 혼자 살 집과 함께 살 사람을 찾는 분들을 위해 기획했습니다.
          </Typography>
        </Paper>

        <Typography variant="h5" fontWeight={800} sx={{ mb: 3 }}>
          이렇게 이용해요
        </Typography>
        <Grid container spacing={3}>
          {steps.map((s, i) => (
            <Grid key={s.title} xs={12} sm={6} md={3}>
              <Paper sx={{ p: 3, borderRadius: 4, height: "100%" }}>
                <Stack spacing={1.5}>
                  {s.icon}
                  <Typography variant="overline" color="text.secondary">
                    STEP {i + 1}
                  </Typography>
                  <Typography variant="h6" fontWeight={800}>
                    {s.title}
                  </Typography>
                  <Typography color="text.secondary">{s.body}</Typography>
                </Stack>
              </Paper>
            </Grid>
          ))}
        </Grid>

        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} justifyContent="center" sx={{ mt: 6 }}>
          <Button variant="contained" size="large" component={RouterLink} to="/rooms" sx={{ borderRadius: 999 }}>
            방 찾아보기
          </Button>
          <Button variant="outlined" size="large" component={RouterLink} to="/contact" sx={{ borderRadius: 999 }}>
            고객센터
          </Button>
        </Stack>
      </Container>
      <SiteFooter />
    </Box>
  );
}
