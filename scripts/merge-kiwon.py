"""팀원 기원이 모은 장소(src/data/places.kiwon.json)를 src/data/places.json에 합친다.

- 피규어·굿즈샵, 독립서점, 방탈출, 공방 같은 취향 장소와 공원·시장 등 새 장소가 들어온다.
- 이미 있는 곳(같은 id 또는 같은 이름)은 건너뛴다. 좌표나 가까운 타슈 대여소가 없는 곳도 뺀다.
- 합친 장소에는 "from": "kiwon"을 붙여 두고, 다시 돌리면 그 장소들을 지우고 새로 합친다 (여러 번 돌려도 같다).
- build-data.py가 places.json을 다시 만든 뒤 이 스크립트를 이어서 돌린다.
"""
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
places_path = ROOT / "src/data/places.json"
places = [p for p in json.loads(places_path.read_text(encoding="utf-8")) if p.get("from") != "kiwon"]
stations = json.loads((ROOT / "src/data/stations.json").read_text(encoding="utf-8"))
kiwon = json.loads((ROOT / "src/data/places.kiwon.json").read_text(encoding="utf-8"))

ids = {p["id"] for p in places}
names = {p["name"].replace(" ", "") for p in places}
added, skipped = [], Counter()
for k in kiwon:
    if k["id"] in ids or k["name"].replace(" ", "") in names:
        skipped["이미 있음"] += 1
        continue
    if k.get("lat") is None or k.get("lng") is None or not k.get("tashu_id") or k["tashu_id"] not in stations or k.get("tashu_m") is None:
        skipped["좌표·대여소 없음"] += 1
        continue
    row = {f: k[f] for f in ("id", "name", "slot", "tier", "sub", "note", "address", "lat", "lng", "tashu_id", "tashu_m", "desc", "desc_src")}
    row["from"] = "kiwon"
    added.append(row)
    ids.add(k["id"])
    names.add(k["name"].replace(" ", ""))

places += added
places_path.write_text("[\n" + ",\n".join(json.dumps(p, ensure_ascii=False) for p in places) + "\n]\n", encoding="utf-8")
print("기원 장소 합침", len(added), dict(Counter(p["slot"] for p in added)), "건너뜀", dict(skipped))
print("피규어·굿즈샵", sum(1 for p in added if p["sub"] == "피규어·굿즈샵"))
