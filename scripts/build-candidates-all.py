"""성심당 반경 3km 후보(candidates_3km.csv)에 대전 나머지 지역 장소를 더해 candidates_all.csv를 만든다.
3km 안은 기존 파일을 그대로 쓰고(손으로 고른 등급·id 유지), 3km 밖만 원본에서 같은 규칙으로 새로 만든다.

사용법:
  python3 scripts/build-candidates-all.py <candidates_3km.csv> <daejeon_food_businesses.csv> \
      <daejeon_tour_places.csv> <baeknyeon_daejeon.csv> <tashu_stations_coords.csv> <출력 candidates_all.csv>

규칙 (3km 후보와 같게):
- 식사·카페: 소상공인 음식 업종. 주점·구내식당·뷔페 제외. 카페/빵·도넛/떡·한과는 카페·디저트, 나머지는 식사.
- 체인: 지점명을 뗀 상호가 대전에 3곳 이상이면 체인으로 보고 뺀다.
- 등급: TourAPI 음식점 = 앵커, 백년가게 = 숨은 검증, 나머지 = 숨은 일반. 볼거리 = TourAPI 관광지·문화시설.
- 가장 가까운 타슈 대여소와 거리. 볼거리는 대여소가 1km 넘게 떨어지면 뺀다(반납이 어려워서).
"""
import csv, re, sys
from collections import Counter
import numpy as np

c3_csv, food_csv, tour_csv, bn_csv, st_csv, out_csv = sys.argv[1:7]
CENTER = (36.3276854798, 127.4272238276)  # 성심당 본점

def meters(lat1, lng1, lat2, lng2):
    t = np.pi / 180
    h = np.sin((lat2 - lat1) * t / 2) ** 2 + np.cos(lat1 * t) * np.cos(lat2 * t) * np.sin((lng2 - lng1) * t / 2) ** 2
    return 2 * 6371000 * np.arcsin(np.sqrt(h))

st = [r for r in csv.DictReader(open(st_csv, encoding="utf-8-sig")) if not re.search(r"정비|관제", r["name"])]
S_lat = np.array([float(r["latitude"]) for r in st]); S_lng = np.array([float(r["longitude"]) for r in st])
def nearest(lat, lng):
    d = meters(lat, lng, S_lat, S_lng); i = int(d.argmin())
    return st[i], int(round(d[i]))

squash = lambda t: re.sub(r"[\s()·.,&;-]", "", t)
bn_names = {squash(r["업체명"]) for r in csv.DictReader(open(bn_csv, encoding="utf-8-sig"))}

c3 = list(csv.DictReader(open(c3_csv, encoding="utf-8-sig")))
cols = list(c3[0].keys())
out = list(c3)
seen = {r["id"] for r in c3}

def add(source, id_, name, slot, tier, sub, bn, addr, lat, lng):
    d0 = float(meters(CENTER[0], CENTER[1], lat, lng))
    if d0 <= 3000 or id_ in seen:  # 3km 안은 기존 후보 그대로
        return
    s, m = nearest(lat, lng)
    if slot == "볼거리" and m > 1000:
        return
    seen.add(id_)
    out.append({"source": source, "id": id_, "name": name, "slot": slot, "tier": tier, "sub": sub, "baeknyeon": "Y" if bn else "",
                "address": addr, "lat": lat, "lng": lng, "dist_m": round(d0), "tashu_id": s["station_id"], "tashu_name": s["name"],
                "tashu_m": m, "tashu_rentals_2610": s["rentals_2610"]})

tour = list(csv.DictReader(open(tour_csv, encoding="utf-8-sig")))
tour_food = []
for r in tour:
    if not r["latitude"]:
        continue
    lat, lng = float(r["latitude"]), float(r["longitude"])
    if r["category"] == "음식점":
        add("TourAPI", r["tour_id"], r["name"], "식사", "앵커", "음식점", squash(r["name"]) in bn_names, r["address"], lat, lng)
        tour_food.append((squash(r["name"]), lat, lng))
    elif r["category"] in ("관광지", "문화시설"):
        add("TourAPI", r["tour_id"], r["name"], "볼거리", "볼거리", r["category"], False, r["address"], lat, lng)

food = list(csv.DictReader(open(food_csv, encoding="utf-8-sig")))
base = lambda r: squash(re.sub(r"(대전|대전역|본점|직영점|\d+호점)$", "", r["name"]) or r["name"])
chain_count = Counter(base(r) for r in food)
CAFE = ("카페", "빵/도넛", "떡/한과")
skipped = Counter()
for r in food:
    if r["category_group"].strip() in ("주점", "구내식당·뷔페"):
        skipped["주점·구내식당"] += 1; continue
    if chain_count[base(r)] >= 3:
        skipped["체인"] += 1; continue
    name = (r["name"] + r["branch"]).split(";")[0].strip()
    if re.search(r"호텔|모텔|구내|급식|웨딩|뷔페", name):
        skipped["호텔 등"] += 1; continue
    lat, lng = float(r["latitude"]), float(r["longitude"])
    # TourAPI 음식점과 같은 가게(이름이 겹치고 50m 안)는 TourAPI 쪽만 남긴다
    q = squash(name)
    if any((t in q or q in t) and float(meters(lat, lng, la, ln)) < 50 for t, la, ln in tour_food):
        skipped["TourAPI와 중복"] += 1; continue
    bn = q in bn_names or squash(r["name"]) in bn_names
    add("소상공인", r["business_id"], name, "카페·디저트" if r["category"] in CAFE else "식사",
        "숨은 검증" if bn else "숨은 일반", r["category"], bn, r["address"], lat, lng)

with open(out_csv, "w", encoding="utf-8-sig", newline="") as f:
    w = csv.DictWriter(f, fieldnames=cols); w.writeheader(); w.writerows(out)
print("3km 후보", len(c3), "→ 전체", len(out), "| 규칙으로 뺀 것(대전 전체 기준)", dict(skipped))
print(Counter((r["slot"], r["tier"]) for r in out[len(c3):]))
