// src/pages/NotFound.tsx
import { Box, Button, Container, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";

export default function NotFound() {
  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh" }}>
      <SiteHeader />
      <Container maxWidth="sm" sx={{ py: { xs: 10, md: 14 } }}>
        <Stack spacing={2} alignItems="center" textAlign="center">
          <Typography variant="h2" fontWeight={800} color="primary">
            404
          </Typography>
          <Typography variant="h5" fontWeight={700}>
            페이지를 찾을 수 없습니다
          </Typography>
          <Typography color="text.secondary">주소가 바뀌었거나 삭제된 페이지일 수 있어요.</Typography>
          <Stack direction="row" spacing={1.5}>
            <Button variant="contained" component={RouterLink} to="/">
              홈으로
            </Button>
            <Button variant="outlined" component={RouterLink} to="/rooms">
              방 찾기
            </Button>
          </Stack>
        </Stack>
      </Container>
      <SiteFooter />
    </Box>
  );
}
