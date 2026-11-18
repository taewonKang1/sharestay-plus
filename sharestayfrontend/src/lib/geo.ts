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
