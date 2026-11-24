// src/pages/AdminDashboard.tsx
import { Box, Container, Stack, Tab, Tabs, Typography } from "@mui/material";
import { useSearchParams } from "react-router-dom";
import AdminUsers from "./AdminUsers";
import AdminBans from "./AdminBans";
import AdminInquiries from "./AdminInquiries";
import AdminRoomTrust from "./AdminRoomTrust";
import AdminContent from "./AdminContent";
import AiBriefing from "../components/Admin/AiBriefing";
import AiUsagePanel from "../components/Admin/AiUsagePanel";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import AiChat from "./AiChat";
import ActivityLogs from "../components/Admin/ActivityLogs";
import GameConfigPanel from "../components/Admin/GameConfigPanel";

// 주소의 ?tab= 으로 탭을 기억한다 (새로고침해도 그대로)
const TABS = ["users", "bans", "inquiries", "rooms", "ai-assistant", "ai", "logs", "content", "games"] as const;

export default function AdminDashboard() {
  const [params, setParams] = useSearchParams();
  const tabIndex = Math.max(0, TABS.indexOf((params.get("tab") ?? "users") as (typeof TABS)[number]));
  const setTabIndex = (i: number) => setParams({ tab: TABS[i] });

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
          <Tabs value={tabIndex} onChange={handleChange} variant="scrollable" allowScrollButtonsMobile>
            <Tab label="회원 관리" />
            <Tab label="Ban 관리" />
            <Tab label="고객 문의" />
            <Tab label="매물 점검" />
            <Tab label="AI 비서" />
            <Tab label="AI 관리" />
            <Tab label="검색·위치 기록" />
            <Tab label="콘텐츠 관리" />
            <Tab label="게임 난이도" />
          </Tabs>
        </Box>

        {tabIndex === 0 && <AdminUsers />}
        {tabIndex === 1 && <AdminBans />}
        {tabIndex === 2 && <AdminInquiries />}
        {tabIndex === 3 && <AdminRoomTrust />}
        {tabIndex === 4 && <AiChat embedded />}
        {tabIndex === 5 && (
          <Stack spacing={3}>
            <AiUsagePanel />
            <AiBriefing onOpenInquiries={() => setTabIndex(2)} />
          </Stack>
        )}
        {tabIndex === TABS.indexOf("logs") && <ActivityLogs />}
        {tabIndex === TABS.indexOf("content") && <AdminContent />}
        {tabIndex === TABS.indexOf("games") && <GameConfigPanel />}
      </Container>

      <SiteFooter />
    </Box>
  );
}
