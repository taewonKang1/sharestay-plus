// src/lib/navConfig.ts
// 사이트 메뉴를 한곳에서 관리한다. 메뉴를 늘리거나 순서를 바꿀 때는 여기만 고치면
// 상단 메뉴(넓이에 맞춰 넘치는 것은 "더보기"로), 모바일 메뉴, 첫 화면 바로가기에 모두 반영된다.
//
// priority: 작을수록 중요. 화면이 좁으면 큰 숫자부터 "더보기" 안으로 들어간다 (Priority+ 내비게이션 패턴,
//           참고: github.com/gijsroge/priority-navigation · MIT)
// group: 모바일 메뉴와 첫 화면 바로가기에서 묶어 보여 줄 이름
// home: 첫 화면 "바로가기"에 카드로 보여 줄지
import type { Roles } from "../auth/types";

export type NavGroup = "찾기" | "안전·정보" | "도구";

export type NavItem = {
  label: string;
  href: string;
  description: string;
  icon: string; // 이모지 아이콘 (가벼움)
  priority: number;
  group: NavGroup;
  requireRoles?: Roles[];
  home?: boolean;
  /** 상단 메뉴에는 넣지 않고 모바일 메뉴·바로가기에만 */
  secondary?: boolean;
  /** React 밖 정적 페이지(/game/ 등): 링크를 누르면 전체 새로 불러온다 */
  external?: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  { label: "방찾기", href: "/rooms", description: "지역·가격·옵션으로 방 찾기", icon: "🏠", priority: 1, group: "찾기", home: true },
  { label: "지도로 찾기", href: "/RoomMap", description: "지도에서 동네별로 방 보기", icon: "🗺️", priority: 2, group: "찾기", home: true },
  { label: "룸메이트 찾기", href: "/roommates", description: "같이 살 사람·같이 방 구할 사람", icon: "🤝", priority: 3, group: "찾기", home: true },
  { label: "AI 비서", href: "/ai", description: "운영진 전용 AI 비서", icon: "✨", priority: 4, group: "도구", requireRoles: ["ADMIN"] },
  { label: "룸 등록", href: "/list-room", description: "내 방을 올리고 룸메이트 모집", icon: "➕", priority: 5, group: "도구", requireRoles: ["HOST", "ADMIN"], home: true },
  { label: "지역 안전도", href: "/safety-map", description: "공공데이터로 본 동네 안전 정보", icon: "🛡️", priority: 6, group: "안전·정보", home: true },
  { label: "생활패턴 설정", href: "/lifestyle", description: "나와 맞는 룸메이트 추천 받기", icon: "🧭", priority: 7, group: "도구", requireRoles: ["GUEST", "HOST", "ADMIN"], home: true },
  { label: "이용 가이드", href: "/guide", description: "처음 오셨다면 여기부터", icon: "📘", priority: 8, group: "안전·정보", home: true },
  { label: "좀비 하우스", href: "/game/", description: "밤마다 몰려오는 좀비로부터 내 집 지키기 미니게임", icon: "🧟", priority: 8.5, group: "도구", requireRoles: ["GUEST", "HOST", "ADMIN"], home: true, external: true },
  { label: "칼치기 러시", href: "/game/race/", description: "차 사이를 아슬아슬하게 스쳐 달리는 레이싱 미니게임", icon: "🏎️", priority: 8.6, group: "도구", requireRoles: ["GUEST", "HOST", "ADMIN"], home: true, external: true },
  { label: "자주 묻는 질문", href: "/faq", description: "계약·안전·이용 방법 Q&A", icon: "❓", priority: 9, group: "안전·정보", secondary: true, home: true },
  { label: "고객센터", href: "/Contact", description: "문의·신고 남기기", icon: "💬", priority: 10, group: "안전·정보", secondary: true, home: true },
];

export const NAV_GROUPS: NavGroup[] = ["찾기", "도구", "안전·정보"];

export function navItemsFor(roles: string[]): NavItem[] {
  return NAV_ITEMS.filter((i) => !i.requireRoles || roles.some((r) => i.requireRoles!.includes(r as Roles)));
}

export function isNavActive(pathname: string, href: string) {
  return pathname.toLowerCase().startsWith(href.toLowerCase());
}
