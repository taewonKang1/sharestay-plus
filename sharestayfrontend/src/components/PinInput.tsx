// src/components/PinInput.tsx
// 숫자 4자리 입력: 네모 칸 4개, 한 칸씩 자동 이동, 다 차면 onComplete.
// 실제 입력은 보이지 않는 input 하나가 받는다(붙여넣기·지우기·모바일 숫자 키패드가 자연스럽게 동작).
// status 로 확인 중(파란 테두리 맥박) / 성공(초록 체크가 그려지는 애니메이션) / 실패(흔들림) 를 표시한다.
import { Box, Stack, Typography } from "@mui/material";
import { keyframes } from "@mui/system";
import { useEffect, useRef, useState } from "react";

export type PinStatus = "idle" | "checking" | "success" | "error";

const shake = keyframes`
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-8px); }
  40% { transform: translateX(8px); }
  60% { transform: translateX(-5px); }
  80% { transform: translateX(5px); }
`;
const pulse = keyframes`
  0%, 100% { box-shadow: 0 0 0 0 rgba(12, 81, 255, 0.35); }
  50% { box-shadow: 0 0 0 6px rgba(12, 81, 255, 0); }
`;
const pop = keyframes`
  0% { transform: scale(0.4); opacity: 0; }
  60% { transform: scale(1.12); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
`;
const draw = keyframes`
  to { stroke-dashoffset: 0; }
`;
const blink = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
`;
const fill = keyframes`
  0% { transform: scale(0.3); }
  70% { transform: scale(1.25); }
  100% { transform: scale(1); }
`;

/** 단계가 바뀔 때 다음 페이지로 넘기는 느낌의 슬라이드 */
export const slideNext = keyframes`
  0% { transform: translateX(48px); opacity: 0; }
  100% { transform: translateX(0); opacity: 1; }
`;
export const slideBack = keyframes`
  0% { transform: translateX(-48px); opacity: 0; }
  100% { transform: translateX(0); opacity: 1; }
