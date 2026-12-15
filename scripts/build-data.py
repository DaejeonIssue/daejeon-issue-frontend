"""준비한 데이터 전체로 src/data/places.json, stations.json을 다시 만든다.

사용법 (저장소 루트에서):
  python3 scripts/build-data.py <candidates_3km.csv> <tashu_stations_coords.csv>

- 장소: 성심당 반경 3km 후보 중 체인(대전 안 같은 상호 3곳 이상)을 뺀 전부.
- 지금 places.json에 손으로 쓴 desc가 있는 곳은 그 desc를 그대로 둔다(id 기준).
- desc가 없는 곳은 공공데이터(업종·구·백년가게·가까운 대여소)로만 한 줄을 만든다. 지어낸 내용 없음.
- 대여소: 대전 전체 타슈 대여소(정비·관제용 제외).
"""
import csv, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
places_csv, stations_csv = sys.argv[1], sys.argv[2]
# 손으로 쓴 desc가 있는 곳만 이어받는다 (자동으로 만든 desc는 매번 새로 만든다)
old = {p["id"]: p for p in json.loads((ROOT / "src/data/places.json").read_text(encoding="utf-8")) if "자동" not in p.get("desc_src", "")}

def gu(addr: str) -> str:
    m = re.search(r"(동구|중구|서구|유성구|대덕구)", addr)
    return m.group(1) if m else "대전"

places = []
for r in csv.DictReader(open(places_csv, encoding="utf-8-sig")):
    if r["tier"] == "체인(제외)":
        continue
    # 여행 코스에 안 맞는 곳(호텔·구내식당 등)과 상호 뒤에 다른 이름이 붙은 곳 정리
    if r["slot"] != "볼거리" and re.search(r"호텔|모텔|구내|급식|이랜드이츠|웨딩|뷔페", r["name"]):
        continue
    r["name"] = r["name"].split(";")[0].strip()
    o = old.get(r["id"])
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
        src = f"{r['source']} 자동(웹 미확인)"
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
from collections import Counter
print("장소", len(places), dict(Counter(p["slot"] for p in places)), dict(Counter(p["tier"] for p in places)))
print("대여소", len(stations))
