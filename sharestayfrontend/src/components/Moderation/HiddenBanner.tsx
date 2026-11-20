// 운영진이 가린 글을 작성자·운영진이 볼 때 보이는 안내
import { Alert, AlertTitle } from "@mui/material";

export default function HiddenBanner({ hidden, reason }: { hidden?: boolean; reason?: string | null }) {
  if (!hidden) return null;
  return (
    <Alert severity="warning" sx={{ borderRadius: 2 }}>
      <AlertTitle sx={{ fontWeight: 800, mb: 0.25 }}>
        운영진이 가린 글이에요{reason ? ` (사유: ${reason})` : ""}
      </AlertTitle>
      작성자 본인과 운영진에게만 보이고, 다른 사람의 목록·검색에는 나오지 않아요.
    </Alert>
  );
}
