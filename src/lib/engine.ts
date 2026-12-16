import type { Course, Place, Prefs, Station, Stop } from "./types";

/** 코스 규칙 v1 */
export const RULES = {
  maxTotalM: 10000,
  minTotalM: 2000,
  maxLegM: 4000,
  road: 1.3, // 직선거리 → 도로 거리 보정
  bikeKmh: 12,
  maxAnchor: 1,
  // 정해진 순서(식사→카페→볼거리) 때문에 되돌아가는 거리. 세 곳을 가장 짧게 도는 순서보다 더 달린 1km마다 뺄 점수
  backtrackPerKm: 1.5,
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
    id: p.id, kind: p.slot, name: p.name, sub: p.sub, tier: p.tier, note: p.note, desc: p.desc, address: p.address, lat: p.lat, lng: p.lng,
    tashuName: stations[p.tashu_id]?.name, tashuM: p.tashu_m,
    points: p.slot === "볼거리" ? RULES.points["볼거리"] : RULES.points[p.tier],
  };
}

/** 점수순 코스 (위쪽 limit개만) + 조건을 만족한 전체 조합 수 */
export type CourseList = Course[] & { total: number };

/** 후보가 수천 곳이라 칸별로 미리 점수를 매겨 상위 몇 곳만 조합한다 (식사 × 카페 × 볼거리 전부 돌리면 1억 번이 넘는다) */
export const TOP_K = { meal: 90, cafe: 90, sight: 40 };

/**
 * 출발 대여소 → 식사 → 카페·디저트 → 볼거리 → 볼거리 옆 대여소(반납) 코스를 점수순으로 돌려준다.
 * 총 이동은 목표 거리의 50~100% (최대 10km, 최소 2km), 구간 하나는 4km 이하.
 */
