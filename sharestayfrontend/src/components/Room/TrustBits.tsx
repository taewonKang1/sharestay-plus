// src/components/Room/TrustBits.tsx
// 방 상세: 생활 궁합, 영상 투어, 확인 배지, 관리자 확인 도구
import { Alert, Box, Button, Chip, LinearProgress, Stack, Switch, FormControlLabel, Typography } from "@mui/material";
import VerifiedRoundedIcon from "@mui/icons-material/VerifiedRounded";
import HowToRegRoundedIcon from "@mui/icons-material/HowToRegRounded";
import ReportProblemOutlinedIcon from "@mui/icons-material/ReportProblemOutlined";
import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { api } from "../../lib/api";
import { apiErrorMessage } from "../../lib/community";
import { computeCompatibility, compatibilityColor } from "../../lib/compatibility";
import { toEmbedUrl } from "../../lib/video";

export function VideoTour({ url }: { url?: string | null }) {
  const embed = toEmbedUrl(url);
  if (!embed) return null;
  return (
    <Box sx={{ position: "relative", pt: "56.25%", borderRadius: 3, overflow: "hidden", bgcolor: "#000" }}>
      <Box
        component="iframe"
        src={embed}
        title="방 영상 투어"
        loading="lazy"
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
      />
    </Box>
  );
}

export function TrustBadges({ verified, hostVerified }: { verified?: boolean; hostVerified?: boolean }) {
  if (!verified && !hostVerified) return null;
  return (
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
      {verified && (
        <Chip
          icon={<VerifiedRoundedIcon />}
          label="운영진 확인 매물"
          color="success"
          variant="outlined"
          sx={{ borderRadius: 999, fontWeight: 700 }}
        />
      )}
      {hostVerified && (
        <Chip
          icon={<HowToRegRoundedIcon />}
          label="본인 확인 호스트"
          color="primary"
          variant="outlined"
          sx={{ borderRadius: 999, fontWeight: 700 }}
        />
      )}
    </Stack>
  );
}

export function CompatibilityCard({
  myLifestyle,
  roomLifestyle,
  loggedIn,
}: {
  myLifestyle?: string | null;
  roomLifestyle?: string | string[] | null;
  loggedIn: boolean;
}) {
  const compat = computeCompatibility(myLifestyle, roomLifestyle);
  if (!roomLifestyle || (Array.isArray(roomLifestyle) && roomLifestyle.length === 0)) return null;
  if (!compat) {
    return (
      <Alert severity="info" sx={{ borderRadius: 3 }}
        action={
          <Button size="small" component={RouterLink} to={loggedIn ? "/lifestyle" : "/login"}>
            {loggedIn ? "생활 패턴 입력" : "로그인"}
          </Button>
        }
      >
        내 생활 패턴을 입력하면 이 방과의 생활 궁합을 알려 드려요.
      </Alert>
    );
  }
  const color = compatibilityColor(compat.level);
  return (
    <Box sx={{ p: 2.5, borderRadius: 3, border: `1px solid ${color}33`, bgcolor: `${color}0d` }}>
      <Stack direction="row" alignItems="baseline" spacing={1} mb={1}>
        <Typography fontWeight={800}>나와의 생활 궁합</Typography>
        <Typography variant="h5" fontWeight={900} sx={{ color }}>
          {compat.score}%
        </Typography>
      </Stack>
      <LinearProgress
        variant="determinate"
        value={compat.score}
        sx={{ height: 8, borderRadius: 99, bgcolor: "rgba(0,0,0,0.06)", "& .MuiLinearProgress-bar": { bgcolor: color } }}
      />
      <Stack spacing={0.5} mt={1.5}>
        {compat.matched.length > 0 && (
          <Typography variant="body2">
            <b>잘 맞아요:</b> {compat.matched.join(", ")}
          </Typography>
        )}
        {compat.conflicts.length > 0 && (
          <Typography variant="body2" color="error.main">
            <b>미리 이야기해 보세요:</b>{" "}
            {compat.conflicts.map((c) => `호스트는 '${c.room}', 나는 '${c.mine}'`).join(" / ")}
          </Typography>
        )}
        <Typography variant="caption" color="text.secondary">
          호스트가 원하는 생활 패턴과 내 프로필의 생활 패턴을 비교한 참고 점수예요.
        </Typography>
      </Stack>
    </Box>
  );
}

/** 관리자 전용: 매물 확인 배지 지정과 사진 중복 의심 해제 */
export function AdminTrustPanel({
  roomId,
  verified,
  duplicatePhotoSuspect,
  onChange,
}: {
  roomId: number;
  verified?: boolean;
  duplicatePhotoSuspect?: boolean;
  onChange: (next: { verified?: boolean; duplicatePhotoSuspect?: boolean }) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleVerified = async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api.patch(`/admin/rooms/${roomId}/verified`, { verified: next });
      onChange({ verified: next });
    } catch (err) {
      setError(apiErrorMessage(err, "변경하지 못했습니다."));
    } finally {
      setBusy(false);
    }
  };

  const clearDuplicate = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.delete(`/admin/rooms/${roomId}/duplicate-suspect`);
      onChange({ duplicatePhotoSuspect: false });
    } catch (err) {
      setError(apiErrorMessage(err, "변경하지 못했습니다."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ p: 2, borderRadius: 3, border: "1px dashed rgba(12,81,255,0.4)", bgcolor: "rgba(12,81,255,0.03)" }}>
      <Typography variant="subtitle2" fontWeight={800} mb={1}>
        관리자 확인 도구
      </Typography>
      <FormControlLabel
        control={<Switch checked={Boolean(verified)} disabled={busy} onChange={(e) => toggleVerified(e.target.checked)} />}
        label="운영진 확인 매물로 표시"
      />
      {duplicatePhotoSuspect && (
        <Alert
          severity="warning"
          icon={<ReportProblemOutlinedIcon />}
          sx={{ mt: 1, borderRadius: 2 }}
          action={
            <Button size="small" color="inherit" disabled={busy} onClick={clearDuplicate}>
              문제없음
            </Button>
          }
        >
          다른 호스트 매물과 거의 같은 사진이 있어요. 매물 도용 여부를 확인해 주세요.
        </Alert>
      )}
      {error && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {error}
        </Alert>
      )}
    </Box>
  );
}
