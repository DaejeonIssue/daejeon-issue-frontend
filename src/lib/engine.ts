import { isTaste, TASTE_PENALTY } from "./taste";
import type { Course, Place, Prefs, Slot, Station, Stop } from "./types";

/** 코스 규칙 v1 */
export const RULES = {
  maxTotalM: 10000,
  minTotalM: 2000,
  maxLegM: 4000,
  // 꼭 가겠다고 한 가게(또는 목적지로 말한 가게)로 가고 오는 구간은 여기까지 허용한다 (멀리 있는 가게도 코스가 나오게)
  maxMustLegM: 7000,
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

// 업종·이름에 더해 취향 태그(note, 예: "피규어, 가챠, 제일복권")에 들어 있어도 일치로 본다
const hit = (keys: string[], p: Place) => keys.some((k) => p.sub.includes(k) || p.name.includes(k) || (!!p.note && p.note.includes(k)));

/** 기본 점수: 등급 점수, 취향 장소(피규어샵·공방 등)는 원한 게 아니면 깎는다 */
const baseScore = (p: Place, keys: string[]) => (RULES.tierScore[p.tier] ?? 0) - (isTaste(p) && !(keys.length && hit(keys, p)) ? TASTE_PENALTY : 0);

/**
 * 들를 곳 포인트 배율: 장소 수가 늘거나 줄어도 코스 전체 보상이 비슷하게 3곳 기준으로 나눈다.
 * (5곳이면 칸마다 3/5, 7곳이면 3/7. 출발·완주 포인트는 그대로)
 */
export const spotScale = (spots: number) => 3 / spots;

export function toStop(p: Place, stations: Record<string, Station>, scale = 1): Stop {
  return {
    id: p.id, kind: p.slot, name: p.name, sub: p.sub, tier: p.tier, note: p.note, desc: p.desc, address: p.address, lat: p.lat, lng: p.lng,
    tashuName: stations[p.tashu_id]?.name, tashuM: p.tashu_m,
    points: Math.round((p.slot === "볼거리" ? RULES.points["볼거리"] : RULES.points[p.tier]) * scale),
  };
}

/** 점수순 코스 (위쪽 limit개만) + 조건을 만족한 전체 조합 수 */
export type CourseList = Course[] & { total: number };

/**
 * 들를 곳 수(3·5·7)별 칸 순서. 출발 대여소와 반납 대여소는 따로 붙는다.
 * 음식점만 몰리지 않게: 3곳 = 식사1·카페1·볼거리1, 5곳 = 식사1·카페2·볼거리2, 7곳 = 식사2(점심·저녁)·카페2·볼거리3
 */
export const SPOT_PLANS: Record<number, Slot[]> = {
  3: ["식사", "카페·디저트", "볼거리"],
  5: ["식사", "카페·디저트", "볼거리", "카페·디저트", "볼거리"],
  7: ["식사", "카페·디저트", "볼거리", "볼거리", "식사", "카페·디저트", "볼거리"],
};
export const SPOT_CHOICES = [3, 5, 7] as const;

/**
 * 빼 달라고 한 종류(prefs.exclude)를 반영한 칸 순서. 뺀 칸은 남은 종류로 돌아가며 채워 곳 수를 유지한다
 * (예: "맛집만" 3곳 → 식사·식사·식사, "카페 빼고" 3곳 → 식사·식사·볼거리)
 */
export function planFor(spots: number, exclude: Slot[] = []): Slot[] {
  const base = SPOT_PLANS[snapSpots(spots)];
  const ex = new Set(exclude);
  const keep = (["식사", "카페·디저트", "볼거리"] as Slot[]).filter((sl) => !ex.has(sl));
  if (!ex.size || !keep.length) return base;
  let k = 0;
  return base.map((sl) => (ex.has(sl) ? keep[k++ % keep.length] : sl));
}
/** 3·5·7 중 가장 가까운 값 (최대 7곳) */
export const snapSpots = (n?: number) => SPOT_CHOICES.reduce((a, b) => (Math.abs(b - (n ?? 3)) < Math.abs(a - (n ?? 3)) ? b : a), 3 as number);

/** 5·7곳 코스는 조합이 너무 많아(식사×카페×볼거리를 5~7번) 칸마다 위쪽 BEAM개만 남기며 이어 붙인다 */
const BEAM = 400;

/** 후보가 수천 곳이라 칸별로 미리 점수를 매겨 상위 몇 곳만 조합한다 (식사 × 카페 × 볼거리 전부 돌리면 1억 번이 넘는다) */
export const TOP_K = { meal: 90, cafe: 90, sight: 40 };

/**
 * 출발 대여소 → 들를 곳(SPOT_PLANS 순서) → 반납 대여소 코스를 점수순으로 돌려준다.
 * 반납 대여소는 prefs.endId가 있으면 그곳, 없으면 마지막 곳 옆 대여소다.
 * prefs.endPlace(반납지로 말한 볼거리)가 있으면 그곳을 마지막 들를 곳으로 고정한다.
 * 3곳이면 식사 → 카페·디저트 → 볼거리를 모든 조합으로, 5·7곳이거나 반납지가 정해졌으면 빔 탐색으로 찾는다.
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
  const mustPlace = prefs.mustVisit ? places.find(must) : undefined;
  // 사용자가 정한 반납 대여소. 있으면 들를 곳을 출발지와 반납지 사이 동선에서 고른다
  const endSt = prefs.endId ? stations[prefs.endId] : undefined;
  const exclude = new Set(prefs.exclude ?? []);
  // 볼거리를 빼 달라고 했으면 반납지로 말한 볼거리도 들르지 않고 옆 대여소에만 반납한다
  // 목적지로 말한 가게(식사·카페)도 같은 방식: 그 칸을 마지막으로 옮겨 들르고 옆 대여소에 반납한다
  const endFound = endSt && prefs.endPlace ? places.find((p) => p.id === prefs.endPlace) : undefined;
  const endPlace = endFound && !exclude.has(endFound.slot) ? endFound : undefined;
  // 꼭 갈 곳·목적지 가게를 오가는 구간은 4km보다 길어도 된다
  const special = (p: Place | Station) => (mustPlace && p === mustPlace) || (endPlace && p === endPlace);
  const legCap = (a: Place | Station, b: Place | Station) => (special(a) || special(b) ? Math.max(RULES.maxLegM, RULES.maxMustLegM) : RULES.maxLegM);
  const toEndSt = (p: Place) => (endSt ? dist(p, endSt) : 0);
  // 갈 수 있는 곳: 반납지가 있으면 출발 → 그곳 → 반납지가 목표 거리 안, 없으면 출발지에서 maxFromStart 안
  const reachable = (p: Place, d0: number, maxFromStart: number) => (endSt ? d0 + toEndSt(p) <= T : d0 <= maxFromStart);
  // 칸별 후보를 고를 때 쓰는 "먼 정도": 반납지가 있으면 출발→반납 직선 동선에서 벗어나는 거리, 없으면 출발지에서의 거리.
  // (반납지가 멀 때 출발지 근처 가게만 후보에 남으면 반납지까지 4km 구간을 못 잇는다)
  const directSE = endSt ? dist(start, endSt) : 0;
  // 꼭 갈 곳이 멀면 그 근처 가게도 후보에 남겨야 코스를 이을 수 있다: 출발지와 꼭 갈 곳 중 가까운 쪽 기준
  const farOf = (p: Place, d0: number) => (endSt ? d0 + toEndSt(p) - directSE : mustPlace ? Math.min(d0, dist(p, mustPlace)) : d0);

  // 칸별 개별 점수: 등급 + 취향 + 출발지에서 가까움 + "다른 코스"용 흔들기
  const pick = (slot: string, keys: string[], hitBonus: number, missPenalty: number, k: number, maxFromStart: number) => {
    const xs = places
      .filter((p) => p.slot === slot && !ex.has(p.id))
      .map((p) => ({ p, d0: fromStart(p) }))
      .filter((x) => x.p.id !== endPlace?.id && (reachable(x.p, x.d0, maxFromStart) || must(x.p)))
      .map((x) => {
        const far = farOf(x.p, x.d0);
        let sc = baseScore(x.p, keys) - (0.4 * far) / 1000;
        if (keys.length) sc += hit(keys, x.p) ? hitBonus : missPenalty;
        if (must(x.p)) sc += 1000;
        sc += noise() * (opts.seed ? 3 : 0.01);
        return { ...x, far, sc };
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

  const spots = snapSpots(prefs.spots);
  const toCourse = (seq: Place[], end: Station, legs: number[], d: number, score: number): Course => {
    const stops: Stop[] = [
      { kind: "출발", name: start.name, sub: "타슈 대여소", tier: "출발", lat: start.lat, lng: start.lng, points: RULES.points["출발"] },
      ...seq.map((p) => toStop(p, stations, spotScale(seq.length))),
      { kind: "도착", name: end.name, sub: "타슈 반납 대여소", tier: "도착", lat: end.lat, lng: end.lng, points: RULES.points["도착"] },
    ];
    return {
      stops, legs: legs.map(Math.round), meters: Math.round(d),
      minutes: Math.round((d / 1000 / RULES.bikeKmh) * 60),
      points: stops.reduce((a, x) => a + x.points, 0),
      key: seq.map((p) => p.id).join("-"), score,
    };
  };

  // ── 5·7곳 또는 반납지가 정해진 코스: 칸 순서대로 이어 붙이는 빔 탐색 ──
  const plan = [...planFor(spots, prefs.exclude)];
  // 목적지 가게의 칸(예: 식사)을 마지막으로 옮긴다: 3곳이면 카페 → 볼거리 → 그 가게
  if (endPlace && plan[plan.length - 1] !== endPlace.slot) {
    const i = plan.lastIndexOf(endPlace.slot);
    if (i >= 0) { plan.splice(i, 1); plan.push(endPlace.slot); }
  }
  if (spots > 3 || endSt || exclude.size) {
    const K = { 식사: 150, "카페·디저트": 150, 볼거리: 60 };
    const keysOf = { 식사: prefs.food, "카페·디저트": prefs.cafe, 볼거리: prefs.sight };
    const bonus = { 식사: [5, -3], "카페·디저트": [4, 0], 볼거리: [4, 0] } as Record<Slot, [number, number]>;
    const pools = Object.fromEntries((["식사", "카페·디저트", "볼거리"] as Slot[]).map((sl) =>
      [sl, plan.includes(sl) ? pick(sl, keysOf[sl], bonus[sl][0], bonus[sl][1], K[sl], T) : []])) as Record<Slot, ReturnType<typeof pick>>;
    // 구간마다 알맞은 길이: 목표 거리의 70%(반납지가 멀면 출발→반납 거리)를 구간 수로 나눈 값. 너무 짧거나 길면 점수를 뺀다
    const ideal = Math.max(T * 0.7, directSE) / (plan.length + 1);
    // 반납지로 말한 볼거리는 마지막 칸에 고정 (볼거리를 빼지 않았으면 마지막 칸은 항상 볼거리)
    const endPick = endPlace && { p: endPlace, d0: fromStart(endPlace), far: 0, sc: 0 };
    const maxAnchor = prefs.avoidAnchor ? 0 : RULES.maxAnchor;
    type St = { seq: Place[]; legs: number[]; d: number; score: number; anchors: number; at: Place | Station; mustIn: boolean };
    let beam: St[] = [{ seq: [], legs: [], d: 0, score: 0, anchors: 0, at: start, mustIn: false }];
    plan.forEach((sl, i) => {
      const pool = endPick && i === plan.length - 1 ? [endPick] : pools[sl];
      const next: St[] = [];
      for (const b of beam) {
        const used = new Set(b.seq.map((p) => p.id));
        for (const x of pool) {
          if (used.has(x.p.id)) continue;
          const leg = dist(b.at, x.p);
          // 반납지가 있으면 여기서 반납지까지 남은 거리도 목표 안에 들어와야 한다
          if (leg > legCap(b.at, x.p) || b.d + leg + toEndSt(x.p) > T) continue;
          const anchors = b.anchors + (x.p.tier === "앵커" && !must(x.p) ? 1 : 0);
          if (anchors > maxAnchor) continue;
          // 출발지 거리 점수(x.sc 안)는 빼고 구간 길이로 다시 매긴다
          const sc = x.sc + (0.4 * x.far) / 1000 - (0.6 * Math.abs(leg - ideal)) / 1000;
          next.push({ seq: [...b.seq, x.p], legs: [...b.legs, leg], d: b.d + leg, score: b.score + sc, anchors, at: x.p, mustIn: b.mustIn || must(x.p) });
        }
      }
      next.sort((a, b) => b.score - a.score);
      beam = next.slice(0, BEAM);
    });
    const finals: Course[] = [];
    for (const b of beam) {
      if (prefs.mustVisit && mustSlot && !b.mustIn) continue;
      const last = b.seq[b.seq.length - 1];
      const end = endSt ?? (last && stations[last.tashu_id]);
      if (!end) continue;
      const e = dist(last, end);
      const d = b.d + e;
      if (e > legCap(last, end) || d > T || d < min) continue;
      finals.push(toCourse(b.seq, end, [...b.legs, e], d, b.score - (0.4 * e) / 1000));
    }
    finals.sort((a, b) => b.score - a.score);
    return Object.assign(finals.slice(0, opts.limit ?? 200), { total: finals.length });
  }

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
      if (l2 > legCap(M.p, C.p) || M.d0 + l2 > T) return;
      sights.forEach((X, si) => {
        if (mustSlot === "볼거리" && !must(X.p)) return;
        const e = sightEnd[si];
        if (!e) return;
        const l3 = dist(C.p, X.p);
        const legs = [M.d0, l2, l3, e.d];
        const d = M.d0 + l2 + l3 + e.d;
        if (d > T || d < min || l3 > legCap(C.p, X.p) || e.d > legCap(X.p, e.end)) return;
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
  const out = hits.slice(0, opts.limit ?? 200).map(({ score, m, c, s: x, end, legs, d }) => toCourse([m, c, x], end, legs, d, score));
  return Object.assign(out, { total: hits.length });
}

/**
 * 점수순 코스 목록에서 서로 겹치지 않는 코스 n개를 고른다 (추천 리스트 "1코스, 2코스, 3코스"용).
 * 식사·카페는 코스마다 다른 가게로, 볼거리도 되도록 다르게. 모자라면 볼거리만 겹쳐도 허용한다
 */
export function pickDistinct(list: Course[], n = 3): Course[] {
  const out: Course[] = [];
  const shops = new Set<string>(), sights = new Set<string>();
  const ids = (c: Course, sight: boolean) => c.stops.filter((x) => x.id && (x.kind === "볼거리") === sight).map((x) => x.id!);
  const firsts = new Set<string>();
  // loose: 5·7곳 코스는 가게가 많아 모두 다르게 고르기 어렵다. 그땐 첫 식사만 다르면 허용한다
  const take = (strictSight: boolean, loose = false) => {
    for (const c of list) {
      if (out.length >= n) return;
      if (out.includes(c)) continue;
      const sh = ids(c, false), si = ids(c, true);
      if (loose ? firsts.has(sh[0]) : sh.some((id) => shops.has(id)) || (strictSight && si.some((id) => sights.has(id)))) continue;
      firsts.add(sh[0]);
      out.push(c); sh.forEach((id) => shops.add(id)); si.forEach((id) => sights.add(id));
    }
  };
  take(true);
  take(false);
  take(false, true);
  return out;
}

// ───────────────────────── 여행 중 남은 코스만 다시 짜기 (AI ②) ─────────────────────────

/** 비 올 때 갈 수 있는 실내 볼거리 업종 */
export const INDOOR_SIGHT = new Set(["문화시설", "백화점", "아울렛"]);

/** 남은 칸 하나: fixed가 있으면 그 장소를 그대로 지나가고(유지), 없으면 slot에서 새로 고른다 */
export interface ReplanSlot { slot: Slot; fixed?: Place }

export interface ReplanOpts {
  /** 마지막으로 인증한 칸의 좌표 (여기서 다시 출발) */
  from: { lat: number; lng: number };
  /** 남은 들를 곳 순서 (뺀 칸은 이미 빠져 있다) */
  order: ReplanSlot[];
  /** 사용자가 정한 반납 대여소. 없으면 마지막 곳 옆 대여소(남은 곳이 없으면 지금 위치에서 가장 가까운 대여소) */
  endId?: string;
  /** 지금 위치 → 반납까지 이동 거리 상한(m) */
  maxM: number;
  /** 볼거리를 실내(INDOOR_SIGHT)로만 */
  indoor: boolean;
  /** 새로 고를 때 빼는 장소 id (이미 다녀온 곳, 원래 코스에 있던 곳 등) */
  exclude: string[];
  /** 반납 대여소로 고르지 않을 대여소 id (길이 막힌 원래 반납지 등) */
  excludeEnd?: string[];
  /** 남은 칸에 더 넣어도 되는 유명 가게(앵커) 수 */
  anchors: number;
}

export interface ReplanPick { picks: Place[]; endId: string; end: Station; legs: number[]; meters: number }

/**
 * 남은 칸만 다시 고른다 (순수 함수). 지금 위치(from)에서 order 순서대로 들를 곳을 고르고 반납 대여소를 붙인다.
 * planCourses와 같은 점수(등급 + 취향 + 가까움)로 칸마다 후보를 추리고 빔 탐색으로 잇는다. 못 찾으면 null
 */
export function replanRest(places: Place[], stations: Record<string, Station>, prefs: Prefs, o: ReplanOpts): ReplanPick | null {
  const ex = new Set(o.exclude);
  const dist = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => haversine([a.lat, a.lng], [b.lat, b.lng]) * RULES.road;
  const endSt = o.endId ? stations[o.endId] : undefined;
  const toEnd = (p: Place) => (endSt ? dist(p, endSt) : 0);
  const keysOf: Record<Slot, string[]> = { 식사: prefs.food, "카페·디저트": prefs.cafe, 볼거리: prefs.sight };
  const bonus: Record<Slot, [number, number]> = { 식사: [5, -3], "카페·디저트": [4, 0], 볼거리: [4, 0] };
  const K = 60;
  type X = { p: Place; sc: number };
  const pools = new Map<Slot, X[]>();
  const poolOf = (sl: Slot): X[] => {
    if (pools.has(sl)) return pools.get(sl)!;
    const xs = places
      .filter((p) => p.slot === sl && !ex.has(p.id) && (sl !== "볼거리" || !o.indoor || INDOOR_SIGHT.has(p.sub)))
      .map((p) => ({ p, d: dist(o.from, p) }))
      .filter((x) => x.d + toEnd(x.p) <= o.maxM)
      .map(({ p, d }) => {
        const keys = keysOf[sl];
        let sc = baseScore(p, keys) - (0.4 * d) / 1000;
        if (keys.length) sc += hit(keys, p) ? bonus[sl][0] : bonus[sl][1];
        return { p, sc };
      })
      .sort((a, b) => b.sc - a.sc)
      .slice(0, K);
    pools.set(sl, xs);
    return xs;
  };
  const nearestEnd = (at: { lat: number; lng: number }) => {
    const bad = new Set(o.excludeEnd ?? []);
    let best: [string, number] | null = null;
    for (const [id, st] of Object.entries(stations)) {
      if (bad.has(id)) continue;
      const d = haversine([at.lat, at.lng], [st.lat, st.lng]);
      if (!best || d < best[1]) best = [id, d];
    }
    return best?.[0];
  };

  type St = { seq: Place[]; legs: number[]; d: number; score: number; anchors: number; at: { lat: number; lng: number } };
  let beam: St[] = [{ seq: [], legs: [], d: 0, score: 0, anchors: 0, at: o.from }];
  for (const r of o.order) {
    const pool: X[] = r.fixed ? [{ p: r.fixed, sc: 0 }] : poolOf(r.slot);
    const next: St[] = [];
    for (const b of beam) {
      const used = new Set(b.seq.map((p) => p.id));
      for (const x of pool) {
        if (used.has(x.p.id)) continue;
        const leg = dist(b.at, x.p);
        // 유지하는 칸은 원래 가던 곳이라 구간 길이 제한을 두지 않는다
        if (!r.fixed && (leg > RULES.maxLegM || b.d + leg + toEnd(x.p) > o.maxM)) continue;
        const anchors = b.anchors + (!r.fixed && x.p.tier === "앵커" ? 1 : 0);
        if (anchors > o.anchors) continue;
        next.push({ seq: [...b.seq, x.p], legs: [...b.legs, leg], d: b.d + leg, score: b.score + x.sc - (0.5 * leg) / 1000, anchors, at: x.p });
      }
    }
    next.sort((a, b) => b.score - a.score);
    beam = next.slice(0, BEAM);
    if (!beam.length) return null;
  }
  let best: ReplanPick & { score: number } | null = null;
  for (const b of beam) {
    const last = b.seq[b.seq.length - 1];
    let endId = o.endId;
    if (!endId) endId = last && !(o.excludeEnd ?? []).includes(last.tashu_id) && stations[last.tashu_id] ? last.tashu_id : nearestEnd(b.at);
    const end = endId ? stations[endId] : undefined;
    if (!endId || !end) continue;
    const e = dist(b.at, end);
    // 남은 곳이 없으면(바로 반납) 거리 제한 없이 가장 가까운 대여소로 간다
    if (b.seq.length && b.d + e > o.maxM) continue;
    const score = b.score - (0.4 * e) / 1000;
    if (!best || score > best.score) best = { picks: b.seq, endId, end, legs: [...b.legs, e], meters: b.d + e, score };
  }
  if (!best) return null;
  const { score: _s, ...out } = best;
  void _s;
  return out;
}
