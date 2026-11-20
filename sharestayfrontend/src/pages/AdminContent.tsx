// src/pages/AdminContent.tsx
// 관리자: 콘텐츠 관리 (방·룸메이트 글·후기 검색, 가리기·다시 보이기, 수정, 삭제)
import {
  Alert, Box, Button, Chip, CircularProgress, FormControlLabel, Pagination, Paper, Stack, Switch, TextField,
  ToggleButton, ToggleButtonGroup, Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { apiErrorMessage, formatDateTime } from "../lib/community";
import { fetchModerationList, type ModerationItem, type ModerationType } from "../lib/moderation";
import AdminModerationMenu from "../components/Moderation/AdminModerationMenu";

const TYPE_LABELS: Record<ModerationType, string> = { room: "방", "roommate-post": "룸메이트 글", review: "후기" };
const PAGE_SIZE = 20;

export default function AdminContent() {
  const [type, setType] = useState<ModerationType>("room");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [hiddenOnly, setHiddenOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<ModerationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    fetchModerationList(type, { q: appliedQuery || undefined, hiddenOnly, page, size: PAGE_SIZE })
      .then((data) => {
        setItems(data.items ?? []);
        setTotal(data.total ?? 0);
        setTotalPages(data.totalPages ?? 0);
        setError(null);
      })
      .catch((err) => setError(apiErrorMessage(err, "목록을 불러오지 못했습니다.")))
      .finally(() => setLoading(false));
  }, [type, appliedQuery, hiddenOnly, page]);

  useEffect(load, [load]);

  const search = () => {
    setPage(0);
    setAppliedQuery(query.trim());
  };

  const editPath = (item: ModerationItem) =>
    type === "room" ? `/edit-room/${item.id}` : type === "roommate-post" ? `/roommates/${item.code ?? item.id}/edit` : undefined;

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h6" fontWeight={800}>
          콘텐츠 관리
        </Typography>
        <Typography variant="body2" color="text.secondary">
          방, 룸메이트 글, 후기를 찾아 가리거나 삭제합니다. 가린 항목은 작성자와 운영진에게만 보이고 목록·검색·지도·사이트맵에서
          빠집니다. 삭제는 되돌릴 수 없습니다.
        </Typography>
      </Box>

      <Paper sx={{ p: 2, borderRadius: 3 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "center" }}>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={type}
            onChange={(_, v: ModerationType | null) => {
              if (!v) return;
              setType(v);
              setPage(0);
            }}
          >
            {(Object.keys(TYPE_LABELS) as ModerationType[]).map((t) => (
              <ToggleButton key={t} value={t}>
                {TYPE_LABELS[t]}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <TextField
            size="small"
            placeholder={type === "review" ? "내용, 작성자, 방 제목·코드" : "제목, 코드, 작성자" + (type === "room" ? ", 주소" : "")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && search()}
            sx={{ flex: 1, minWidth: 0 }}
          />
          <Button variant="contained" onClick={search}>
            검색
          </Button>
          <FormControlLabel
            control={
              <Switch
                checked={hiddenOnly}
                onChange={(e) => {
                  setHiddenOnly(e.target.checked);
                  setPage(0);
                }}
              />
            }
            label="가린 것만"
            sx={{ whiteSpace: "nowrap" }}
          />
        </Stack>
      </Paper>

      {error && <Alert severity="error">{error}</Alert>}
      {loading ? (
        <Stack alignItems="center" py={4}>
          <CircularProgress size={28} />
        </Stack>
      ) : items.length === 0 ? (
        <Paper sx={{ p: 3, borderRadius: 3 }}>
          <Typography color="text.secondary">조건에 맞는 {TYPE_LABELS[type]} 항목이 없습니다.</Typography>
        </Paper>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary">
            모두 {total.toLocaleString()}건
          </Typography>
          {items.map((item) => (
            <Paper key={item.id} sx={{ p: 2, borderRadius: 3, opacity: item.hidden ? 0.85 : 1 }}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    {item.hidden && <Chip size="small" color="warning" label="가림" />}
                    <Typography fontWeight={800} sx={{ wordBreak: "break-all" }}>
                      {item.code ? `${item.code} ` : `#${item.id} `}
                      {item.title}
                    </Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    {[item.subtitle, item.authorNickname ? `작성 ${item.authorNickname}` : null, item.createdAt ? formatDateTime(item.createdAt) : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </Typography>
                  {item.hidden && (
                    <Typography variant="caption" color="warning.dark" display="block">
                      가린 사유: {item.hiddenReason || "(사유 없음)"}
                      {item.hiddenAt ? ` · ${formatDateTime(item.hiddenAt)}` : ""}
                    </Typography>
                  )}
                </Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Button size="small" component={RouterLink} to={item.link}>
                    보기
                  </Button>
                  <AdminModerationMenu
                    type={type}
                    id={item.id}
                    hidden={item.hidden}
                    editTo={editPath(item)}
                    onHiddenChange={(hidden, hiddenReason) =>
                      setItems((prev) =>
                        prev.map((x) =>
                          x.id === item.id ? { ...x, hidden, hiddenReason, hiddenAt: hidden ? new Date().toISOString() : null } : x
                        )
                      )
                    }
                    onDeleted={() => {
                      setItems((prev) => prev.filter((x) => x.id !== item.id));
                      setTotal((t) => Math.max(0, t - 1));
                    }}
                  />
                </Stack>
              </Stack>
            </Paper>
          ))}
          {totalPages > 1 && (
            <Stack alignItems="center">
              <Pagination count={totalPages} page={page + 1} onChange={(_, p) => setPage(p - 1)} />
            </Stack>
          )}
        </>
      )}
    </Stack>
  );
}
