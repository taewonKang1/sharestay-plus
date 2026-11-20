// src/components/SiteHeader.tsx
import { startVisiblePolling } from "../lib/visiblePolling";
import {
  AppBar,
  Badge,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import UserAvatar from "./UserAvatar";
import MenuIcon from "@mui/icons-material/Menu";
import CloseIcon from "@mui/icons-material/Close";
import ChatBubbleOutlineIcon from "@mui/icons-material/ChatBubbleOutline";
import { useEffect, useState } from "react";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { fetchUnreadCount } from "../lib/community";
import BookmarkBorderIcon from "@mui/icons-material/BookmarkBorder";
import { SAVED_SEARCH_EVENT, savedSearchSummary } from "../lib/savedSearch";
import { useAuth } from "../auth/useAuth";
import type { Roles } from "../auth/types";
import { DummyBanner } from "./DummyBadge";

const navLinks: { label: string; href: string; requireRoles?: Roles[] }[] = [
  { label: "방찾기", href: "/rooms" },
  { label: "지도로 찾기", href: "/RoomMap" },
  { label: "룸메이트 찾기", href: "/roommates" },
  { label: "지역 안전도", href: "/safety-map" },
  { label: "이용 가이드", href: "/guide" },
  { label: "AI 비서", href: "/ai", requireRoles: ["GUEST", "HOST", "ADMIN"] },
  { label: "룸 등록", href: "/list-room", requireRoles: ["HOST", "ADMIN"] },
];

type Props = { activePath?: string };

export default function SiteHeader(_: Props) {
  const { user, isLoading, logout } = useAuth();
  const roles = user?.roles ?? (user?.role ? [user.role] : []);

  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // 페이지를 옮기면 모바일 메뉴를 닫는다
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const isActive = (href: string) => location.pathname.toLowerCase().startsWith(href.toLowerCase());

  // 로그인 상태면 안 읽은 메시지 수를 주기적으로 확인한다
  useEffect(() => {
    if (!user) {
      setUnread(0);
      return;
    }
    let cancelled = false;
    const load = () =>
      fetchUnreadCount()
        .then((count) => !cancelled && setUnread(count))
        .catch(() => undefined);
    load();
    const stop = startVisiblePolling(load, 60000);
    return () => {
      cancelled = true;
      stop();
    };
  }, [user, location.pathname]);

  // 저장한 검색의 새 방 수: 5분마다, 그리고 저장·확인할 때 다시 센다
  const [newRooms, setNewRooms] = useState(0);
  useEffect(() => {
    if (!user) {
      setNewRooms(0);
      return;
    }
    let cancelled = false;
    const load = () =>
      savedSearchSummary()
        .then((n) => !cancelled && setNewRooms(n))
        .catch(() => undefined);
    load();
    const stop = startVisiblePolling(load, 300000);
    window.addEventListener(SAVED_SEARCH_EVENT, load);
    return () => {
      cancelled = true;
      stop();
      window.removeEventListener(SAVED_SEARCH_EVENT, load);
    };
  }, [user]);

  const savedSearchButton =
    user && newRooms > 0 ? (
      <Tooltip title={`저장한 검색에 새 방 ${newRooms}개`}>
        <IconButton component={RouterLink} to="/profile?section=saved" color="inherit" aria-label={`저장한 검색 새 방 ${newRooms}개`}>
          <Badge color="error" badgeContent={newRooms} max={99}>
            <BookmarkBorderIcon fontSize="small" />
          </Badge>
        </IconButton>
      </Tooltip>
    ) : null;

  const allowedLinks = navLinks.filter((link) => {
    if (!link.requireRoles) return true;
    return roles.some((role) => link.requireRoles?.includes(role));
  });

  return (
    <>
      <AppBar
        position="fixed"
        color="default"
        elevation={0}
        sx={{
          borderBottom: "1px solid",
          borderColor: "divider",
          backgroundColor: "white",
          boxShadow: "0px 2px 4px rgba(0,0,0,0.08)",
        }}
      >
        <DummyBanner />
        <Toolbar sx={{ display: "flex", justifyContent: "space-between" }}>
          <Box sx={{ flex: "0 0 auto", minWidth: { xs: 0, md: 160 } }}>
            <Typography
              component={RouterLink}
              to="/"
              variant="h5"
              fontWeight={700}
              color="inherit"
              sx={{
                textDecoration: "none",
                px: { xs: 0, sm: 1 },
              }}
            >
              ShareStay+
            </Typography>
          </Box>

          <Box
            component="nav"
            aria-label="주요 메뉴"
            sx={{
              flex: "1 1 auto",
              display: { xs: "none", md: "flex" },
              justifyContent: "center",
            }}
          >
            <Stack
              direction="row"
              spacing={{ xs: 0.75, sm: 1.25, md: 1.75 }}
              alignItems="center"
              flexWrap="wrap"
            >
              {allowedLinks.map((link) => (
                <Button
                  key={link.href}
                  component={RouterLink}
                  to={link.href}
                  color={isActive(link.href) ? "primary" : "inherit"}
                  aria-current={isActive(link.href) ? "page" : undefined}
                  sx={{
                    fontWeight: isActive(link.href) ? 700 : 500,
                    px: { xs: 1.25, sm: 1.75, md: 2 },
                    minWidth: 72,
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  {link.label}
                </Button>
              ))}
            </Stack>
          </Box>

          <Stack direction="row" alignItems="center" spacing={0.5} sx={{ display: { xs: "flex", md: "none" } }}>
            {savedSearchButton}
            {user && (
              <IconButton component={RouterLink} to="/messages" color="inherit" aria-label="메시지">
                <Badge color="error" badgeContent={unread} max={99}>
                  <ChatBubbleOutlineIcon fontSize="small" />
                </Badge>
              </IconButton>
            )}
            <IconButton
              edge="end"
              color="inherit"
              aria-label="메뉴 열기"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <MenuIcon />
            </IconButton>
          </Stack>

          <Box
            sx={{
              flex: "0 0 auto",
              display: { xs: "none", md: "flex" },
              justifyContent: "flex-end",
              pr: 2,
            }}
          >
            {isLoading ? (
              <Typography variant="body2" color="text.secondary">
                Loading...
              </Typography>
            ) : user ? (
              <Stack
                direction="row"
                spacing={{ xs: 0.75, sm: 1.25, md: 1.5 }}
                alignItems="center"
                flexWrap="wrap"
                justifyContent="flex-end"
              >
                <Stack direction="row" spacing={1} alignItems="center" component={RouterLink} to="/profile" sx={{ color: "inherit", textDecoration: "none" }}>
                  <UserAvatar name={user.nickname ?? user.username} src={user.profileImageUrl} size={30} />
                  <Typography variant="body2" fontWeight={600}>
                    {user.nickname ?? user.email ?? user.username}
                  </Typography>
                </Stack>
                {savedSearchButton}
                <Tooltip title="메시지">
                  <IconButton component={RouterLink} to="/messages" color="inherit" aria-label="메시지">
                    <Badge color="error" badgeContent={unread} max={99}>
                      <ChatBubbleOutlineIcon fontSize="small" />
                    </Badge>
                  </IconButton>
                </Tooltip>
                <Button
                  component={RouterLink}
                  to="/profile"
                  color="inherit"
                  sx={{ px: { xs: 1, sm: 1.25, md: 1.5 }, minWidth: "auto" }}
                >
                  프로필
                </Button>
                <Button
                  onClick={logout}
                  color="inherit"
                  sx={{ px: { xs: 1, sm: 1.25, md: 1.5 }, minWidth: "auto" }}
                >
                  로그아웃
                </Button>
                {roles.includes("ADMIN") && (
                  <Button
                    component={RouterLink}
                    to="/admin"
                    color="primary"
                    variant="outlined"
                    sx={{ px: { xs: 1, sm: 1.25, md: 1.5 }, minWidth: "auto" }}
                  >
                    관리자
                  </Button>
                )}
              </Stack>
            ) : (
              <Stack direction="row" spacing={1}>
                <Button component={RouterLink} to="/login" color="inherit">
                  로그인
                </Button>
                <Button component={RouterLink} to="/signup" variant="contained">
                  회원가입
                </Button>
              </Stack>
            )}
          </Box>
        </Toolbar>
      </AppBar>
      <Drawer anchor="right" open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <Box sx={{ width: 280 }} role="navigation" aria-label="모바일 메뉴">
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: 1.5 }}>
            <Stack direction="row" spacing={1.25} alignItems="center">
              {user && <UserAvatar name={user.nickname ?? user.username} src={user.profileImageUrl} size={32} />}
              <Typography fontWeight={800}>
                {user ? `${user.nickname ?? user.email ?? user.username}님` : "ShareStay+"}
              </Typography>
            </Stack>
            <IconButton aria-label="메뉴 닫기" onClick={() => setDrawerOpen(false)}>
              <CloseIcon />
            </IconButton>
          </Stack>
          <Divider />
          <List>
            {allowedLinks.map((link) => (
              <ListItemButton key={link.href} component={RouterLink} to={link.href} selected={isActive(link.href)}>
                <ListItemText primary={link.label} />
              </ListItemButton>
            ))}
            <ListItemButton component={RouterLink} to="/Contact" selected={isActive("/Contact")}>
              <ListItemText primary="고객센터" />
            </ListItemButton>
          </List>
          <Divider />
          {user ? (
            <List>
              <ListItemButton component={RouterLink} to="/messages">
                <ListItemText primary={unread > 0 ? `메시지 (${unread})` : "메시지"} />
              </ListItemButton>
              <ListItemButton component={RouterLink} to="/profile">
                <ListItemText primary="프로필" />
              </ListItemButton>
              {roles.includes("ADMIN") && (
                <ListItemButton component={RouterLink} to="/admin">
                  <ListItemText primary="관리자" />
                </ListItemButton>
              )}
              <ListItemButton
                onClick={() => {
                  setDrawerOpen(false);
                  logout();
                }}
              >
                <ListItemText primary="로그아웃" />
              </ListItemButton>
            </List>
          ) : (
            <Stack spacing={1} sx={{ p: 2 }}>
              <Button component={RouterLink} to="/login" variant="outlined" fullWidth>
                로그인
              </Button>
              <Button component={RouterLink} to="/signup" variant="contained" fullWidth>
                회원가입
              </Button>
            </Stack>
          )}
        </Box>
      </Drawer>
      <Box aria-hidden sx={{ visibility: "hidden" }}><DummyBanner /></Box>
      <Toolbar />
    </>
  );
}