export function planCourses(
  places: Place[], stations: Record<string, Station>, startId: string, prefs: Prefs,
  opts: { seed?: number; exclude?: string[]; limit?: number } = {},
): CourseList {
  const start = stations[startId];
  if (!start) return Object.assign([], { total: 0 });
  const ex = new Set(opts.exclude ?? []);
  const T = Math.min(RULES.maxTotalM, (prefs.targetKm || 5) * 1000);
  const min = Math.max(RULES.minTotalM, T * 0.5);
  let rnd = opts.seed || 1;
  const noise = () => ((rnd = (rnd * 16807) % 2147483647), rnd / 2147483647);
  const S: [number, number] = [start.lat, start.lng];
  const dist = (a: Place | Station, b: Place | Station) => haversine([a.lat, a.lng], [b.lat, b.lng]) * RULES.road;
  const fromStart = (p: Place) => haversine(S, [p.lat, p.lng]) * RULES.road;
  const must = (p: Place) => p.id === prefs.mustVisit;

  // 칸별 개별 점수: 등급 + 취향 + 출발지에서 가까움 + "다른 코스"용 흔들기
  const pick = (slot: string, keys: string[], hitBonus: number, missPenalty: number, k: number, maxFromStart: number) => {
    const xs = places
      .filter((p) => p.slot === slot && !ex.has(p.id))
      .map((p) => ({ p, d0: fromStart(p) }))
      .filter((x) => x.d0 <= maxFromStart || must(x.p))
      .map((x) => {
        let sc = (RULES.tierScore[x.p.tier] ?? 0) - (0.4 * x.d0) / 1000;
        if (keys.length) sc += hit(keys, x.p) ? hitBonus : missPenalty;
        if (must(x.p)) sc += 1000;
        sc += noise() * (opts.seed ? 3 : 0.01);
        return { ...x, sc };
      })
      .sort((a, b) => b.sc - a.sc);
    // 꼭 갈 곳은 상위 k에 못 들어도 남긴다
    return k ? xs.slice(0, k).concat(xs.slice(k).filter((x) => must(x.p))) : xs;
  };
  // 식사는 첫 구간이라 4km 안, 카페·볼거리는 총거리 안
  const meals = pick("식사", prefs.food, 5, -3, TOP_K.meal, Math.min(RULES.maxLegM, T));
  const cafes = pick("카페·디저트", prefs.cafe, 4, 0, TOP_K.cafe, T);
  const sights = pick("볼거리", prefs.sight, 4, 0, TOP_K.sight, T);
  const mustSlot = prefs.mustVisit ? places.find(must)?.slot : undefined;

  // 볼거리 → 반납 대여소 거리는 볼거리마다 한 번만 계산
  const sightEnd = sights.map(({ p }) => { const end = stations[p.tashu_id]; return end ? { end, d: dist(p, end) } : null; });
  // 되돌아감 계산용 거리표: 식사 ↔ 볼거리, 식사·카페 → 반납 대여소 (카페 ↔ 볼거리는 l3)
  const toSight = (xs: { p: Place }[]) => xs.map(({ p }) => sights.map(({ p: q }) => dist(p, q)));
  const toEnd = (xs: { p: Place }[]) => xs.map(({ p }) => sightEnd.map((e) => (e ? dist(p, e.end) : 0)));
  const mX = toSight(meals), mE = toEnd(meals), cE = toEnd(cafes);
  // 조합은 수십만 개가 나오므로 숫자만 모아 정렬하고, 위쪽 limit개만 Course로 만든다
  const hits: { score: number; m: Place; c: Place; s: Place; end: Station; legs: number[]; d: number }[] = [];

  meals.forEach((M, mi) => {
    if (mustSlot === "식사" && !must(M.p)) return;
    cafes.forEach((C, ci) => {
      if (mustSlot === "카페·디저트" && !must(C.p)) return;
      // 꼭 가고 싶다고 한 곳은 앵커 수에서 뺀다
      const anchors = [M.p, C.p].filter((p) => p.tier === "앵커" && !must(p)).length;
      if (anchors > (prefs.avoidAnchor ? 0 : RULES.maxAnchor)) return;
      const l2 = dist(M.p, C.p);
      if (l2 > RULES.maxLegM || M.d0 + l2 > T) return;
      sights.forEach((X, si) => {
        if (mustSlot === "볼거리" && !must(X.p)) return;
        const e = sightEnd[si];
        if (!e) return;
        const l3 = dist(C.p, X.p);
        const legs = [M.d0, l2, l3, e.d];
        const d = M.d0 + l2 + l3 + e.d;
        if (d > T || d < min || l3 > RULES.maxLegM || e.d > RULES.maxLegM) return;
        // 식사 칸만 멀리 갔다가 돌아오는 지그재그를 줄인다: 세 곳을 가장 짧게 도는 순서와 비교한 낭비 거리
        const x0 = X.d0, mx = mX[mi][si], cx = l3, me = mE[mi][si], ce = cE[ci][si];
        const best = Math.min(d,
          M.d0 + mx + cx + ce, // 식사 → 볼거리 → 카페
          C.d0 + l2 + mx + e.d, // 카페 → 식사 → 볼거리
          C.d0 + cx + mx + me, // 카페 → 볼거리 → 식사
          x0 + mx + l2 + ce, // 볼거리 → 식사 → 카페
          x0 + cx + l2 + me); // 볼거리 → 카페 → 식사
        // 개별 점수에 이미 출발지 거리가 들어가 있으니 여기선 남은 구간만 뺀다
        const score = M.sc + C.sc + X.sc - (0.4 * (l2 + l3 + e.d)) / 1000 - (RULES.backtrackPerKm * (d - best)) / 1000;
        hits.push({ score, m: M.p, c: C.p, s: X.p, end: e.end, legs, d });
      });
    });
  });
  hits.sort((a, b) => b.score - a.score);
  const out = hits.slice(0, opts.limit ?? 200).map(({ score, m, c, s, end, legs, d }): Course => {
        const stops: Stop[] = [
          { kind: "출발", name: start.name, sub: "타슈 대여소", tier: "출발", lat: start.lat, lng: start.lng, points: RULES.points["출발"] },
          toStop(m, stations), toStop(c, stations), toStop(s, stations),
          { kind: "도착", name: end.name, sub: "타슈 반납 대여소", tier: "도착", lat: end.lat, lng: end.lng, points: RULES.points["도착"] },
        ];
        return {
          stops, legs: legs.map(Math.round), meters: Math.round(d),
          minutes: Math.round((d / 1000 / RULES.bikeKmh) * 60),
          points: stops.reduce((a, x) => a + x.points, 0),
          key: [m.id, c.id, s.id].join("-"), score,
        };
  });
  return Object.assign(out, { total: hits.length });
}

/**
 * 점수순 코스 목록에서 서로 겹치지 않는 코스 n개를 고른다 (추천 리스트 "1코스, 2코스, 3코스"용).
 * 식사·카페는 코스마다 다른 가게로, 볼거리도 되도록 다르게. 모자라면 볼거리만 겹쳐도 허용한다
 */
export function pickDistinct(list: Course[], n = 3): Course[] {
  const out: Course[] = [];
  const shops = new Set<string>(), sights = new Set<string>();
  const take = (strictSight: boolean) => {
    for (const c of list) {
      if (out.length >= n) return;
      if (out.includes(c)) continue;
      const [m, ca, x] = c.key.split("-");
      if (shops.has(m) || shops.has(ca) || (strictSight && sights.has(x))) continue;
      out.push(c); shops.add(m); shops.add(ca); sights.add(x);
    }
  };
  take(true);
  take(false);
  return out;
}
