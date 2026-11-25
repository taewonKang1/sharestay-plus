// src/components/SiteFooter.tsx
import Grid from "@mui/material/Unstable_Grid2";
import { Box, Button, Container, Stack, Typography } from "@mui/material";
import HomeWorkRoundedIcon from "@mui/icons-material/HomeWorkRounded";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";
import VerifiedOutlinedIcon from "@mui/icons-material/VerifiedOutlined";
import ChatBubbleOutlineIcon from "@mui/icons-material/ChatBubbleOutline";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import { Link as RouterLink } from "react-router-dom";
import type { ReactNode } from "react";

const ACCENT = "#7fa5ff";

const columns: { title: string; links: { to: string; label: string }[] }[] = [
  {
    title: "서비스",
    links: [
      { to: "/rooms", label: "방 찾기" },
      { to: "/RoomMap", label: "지도로 찾기" },
      { to: "/list-room", label: "방 등록" },
      { to: "/guide", label: "이용방법" },
      { to: "/game/", label: "미니게임 · 좀비 하우스" },
      { to: "/game/race/", label: "미니게임 · 칼치기 러시" },
    ],
  },
  {
    title: "고객지원",
    links: [
      { to: "/contact#faq", label: "자주 묻는 질문" },
      { to: "/contact/inquiry", label: "문의하기" },
      { to: "/terms", label: "이용약관" },
      { to: "/privacy", label: "개인정보처리방침" },
    ],
  },
  {
    title: "ShareStay+",
    links: [
      { to: "/about", label: "서비스 소개" },
      { to: "/contact", label: "고객센터" },
      { to: "/messages", label: "메시지함" },
      { to: "/contact/inquiry?category=GENERAL", label: "제휴 문의" },
    ],
  },
];

const badges = [
  { icon: <ShieldOutlinedIcon sx={{ fontSize: 16 }} />, label: "공공데이터 안전도" },
  { icon: <VerifiedOutlinedIcon sx={{ fontSize: 16 }} />, label: "입주자 검증 후기" },
  { icon: <ChatBubbleOutlineIcon sx={{ fontSize: 16 }} />, label: "호스트 1:1 메시지" },
];

function FooterLink({ to, children }: { to: string; children: ReactNode }) {
  // /game/ 은 React 밖의 정적 페이지라 전체 새로 불러오기가 필요하다.
  const linkProps = to.startsWith("/game/") ? { component: "a" as const, href: to } : { component: RouterLink, to };
  return (
    <Box
      {...linkProps}
      sx={{
        color: "rgba(255,255,255,0.72)",
        textDecoration: "none",
        fontSize: 14,
        display: "inline-flex",
        alignItems: "center",
        gap: 0.5,
        width: "fit-content",
        transition: "color .15s, transform .15s",
        "&:hover, &:focus-visible": { color: "#fff", transform: "translateX(2px)" },
      }}
    >
      {children}
    </Box>
  );
}

