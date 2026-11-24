// src/components/PriorityNav.tsx
// Priority+ 내비게이션: 자리에 들어가는 만큼 메뉴를 보여 주고, 넘치는 것은 "더보기" 안으로 옮긴다.
// 중요도(priority)가 낮은 것부터 들어간다. 화면 넓이가 바뀌면(ResizeObserver) 다시 계산한다.
import { Box, Button, Menu, MenuItem, ListItemText, Typography } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { isNavActive, type NavItem } from "../lib/navConfig";

const GAP = 4;

export default function PriorityNav({ items, tone = "default" }: { items: NavItem[]; tone?: "default" | "light" }) {
  const { pathname } = useLocation();
  const wrap = useRef<HTMLDivElement | null>(null);
  const measure = useRef<HTMLDivElement | null>(null);
  const [visibleCount, setVisibleCount] = useState(items.length);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  // 메뉴 목록이 실제로 바뀔 때만 다시 계산하도록 주소 목록을 키로 쓴다
  const sig = items.map((i) => i.href).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const top = useMemo(() => items.filter((i) => !i.secondary), [sig]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const extra = useMemo(() => items.filter((i) => i.secondary), [sig]);

  // 중요도 순으로 넣어 보고, 들어가는 만큼만 보인다 (화면 순서는 원래 순서 유지)
  useLayoutEffect(() => {
    const el = wrap.current;
    const m = measure.current;
    if (!el || !m) return;
    const calc = () => {
      const widths = Array.from(m.children).map((c) => (c as HTMLElement).offsetWidth + GAP);
      const moreW = widths[widths.length - 1] ?? 80;
      const itemW = widths.slice(0, top.length);
      const avail = el.clientWidth;
      const order = top.map((it, i) => ({ i, p: it.priority })).sort((a, b) => a.p - b.p);
      let used = 0;
      let n = 0;
      for (const o of order) {
        const rest = top.length - (n + 1) + extra.length;
        const need = used + itemW[o.i] + (rest > 0 ? moreW : 0);
        if (need > avail) break;
        used += itemW[o.i];
        n++;
      }
      setVisibleCount(n);
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [top, extra.length]);

  const shownIdx = new Set(
    top
      .map((it, i) => ({ i, p: it.priority }))
      .sort((a, b) => a.p - b.p)
      .slice(0, visibleCount)
      .map((o) => o.i)
  );
  const shown = top.filter((_, i) => shownIdx.has(i));
  const hidden = [...top.filter((_, i) => !shownIdx.has(i)), ...extra];
  const color = tone === "light" ? "inherit" : undefined;
  const btnSx = (active: boolean) => ({
    fontWeight: active ? 700 : 500,
    px: 1.5,
    minWidth: 0,
    whiteSpace: "nowrap" as const,
    flexShrink: 0,
    ...(tone === "light" && active ? { bgcolor: "rgba(255,255,255,0.14)" } : {}),
  });
  const hiddenActive = hidden.some((h) => isNavActive(pathname, h.href));

  return (
    <Box ref={wrap} sx={{ position: "relative", display: "flex", justifyContent: "center", minWidth: 0, width: "100%", overflow: "hidden" }}>
      {/* 넓이 재기용 (보이지 않음) */}
      <Box ref={measure} aria-hidden sx={{ position: "absolute", visibility: "hidden", pointerEvents: "none", display: "flex", top: 0, left: 0 }}>
        {top.map((it) => (
          <Button key={it.href} tabIndex={-1} sx={btnSx(true)}>{it.label}</Button>
        ))}
        <Button tabIndex={-1} sx={btnSx(false)} endIcon={<ExpandMoreIcon />}>더보기</Button>
      </Box>

      <Box sx={{ display: "flex", gap: `${GAP}px`, alignItems: "center" }} data-testid="priority-nav">
        {shown.map((it) => {
          const active = isNavActive(pathname, it.href);
          return (
            <Button
              key={it.href}
              component={RouterLink}
              to={it.href}
              reloadDocument={it.external}
              color={tone === "light" ? "inherit" : active ? "primary" : "inherit"}
              aria-current={active ? "page" : undefined}
              sx={btnSx(active)}
            >
              {it.label}
            </Button>
          );
        })}
        {hidden.length > 0 && (
          <Button
            color={color ?? (hiddenActive ? "primary" : "inherit")}
            endIcon={<ExpandMoreIcon />}
            onClick={(e) => setAnchor(e.currentTarget)}
            aria-haspopup="menu"
            aria-expanded={Boolean(anchor)}
            sx={btnSx(hiddenActive)}
            data-testid="nav-more"
          >
            더보기
          </Button>
        )}
      </Box>

      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }}>
        {hidden.map((it) => (
          <MenuItem key={it.href} component={RouterLink} to={it.href} reloadDocument={it.external} onClick={() => setAnchor(null)} selected={isNavActive(pathname, it.href)} sx={{ minWidth: 220 }}>
            <Typography sx={{ mr: 1.25, width: 22, textAlign: "center" }}>{it.icon}</Typography>
            <ListItemText primary={it.label} secondary={it.description} primaryTypographyProps={{ fontWeight: 700 }} />
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );
}
