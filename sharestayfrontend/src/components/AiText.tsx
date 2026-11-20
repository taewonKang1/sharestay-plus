// src/components/AiText.tsx
// AI 답변 표시: 사이트 경로 링크, **굵게**, `코드`, 코드 블록, # 제목
import { Box, Link, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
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

/** 바깥 링크: [글](https://…) 와 맨 주소(https://…) 를 새 탭 링크로. 나머지는 사이트 경로 링크 처리 */
function WebLinks({ text }: { text: string }) {
  const re = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()[\]]+[^\s<>()[\].,;:!?'"])/g;
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) out.push(<Linkified key={last} text={text.slice(last, at)} />);
    const href = m[2] ?? m[3];
    let label = m[1] ?? m[3];
    if (!m[1]) {
      try {
        label = new URL(href).hostname.replace(/^www\./, "");
      } catch {
        /* 그대로 */
      }
    }
    out.push(
      <Link key={at + "l"} href={href} target="_blank" rel="noopener noreferrer nofollow" fontWeight={700} sx={{ wordBreak: "break-all" }}>
        {label}
      </Link>
    );
    last = at + m[0].length;
  }
  if (last < text.length) out.push(<Linkified key={last} text={text.slice(last)} />);
  return <>{out}</>;
}

/** **굵게**, `코드`, 바깥 링크, 사이트 경로 링크 */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") && p.length > 4 ? (
          <strong key={i}><WebLinks text={p.slice(2, -2)} /></strong>
        ) : p.startsWith("`") && p.endsWith("`") && p.length > 2 ? (
          <Box key={i} component="code" sx={{ bgcolor: "#eef1f7", px: 0.5, borderRadius: 0.5, fontSize: "0.9em" }}>{p.slice(1, -1)}</Box>
        ) : (
          <WebLinks key={i} text={p} />
        )
      )}
    </>
  );
}

/** 간단한 마크다운: 코드 블록, 제목(#), 목록은 그대로 줄바꿈 유지 */
const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

/** 마크다운 표 */
function MdTable({ lines }: { lines: string[] }) {
  const [head, , ...body] = lines;
  return (
    <Box sx={{ overflowX: "auto", my: 1 }}>
      <Table size="small" sx={{ "& td, & th": { px: 1, py: 0.5, borderColor: "#e4dcff", whiteSpace: "nowrap" } }}>
        <TableHead>
          <TableRow>{cells(head).map((c, i) => <TableCell key={i} sx={{ fontWeight: 800 }}><Inline text={c} /></TableCell>)}</TableRow>
        </TableHead>
        <TableBody>
          {body.map((r, i) => (
            <TableRow key={i}>{cells(r).map((c, j) => <TableCell key={j}><Inline text={c} /></TableCell>)}</TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

/** 코드 블록 밖의 글: 제목(#), 표(|), 나머지는 줄바꿈 유지 */
function Prose({ text }: { text: string }) {
  const lines = text.split("\n");
  const out: React.ReactNode[] = [];
  for (let j = 0; j < lines.length; j++) {
    const line = lines[j];
    if (isRow(line) && j + 1 < lines.length && isSep(lines[j + 1])) {
      const tbl = [line, lines[j + 1]];
      let k = j + 2;
      while (k < lines.length && isRow(lines[k])) tbl.push(lines[k++]);
      out.push(<MdTable key={j} lines={tbl} />);
      j = k - 1;
      continue;
    }
    const h = line.match(/^#{1,4}\s+(.*)$/);
    if (h) {
      out.push(<Typography key={j} fontWeight={800} sx={{ mt: 1 }}><Inline text={h[1]} /></Typography>);
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
      out.push(<Box key={j} component="hr" sx={{ border: 0, borderTop: "1px solid #e4dcff", my: 1 }} />);
      continue;
    }
    out.push(
      <Fragment key={j}>
        <Inline text={line} />
        {j < lines.length - 1 && <br />}
      </Fragment>
    );
  }
  return <>{out}</>;
}

/** 간단한 마크다운: 코드 블록, 제목, 표, **굵게**, `코드`, 사이트 링크 */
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
          <Prose key={i} text={b} />
        )
      )}
    </>
  );
}
