// src/components/Profile/SavedSearchSection.tsx
import { Alert, Box, Button, Chip, CircularProgress, IconButton, Paper, Stack, Typography } from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { apiErrorMessage } from "../../lib/community";
import {
  deleteSavedSearch,
  listSavedSearches,
  savedSearchToQuery,
  type SavedSearch,
} from "../../lib/savedSearch";

const won = (v?: number | null) => (v == null ? "" : `${Math.round(v / 10000).toLocaleString()}만원`);

function describe(s: SavedSearch) {
  const parts = [
    [s.region, s.district].filter(Boolean).join(" "),
    s.type,
    s.keyword ? `'${s.keyword}'` : "",
    s.minPrice != null && s.maxPrice != null ? `월 ${won(s.minPrice)}~${won(s.maxPrice)}` : "",
    s.facilities.length ? s.facilities.join("·") : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" / ") : "모든 방";
}

export default function SavedSearchSection() {
  const [items, setItems] = useState<SavedSearch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    listSavedSearches()
      .then((list) => {
        setItems(list);
        setError(null);
      })
      .catch((err) => setError(apiErrorMessage(err, "저장한 검색을 불러오지 못했습니다.")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const remove = async (id: number) => {
    if (!window.confirm("이 검색 조건을 지울까요?")) return;
    try {
      await deleteSavedSearch(id);
      setItems((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(apiErrorMessage(err, "지우지 못했습니다."));
    }
  };

  return (
    <Paper sx={{ p: { xs: 3, md: 4 }, borderRadius: 4, boxShadow: "0 24px 48px rgba(15, 40, 105, 0.08)" }}>
      <Stack spacing={2.5}>
        <Box>
          <Typography variant="h5" fontWeight={800}>
            저장한 검색
          </Typography>
          <Typography variant="body2" color="text.secondary">
            방 찾기에서 '이 조건 저장'을 누르면 여기에 모여요. 조건에 맞는 새 방이 올라오면 숫자로 알려 드려요. (최대 5개)
          </Typography>
        </Box>
        {error && <Alert severity="error">{error}</Alert>}
        {loading ? (
          <Stack alignItems="center" py={4}>
            <CircularProgress size={28} />
          </Stack>
        ) : items.length === 0 ? (
          <Stack spacing={1.5} alignItems="flex-start">
            <Typography color="text.secondary">아직 저장한 검색이 없어요.</Typography>
            <Button variant="contained" component={RouterLink} to="/rooms">
              방 찾으러 가기
            </Button>
          </Stack>
        ) : (
          <Stack spacing={1.5}>
            {items.map((s) => (
              <Stack
                key={s.id}
                direction={{ xs: "column", sm: "row" }}
                alignItems={{ xs: "flex-start", sm: "center" }}
                spacing={1.5}
                sx={{ p: 2, borderRadius: 3, border: "1px solid", borderColor: "divider" }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography fontWeight={800} noWrap>
                      {s.name}
                    </Typography>
                    {s.newCount > 0 && <Chip size="small" color="error" label={`새 방 ${s.newCount}`} />}
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    {describe(s)}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Button variant="outlined" size="small" component={RouterLink} to={`/rooms?${savedSearchToQuery(s, s.id)}`}>
                    결과 보기
                  </Button>
                  <IconButton aria-label={`${s.name} 지우기`} onClick={() => remove(s.id)}>
                    <DeleteOutlineIcon />
                  </IconButton>
                </Stack>
              </Stack>
            ))}
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}
