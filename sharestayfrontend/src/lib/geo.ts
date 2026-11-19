// src/lib/geo.ts
// 카카오 지도 검색으로 주소를 정리한다: 좌표, 전체 주소, '시도 시군구' (안전도 계산용)
/* eslint-disable @typescript-eslint/no-explicit-any */
import { loadKakaoMaps } from "./kakaoMaps";

export type AddressInfo = {
  lat: number;
  lng: number;
  /** 도로명 주소(없으면 지번 주소) 전체 */
  fullAddress: string;
  /** 예: "서울 서초구" */
  region: string | null;
};

const services = () => (window as any).kakao?.maps?.services;

export async function lookupAddress(address: string): Promise<AddressInfo | null> {
  if (!address.trim() || !(await loadKakaoMaps()) || !services()) return null;
  return new Promise((resolve) => {
    new (services().Geocoder)().addressSearch(address, (result: any[], status: string) => {
      if (status !== services().Status.OK || !result?.length) return resolve(null);
      const r = result[0];
      const a = r.road_address ?? r.address;
      const region = a?.region_1depth_name ? `${a.region_1depth_name} ${a.region_2depth_name ?? ""}`.trim() : null;
      resolve({
        lat: parseFloat(r.y),
        lng: parseFloat(r.x),
        fullAddress: r.road_address?.address_name ?? r.address?.address_name ?? r.address_name ?? address,
        region,
      });
    });
  });
}

/** 좌표로 '시도 시군구'를 찾는다 */
export async function regionFromCoords(lat: number, lng: number): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
  if (!(await loadKakaoMaps()) || !services()) return null;
  return new Promise((resolve) => {
    new (services().Geocoder)().coord2RegionCode(lng, lat, (result: any[], status: string) => {
      if (status !== services().Status.OK || !result?.length) return resolve(null);
      const r = result.find((x) => x.region_type === "B") ?? result[0];
      resolve(`${r.region_1depth_name} ${r.region_2depth_name ?? ""}`.trim() || null);
    });
  });
}

/** 사용자가 적은 주소에 시도·시군구가 빠졌으면 지도 검색 결과의 전체 주소로 바꾼다 */
export function preferFullAddress(typed: string, info: AddressInfo | null): string {
  if (!info?.region) return typed;
  const sigungu = info.region.split(" ")[1];
  const hasRegion = sigungu ? typed.replace(/\s/g, "").includes(sigungu) : true;
  return hasRegion ? typed : info.fullAddress;
}

export type NearestStation = { name: string; distanceM: number };

/** 좌표에서 가장 가까운 지하철역 (반경 3km 안, 카카오 지도 '지하철역' 분류). 없으면 null */
export async function nearestStation(lat: number, lng: number): Promise<NearestStation | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
  if (!(await loadKakaoMaps()) || !services()) return null;
  return new Promise((resolve) => {
    const kakao = (window as any).kakao;
    try {
      new (services().Places)().categorySearch(
        "SW8",
        (result: any[], status: string) => {
          if (status !== services().Status.OK || !result?.length) return resolve(null);
          const r = [...result].sort((a, b) => Number(a.distance) - Number(b.distance))[0];
          // "강남역 2호선" → "강남역 (2호선)"
          const name = String(r.place_name ?? "").replace(/^(.+역)\s+(.+)$/, "$1 ($2)");
          resolve({ name, distanceM: Math.round(Number(r.distance)) });
        },
        { location: new kakao.maps.LatLng(lat, lng), radius: 3000, sort: services().SortBy.DISTANCE }
      );
    } catch {
      resolve(null);
    }
  });
}

/** 직선거리 → 도보 시간 (길 돌아가는 것을 감안해 분당 약 67m) */
export const walkMinutes = (distanceM?: number | null) =>
  distanceM == null ? null : Math.max(1, Math.ceil(distanceM / 67));

/** "강남역 (2호선) · 도보 약 7분" */
export const stationLabel = (name?: string | null, distanceM?: number | null) => {
  if (!name || name === "-") return null;
  const m = walkMinutes(distanceM);
  return m == null ? name : `${name} · 도보 약 ${m}분`;
};
