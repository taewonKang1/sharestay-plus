// 사이트 전체 디자인 토큰. MUI 공식 v5 랜딩 템플릿(getLPTheme, MIT)과 shared-theme 토큰을 참고해 v5 에 맞게 옮겼다.
import { alpha, createTheme } from "@mui/material/styles";

const brand = {
  50: "#EEF3FF", 100: "#D9E4FF", 200: "#B3C8FF", 300: "#7FA2FF", 400: "#3D73FF",
  500: "#0C51FF", 600: "#0040E0", 700: "#0033B3", 800: "#002680", 900: "#001A59",
};
const gray = {
  50: "#F8FAFC", 100: "#F1F4F8", 200: "#E3E8EF", 300: "#CDD5DF", 400: "#9AA4B2",
  500: "#697586", 600: "#4B5565", 700: "#364152", 800: "#1F2937", 900: "#111827",
  A100: "#F5F5F5", A200: "#EEEEEE", A400: "#BDBDBD", A700: "#616161",
};
export const fontFamily =
  '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, system-ui, Roboto, "Helvetica Neue", "Segoe UI", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';

const base = createTheme();
const soft = (y: number, b: number, a: number) => `0 ${y}px ${b}px ${alpha(gray[900], a)}`;
const shadows = [...base.shadows] as typeof base.shadows;
shadows[1] = `${soft(1, 2, 0.06)}, ${soft(1, 3, 0.04)}`;
shadows[2] = `${soft(4, 16, 0.07)}, 0 8px 16px -5px ${alpha(gray[900], 0.07)}`;
shadows[3] = `${soft(8, 24, 0.08)}, ${soft(2, 6, 0.04)}`;
shadows[4] = `${soft(16, 40, 0.1)}, ${soft(4, 10, 0.05)}`;
for (let i = 5; i < shadows.length; i++) shadows[i] = `${soft(16 + i, 40 + i * 2, 0.12)}, ${soft(4, 12, 0.05)}`;

export const theme = createTheme({
  palette: {
    mode: "light",
    primary: { light: brand[300], main: brand[500], dark: brand[700], contrastText: "#fff" },
    secondary: { light: brand[300], main: brand[500], dark: brand[700], contrastText: "#fff" },
    info: { main: brand[400] },
    success: { main: "#12B76A", contrastText: "#fff" },
    warning: { main: "#F79009", contrastText: "#fff" },
    error: { main: "#F04438" },
    grey: gray,
    background: { default: gray[50], paper: "#FFFFFF" },
    text: { primary: gray[900], secondary: gray[600], disabled: gray[400] },
    divider: alpha(gray[300], 0.7),
    action: { hover: alpha(brand[500], 0.04), selected: alpha(brand[500], 0.08) },
  },
  // 기존 화면의 sx borderRadius 숫자(배수)가 그대로 보이도록 기본값은 4px 로 둔다. 컴포넌트 모서리는 아래에서 px 로 직접 정한다.
  shape: { borderRadius: 4 },
  shadows,
  typography: {
    fontFamily,
    h1: { fontWeight: 800, letterSpacing: "-0.02em" },
    h2: { fontWeight: 800, letterSpacing: "-0.02em" },
    h3: { fontWeight: 700, letterSpacing: "-0.015em" },
    h4: { fontWeight: 700, letterSpacing: "-0.01em" },
    h5: { fontWeight: 700 },
    h6: { fontWeight: 700 },
    subtitle1: { fontWeight: 600 },
    subtitle2: { fontWeight: 600 },
    button: { textTransform: "none", fontWeight: 600, letterSpacing: 0 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { wordBreak: "keep-all", WebkitFontSmoothing: "antialiased", MozOsxFontSmoothing: "grayscale" },
        // 브라우저 자동완성 배경이 입력칸 일부만 칠하는 문제
        "input:-webkit-autofill": { WebkitBoxShadow: "0 0 0 100px #fff inset", WebkitTextFillColor: gray[900], caretColor: gray[900] },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 10, transition: "background-color .15s, box-shadow .15s, transform .1s", "&:active": { transform: "scale(0.98)" } },
        containedPrimary: { "&:hover": { boxShadow: `0 6px 16px ${alpha(brand[500], 0.28)}` } },
        outlined: { borderColor: gray[300], "&:hover": { borderColor: brand[400], backgroundColor: alpha(brand[500], 0.04) } },
        sizeLarge: { paddingTop: 11, paddingBottom: 11 },
      },
    },
    MuiIconButton: { styleOverrides: { root: { "&:active": { transform: "scale(0.95)" } } } },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          borderRadius: 16,
          border: `1px solid ${gray[200]}`,
          transition: "box-shadow .2s, transform .2s, border-color .2s",
          "&:has(a[href], .MuiCardActionArea-root):hover": { boxShadow: shadows[3], borderColor: gray[300], transform: "translateY(-2px)" },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        rounded: { borderRadius: 14 },
        outlined: { borderColor: gray[200] },
      },
    },
    MuiChip: { styleOverrides: { root: { borderRadius: 999, fontWeight: 600 }, outlined: { borderColor: gray[300] } } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          backgroundColor: "#fff",
          "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: gray[400] },
          "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderWidth: 1.5, boxShadow: `0 0 0 3px ${alpha(brand[500], 0.12)}` },
        },
        notchedOutline: { borderColor: gray[300], transition: "box-shadow .15s, border-color .15s" },
      },
    },
    MuiTabs: { styleOverrides: { indicator: { height: 3, borderRadius: 3 } } },
    MuiTab: { styleOverrides: { root: { textTransform: "none", fontWeight: 600, minHeight: 44 } } },
    MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: gray[800], fontSize: 12, borderRadius: 8 } } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 18 } } },
    MuiMenu: { styleOverrides: { paper: { borderRadius: 12, border: `1px solid ${gray[200]}`, boxShadow: shadows[3] } } },
    MuiAlert: { styleOverrides: { root: { borderRadius: 12 } } },
    MuiLink: { defaultProps: { underline: "hover" }, styleOverrides: { root: { color: brand[500] } } },
    MuiSkeleton: { defaultProps: { animation: "wave" } },
    MuiAppBar: { defaultProps: { elevation: 0 } },
  },
});
