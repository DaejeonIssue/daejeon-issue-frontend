import type { Course, Place, Prefs, Station, Stop } from "./types";

/** 코스 규칙 v1 */
export const RULES = {
  maxTotalM: 10000,
  minTotalM: 2000,
  maxLegM: 4000,
  road: 1.3, // 직선거리 → 도로 거리 보정
  bikeKmh: 12,
  maxAnchor: 1,
  tierScore: { 앵커: 0, "숨은 검증": 3, "숨은 일반": 3, 볼거리: 0 } as Record<string, number>,
  points: { 출발: 10, 앵커: 30, "숨은 검증": 80, "숨은 일반": 120, 볼거리: 50, 도착: 200 } as Record<string, number>,
};

export function haversine(a: [number, number], b: [number, number]) {
  const r = 6371000, t = Math.PI / 180;
  const x = (b[0] - a[0]) * t, y = (b[1] - a[1]) * t;
  const h = Math.sin(x / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(y / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

const hit = (keys: string[], p: Place) => keys.some((k) => p.sub.includes(k) || p.name.includes(k));

function toStop(p: Place, stations: Record<string, Station>): Stop {
  return {
    kind: p.slot, name: p.name, sub: p.sub, tier: p.tier, note: p.note, desc: p.desc, address: p.address, lat: p.lat, lng: p.lng,
    tashuName: stations[p.tashu_id]?.name, tashuM: p.tashu_m,
    points: p.slot === "볼거리" ? RULES.points["볼거리"] : RULES.points[p.tier],
  };
}

/**
 * 출발 대여소 → 식사 → 카페·디저트 → 볼거리 → 볼거리 옆 대여소(반납) 코스를 점수순으로 돌려준다.
 * 총 이동은 목표 거리의 50~100% (최대 10km, 최소 2km), 구간 하나는 4km 이하.
 */
export function planCourses(
  places: Place[], stations: Record<string, Station>, startId: string, prefs: Prefs,
  opts: { seed?: number; exclude?: string[] } = {},
): Course[] {
  const start = stations[startId];
  if (!start) return [];
  const ex = new Set(opts.exclude ?? []);
  const by = (s: string) => places.filter((p) => p.slot === s && !ex.has(p.id));
  const meals = by("식사"), cafes = by("카페·디저트"), sights = by("볼거리");
  const T = Math.min(RULES.maxTotalM, (prefs.targetKm || 5) * 1000);
  const min = Math.max(RULES.minTotalM, T * 0.5);
  let rnd = opts.seed || 1;
  const noise = () => ((rnd = (rnd * 16807) % 2147483647), rnd / 2147483647);
  const out: Course[] = [];

  for (const m of meals) for (const c of cafes) for (const s of sights) {
    if (prefs.mustVisit && ![m.id, c.id, s.id].includes(prefs.mustVisit)) continue;
    // 꼭 가고 싶다고 한 곳은 앵커 수에서 뺀다
    const anchors = [m, c].filter((p) => p.tier === "앵커" && p.id !== prefs.mustVisit).length;
    if (anchors > (prefs.avoidAnchor ? 0 : RULES.maxAnchor)) continue;
    const end = stations[s.tashu_id];
    if (!end) continue;
    const pts: [number, number][] = [[start.lat, start.lng], [m.lat, m.lng], [c.lat, c.lng], [s.lat, s.lng], [end.lat, end.lng]];
    const legs = pts.slice(1).map((p, i) => haversine(pts[i], p) * RULES.road);
    const d = legs.reduce((a, b) => a + b, 0);
    if (d > T || d < min || legs.some((l) => l > RULES.maxLegM)) continue;

    let score = RULES.tierScore[m.tier] + RULES.tierScore[c.tier] - (0.4 * d) / 1000;
    if (prefs.food.length) score += hit(prefs.food, m) ? 5 : -3;
    if (prefs.cafe.length && hit(prefs.cafe, c)) score += 4;
    if (prefs.sight.length && hit(prefs.sight, s)) score += 4;
    score += noise() * (opts.seed ? 3 : 0.01);

    const stops: Stop[] = [
      { kind: "출발", name: start.name, sub: "타슈 대여소", tier: "출발", lat: start.lat, lng: start.lng, points: RULES.points["출발"] },
      toStop(m, stations), toStop(c, stations), toStop(s, stations),
      { kind: "도착", name: end.name, sub: "타슈 반납 대여소", tier: "도착", lat: end.lat, lng: end.lng, points: RULES.points["도착"] },
    ];
    out.push({
      stops, legs: legs.map(Math.round), meters: Math.round(d),
      minutes: Math.round((d / 1000 / RULES.bikeKmh) * 60),
      points: stops.reduce((a, x) => a + x.points, 0),
      key: [m.id, c.id, s.id].join("-"), score,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}