/** hideCta: 자체 안내 띠가 있는 페이지(홈)에서는 하단 안내 띠를 숨긴다 */
export default function SiteFooter({ hideCta = false }: { hideCta?: boolean }) {
  return (
    <Box component="footer" sx={{ bgcolor: "#030b24", color: "rgba(255,255,255,0.72)" }}>
      {/* 안내 띠 */}
      {!hideCta && (
      <Box
        sx={{
          background: "linear-gradient(100deg, #0c51ff 0%, #3a6dff 55%, #6f8dff 100%)",
          color: "#fff",
        }}
      >
        <Container maxWidth="lg">
          <Stack
            direction={{ xs: "column", md: "row" }}
            alignItems={{ xs: "flex-start", md: "center" }}
            justifyContent="space-between"
            spacing={2}
            sx={{ py: { xs: 3.5, md: 4 } }}
          >
            <Box>
              <Typography fontWeight={800} sx={{ fontSize: { xs: 20, md: 24 } }}>
                나에게 맞는 방과 룸메이트, 지금 찾아보세요
              </Typography>
              <Typography sx={{ opacity: 0.85, mt: 0.5, fontSize: 15 }}>
                동네 안전도와 실제 입주 후기를 함께 확인할 수 있어요.
              </Typography>
            </Box>
            <Stack direction="row" spacing={1.25}>
              <Button
                component={RouterLink}
                to="/rooms"
                variant="contained"
                endIcon={<ArrowForwardIcon />}
                sx={{
                  bgcolor: "#fff",
                  color: "#0c51ff",
                  fontWeight: 800,
                  borderRadius: 999,
                  px: 2.5,
                  boxShadow: "none",
                  "&:hover": { bgcolor: "#eef3ff", boxShadow: "none" },
                }}
              >
                방 찾기
              </Button>
              <Button
                component={RouterLink}
                to="/list-room"
                variant="outlined"
                sx={{
                  color: "#fff",
                  borderColor: "rgba(255,255,255,0.6)",
                  fontWeight: 700,
                  borderRadius: 999,
                  px: 2.5,
                  "&:hover": { borderColor: "#fff", bgcolor: "rgba(255,255,255,0.08)" },
                }}
              >
                방 등록하기
              </Button>
            </Stack>
          </Stack>
        </Container>
      </Box>
      )}

      <Container maxWidth="lg" sx={{ pt: { xs: 5, md: 7 }, pb: 4 }}>
        <Grid container spacing={{ xs: 4, md: 6 }}>
          {/* 브랜드 */}
          <Grid xs={12} md={5}>
            <Stack spacing={2.25}>
              <Stack direction="row" spacing={1.25} alignItems="center">
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: 2.5,
                    display: "grid",
                    placeItems: "center",
                    bgcolor: "#0c51ff",
                    color: "#fff",
                  }}
                >
                  <HomeWorkRoundedIcon fontSize="small" />
                </Box>
                <Typography variant="h6" color="common.white" fontWeight={800} letterSpacing={-0.3}>
                  ShareStay+
                </Typography>
              </Stack>
              <Typography variant="body2" sx={{ lineHeight: 1.8, maxWidth: 380 }}>
                공공데이터 기반 지역 안전도와 검증된 후기로 신뢰할 수 있는 룸쉐어링 플랫폼입니다. 안전하고 편리한 룸메이트
                경험을 도와드립니다.
              </Typography>
              <Stack direction="row" flexWrap="wrap" useFlexGap gap={1}>
                {badges.map((b) => (
                  <Stack
                    key={b.label}
                    direction="row"
                    spacing={0.75}
                    alignItems="center"
                    sx={{
                      px: 1.25,
                      py: 0.5,
                      borderRadius: 999,
                      border: "1px solid rgba(255,255,255,0.14)",
                      bgcolor: "rgba(255,255,255,0.04)",
                      color: ACCENT,
                      fontSize: 12.5,
                    }}
                  >
                    {b.icon}
                    <span style={{ color: "rgba(255,255,255,0.8)" }}>{b.label}</span>
                  </Stack>
                ))}
              </Stack>
              <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.5)" }}>
                고객센터 온라인 문의 24시간 접수 · 답변 평일 09:00–18:00
              </Typography>
            </Stack>
          </Grid>

          {/* 링크 */}
          <Grid xs={12} md={7}>
            <Grid container spacing={3}>
              {columns.map((col) => (
                <Grid key={col.title} xs={6} sm={4}>
                  <Typography
                    component="h2"
                    sx={{
                      color: "#fff",
                      fontWeight: 800,
                      fontSize: 13,
                      letterSpacing: 0.4,
                      mb: 1.75,
                      pb: 1,
                      borderBottom: `2px solid ${ACCENT}`,
                      width: "fit-content",
                    }}
                  >
                    {col.title}
                  </Typography>
                  <Stack component="nav" aria-label={`${col.title} 링크`} spacing={1.25}>
                    {col.links.map((l) => (
                      <FooterLink key={l.label} to={l.to}>
                        {l.label}
                      </FooterLink>
                    ))}
                  </Stack>
                </Grid>
              ))}
            </Grid>
          </Grid>
        </Grid>

        {/* 하단 줄 */}
        <Box sx={{ mt: { xs: 5, md: 6 }, pt: 3, borderTop: "1px solid rgba(255,255,255,0.1)" }}>
          <Stack
            direction={{ xs: "column", md: "row" }}
            justifyContent="space-between"
            alignItems={{ xs: "flex-start", md: "center" }}
            spacing={1.5}
          >
            <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.55)" }}>
                © 2026 ShareStay+. All rights reserved.
              </Typography>
              <FooterLink to="/terms">이용약관</FooterLink>
              <Box component={RouterLink} to="/privacy" sx={{ color: "#fff", fontWeight: 700, fontSize: 14, textDecoration: "none", "&:hover": { textDecoration: "underline" } }}>
                개인정보처리방침
              </Box>
            </Stack>
            <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.45)", maxWidth: 520 }}>
              지역 안전도 출처: 행정안전부 지역안전지수, 경찰청 범죄 통계, 행정안전부 주민등록 인구 (공공누리 제1유형)
            </Typography>
          </Stack>
        </Box>
      </Container>
    </Box>
  );
}
