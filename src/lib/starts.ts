import raw from "@/data/starts.json";

// 출발지로 고를 수 있는 타슈 대여소 (4km 안에 식사 장소가 있는 곳, scripts/build-data.py가 만든다. 지금은 대전 전체).
// 작게 만들어 두어서 클라이언트에서 검색·가까운 곳 찾기에 쓴다

export interface StartStation { id: string; name: string; lat: number; lng: number; rentals: number }

export const STARTS: StartStation[] = (raw as [string, string, number, number, number][])
  .map(([id, name, lat, lng, rentals]) => ({ id, name, lat, lng, rentals }));

const BY_ID = new Map(STARTS.map((x) => [x.id, x]));

/** 자주 쓰는 출발지 (검색어가 없을 때 맨 위에 보인다) */
export const QUICK: [string, string][] = [
  ["ST0065", "대전역"],
  ["ST1067", "중앙로역 (성심당 앞)"],
  ["ST0043", "중구청역"],
  ["ST0408", "서대전역"],
  ["ST0012", "시청역 (둔산동)"],
  ["ST0770", "유성온천역"],
  ["ST1016", "충남대학교"],
  ["ST0398", "엑스포과학공원"],
];

export const startName = (id: string) => QUICK.find(([q]) => q === id)?.[1] ?? BY_ID.get(id)?.name ?? "대여소";

function meters(a: [number, number], b: [number, number]) {
  const t = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * t) / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(((b[1] - a[1]) * t) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

const squash = (t: string) => t.replace(/[\s()·,.-]/g, "").toLowerCase();

/** 이름 검색: 공백·괄호 무시, 앞에서 맞는 곳 → 대여가 많은 곳 순 */
export function searchStarts(q: string, limit = 30): StartStation[] {
  const k = squash(q);
  if (!k) return [];
  return STARTS
    .map((x) => ({ x, i: squash(x.name).indexOf(k) }))
    .filter((r) => r.i >= 0)
    .sort((a, b) => a.i - b.i || b.x.rentals - a.x.rentals)
    .slice(0, limit)
    .map((r) => r.x);
}

/** 좌표에서 가까운 출발 대여소 (거리 m 포함) */
export function nearestStarts(lat: number, lng: number, limit = 5): (StartStation & { m: number })[] {
  return STARTS
    .map((x) => ({ ...x, m: Math.round(meters([lat, lng], [x.lat, x.lng])) }))
    .sort((a, b) => a.m - b.m)
    .slice(0, limit);
}
