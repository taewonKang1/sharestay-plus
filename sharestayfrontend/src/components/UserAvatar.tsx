// src/components/UserAvatar.tsx
// 프로필 사진이 있으면 사진, 없으면 이름 첫 글자
import { Avatar, type SxProps, type Theme } from "@mui/material";
import { resolveRoomImageUrl } from "../types/room";

interface Props {
  name?: string | null;
  src?: string | null;
  size?: number;
  color?: string;
  sx?: SxProps<Theme>;
}

export default function UserAvatar({ name, src, size = 40, color, sx }: Props) {
  const initial = (name ?? "?").trim().slice(0, 1).toUpperCase() || "?";
  return (
    <Avatar
      src={resolveRoomImageUrl(src) ?? undefined}
      alt={name ? `${name} 프로필 사진` : "프로필 사진"}
      sx={{ width: size, height: size, fontSize: size * 0.42, bgcolor: color ?? "primary.main", ...sx } as SxProps<Theme>}
      imgProps={{ loading: "lazy" }}
    >
      {initial}
    </Avatar>
  );
}
