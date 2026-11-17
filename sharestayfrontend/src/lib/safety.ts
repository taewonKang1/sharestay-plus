// src/lib/safety.ts
// 공공데이터 기반 지역 안전도
import { api } from "./api";

export interface RoomSafety {
  region: string;
  scope: "SIGUNGU" | "SIDO";
  safetyScore: number;
  level: "안전" | "보통" | "주의" | string;
  crimeGrade: number;
  lifeSafetyGrade: number;
  trafficGrade: number;
  crimesPer10k: number;
  crimeLevel: string;
}

export interface DistrictSafetyRow {
  district: string;
  sido: string;
  sigungu: string | null;
  safetyScore: number;
  level: string;
  crimeGrade: number;
  lifeSafetyGrade: number;
  trafficGrade: number;
  fireGrade: number;
  crimesPer10k: number;
  crimeLevel: string;
  population: number;
}

export interface SafetySources {
  safetyIndex?: { title: string; year: string; url: string; license?: string };
  crime?: { title: string; year: string; url: string };
  population?: { title: string; month: string; url: string };
}

export interface SafetyListResponse {
  sources: SafetySources;
  method: string;
  districts: DistrictSafetyRow[];
}

export const SIDO_OPTIONS = [
  "서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종",
  "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주",
];

export const SIDO_SHORT: Record<string, string> = {
  서울특별시: "서울", 부산광역시: "부산", 대구광역시: "대구", 인천광역시: "인천", 광주광역시: "광주",
  대전광역시: "대전", 울산광역시: "울산", 세종특별자치시: "세종", 경기도: "경기", 강원특별자치도: "강원",
  충청북도: "충북", 충청남도: "충남", 전북특별자치도: "전북", 전라남도: "전남", 경상북도: "경북",
  경상남도: "경남", 제주특별자치도: "제주",
};

export async function fetchSafetyList(params: { sido?: string; order?: "safest" | "riskiest"; limit?: number }) {
  const { data } = await api.get<SafetyListResponse>("/statistics/safety", { params });
  return data;
}

export const safetyColor = (score: number) => (score >= 70 ? "#1b9e5a" : score >= 40 ? "#e6a100" : "#d64545");

export const gradeLabel = (grade: number) => `${grade}등급`;

export function sourceLine(sources?: SafetySources) {
  if (!sources) return "";
  const parts = [
    sources.safetyIndex && `${sources.safetyIndex.title}(${sources.safetyIndex.year})`,
    sources.crime && `${sources.crime.title}(${sources.crime.year})`,
    sources.population && `${sources.population.title}(${sources.population.month})`,
  ].filter(Boolean);
  return `출처: ${parts.join(", ")}`;
}
