// src/components/RoomImagePicker.tsx
// 방 사진 선택: 여러 번 나눠 골라도 누적되고, 미리보기에서 하나씩 뺄 수 있다.
import { Alert, Box, Button, CircularProgress, IconButton, Stack, Typography } from "@mui/material";
import AddPhotoAlternateOutlinedIcon from "@mui/icons-material/AddPhotoAlternateOutlined";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { compressImage } from "../lib/imageCompress";
import { resolveRoomImageUrl } from "../types/room";

export const MAX_ROOM_IMAGES = 6;
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"];

type Props = {
  /** 새로 고른 파일 */
  files: File[];
  onFilesChange: (files: File[]) => void;
  /** 이미 등록된 사진 URL (수정 화면) */
  existing?: string[];
  onExistingChange?: (urls: string[]) => void;
  max?: number;
};

function Thumb({ src, label, onRemove }: { src: string; label: string; onRemove: () => void }) {
  return (
    <Box
      sx={{
        position: "relative",
        width: 104,
        height: 104,
        borderRadius: 2,
        overflow: "hidden",
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "grey.100",
      }}
    >
      <Box component="img" src={src} alt={label} sx={{ width: "100%", height: "100%", objectFit: "cover" }} />
      <IconButton
        size="small"
        aria-label={`${label} 빼기`}
        onClick={onRemove}
        sx={{
          position: "absolute",
          top: 4,
          right: 4,
          bgcolor: "rgba(0,0,0,0.55)",
          color: "#fff",
          p: 0.25,
          "&:hover": { bgcolor: "rgba(0,0,0,0.75)" },
        }}
      >
        <CloseRoundedIcon sx={{ fontSize: 16 }} />
      </IconButton>
    </Box>
  );
}

export default function RoomImagePicker({
  files,
  onFilesChange,
  existing = [],
  onExistingChange,
  max = MAX_ROOM_IMAGES,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const total = existing.length + files.length;
  const remaining = Math.max(0, max - total);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const handleChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    // 같은 파일을 다시 골라도 onChange가 오도록 비운다
    event.target.value = "";
    if (picked.length === 0) return;

    const messages: string[] = [];
    const valid = picked.filter((f) => {
      if (!ALLOWED.includes(f.type)) {
        messages.push(`${f.name}: JPG·PNG·GIF·WEBP 사진만 올릴 수 있어요.`);
        return false;
      }
      return true;
    });
    const accepted = valid.slice(0, remaining);
    if (valid.length > accepted.length) {
      messages.push(`사진은 최대 ${max}장까지예요. ${valid.length - accepted.length}장은 빠졌어요.`);
    }

    setBusy(true);
    try {
      const compressed = await Promise.all(accepted.map((f) => compressImage(f, { watermark: "ShareStay+" })));
      const ok = compressed.filter((f) => {
        if (f.size > MAX_BYTES) {
          messages.push(`${f.name}: 5MB를 넘어서 올릴 수 없어요.`);
          return false;
        }
        return true;
      });
      const seen = new Set(files.map((f) => `${f.name}:${f.size}`));
      const fresh = ok.filter((f) => !seen.has(`${f.name}:${f.size}`));
      if (fresh.length < ok.length) messages.push("이미 고른 사진은 한 번만 넣었어요.");
      onFilesChange([...files, ...fresh]);
    } finally {
      setBusy(false);
      setNotice(messages.length ? messages.join(" ") : null);
    }
  };

  return (
    <Stack spacing={1.5}>
      <input
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp,image/avif"
        multiple
        hidden
        ref={inputRef}
        onChange={handleChange}
      />
      {total > 0 && (
        <Stack direction="row" flexWrap="wrap" useFlexGap gap={1.25}>
          {existing.map((url, i) => (
            <Thumb
              key={url}
              src={resolveRoomImageUrl(url) ?? url}
              label={`등록된 사진 ${i + 1}`}
              onRemove={() => onExistingChange?.(existing.filter((u) => u !== url))}
            />
          ))}
          {files.map((file, i) => (
            <Thumb
              key={`${file.name}:${file.size}:${i}`}
              src={previews[i]}
              label={file.name}
              onRemove={() => onFilesChange(files.filter((_, j) => j !== i))}
            />
          ))}
        </Stack>
      )}
      <Box>
        <Button
          variant="outlined"
          startIcon={busy ? <CircularProgress size={16} /> : <AddPhotoAlternateOutlinedIcon />}
          onClick={() => inputRef.current?.click()}
          disabled={busy || remaining === 0}
        >
          사진 추가 ({total}/{max})
        </Button>
      </Box>
      {notice && (
        <Alert severity="warning" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      <Typography variant="caption" color="text.secondary">
        여러 번 나눠서 추가할 수 있어요. 최대 {max}장, 큰 사진은 자동으로 줄이고 도용 방지 워터마크를 넣어 올립니다.
        {existing.length > 0 && " 등록된 사진의 ✕를 누르면 저장할 때 삭제됩니다."}
      </Typography>
    </Stack>
  );
}
