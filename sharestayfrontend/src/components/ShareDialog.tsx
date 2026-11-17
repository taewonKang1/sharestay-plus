// src/components/ShareDialog.tsx
// 다른 서비스처럼 한 번에 여러 곳으로 공유하는 창
import {
  Alert,
  Avatar,
  Box,
  Button,
  ButtonBase,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Snackbar,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import LinkIcon from "@mui/icons-material/Link";
import FacebookIcon from "@mui/icons-material/Facebook";
import XIcon from "@mui/icons-material/X";
import MailOutlineIcon from "@mui/icons-material/MailOutline";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import ChatBubbleIcon from "@mui/icons-material/ChatBubble";
import HomeIcon from "@mui/icons-material/HomeWorkOutlined";
import { useState, type ReactNode } from "react";
import {
  copyText,
  kakaoShareAvailable,
  nativeShareAvailable,
  openSharePopup,
  shareNative,
  shareTargets,
  shareToKakao,
  type SharePayload,
} from "../lib/share";

interface ShareDialogProps {
  open: boolean;
  onClose: () => void;
  payload: SharePayload | null;
}

interface Target {
  key: string;
  label: string;
  icon: ReactNode;
  bg: string;
  color: string;
  onClick: () => void | Promise<void>;
}

const letter = (ch: string) => (
  <Typography component="span" sx={{ fontWeight: 900, fontSize: 22, lineHeight: 1, fontFamily: "Arial, sans-serif" }}>
    {ch}
  </Typography>
);

export default function ShareDialog({ open, onClose, payload }: ShareDialogProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!payload) return null;

  const copy = async () => {
    const ok = await copyText(payload.url);
    if (ok) setToast("링크를 복사했어요");
    else setError("복사하지 못했습니다. 아래 주소를 직접 선택해 복사해 주세요.");
  };

  const targets: Target[] = [
    ...(kakaoShareAvailable()
      ? [
          {
            key: "kakao",
            label: "카카오톡",
            icon: <ChatBubbleIcon />,
            bg: "#FEE500",
            color: "#191919",
            onClick: async () => {
              try {
                await shareToKakao(payload);
              } catch {
                setError("카카오톡 공유를 열지 못했습니다. 링크 복사를 이용해 주세요.");
              }
            },
          },
        ]
      : []),
    { key: "copy", label: "링크 복사", icon: <LinkIcon />, bg: "#e8eefc", color: "#0c51ff", onClick: copy },
    {
      key: "facebook",
      label: "페이스북",
      icon: <FacebookIcon />,
      bg: "#1877F2",
      color: "#fff",
      onClick: () => openSharePopup(shareTargets.facebook(payload)),
    },
    { key: "x", label: "X", icon: <XIcon />, bg: "#000", color: "#fff", onClick: () => openSharePopup(shareTargets.x(payload)) },
    {
      key: "naver",
      label: "네이버",
      icon: letter("N"),
      bg: "#03C75A",
      color: "#fff",
      onClick: () => openSharePopup(shareTargets.naver(payload)),
    },
    {
      key: "band",
      label: "밴드",
      icon: letter("b"),
      bg: "#2DC24B",
      color: "#fff",
      onClick: () => openSharePopup(shareTargets.band(payload)),
    },
    {
      key: "email",
      label: "이메일",
      icon: <MailOutlineIcon />,
      bg: "#f1f3f6",
      color: "#333",
      onClick: () => {
        window.location.href = shareTargets.email(payload);
      },
    },
    ...(nativeShareAvailable()
      ? [
          {
            key: "more",
            label: "더보기",
            icon: <MoreHorizIcon />,
            bg: "#f1f3f6",
            color: "#333",
            onClick: async () => {
              await shareNative(payload);
            },
          },
        ]
      : []),
  ];

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        fullWidth
        maxWidth="xs"
        aria-labelledby="share-dialog-title"
        PaperProps={{
          sx: isMobile
            ? { position: "fixed", bottom: 0, m: 0, width: "100%", maxWidth: "100%", borderRadius: "20px 20px 0 0" }
            : { borderRadius: 4 },
        }}
      >
        <DialogTitle id="share-dialog-title" sx={{ fontWeight: 800, pr: 6 }}>
          공유하기
          <IconButton aria-label="닫기" onClick={onClose} sx={{ position: "absolute", right: 12, top: 12 }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ pb: 3 }}>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ p: 1.5, mb: 2.5, borderRadius: 3, bgcolor: "#f6f8fc" }}>
            <Avatar
              variant="rounded"
              src={payload.imageUrl}
              alt=""
              sx={{ width: 56, height: 56, bgcolor: "#dfe7fb", color: "#0c51ff" }}
            >
              <HomeIcon />
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography fontWeight={700} noWrap>
                {payload.title}
              </Typography>
              {payload.description && (
                <Typography variant="body2" color="text.secondary" noWrap>
                  {payload.description}
                </Typography>
              )}
            </Box>
          </Stack>

          <Box
            role="list"
            sx={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", rowGap: 2, columnGap: 1, mb: 3 }}
          >
            {targets.map((t) => (
              <ButtonBase
                key={t.key}
                role="listitem"
                aria-label={`${t.label}(으)로 공유`}
                onClick={() => {
                  setError(null);
                  void t.onClick();
                }}
                sx={{ flexDirection: "column", gap: 0.75, borderRadius: 2, py: 0.5 }}
              >
                <Box
                  sx={{
                    width: 52,
                    height: 52,
                    borderRadius: "50%",
                    display: "grid",
                    placeItems: "center",
                    bgcolor: t.bg,
                    color: t.color,
                    transition: "transform .15s",
                    ".MuiButtonBase-root:hover &": { transform: "scale(1.06)" },
                  }}
                >
                  {t.icon}
                </Box>
                <Typography variant="caption" sx={{ fontWeight: 600 }}>
                  {t.label}
                </Typography>
              </ButtonBase>
            ))}
          </Box>

          {error && (
            <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setError(null)}>
              {error}
            </Alert>
          )}

          <TextField
            fullWidth
            size="small"
            value={payload.url}
            label="링크"
            inputProps={{ readOnly: true, onFocus: (e) => e.currentTarget.select() }}
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  <Button size="small" onClick={copy} sx={{ fontWeight: 700 }}>
                    복사
                  </Button>
                </InputAdornment>
              ),
            }}
          />
        </DialogContent>
      </Dialog>
      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={2200}
        onClose={() => setToast(null)}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </>
  );
}
