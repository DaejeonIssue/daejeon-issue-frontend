"""준비한 데이터 전체로 src/data/places.json, stations.json을 다시 만든다.

사용법 (저장소 루트에서):
  python3 scripts/build-data.py <candidates_all.csv> <tashu_stations_coords.csv>

- 장소: 대전 전체 후보(build-candidates-all.py가 만든 것) 중 체인(대전 안 같은 상호 3곳 이상)을 뺀 전부.
- 지금 places.json에 손으로 쓴 desc가 있는 곳은 그 desc를 그대로 둔다(id 기준).
- 확인한 장소 위치는 data/kiwon/location-corrections.csv에서 상가 ID로 적용한다.
- desc가 없는 곳은 공공데이터(업종·구·백년가게·가까운 대여소)로만 한 줄을 만든다. 지어낸 내용 없음.
- 대여소: 대전 전체 타슈 대여소(정비·관제용 제외).
"""
import csv, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
places_csv, stations_csv = sys.argv[1], sys.argv[2]
# 손으로 쓴 desc가 있는 곳만 이어받는다 (자동으로 만든 desc는 매번 새로 만든다)
old = {p["id"]: p for p in json.loads((ROOT / "src/data/places.json").read_text(encoding="utf-8")) if "자동" not in p.get("desc_src", "")}
with (ROOT / "data/kiwon/location-corrections.csv").open(encoding="utf-8", newline="") as f:
    location_corrections = {row["id"]: row for row in csv.DictReader(f)}

def gu(addr: str) -> str:
    m = re.search(r"(동구|중구|서구|유성구|대덕구)", addr)
    return m.group(1) if m else "대전"

CHAIN_BRANDS = """뚜레쥬르 파리바게뜨 크리스피크림 와플대학 스타벅스 투썸 이디야 메가엠지씨 메가커피 컴포즈 빽다방 배스킨라빈스 던킨 비알던킨
맥도날드 한국맥도날드 롯데리아 버거킹 맘스터치 프랭크버거 교촌 비비큐 BBQ 비에이치씨 bhc 네네치킨 굽네 처갓집 호식이 또봉이 60계 노랑통닭
푸라닭 자담치킨 지코바 멕시카나 페리카나 본죽 본도시락 김밥천국 고봉민 한솥 이삭토스트 써브웨이 도미노 피자헛 파파존스 피자스쿨 피자알볼로
공차 할리스 엔제리너스 파스쿠찌 커피빈 더벤티 매머드 감성커피 텐퍼센트 요거트아이스크림의정석 설빙 홍콩반점 명륜진사갈비 역전우동 신전떡볶이
동대문엽기떡볶이 엽기떡볶이 청년다방 쥬씨 탐앤탐스 카페베네 디저트39 프라임베이커리 플라잉스콘 아임일리터 커피에반하다 백채김치찌개 두찜
명랑핫도그 명랑쌀핫도그 못난이꽈배기 역전할머니맥주 하삼동커피 카페봄봄 빌리엔젤 커피온리 셀렉토 그라찌에 와플칸 오니기리와이규동 미스사이공
샐러디 포케올데이 서브웨이 KFC 케이에프씨 노브랜드버거 버거킹 원할머니 유가네 본수원갈비 육쌈냉면 홍루이젠 오레시피 정관장 설빙 이랜드""".split()
CHAIN_RE = re.compile("^(" + "|".join(map(re.escape, sorted(set(CHAIN_BRANDS), key=len, reverse=True))) + ")", re.I)

