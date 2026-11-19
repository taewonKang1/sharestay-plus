// src/components/NotificationSettings.tsx
// 알림 받기 + 홈 화면 앱 설치 안내 (프로필·메시지 화면에서 사용)
import { Alert, Box, Button, Paper, Stack, Typography } from "@mui/material";
import NotificationsActiveRoundedIcon from "@mui/icons-material/NotificationsActiveRounded";
import InstallMobileRoundedIcon from "@mui/icons-material/InstallMobileRounded";
import { useEffect, useState } from "react";
import {
  canPromptInstall, disablePush, enablePush, iosInstallHint, isStandalone, onInstallChange, promptInstall, pushState,
  sendTestPush, type PushState,
} from "../lib/push";
import { apiErrorMessage } from "../lib/community";

export default function NotificationSettings({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);
  const [installable, setInstallable] = useState(canPromptInstall());

  useEffect(() => {
    pushState().then(setState).catch(() => setState("unsupported"));
    return onInstallChange(() => setInstallable(canPromptInstall()));
  }, []);

  const toggle = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (state === "on") {
        setState(await disablePush());
        setMsg({ type: "info", text: "이 기기의 알림을 껐어요." });
      } else {
        const s = await enablePush();
        setState(s);
        if (s === "on") {
          await sendTestPush().catch(() => undefined);
          setMsg({ type: "success", text: "알림을 켰어요. 시험 알림을 보냈습니다." });
        } else if (s === "denied") {
          setMsg({ type: "error", text: "브라우저에서 알림이 차단돼 있어요. 주소창 왼쪽 자물쇠 → 알림 → 허용으로 바꿔 주세요." });
        }
      }
    } catch (err) {
      setMsg({ type: "error", text: apiErrorMessage(err, "알림 설정을 바꾸지 못했어요.") });
    } finally {
      setBusy(false);
    }
  };

  if (state === null) return null;
  if (compact && state === "on") return null;

  const body = (
    <Stack spacing={1.25}>
      <Stack direction="row" spacing={1} alignItems="center">
        <NotificationsActiveRoundedIcon color="primary" />
        <Typography fontWeight={800}>새 메시지·지원 알림</Typography>
      </Stack>
      {state === "ios-needs-install" ? (
        <Typography variant="body2" color="text.secondary">
          아이폰은 홈 화면에 추가한 뒤에 알림을 받을 수 있어요. 사파리 아래쪽 <b>공유 버튼(□↑)</b> → <b>홈 화면에 추가</b>를 누르고,
          홈 화면의 ShareStay+ 아이콘으로 열어 이 버튼을 다시 눌러 주세요.
        </Typography>
      ) : state === "unsupported" ? (
        <Typography variant="body2" color="text.secondary">이 브라우저는 알림을 지원하지 않아요. 크롬·엣지·사파리 최신 버전에서 열어 주세요.</Typography>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary">
            {state === "on"
              ? "이 기기로 새 메시지, 룸메이트 지원, 지원 결과를 바로 알려 드려요."
              : "사이트를 닫아 둬도 새 메시지와 지원 소식을 휴대폰·PC 알림으로 받아 보세요."}
          </Typography>
          <Box>
            <Button variant={state === "on" ? "outlined" : "contained"} onClick={toggle} disabled={busy || state === "denied"}>
              {state === "on" ? "이 기기 알림 끄기" : state === "denied" ? "알림이 차단됨" : "알림 받기"}
            </Button>
          </Box>
        </>
      )}
      {!isStandalone() && (installable || iosInstallHint()) && state !== "ios-needs-install" && (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ pt: 0.5 }}>
          <InstallMobileRoundedIcon fontSize="small" color="action" />
          {installable ? (
            <Button size="small" onClick={() => promptInstall()}>홈 화면에 앱으로 설치</Button>
          ) : (
            <Typography variant="caption" color="text.secondary">공유 버튼 → 홈 화면에 추가로 앱처럼 쓸 수 있어요.</Typography>
          )}
        </Stack>
      )}
      {msg && <Alert severity={msg.type}>{msg.text}</Alert>}
    </Stack>
  );

  return compact ? (
    <Alert severity="info" icon={false} sx={{ borderRadius: 3 }}>{body}</Alert>
  ) : (
    <Paper sx={{ p: 2.5, borderRadius: 3 }}>{body}</Paper>
  );
}
