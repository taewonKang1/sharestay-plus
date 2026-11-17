import { useEffect, useRef, useState } from "react";
import { useKakaoMaps } from "../../lib/kakaoMaps";
import { Box, Typography } from "@mui/material";

type Props = {
  address?: string;
  latitude?: number | null;
  longitude?: number | null;
  height?: number;
};

/** 방 상세 페이지용 카카오 지도. 좌표가 없으면 주소를 지오코딩해 표시합니다. */
export default function RoomLocationMap({ address, latitude, longitude, height = 280 }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);
  const kakaoStatus = useKakaoMaps();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (kakaoStatus !== "ready") {
      if (kakaoStatus === "error") setFailed(true);
      return;
    }
    let cancelled = false;
    window.kakao.maps.load(() => {
      if (cancelled) return;
      const draw = (lat: number, lng: number) => {
        const position = new window.kakao.maps.LatLng(lat, lng);
        const map = new window.kakao.maps.Map(container, { center: position, level: 4 });
        new window.kakao.maps.Marker({ position, map });
      };
      if (latitude && longitude) {
        draw(latitude, longitude);
        return;
      }
      if (!address || !window.kakao.maps.services) {
        setFailed(true);
        return;
      }
      new window.kakao.maps.services.Geocoder().addressSearch(address, (result, status) => {
        if (cancelled) return;
        if (status === window.kakao.maps.services.Status.OK && result.length > 0) {
          draw(Number(result[0].y), Number(result[0].x));
        } else {
          setFailed(true);
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, [address, latitude, longitude, kakaoStatus]);

  if (failed) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        지도를 불러올 수 없습니다.
      </Typography>
    );
  }
  return (
    <Box
      ref={containerRef}
      sx={{ mt: 2, width: "100%", height, borderRadius: 2, overflow: "hidden", bgcolor: "#e9edf5" }}
      aria-label="방 위치 지도"
    />
  );
}
