// src/pages/AdminDashboard.tsx
import { Box, Container, Stack, Tab, Tabs, Typography } from "@mui/material";
import { useState } from "react";
import AdminUsers from "./AdminUsers";
import AdminBans from "./AdminBans";
import AdminInquiries from "./AdminInquiries";
import AdminRoomTrust from "./AdminRoomTrust";
import AiBriefing from "../components/Admin/AiBriefing";
import AiUsagePanel from "../components/Admin/AiUsagePanel";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";

export default function AdminDashboard() {
  const [tabIndex, setTabIndex] = useState(0);

  const handleChange = (_event: React.SyntheticEvent, newValue: number) => {
    setTabIndex(newValue);
  };

  return (
    <Box minHeight="100vh" display="flex" flexDirection="column">
      <SiteHeader />

      <Container sx={{ flex: 1, py: 4 }}>
        <Box
          display="flex"
          alignItems="center"
          flexWrap="wrap"
          mb={2}
          sx={{ borderBottom: 1, borderColor: "divider" }}
        >
          <Typography variant="h5" fontWeight={700} mr={4}>
            관리자 대시보드
          </Typography>
          <Tabs value={tabIndex} onChange={handleChange}>
            <Tab label="회원 관리" />
            <Tab label="Ban 관리" />
            <Tab label="고객 문의" />
            <Tab label="매물 점검" />
            <Tab label="AI 관리" />
          </Tabs>
        </Box>

        {tabIndex === 0 && <AdminUsers />}
        {tabIndex === 1 && <AdminBans />}
        {tabIndex === 2 && <AdminInquiries />}
        {tabIndex === 3 && <AdminRoomTrust />}
        {tabIndex === 4 && (
          <Stack spacing={3}>
            <AiUsagePanel />
            <AiBriefing onOpenInquiries={() => setTabIndex(2)} />
          </Stack>
        )}
      </Container>

      <SiteFooter />
    </Box>
  );
}
