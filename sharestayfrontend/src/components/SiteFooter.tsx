import Grid from "@mui/material/Unstable_Grid2";
import { Box, Container, Divider, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";

const linkSx = { color: "inherit", textDecoration: "none", "&:hover": { textDecoration: "underline" } };

function FooterLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Box component={RouterLink} to={to} sx={linkSx}>
      {children}
    </Box>
  );
}

export default function SiteFooter() {
  return (
    <Box sx={{ bgcolor: "#030b24", color: "rgba(255,255,255,0.75)", py: 6 }}>
      <Container maxWidth="lg">
        <Grid container spacing={4}>
          <Grid xs={12} md={4}>
            <Stack spacing={2}>
              <Typography variant="h6" color="common.white" fontWeight={700}>
                ShareStay+
              </Typography>
              <Typography variant="body2">
                공공데이터 기반 지역 안전도와 검증된 후기로 신뢰할 수 있는 룸쉐어링
                플랫폼입니다. 안전하고 편리한 룸메이트 경험을 도와드립니다.
              </Typography>
            </Stack>
          </Grid>
          <Grid xs={12} md={8}>
            <Grid container spacing={3}>
              <Grid xs={12} sm={4}>
                <Typography
                  variant="subtitle2"
                  color="common.white"
                  fontWeight={700}
                  gutterBottom
                >
                  서비스
                </Typography>
                <Stack spacing={1} fontSize="0.875rem">
                  <FooterLink to="/rooms">방 찾기</FooterLink>
                  <FooterLink to="/RoomMap">지도로 찾기</FooterLink>
                  <FooterLink to="/list-room">방 등록</FooterLink>
                  <FooterLink to="/guide">이용방법</FooterLink>
                </Stack>
              </Grid>
              <Grid xs={12} sm={4}>
                <Typography
                  variant="subtitle2"
                  color="common.white"
                  fontWeight={700}
                  gutterBottom
                >
                  고객지원
                </Typography>
                <Stack spacing={1} fontSize="0.875rem">
                  <FooterLink to="/contact#faq">자주 묻는 질문</FooterLink>
                  <FooterLink to="/contact/inquiry">문의하기</FooterLink>
                  <FooterLink to="/terms">이용약관</FooterLink>
                  <FooterLink to="/privacy">개인정보처리방침</FooterLink>
                </Stack>
              </Grid>
              <Grid xs={12} sm={4}>
                <Typography
                  variant="subtitle2"
                  color="common.white"
                  fontWeight={700}
                  gutterBottom
                >
                  ShareStay+
                </Typography>
                <Stack spacing={1} fontSize="0.875rem">
                  <FooterLink to="/about">서비스 소개</FooterLink>
                  <FooterLink to="/contact">고객센터</FooterLink>
                  <FooterLink to="/messages">메시지함</FooterLink>
                  <FooterLink to="/contact/inquiry?category=GENERAL">제휴 문의</FooterLink>
                </Stack>
              </Grid>
            </Grid>
          </Grid>
        </Grid>
        <Divider sx={{ my: 4, borderColor: "rgba(255,255,255,0.1)" }} />
        <Stack
          direction={{ xs: "column", md: "row" }}
          justifyContent="space-between"
          spacing={2}
        >
          <Typography variant="body2">
            © 2026 ShareStay+. All rights reserved.
          </Typography>
          <Typography variant="body2" sx={{ opacity: 0.6 }}>
            Powered by Readdy
          </Typography>
        </Stack>
      </Container>
    </Box>
  );
}