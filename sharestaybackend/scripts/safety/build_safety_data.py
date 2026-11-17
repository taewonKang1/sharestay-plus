#!/usr/bin/env python3
"""
지역 안전도 데이터 생성 스크립트

입력 (공공데이터포털·행정안전부에서 내려받은 원본, 저장소에는 올리지 않음)
  1. 행정안전부 지역안전지수 산출 결과 (.hwpx)
     https://www.data.go.kr/data/15069240/fileData.do  → 행정안전부 누리집 붙임 1
  2. 경찰청_범죄 발생 지역별 통계 (.csv, CP949)
     https://www.data.go.kr/data/3074462/fileData.do
  3. 행정안전부_지역별(행정동) 성별 주민등록 인구증감 (.csv, CP949)
     https://www.data.go.kr/data/3033254/fileData.do

출력
  src/main/resources/safety/district_safety.json

사용
  python3 scripts/safety/build_safety_data.py \
      --index 지역안전지수.hwpx --crime 범죄.csv --population 인구.csv \
      --index-year 2025 --crime-year 2025 --population-month 2026-10

점수 (0~100, 높을수록 안전)
  범죄 분야 등급 40% + 인구 1만 명당 5대 범죄 발생 건수 30%
  + 생활안전 등급 15% + 교통사고 등급 15%
  등급 1~5는 (5 - 등급) / 4 × 100, 범죄율은 같은 단위(시도끼리, 시군구끼리) 안에서
  낮을수록 높은 백분위 점수로 바꾼다.
"""
import argparse
import csv
import io
import json
import re
import zipfile
from collections import defaultdict
from pathlib import Path

SIDO = {
    "서울": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "인천": "인천광역시",
    "광주": "광주광역시", "대전": "대전광역시", "울산": "울산광역시", "세종": "세종특별자치시",
    "경기": "경기도", "강원": "강원특별자치도", "충북": "충청북도", "충남": "충청남도",
    "전북": "전북특별자치도", "전남": "전라남도", "경북": "경상북도", "경남": "경상남도",
    "제주": "제주특별자치도",
}
FULL_TO_SHORT = {v: k for k, v in SIDO.items()}
FULL_TO_SHORT.update({"강원도": "강원", "전라북도": "전북", "경기도": "경기", "세종시": "세종"})

INCHEON_MERGED = "중구·동구"
# 지역안전지수(2025) 이름 → 계산 단위, 그리고 같은 점수를 쓰는 새 행정구역 이름
UNIT_OF = {("인천", "중구"): ("인천", INCHEON_MERGED), ("인천", "동구"): ("인천", INCHEON_MERGED)}
NEW_NAMES = {("인천", "중구"): ["영종구"], ("인천", "동구"): ["제물포구"], ("인천", "서구"): ["서해구", "검단구"]}

# 5대 범죄: 살인·강도·성범죄(강력범죄 중 방화 제외) + 절도 + 폭력
def is_five_major(big: str, mid: str) -> bool:
    if big == "강력범죄":
        return mid != "방화"
    return big in ("절도범죄", "폭력범죄")


def read_csv(path: Path):
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "cp949"):
        try:
            return list(csv.reader(io.StringIO(raw.decode(enc))))
        except UnicodeDecodeError:
            continue
    raise SystemExit(f"인코딩을 알 수 없습니다: {path}")


def parse_index(path: Path):
    """hwpx 표에서 (시도 등급, 시군구 등급)을 읽는다."""
    with zipfile.ZipFile(path) as z:
        xml = "".join(z.read(n).decode("utf-8") for n in sorted(z.namelist()) if re.match(r"Contents/section\d+\.xml", n))
    sido, sigungu = {}, {}
    for tr in re.findall(r"<hp:tr\b.*?</hp:tr>", xml, re.S):
        cells = ["".join(re.findall(r"<hp:t>([^<]*)</hp:t>", tc)).strip() for tc in re.findall(r"<hp:tc\b.*?</hp:tc>", tr, re.S)]
        if not cells or not cells[0].isdigit():
            continue
        if len(cells) == 8 and cells[1] in FULL_TO_SHORT:
            grades = list(map(int, cells[2:8]))
            sido[FULL_TO_SHORT[cells[1]]] = grades
        elif len(cells) == 9 and cells[1] in SIDO:
            grades = list(map(int, cells[3:9]))
            sigungu[(cells[1], cells[2])] = grades
    return sido, sigungu


def normalize_crime_column(col: str):
    """'경기도 수원시' → ('경기','수원시'), '부산 진구' → ('부산','부산진구'), '세종시' → ('세종', None)"""
    parts = col.split()
    sd = FULL_TO_SHORT.get(parts[0], parts[0])
    if sd == "세종":
        return sd, None
    name = parts[1] if len(parts) > 1 else None
    if sd == "부산" and name == "진구":
        name = "부산진구"
    return UNIT_OF.get((sd, name), (sd, name))


def population_key(sido_full: str, sigungu: str):
    """주민등록 인구 파일의 (시도명, 시군구명)을 지역안전지수 단위로 맞춘다."""
    if sido_full == "전남광주통합특별시":
        # 2026년 7월 통합. 2025년 통계와 맞추기 위해 구는 광주, 시·군은 전남으로 나눈다.
        sd = "광주" if sigungu.endswith("구") else "전남"
    else:
        sd = FULL_TO_SHORT.get(sido_full)
    if sd is None:
        return None
    if sd == "세종" or not sigungu:
        return sd, None
    city = sigungu.split()[0]  # '수원시 장안구' → '수원시'
    if sd == "인천" and city in ("서해구", "검단구"):
        city = "서구"  # 2026년 서구가 서해구·검단구로 개편. 2025년 통계는 서구 하나
    if sd == "인천" and city in ("제물포구", "영종구"):
        city = INCHEON_MERGED  # 2026년 중구·동구 개편. 2025년 통계와 맞추려고 묶는다
    return sd, city


