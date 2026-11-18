// src/lib/compatibility.ts
// 내 생활 패턴과 방(호스트)이 원하는 생활 패턴을 비교해 궁합 점수를 낸다.

/** 서로 맞지 않는 생활 패턴 */
const CONFLICTS: [string, string][] = [
  ["금연", "흡연"],
  ["조용한 생활", "사교적"],
  ["늦게 귀가", "일찍 기상"],
];

export type Compatibility = {
  score: number; // 0~100
  matched: string[]; // 둘 다 고른 항목
  conflicts: { mine: string; room: string }[]; // 서로 반대인 항목
  level: "high" | "mid" | "low";
};

export function parseLifestyle(value?: string | string[] | null): string[] {
  if (!value) return [];
  const list = Array.isArray(value) ? value : value.split(",");
  return Array.from(new Set(list.map((v) => v.trim()).filter(Boolean)));
}

/**
 * 방이 원하는 항목마다: 같으면 1점, 반대면 0점, 내가 아무것도 고르지 않은 항목은 0.5점.
 * 둘 중 하나라도 비어 있으면 계산하지 않는다(null).
 */
export function computeCompatibility(
  mine: string | string[] | null | undefined,
  room: string | string[] | null | undefined
): Compatibility | null {
  const my = parseLifestyle(mine);
  const want = parseLifestyle(room);
  if (my.length === 0 || want.length === 0) return null;
  const mySet = new Set(my);
  const matched: string[] = [];
  const conflicts: { mine: string; room: string }[] = [];
  let points = 0;
  for (const item of want) {
    if (mySet.has(item)) {
      matched.push(item);
      points += 1;
      continue;
    }
    const opposite = CONFLICTS.find(([a, b]) => a === item || b === item);
    const mineOpposite = opposite ? (opposite[0] === item ? opposite[1] : opposite[0]) : null;
    if (mineOpposite && mySet.has(mineOpposite)) {
      conflicts.push({ mine: mineOpposite, room: item });
    } else {
      points += 0.5;
    }
  }
  const score = Math.round((points / want.length) * 100);
  return { score, matched, conflicts, level: score >= 75 ? "high" : score >= 50 ? "mid" : "low" };
}

export const compatibilityColor = (level: Compatibility["level"]) =>
  level === "high" ? "#12805c" : level === "mid" ? "#b26a00" : "#c62828";
