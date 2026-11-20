// 운영진 전용: 수정 / 가리기·다시 보이기 / 삭제 메뉴 (확인 창 포함)
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, ListItemIcon, Menu, MenuItem,
  TextField,
} from "@mui/material";
import AdminPanelSettingsOutlinedIcon from "@mui/icons-material/AdminPanelSettingsOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import VisibilityOffOutlinedIcon from "@mui/icons-material/VisibilityOffOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiErrorMessage } from "../../lib/community";
import { deleteContent, setContentHidden, type ModerationType } from "../../lib/moderation";

const TYPE_OBJECT: Record<ModerationType, string> = { room: "방을", "roommate-post": "글을", review: "후기를" };

export interface AdminModerationMenuProps {
  type: ModerationType;
  id: number | string;
  hidden?: boolean;
  /** 수정 화면 주소 (없으면 '수정' 항목을 숨김) */
  editTo?: string;
  onHiddenChange?: (hidden: boolean, reason: string | null) => void;
  onDeleted?: () => void;
  size?: "small" | "medium";
}

export default function AdminModerationMenu({
  type, id, hidden = false, editTo, onHiddenChange, onDeleted, size = "small",
}: AdminModerationMenuProps) {
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [dialog, setDialog] = useState<"hide" | "unhide" | "delete" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = TYPE_OBJECT[type];

  const open = (d: "hide" | "unhide" | "delete") => {
    setAnchor(null);
    setError(null);
    setReason("");
    setDialog(d);
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      if (dialog === "delete") {
        await deleteContent(type, id);
        setDialog(null);
        onDeleted?.();
      } else {
        const hide = dialog === "hide";
        const res = await setContentHidden(type, id, hide, hide ? reason : undefined);
        setDialog(null);
        onHiddenChange?.(res.hidden, res.hiddenReason ?? null);
      }
    } catch (err) {
      setError(apiErrorMessage(err, "처리하지 못했습니다."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        size={size}
        color="inherit"
        variant="outlined"
        startIcon={<AdminPanelSettingsOutlinedIcon />}
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ borderRadius: 999, whiteSpace: "nowrap", flexShrink: 0 }}
      >
        운영진 관리
      </Button>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {editTo && (
          <MenuItem
            onClick={() => {
              setAnchor(null);
              navigate(editTo);
            }}
          >
            <ListItemIcon><EditOutlinedIcon fontSize="small" /></ListItemIcon>
            수정
          </MenuItem>
        )}
        {hidden ? (
          <MenuItem onClick={() => open("unhide")}>
            <ListItemIcon><VisibilityOutlinedIcon fontSize="small" /></ListItemIcon>
            다시 보이기
          </MenuItem>
        ) : (
          <MenuItem onClick={() => open("hide")}>
            <ListItemIcon><VisibilityOffOutlinedIcon fontSize="small" /></ListItemIcon>
            가리기
          </MenuItem>
        )}
        <MenuItem onClick={() => open("delete")} sx={{ color: "error.main" }}>
          <ListItemIcon><DeleteOutlineIcon fontSize="small" color="error" /></ListItemIcon>
          삭제
        </MenuItem>
      </Menu>

      <Dialog open={dialog !== null} onClose={() => !busy && setDialog(null)} fullWidth maxWidth="xs">
        <DialogTitle fontWeight={800}>
          {dialog === "hide" ? `이 ${target} 가릴까요?` : dialog === "unhide" ? `이 ${target} 다시 보이게 할까요?` : `이 ${target} 삭제할까요?`}
        </DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: dialog === "hide" ? 2 : 0 }}>
            {dialog === "hide"
              ? "가리면 작성자 본인과 운영진에게만 보이고 목록·검색·지도에서 빠집니다. 작성자에게는 사유가 함께 보입니다."
              : dialog === "unhide"
              ? "다시 모든 사람의 목록과 검색에 나옵니다."
              : type === "room"
              ? "방과 함께 사진, 찜, 입주 신청, 문의 대화, 후기가 모두 삭제되며 되돌릴 수 없습니다."
              : "삭제하면 되돌릴 수 없습니다."}
          </DialogContentText>
          {dialog === "hide" && (
            <TextField
              autoFocus
              fullWidth
              label="가리는 사유"
              placeholder="예: 허위 매물 의심, 외부 연락 유도"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              inputProps={{ maxLength: 300 }}
            />
          )}
          {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialog(null)} disabled={busy}>취소</Button>
          <Button
            variant="contained"
            color={dialog === "delete" ? "error" : "primary"}
            onClick={confirm}
            disabled={busy}
          >
            {dialog === "hide" ? "가리기" : dialog === "unhide" ? "다시 보이기" : "삭제"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