def percentile_safe(values: dict):
    """범죄율이 낮을수록 100에 가까운 점수"""
    ordered = sorted(values.items(), key=lambda kv: kv[1])
    n = len(ordered)
    return {k: (100.0 if n == 1 else round((n - 1 - i) / (n - 1) * 100, 1)) for i, (k, _) in enumerate(ordered)}


def level(score: float):
    return "낮음" if score >= 66.7 else "보통" if score >= 33.3 else "높음"


def grade_score(g: int) -> float:
    return (5 - g) / 4 * 100


def build(args):
    sido_grades, sgg_grades = parse_index(Path(args.index))

    rows = read_csv(Path(args.crime))
    header = rows[0]
    crimes = defaultdict(int)
    for r in rows[1:]:
        if not is_five_major(r[0].strip(), r[1].strip()):
            continue
        for i, col in enumerate(header[2:], 2):
            if col.startswith("외국"):
                continue
            crimes[normalize_crime_column(col)] += int(r[i] or 0)

    pop = defaultdict(int)
    prow = read_csv(Path(args.population))
    ph = prow[0]
    i_sido, i_sgg, i_pop = ph.index("시도명"), ph.index("시군구명"), ph.index("전체 당월인구수")
    for r in prow[1:]:
        key = population_key(r[i_sido].strip(), r[i_sgg].strip())
        if key:
            pop[key] += int(r[i_pop] or 0)

    # 시군구 단위
    districts, missing = [], []
    rate_sgg = {}
    for (sd, name), grades in sgg_grades.items():
        key = UNIT_OF.get((sd, name), (sd, name))
        if key not in crimes or key not in pop or pop[key] == 0:
            missing.append(f"{sd} {name}")
            continue
        rate_sgg[key] = crimes[key] / pop[key] * 10_000
    pct_sgg = percentile_safe(rate_sgg)

    # 시도 단위 (세종은 시도로만 존재)
    crimes_sido, pop_sido = defaultdict(int), defaultdict(int)
    for (sd, _), v in crimes.items():
        crimes_sido[sd] += v
    for (sd, _), v in pop.items():
        pop_sido[sd] += v
    rate_sido = {sd: crimes_sido[sd] / pop_sido[sd] * 10_000 for sd in sido_grades if pop_sido.get(sd)}
    pct_sido = percentile_safe(rate_sido)

    def record(sd, name, grades, rate, pct, population):
        traffic, fire, crime, life, suicide, infection = grades
        score = 0.40 * grade_score(crime) + 0.30 * pct + 0.15 * grade_score(life) + 0.15 * grade_score(traffic)
        return {
            "sido": SIDO[sd], "sidoShort": sd, "sigungu": name,
            "name": f"{SIDO[sd]} {name}" if name else SIDO[sd],
            "safetyScore": round(score),
            "crimeGrade": crime, "lifeSafetyGrade": life, "trafficGrade": traffic,
            "fireGrade": fire, "suicideGrade": suicide, "infectionGrade": infection,
            "crimesPer10k": round(rate, 1), "crimeRatePercentile": pct,
            "crimeLevel": level(pct), "population": population,
        }

    for (sd, name), grades in sgg_grades.items():
        unit = UNIT_OF.get((sd, name), (sd, name))
        if unit not in rate_sgg:
            continue
        rec = record(sd, name, grades, rate_sgg[unit], pct_sgg[unit], pop[unit])
        rec["aliases"] = NEW_NAMES.get((sd, name), [])
        districts.append(rec)
    for sd, rate in rate_sido.items():
        districts.append(record(sd, None, sido_grades[sd], rate, pct_sido[sd], pop_sido[sd]))

    out = {
        "generatedFrom": {
            "safetyIndex": {"title": "행정안전부 지역안전지수", "year": args.index_year,
                            "url": "https://www.data.go.kr/data/15069240/fileData.do",
                            "license": "공공누리 제1유형(출처표시)"},
            "crime": {"title": "경찰청 범죄 발생 지역별 통계", "year": args.crime_year,
                      "url": "https://www.data.go.kr/data/3074462/fileData.do"},
            "population": {"title": "행정안전부 주민등록 인구", "month": args.population_month,
                           "url": "https://www.data.go.kr/data/3033254/fileData.do"},
        },
        "method": "범죄 등급 40% + 인구 1만 명당 5대 범죄 30% + 생활안전 등급 15% + 교통사고 등급 15% (0~100, 높을수록 안전)",
        "districts": sorted(districts, key=lambda d: (d["sido"], d["sigungu"] or "")),
    }
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"시군구 {sum(1 for d in districts if d['sigungu'])}곳, 시도 {len(rate_sido)}곳 → {args.out}")
    if missing:
        print("매칭되지 않은 시군구:", ", ".join(missing))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--index", required=True)
    p.add_argument("--crime", required=True)
    p.add_argument("--population", required=True)
    p.add_argument("--index-year", default="2025")
    p.add_argument("--crime-year", default="2025")
    p.add_argument("--population-month", required=True)
    p.add_argument("--out", default=str(Path(__file__).resolve().parents[2] / "src/main/resources/safety/district_safety.json"))
    build(p.parse_args())
