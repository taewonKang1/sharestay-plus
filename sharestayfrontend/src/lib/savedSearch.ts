// src/lib/savedSearch.ts
import { api } from "./api";

export type SavedSearch = {
  id: number;
  name: string;
  region?: string | null;
  district?: string | null;
  type?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  keyword?: string | null;
  facilities: string[];
  newCount: number;
  createdAt?: string;
};

export type SavedSearchInput = Omit<SavedSearch, "id" | "newCount" | "createdAt" | "name"> & { name?: string };

export const SAVED_SEARCH_EVENT = "sharestay:saved-search-changed";
const notify = () => window.dispatchEvent(new Event(SAVED_SEARCH_EVENT));

export async function listSavedSearches(): Promise<SavedSearch[]> {
  const { data } = await api.get<SavedSearch[]>("/saved-searches");
  return Array.isArray(data) ? data : [];
}

export async function savedSearchSummary(): Promise<number> {
  const { data } = await api.get<{ newRooms: number }>("/saved-searches/summary");
  return Number(data?.newRooms ?? 0);
}

export async function createSavedSearch(input: SavedSearchInput): Promise<SavedSearch> {
  const { data } = await api.post<SavedSearch>("/saved-searches", input);
  notify();
  return data;
}

export async function deleteSavedSearch(id: number): Promise<void> {
  await api.delete(`/saved-searches/${id}`);
  notify();
}

export async function markSavedSearchSeen(id: number): Promise<void> {
  await api.post(`/saved-searches/${id}/seen`);
  notify();
}

/** 저장한 조건을 방 목록 주소로 바꾼다 (Rooms 페이지가 읽는 쿼리 이름과 같다) */
export function savedSearchToQuery(s: Pick<SavedSearch, "region" | "district" | "type" | "minPrice" | "maxPrice" | "keyword" | "facilities">, savedId?: number) {
  const p = new URLSearchParams();
  if (s.keyword) p.set("keyword", s.keyword);
  if (s.region) p.set("region", s.region);
  if (s.district) p.set("district", s.district);
  if (s.type) p.set("type", s.type);
  if (s.minPrice != null && s.maxPrice != null) {
    p.set("minPrice", String(s.minPrice));
    p.set("maxPrice", String(s.maxPrice));
  }
  if (s.facilities?.length) p.set("facilities", s.facilities.join(","));
  if (savedId) p.set("saved", String(savedId));
  return p.toString();
}
