// src/components/Roommates/PostCard.tsx
import { Card, CardActionArea, CardContent, Chip, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import UserAvatar from "../UserAvatar";
import { compatibilityColor, type Compatibility } from "../../lib/compatibility";
import { budgetLabel, GENDER_LABEL, KIND_LABEL, type RoommatePost } from "../../lib/roommates";
import { formatRelative } from "../../lib/community";
import DummyBadge from "../DummyBadge";

export default function PostCard({ post, compat }: { post: RoommatePost; compat: Compatibility | null }) {
  return (
    <Card sx={{ borderRadius: 3, height: "100%", opacity: post.status === "OPEN" ? 1 : 0.6 }}>
      <CardActionArea component={RouterLink} to={`/roommates/${post.code}`} sx={{ height: "100%", alignItems: "stretch" }}>
        <CardContent sx={{ display: "grid", gap: 1.25 }}>
          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap alignItems="center">
            <Chip size="small" label={KIND_LABEL[post.kind]} color={post.kind === "TOGETHER" ? "primary" : "secondary"} />
            {post.status !== "OPEN" && <Chip size="small" label="마감" />}
            {compat && (
              <Chip
                size="small"
                label={`생활 궁합 ${compat.score}%`}
                sx={{ bgcolor: compatibilityColor(compat.level), color: "#fff", fontWeight: 700 }}
              />
            )}
          </Stack>
          <Typography fontWeight={800} sx={{ lineHeight: 1.35 }}>{post.title}<DummyBadge /></Typography>
          <Typography variant="body2" color="text.secondary" sx={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
            {post.intro}
          </Typography>
          <Typography variant="body2" fontWeight={700}>
            {budgetLabel(post.budgetMin, post.budgetMax)}
            {post.regions.length > 0 && ` · ${post.regions.slice(0, 2).join(", ")}${post.regions.length > 2 ? ` 외 ${post.regions.length - 2}` : ""}`}
          </Typography>
          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
            {post.moveIn && <Chip size="small" variant="outlined" label={`입주 ${post.moveIn}`} />}
            {post.preferredGender && <Chip size="small" variant="outlined" label={`희망 ${GENDER_LABEL[post.preferredGender] ?? post.preferredGender}`} />}
            {post.lifestyle.slice(0, 3).map((t) => (
              <Chip key={t} size="small" variant="outlined" label={t} />
            ))}
          </Stack>
          <Stack direction="row" spacing={1} alignItems="center">
            <UserAvatar name={post.authorNickname} src={post.authorProfileImageUrl} size={26} />
            <Typography variant="caption" color="text.secondary">
              {post.authorNickname ?? "회원"}
              {post.myAge && ` · ${post.myAge}`}
              {post.myGender && post.myGender !== "ANY" && ` · ${GENDER_LABEL[post.myGender]}`} · {formatRelative(post.updatedAt)}
            </Typography>
          </Stack>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}
