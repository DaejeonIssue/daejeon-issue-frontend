"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { BikeRoute } from "./bikeRoute";

/**
 * 실제로 타고 가는 중(시연 모드가 아닐 때) 내 위치로 지금 구간을 따라간다.
 * - 경로 위(35m 안)에 있으면 자전거를 경로 위에 붙여 그리고, 지나온 부분은 초록, 남은 부분만 점선으로 남긴다
 * - 추천 경로를 벗어나 50m 넘게 떨어진 위치가 두 번 연속 오면, 지금 위치 → 다음 칸으로 경로를 다시 받는다
 *   (자전거 길 경로를 못 받으면 직선). 다시 받는 건 15초에 한 번까지
 * - 구간에서 2km 넘게 떨어져 있으면(집에서 화면만 보는 경우 등) 따라가지 않고 파란 점만 보여 준다
 */
export type LL = [number, number];
export interface Live {
  /** 자전거를 그릴 자리 (경로 위면 경로에 붙인 점) */
  at: LL;
  /** 이 구간에서 지나온 길 */
  trail: LL[];
  /** 자전거 → 다음 칸까지 남은 길 */
  rest: LL[];
  /** 남은 거리(m) */
  restM: number;
  /** 추천 경로를 벗어나 있는지 */
  off: boolean;
}

const ON_M = 35;
const OFF_M = 50;
const FAR_M = 2000;
const REROUTE_GAP_MS = 15000;
const TRAIL_STEP_M = 6;

export const meters = (a: LL, b: LL) => Math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 89000);
const lengthOf = (xs: LL[]) => xs.slice(1).reduce((s, p, i) => s + meters(xs[i], p), 0);

/** 경로에서 p와 가장 가까운 점: 구간 번호 i, 그 점 at, 거리 dist */
export function project(path: LL[], p: LL): { i: number; at: LL; dist: number } {
  if (path.length < 2) return { i: 0, at: path[0] ?? p, dist: path[0] ? meters(path[0], p) : Infinity };
  let best = { i: 0, at: path[0], dist: Infinity };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    // 짧은 거리라 위도·경도를 미터 평면으로 보고 계산한다
    const ax = (b[1] - a[1]) * 89000, ay = (b[0] - a[0]) * 111000;
    const px = (p[1] - a[1]) * 89000, py = (p[0] - a[0]) * 111000;
    const len2 = ax * ax + ay * ay;
    const k = len2 ? Math.max(0, Math.min(1, (px * ax + py * ay) / len2)) : 0;
    const at: LL = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    const dist = meters(at, p);
    if (dist < best.dist) best = { i, at, dist };
  }
  return best;
}

type RideState = { key: string; trail: LL[]; reroute: LL[] | null };

/**
 * legKey: 코스·칸이 바뀌면 달라지는 값. legPath: 지금 구간 추천 경로. me: 내 위치.
 * live가 null이면 따라가지 않는 상태(구간이 아님, 위치 없음, 너무 멂).
 * onFix는 새 위치를 받을 때마다 부른다(지나온 길 쌓기, 벗어나면 경로 다시 받기).
 */
export function useLiveRide(legKey: string | null, legPath: LL[] | null, me: LL | null): { live: Live | null; onFix: (p: LL) => void } {
  const [st, setSt] = useState<RideState>({ key: "", trail: [], reroute: null });
  const mine = legKey && st.key === legKey ? st : null;
  const path = mine?.reroute ?? legPath;

  // 콜백에서 최신 값을 읽으려고 둔다
  const cur = useRef({ legKey, path, mine });
  useEffect(() => { cur.current = { legKey, path, mine }; });
  const offHits = useRef(0);
  const lastReroute = useRef(0);
  const inflight = useRef<AbortController | null>(null);
  // 구간이 바뀌면 받던 경로 요청은 버린다
  useEffect(() => () => { inflight.current?.abort(); inflight.current = null; offHits.current = 0; }, [legKey]);

  const onFix = useCallback((p: LL) => {
    const { legKey: key, path: pth, mine: m } = cur.current;
    if (!key || !pth || pth.length < 2) return;
    const pr = project(pth, p);
    if (pr.dist > FAR_M && !m?.trail.length) return;
    const at = pr.dist <= ON_M ? pr.at : p;
    const trail = m?.trail ?? [];
    const lastT = trail[trail.length - 1];
    if (!lastT || meters(lastT, at) >= TRAIL_STEP_M) {
      // 첫 점은 구간 시작에서 이어 그린다(경로 위에서 출발했을 때)
      const head = !lastT && pr.dist <= ON_M ? [...pth.slice(0, pr.i + 1), at] : [at];
      setSt({ key, trail: [...trail, ...head], reroute: m?.reroute ?? null });
    }
    offHits.current = pr.dist > OFF_M ? offHits.current + 1 : 0;
    const now = Date.now();
    if (offHits.current < 2 || inflight.current || now - lastReroute.current < REROUTE_GAP_MS) return;
    lastReroute.current = now;
    const to = pth[pth.length - 1];
    const ac = new AbortController();
    inflight.current = ac;
    const use = (np: LL[]) => {
      if (ac.signal.aborted || cur.current.legKey !== key) return;
      offHits.current = 0;
      setSt((s) => ({ key, trail: s.key === key ? s.trail : [], reroute: np }));
    };
    fetch("/api/route", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ points: [p, to] }), signal: ac.signal })
      .then((r) => r.json() as Promise<{ route: BikeRoute | null }>)
      .then((j) => use(j.route?.paths[0]?.length ? j.route.paths[0] : [p, to]))
      .catch(() => use([p, to]))
      .finally(() => { if (inflight.current === ac) inflight.current = null; });
  }, []);

  if (!legKey || !path || path.length < 2 || !me) return { live: null, onFix };
  const pr = project(path, me);
  if (pr.dist > FAR_M && !mine?.trail.length) return { live: null, onFix };
  const on = pr.dist <= ON_M;
  const at = on ? pr.at : me;
  const rest: LL[] = [pr.at, ...path.slice(pr.i + 1)];
  const trail = mine?.trail.length ? [...mine.trail, at] : [];
  return { live: { at, trail, rest: on ? rest : [me, ...rest], restM: lengthOf(rest) + (on ? 0 : pr.dist), off: !on }, onFix };
}