places = []
for r in csv.DictReader(open(places_csv, encoding="utf-8-sig")):
    if r["tier"] == "체인(제외)":
        continue
    # 여행 코스에 안 맞는 곳(호텔·구내식당 등)과 상호 뒤에 다른 이름이 붙은 곳 정리
    if r["slot"] != "볼거리" and re.search(r"호텔|모텔|구내|급식|이랜드이츠|웨딩|뷔페", r["name"]):
        continue
    r["name"] = r["name"].split(";")[0].strip()
    o = old.get(r["id"])
    # 이름에 지점명이 붙어 "같은 상호 3곳" 규칙을 빠져나간 대형 프랜차이즈 (손으로 고른 곳은 남긴다)
    if not o and r["slot"] != "볼거리" and CHAIN_RE.match(re.sub(r"\s", "", r["name"])):
        continue
    correction = location_corrections.get(r["id"])
    if correction:
        for field in ("address", "lat", "lng", "tashu_id", "tashu_m"):
            r[field] = correction[field]
    bn = r["baeknyeon"] == "Y"
    tm = int(float(r["tashu_m"]))
    if o:
        desc, src, note = o["desc"], o["desc_src"], o.get("note", "")
    else:
        g = gu(r["address"])
        if r["slot"] == "볼거리":
            desc = f"{g}의 {r['sub']}, 타슈 대여소에서 {tm}m"
        else:
            desc = f"{g}의 {r['sub']} 가게{', 백년가게 지정' if bn else ''}"
        src = f"{r['source']} 자동(위치 웹 확인)" if correction else f"{r['source']} 자동(웹 미확인)"
        note = "백년가게" if bn else ""
    places.append({
        "id": r["id"], "name": r["name"], "slot": r["slot"], "tier": r["tier"], "sub": r["sub"], "note": note,
        "address": r["address"], "lat": round(float(r["lat"]), 7), "lng": round(float(r["lng"]), 7),
        "tashu_id": r["tashu_id"], "tashu_m": tm, "desc": desc, "desc_src": src,
    })

stations = {}
for r in csv.DictReader(open(stations_csv, encoding="utf-8-sig")):
    if re.search(r"정비|관제", r["name"]):
        continue
    stations[r["station_id"]] = {"name": r["name"], "lat": float(r["latitude"]), "lng": float(r["longitude"]), "rentals": int(r["rentals_2610"] or 0)}

missing = {p["tashu_id"] for p in places} - stations.keys()
assert not missing, f"대여소 좌표 없음: {missing}"
kept = sum(1 for p in places if p["id"] in old)
assert kept == len(old), f"기존 {len(old)}곳 중 {kept}곳만 남음"

# 한 줄에 한 곳: 파일 크기를 줄이고 diff를 읽기 쉽게
def dump(path, rows):
    (ROOT / path).write_text(rows + "\n", encoding="utf-8")
dump("src/data/places.json", "[\n" + ",\n".join(json.dumps(p, ensure_ascii=False) for p in places) + "\n]")
dump("src/data/stations.json", "{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in stations.items()) + "\n}")
# 출발지로 고를 수 있는 대여소: 4km(도로) 안에 식사 장소가 하나라도 있는 곳. 브라우저에서 검색하므로 작게 [id, 이름, 위도, 경도, 대여 수]
import math
def straight(a, b):
    t = math.pi / 180
    h = math.sin((b[0] - a[0]) * t / 2) ** 2 + math.cos(a[0] * t) * math.cos(b[0] * t) * math.sin((b[1] - a[1]) * t / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))
meals = [(p["lat"], p["lng"]) for p in places if p["slot"] == "식사"]
starts = [[k, v["name"], v["lat"], v["lng"], v["rentals"]] for k, v in stations.items()
          if any(straight((v["lat"], v["lng"]), m) * 1.3 <= 4000 for m in meals)]
dump("src/data/starts.json", "[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in starts) + "\n]")
print("출발 가능 대여소", len(starts))
from collections import Counter
print("장소", len(places), dict(Counter(p["slot"] for p in places)), dict(Counter(p["tier"] for p in places)))
print("대여소", len(stations))

# 팀원 기원이 모은 취향 장소(피규어·굿즈샵, 공방 등)를 이어서 합친다
import runpy
runpy.run_path(str(ROOT / "scripts/merge-kiwon.py"))
