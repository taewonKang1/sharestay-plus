// src/components/Profile/ProfileImageEditor.tsx
// 프로필 사진: 누르면 바꾸기 / 지우기
import { Box, CircularProgress, IconButton, Menu, MenuItem, Snackbar, Tooltip } from "@mui/material";
import PhotoCameraIcon from "@mui/icons-material/PhotoCamera";
import { useRef, useState } from "react";
import UserAvatar from "../UserAvatar";
import { useAuth } from "../../auth/useAuth";
import { apiErrorMessage } from "../../lib/community";
import { deleteProfileImage, uploadProfileImage, validateProfileImage } from "../../lib/profileImage";

export default function ProfileImageEditor({ size = 96 }: { size?: number }) {
  const { user, refreshProfile } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!user) return null;
  const hasImage = Boolean(user.profileImageUrl);

  const pick = () => {
    setAnchor(null);
    inputRef.current?.click();
  };

  const onFile = async (file?: File | null) => {
    if (!file) return;
    const invalid = validateProfileImage(file);
    if (invalid) {
      setMessage(invalid);
      return;
    }
    setBusy(true);
    try {
      await uploadProfileImage(file);
      await refreshProfile();
      setMessage("프로필 사진을 바꿨어요.");
    } catch (err) {
      setMessage(apiErrorMessage(err, "사진을 올리지 못했어요."));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async () => {
    setAnchor(null);
    setBusy(true);
    try {
      await deleteProfileImage();
      await refreshProfile();
      setMessage("프로필 사진을 지웠어요.");
    } catch (err) {
      setMessage(apiErrorMessage(err, "사진을 지우지 못했어요."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ position: "relative", width: size, height: size }}>
      <UserAvatar name={user.nickname ?? user.username} src={user.profileImageUrl} size={size} sx={{ boxShadow: "0 8px 20px rgba(12,31,89,0.15)", border: "3px solid #fff" }} />
      {busy && (
        <Box sx={{ position: "absolute", inset: 0, borderRadius: "50%", bgcolor: "rgba(255,255,255,0.6)", display: "grid", placeItems: "center" }}>
          <CircularProgress size={28} />
        </Box>
      )}
      <Tooltip title={hasImage ? "프로필 사진 바꾸기·지우기" : "프로필 사진 올리기"}>
        <IconButton
          aria-label={hasImage ? "프로필 사진 바꾸기 또는 지우기" : "프로필 사진 올리기"}
          aria-haspopup={hasImage ? "menu" : undefined}
          onClick={(e) => (hasImage ? setAnchor(e.currentTarget) : pick())}
          disabled={busy}
          size="small"
          sx={{
            position: "absolute",
            right: -2,
            bottom: -2,
            bgcolor: "primary.main",
            color: "#fff",
            border: "2px solid #fff",
            "&:hover": { bgcolor: "primary.dark" },
          }}
        >
          <PhotoCameraIcon sx={{ fontSize: 18 }} />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        <MenuItem onClick={pick}>사진 바꾸기</MenuItem>
        <MenuItem onClick={remove} sx={{ color: "error.main" }}>
          사진 지우기
        </MenuItem>
      </Menu>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        hidden
        aria-label="프로필 사진 파일"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      <Snackbar open={Boolean(message)} autoHideDuration={2500} onClose={() => setMessage(null)} message={message} />
    </Box>
  );
}
