// src/components/RoomExtraFields.tsx
// 방 등록·수정 공통: 관리비, 관리비 포함 여부, 최소 거주 기간
import { MenuItem } from "@mui/material";
import Grid from "@mui/material/Unstable_Grid2";
import type { Control } from "react-hook-form";
import FormTextField from "./FormTextField";

export const MIN_STAY_OPTIONS = [
  { value: "", label: "제한 없음" },
  { value: "1", label: "1개월 이상" },
  { value: "3", label: "3개월 이상" },
  { value: "6", label: "6개월 이상" },
  { value: "12", label: "12개월 이상" },
];

/** 폼 문자열 → 서버 값 */
export function extraPayload(v: { maintenanceFee?: string; maintenanceMode?: string; minStayMonths?: string }) {
  const fee = Number(String(v.maintenanceFee ?? "").replace(/[,\s원₩]/g, ""));
  return {
    maintenanceFee: v.maintenanceFee?.trim() && Number.isFinite(fee) ? Math.round(fee) : null,
    maintenanceIncluded: v.maintenanceMode === "included" ? true : v.maintenanceMode === "separate" ? false : null,
    minStayMonths: v.minStayMonths ? Number(v.minStayMonths) : null,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function RoomExtraFields({ control }: { control: Control<any> }) {
  return (
    <Grid container spacing={3}>
      <Grid xs={12} md={4}>
        <FormTextField name="maintenanceMode" control={control} label="관리비" select defaultValue="">
          <MenuItem value="">
            <em>선택 안 함</em>
          </MenuItem>
          <MenuItem value="included">월세에 포함</MenuItem>
          <MenuItem value="separate">별도 (아래 금액)</MenuItem>
        </FormTextField>
      </Grid>
      <Grid xs={12} md={4}>
        <FormTextField
          name="maintenanceFee"
          control={control}
          label="관리비 (월, 원)"
          placeholder="예: 50,000"
          helperText="공과금·인터넷 포함 평균 금액"
          inputProps={{ inputMode: "numeric" }}
        />
      </Grid>
      <Grid xs={12} md={4}>
        <FormTextField name="minStayMonths" control={control} label="최소 거주 기간" select defaultValue="">
          {MIN_STAY_OPTIONS.map((o) => (
            <MenuItem key={o.value} value={o.value}>
              {o.label}
            </MenuItem>
          ))}
        </FormTextField>
      </Grid>
    </Grid>
  );
}