`;

const GREEN = "#16a34a";
const BLUE = "#0c51ff";
const RED = "#d32f2f";

/** 초록 원 안에 체크가 그려지는 표시 */
export function SuccessCheck({ size = 56 }: { size?: number }) {
  return (
    <Box
      sx={{ width: size, height: size, mx: "auto", animation: `${pop} 0.45s cubic-bezier(.2,.9,.3,1.3) both` }}
      role="img"
      aria-label="확인 완료"
    >
      <svg viewBox="0 0 52 52" width={size} height={size}>
        <circle
          cx="26"
          cy="26"
          r="24"
          fill="none"
          stroke={GREEN}
          strokeWidth="3"
          strokeDasharray="151"
          strokeDashoffset="151"
          style={{ animation: `${draw} 0.5s ease-out forwards` }}
        />
        <circle cx="26" cy="26" r="24" fill={GREEN} opacity="0.1" />
        <path
          d="M15 27 l7.5 7.5 L37 19"
          fill="none"
          stroke={GREEN}
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="36"
          strokeDashoffset="36"
          style={{ animation: `${draw} 0.35s 0.35s ease-out forwards` }}
        />
      </svg>
    </Box>
  );
}

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** 4자리가 다 찼을 때 한 번 호출 */
  onComplete?: (value: string) => void;
  length?: number;
  status?: PinStatus;
  /** 아래에 보여 줄 안내/오류 문구 */
  message?: string | null;
  label?: string;
  autoFocus?: boolean;
  /** true면 숫자 대신 점으로 표시 */
  masked?: boolean;
  disabled?: boolean;
};

export default function PinInput({
  value,
  onChange,
  onComplete,
  length = 4,
  status = "idle",
  message,
  label,
  autoFocus = true,
  masked = true,
  disabled = false,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const locked = disabled || status === "checking" || status === "success";

  // 실패하면 흔들고 다시 입력할 수 있게 포커스를 돌려준다
  useEffect(() => {
    if (status === "error") {
      setShakeKey((k) => k + 1);
      inputRef.current?.focus();
    }
  }, [status]);

  useEffect(() => {
    if (autoFocus && !locked) {
      // 다이얼로그가 열릴 때 MUI 포커스 트랩이 잠깐 포커스를 가져가므로, 열림 애니메이션 뒤에 한 번 더 잡는다
      const timers = [0, 60, 250].map((ms) => window.setTimeout(() => inputRef.current?.focus(), ms));
      return () => timers.forEach((t) => window.clearTimeout(t));
    }
  }, [autoFocus, locked]);

  const handleChange = (raw: string) => {
    const next = raw.replace(/\D/g, "").slice(0, length);
    onChange(next);
    if (next.length === length && value.length !== length) onComplete?.(next);
  };

  const borderColor = (i: number) => {
    if (status === "success") return GREEN;
    if (status === "error") return RED;
    if (status === "checking") return BLUE;
    const active = focused && (i === value.length || (value.length === length && i === length - 1));
    if (active) return BLUE;
    return i < value.length ? "rgba(12,81,255,0.45)" : "rgba(15,23,42,0.18)";
  };

  return (
    <Stack alignItems="center" spacing={1.5} sx={{ width: "100%" }}>
      {label && (
        <Typography variant="subtitle2" fontWeight={700} textAlign="center">
          {label}
        </Typography>
      )}
      <Box
        key={shakeKey}
        onClick={() => inputRef.current?.focus()}
        sx={{
          position: "relative",
          display: "flex",
          justifyContent: "center",
          gap: { xs: 1.25, sm: 1.5 },
          animation: status === "error" ? `${shake} 0.4s ease` : undefined,
          cursor: locked ? "default" : "text",
        }}
      >
        {Array.from({ length }).map((_, i) => {
          const ch = value[i];
          const isCaret = focused && !locked && i === value.length;
          return (
            <Box
              key={i}
              sx={{
                width: { xs: 52, sm: 58 },
                height: { xs: 60, sm: 66 },
                borderRadius: 2.5,
                border: "2px solid",
                borderColor: borderColor(i),
                bgcolor: status === "success" ? "rgba(22,163,74,0.06)" : "#fff",
                display: "grid",
                placeItems: "center",
                fontSize: 26,
                fontWeight: 800,
                color: status === "error" ? RED : "text.primary",
                transition: "border-color .15s, background-color .2s, transform .15s",
                transform: isCaret ? "translateY(-2px)" : "none",
                animation: status === "checking" ? `${pulse} 1s ease-in-out infinite` : undefined,
                animationDelay: status === "checking" ? `${i * 0.12}s` : undefined,
              }}
            >
              {ch ? (
                masked ? (
                  <Box
                    sx={{
                      width: 14,
                      height: 14,
                      borderRadius: "50%",
                      bgcolor: status === "success" ? GREEN : status === "error" ? RED : "text.primary",
                      animation: `${fill} 0.18s ease-out`,
                    }}
                  />
                ) : (
                  <Box component="span" sx={{ animation: `${fill} 0.18s ease-out` }}>
                    {ch}
                  </Box>
                )
              ) : isCaret ? (
                <Box sx={{ width: 2, height: 26, bgcolor: BLUE, animation: `${blink} 1s step-end infinite` }} />
              ) : null}
            </Box>
          );
        })}
        <Box
          component="input"
          ref={inputRef}
          autoFocus={autoFocus && !locked}
          value={value}
          disabled={locked}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          maxLength={length}
          aria-label={label ?? `숫자 ${length}자리`}
          sx={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            opacity: 0,
            border: 0,
            outline: "none",
            fontSize: 16, // iOS 확대 방지
            caretColor: "transparent",
            cursor: "inherit",
          }}
        />
      </Box>
      <Box sx={{ minHeight: 64, display: "grid", placeItems: "center" }} aria-live="polite">
        {status === "success" ? (
          <SuccessCheck />
        ) : status === "checking" ? (
          <Typography variant="body2" color="primary" fontWeight={700}>
            확인 중...
          </Typography>
        ) : message ? (
          <Typography variant="body2" color={status === "error" ? "error" : "text.secondary"} textAlign="center">
            {message}
          </Typography>
        ) : null}
      </Box>
    </Stack>
  );
}
