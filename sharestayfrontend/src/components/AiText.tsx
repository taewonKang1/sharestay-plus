// src/components/AiText.tsx
// AI 답변 표시: 사이트 경로 링크, **굵게**, `코드`, 코드 블록, # 제목
import { Box, Link, Typography } from "@mui/material";
import { Fragment } from "react";
import { Link as RouterLink } from "react-router-dom";

/** 답변 속 "/rooms" 같은 사이트 경로를 링크로 */
export function Linkified({ text }: { text: string }) {
  const parts = text.split(/(\/(?:rooms|RoomMap|roommates|list-room|move-in|safety-map|safety|guide|contact|profile|messages|ai)[A-Za-z0-9/?=&_-]*)/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Link key={i} component={RouterLink} to={p} fontWeight={700}>{p}</Link>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        )
      )}
    </>
  );
}

/** **굵게**, `코드`, 사이트 경로 링크 */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") && p.length > 4 ? (
          <strong key={i}><Linkified text={p.slice(2, -2)} /></strong>
        ) : p.startsWith("`") && p.endsWith("`") && p.length > 2 ? (
          <Box key={i} component="code" sx={{ bgcolor: "#eef1f7", px: 0.5, borderRadius: 0.5, fontSize: "0.9em" }}>{p.slice(1, -1)}</Box>
        ) : (
          <Linkified key={i} text={p} />
        )
      )}
    </>
  );
}

/** 간단한 마크다운: 코드 블록, 제목(#), 목록은 그대로 줄바꿈 유지 */
export function AiAnswerText({ text }: { text: string }) {
  const blocks = text.split(/```[a-zA-Z0-9]*\n?/);
  return (
    <>
      {blocks.map((b, i) =>
        i % 2 === 1 ? (
          <Box
            key={i}
            component="pre"
            sx={{ bgcolor: "#1e2433", color: "#e8ecf5", p: 1.5, borderRadius: 1.5, overflowX: "auto", fontSize: 13, my: 1, whiteSpace: "pre" }}
          >
            {b.replace(/\n$/, "")}
          </Box>
        ) : (
          <Fragment key={i}>
            {b.split("\n").map((line, j, arr) => {
              const h = line.match(/^#{1,4}\s+(.*)$/);
              return h ? (
                <Typography key={j} fontWeight={800} sx={{ mt: 1 }}><Inline text={h[1]} /></Typography>
              ) : (
                <Fragment key={j}>
                  <Inline text={line} />
                  {j < arr.length - 1 && <br />}
                </Fragment>
              );
            })}
          </Fragment>
        )
      )}
    </>
  );
}

