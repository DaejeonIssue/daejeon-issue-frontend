"use client";
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { BikeRoute } from "@/lib/bikeRoute";
import type { Course, StopKind } from "@/lib/types";
import type { Live } from "@/lib/liveRide";
import type { RouteState } from "@/lib/useBikeRoute";

/**
 * 코스 5·7·9칸을 실제 지도 위에 "코스 길" 모양으로 그린다.
 * - 경로: 회색 도로 + 가운데 흰 점선, 인증한 칸까지 지나온 길은 초록
 * - 핀: 칸 종류 아이콘(아직 안 연 칸은 자물쇠), 지금 칸은 연두색으로 깜빡이고 이름이 붙는다
 * - 보기: 전체 코스 / 지금 구간(방금 인증한 칸 → 다음 칸) 확대, 내 위치(파란 점)
 * NEXT_PUBLIC_KAKAO_MAP_KEY 가 있으면 카카오맵, 없으면 Leaflet + OpenStreetMap.
 * 경로선은 서버(/api/route)가 준 자전거 길을 따르고, 못 받으면 칸 사이 직선으로 그린다.
 * 실제로 타고 가는 중(live)에는 지금 구간을 자전거 아이콘·지나온 초록 길·남은 점선으로 다시 그리고, 지금 구간 보기면 자전거를 따라간다.
 */
const KAKAO_KEY = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY;

type LL = [number, number];
export type Focus = "all" | "leg";

const LABEL: Record<StopKind, string> = { 출발: "출발", 식사: "식사", "카페·디저트": "카페", 볼거리: "볼거리", 도착: "반납" };
// 아이콘은 가운데가 (0,0)인 30×30 좌표계
const ICON: Record<StopKind, string> = {
  출발: "M-9 4a5 5 0 1 0 0.1 0M9 4a5 5 0 1 0 0.1 0M-9 4l5-10h8l5 10M-4-6l-2-4h-3M4-6l2-3",
  식사: "M-6-10v8a3 3 0 0 0 6 0v-8M-3-10v20M5-10c-3 2-3 9 0 10v10",
  "카페·디저트": "M-9-4h14v6a7 7 0 0 1-14 0zM5-2h3a3 3 0 0 1 0 6h-4M-5-12c-1 2 1 3 0 5M0-12c-1 2 1 3 0 5",
  볼거리: "M-10 10h20M-8 10V-2M0 10V-2M8 10V-2M-11-2h22L0-10z",
  도착: "M-9-2h18v12h-18zM-11-7h22v5h-22zM0-7v17M0-7c-4-6-10-3-6 0M0-7c4-6 10-3 6 0",
};
const LOCK = "M-6-1h12v10h-12zM-4-1v-4a4 4 0 0 1 8 0v4";
const CHECK = "M-7 0l5 5 9-10";

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

// 핀 HTML. 동그라미 가운데가 좌표에 오도록 바깥 상자 높이 64, 동그라미 중심 y=22
const PIN_W = 150, PIN_H = 64, PIN_CY = 22;
function pinHtml(kind: StopKind, name: string, i: number, done: number, shift = 0) {
  const fin = i < done, cur = i === done, open = i <= done;
  const bg = fin ? "#0f9f4f" : cur ? "#b4de2c" : "#fff";
  const fg = fin ? "#fff" : cur ? "#213400" : "#5f8f74";
  const d = fin ? CHECK : open ? ICON[kind] : LOCK;
  const label = cur ? `${i + 1}. ${esc(name)}` : LABEL[kind];
  return `<div style="width:${PIN_W}px;height:${PIN_H}px;display:flex;flex-direction:column;align-items:center;transform:translateX(${shift}px);pointer-events:none">
    <div class="${cur ? "pin-cur" : ""}" style="pointer-events:auto;cursor:pointer;width:40px;height:40px;margin-top:${PIN_CY - 20}px;border-radius:50%;background:${bg};border:${open ? 4 : 3}px solid ${open ? "#fff" : "#b9d3bf"};box-sizing:border-box;display:grid;place-items:center;box-shadow:0 2px 6px #0005">
      <svg viewBox="-15 -15 30 30" width="22" height="22"><path d="${d}" fill="none" stroke="${fg}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </div>
    <div style="pointer-events:auto;cursor:pointer;margin-top:2px;max-width:${PIN_W}px;overflow:hidden;text-overflow:ellipsis;padding:1px 7px;border-radius:8px;background:${cur ? "#0a5a2c" : "#fffffff0"};color:${cur ? "#fff" : "#123"};font:700 ${cur ? 12 : 11}px/1.4 sans-serif;white-space:nowrap;box-shadow:0 1px 3px #0003">${label}</div>
  </div>`;
}

const ME_HTML = `<div style="width:18px;height:18px;border-radius:50%;background:#1a73e8;border:3px solid #fff;box-sizing:border-box;box-shadow:0 0 0 6px #1a73e833,0 1px 4px #0006"></div>`;

export default function CourseMap({ course, route, routeState, done, focus, me, live, ride, onRide, onNode }: {
  course: Course; route?: BikeRoute | null; routeState?: RouteState; done: number; focus: Focus; me?: LL | null;
  /** 실제로 타고 가는 중: 지금 구간(done-1 → done)을 내 위치 기준으로 다시 그린다 */
  live?: Live | null;
  /** 시연 모드 이동: 이 구간 번호(0~3)를 따라 자전거가 슬금슬금 움직인다 */
  ride?: number | null;
  /** 이동 중 남은 비율(1→0). 0이면 도착 */
  onRide?: (left: number) => void;
  onNode: (i: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState("");
  const pts = course.stops.map((s) => [s.lat, s.lng] as LL);
  // 같은 코스·같은 진행이면 다시 그리지 않는다
  const sig = `${course.key}|${done}|${route ? "bike" : "line"}`;
  // 구간별 경로: 자전거 길이 있으면 그 좌표, 없으면 두 칸을 잇는 직선
  const paths = route?.paths ?? pts.slice(1).map((p, i) => [pts[i], p]);
  // 지금 구간 = 방금 인증한 칸(done-1) → 다음 칸(done). 출발 전·완주 뒤에는 전체
  const leg = done >= 1 && done < pts.length;
  const view: LL[] = focus === "leg" && leg ? [pts[done - 1], pts[done], ...paths[done - 1]] : [...pts, ...paths.flat()];

  const onNodeRef = useRef(onNode);
  const viewRef = useRef(view);
  const meRef = useRef(me);
  const onRideRef = useRef(onRide);
  const ctl = useRef<Ctl | null>(null);
  const liveRef = useRef(live);
  const follow = focus === "leg" && !!live;
  const followRef = useRef(follow);
  useEffect(() => { onNodeRef.current = onNode; viewRef.current = view; meRef.current = me; onRideRef.current = onRide; liveRef.current = live; followRef.current = follow; });
  // 이동 애니메이션: 지도가 아직 안 그려졌으면 그려진 뒤 시작한다
  const rideRef = useRef<{ leg: number; path: LL[] } | null>(null);
  const startRide = () => {
    const r = rideRef.current, c = ctl.current;
    if (!r || !c) return;
    rideRef.current = null;
    c.ride(r.path, (left) => onRideRef.current?.(left));
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // 그릴 때마다 새 하위 요소를 쓴다. 개발 모드(StrictMode)는 effect를 두 번 실행하는데,
    // 같은 요소에 지도를 두 번 만들고 앞의 것을 치우면 뒤 지도의 DOM까지 지워져 회색 화면이 된다
    const inner = document.createElement("div");
    inner.style.cssText = "width:100%;height:100%";
    el.appendChild(inner);
    let cancelled = false;
    const kinds = course.stops.map((s) => [s.kind, s.name] as [StopKind, string]);
    (KAKAO_KEY ? drawKakao : drawLeaflet)({ el: inner, pts, paths, kinds, done, click: (i) => onNodeRef.current(i), view: () => viewRef.current, alive: () => !cancelled })
      .then((c) => {
        if (cancelled) { c.cleanup(); return; }
        ctl.current = c;
        c.setMe(meRef.current ?? null);
        c.setLive(liveRef.current ?? null, done - 1, followRef.current);
        startRide();
      })
      .catch((e: unknown) => { if (!cancelled) setErr(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; ctl.current?.cleanup(); ctl.current = null; inner.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  // 보기 전환(전체/지금 구간)은 지도를 다시 만들지 않고 화면만 옮긴다
  const viewSig = `${sig}|${focus}`;
  useEffect(() => { if (!followRef.current) ctl.current?.fit(true); }, [viewSig]);
  const pathsRef = useRef(paths);
  useEffect(() => { pathsRef.current = paths; });
  useEffect(() => {
    if (ride == null) return;
    rideRef.current = { leg: ride, path: pathsRef.current[ride] };
    startRide();
    return () => { rideRef.current = null; ctl.current?.stopRide(); };
  }, [ride]);
  const meSig = me ? `${me[0].toFixed(5)},${me[1].toFixed(5)}` : "";
  useEffect(() => { ctl.current?.setMe(meRef.current ?? null); }, [meSig]);
  // 실제 주행: 위치가 바뀔 때마다 지금 구간만 다시 그리고, 지금 구간 보기면 자전거를 따라간다
  const liveSig = live ? `${live.at[0].toFixed(5)},${live.at[1].toFixed(5)}|${live.trail.length}|${live.rest.length}|${live.rest[live.rest.length - 1]?.join()}` : "";
  useEffect(() => { ctl.current?.setLive(liveRef.current ?? null, done - 1, followRef.current); }, [liveSig, follow, done]);

  return (
    <div ref={box} style={{ position: "absolute", inset: 0 }} role="img" aria-label={`코스 지도: ${course.stops.map((x) => LABEL[x.kind]).join(", ")}`}>
      {routeState?.kind === "line" && (
        <p title={routeState.reason} style={{ position: "absolute", left: 10, top: 46, zIndex: 700, margin: 0, padding: "2px 8px", borderRadius: 8, background: "#fffffff0", fontSize: 11, fontWeight: 700, color: "#7a5a00" }}>직선 연결</p>
      )}
      {err && <p style={{ position: "absolute", inset: "auto 8px 8px", zIndex: 600, margin: 0, padding: 8, borderRadius: 8, background: "#fff", color: "#a00", fontSize: 13 }}>지도를 불러오지 못했어요: {err}</p>}
    </div>
  );
}

// 반납 대여소가 볼거리 바로 옆이면 핀이 겹친다. 앞 칸과 150m 안이면 오른쪽으로 비켜 그린다
function shifts(pts: LL[]) {
  const near = (a: LL, b: LL) => Math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 89000) < 150;
  return pts.map((p, i) => (pts.slice(0, i).some((q) => near(p, q)) ? 40 : 0));
}

type Ctl = {
  cleanup: () => void; fit: (animate?: boolean) => void; setMe: (p: LL | null) => void; ride: (path: LL[], tick: (left: number) => void) => void; stopRide: () => void;
  /** 실제 주행 표시. leg: 다시 그릴 구간 번호, follow: 자전거를 화면 가운데로 따라갈지 */
  setLive: (live: Live | null, leg: number, follow: boolean) => void;
};
const NOOP: Ctl = { cleanup: () => {}, fit: () => {}, setMe: () => {}, ride: () => {}, stopRide: () => {}, setLive: () => {} };
type DrawArgs = { el: HTMLDivElement; pts: LL[]; paths: LL[][]; kinds: [StopKind, string][]; done: number; click: (i: number) => void; view: () => LL[]; alive: () => boolean };

// 인증한 칸까지의 구간(지나온 길)과 남은 구간
function split(paths: LL[][], done: number): [LL[][], LL[][]] {
  const cut = Math.min(done, paths.length);
  return [paths.slice(0, cut), paths.slice(cut)];
}

// 컨테이너 크기가 바뀌면(화면 회전, 시트 펼침 등) 지도를 다시 맞춘다
function onResize(el: HTMLElement, fn: () => void) {
  let first = true;
  // 처음 관찰을 시작할 때 한 번 바로 불리는데, 그때는 이미 맞춰 두었으니 넘긴다
  const ro = new ResizeObserver(() => { if (first) { first = false; return; } fn(); });
  ro.observe(el);
  return () => ro.disconnect();
}

// 칸이 바뀌어 지도를 새로 그릴 때, 직전 화면에서 출발해 새 화면으로 부드럽게 옮겨 가려고 기억해 둔다
let lastView: LL[] | null = null;

const meters = (a: LL, b: LL) => Math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 89000);
/** 경로 위 비율 t(0~1) 지점과 그때까지 지나온 좌표 */
function along(path: LL[], t: number): { at: LL; passed: LL[] } {
  const seg = path.slice(1).map((p, i) => meters(path[i], p));
  const total = seg.reduce((a, b) => a + b, 0) || 1;
  let goal = total * t;
  for (let i = 0; i < seg.length; i++) {
    if (goal <= seg[i] || i === seg.length - 1) {
      const k = seg[i] ? Math.min(1, goal / seg[i]) : 1;
      const a = path[i], b = path[i + 1];
      const at: LL = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      return { at, passed: [...path.slice(0, i + 1), at] };
    }
    goal -= seg[i];
  }
  return { at: path[path.length - 1], passed: path };
}
/** 한 점 둘레 약 150m 상자: 이동이 끝난 뒤 새 지도가 자전거 자리에서 출발하도록 */
const around = ([a, b]: LL): LL[] => [[a - 0.0014, b - 0.0017], [a + 0.0014, b + 0.0017]];
/** 이동 시간: 1km에 약 3초, 3.5~7초 사이 */
const rideMs = (path: LL[]) => {
  const m = path.slice(1).reduce((a, p, i) => a + meters(path[i], p), 0);
  return Math.min(7000, Math.max(3500, m * 3));
};
/** requestAnimationFrame으로 0→1 진행. 멈추는 함수를 돌려준다 */
function animate(ms: number, step: (t: number) => void, end: () => void) {
  const t0 = performance.now();
  let id = 0;
  const f = (now: number) => {
    const t = Math.min(1, (now - t0) / ms);
    // 출발·도착 때 살짝 느리게
    step(t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
    if (t < 1) id = requestAnimationFrame(f); else end();
  };
  id = requestAnimationFrame(f);
  return () => cancelAnimationFrame(id);
}
const BIKE_HTML = `<div style="width:38px;height:38px;border-radius:50%;background:#0a5a2c;border:3px solid #fff;box-sizing:border-box;display:grid;place-items:center;box-shadow:0 3px 10px #0007"><svg viewBox="0 0 40 28" width="24" height="17"><g fill="none" stroke="#b4de2c" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="19" r="6.5"/><circle cx="32" cy="19" r="6.5"/><path d="M8 19 15 7h12l5 12M15 7l6 12h-13M24 3h5"/></g></svg></div>`;

// 위아래 여백: 위에 숫자 칩, 아래에 "다음 칸까지" 칩이 지도 위에 떠 있다
const PAD = { top: 64, right: 40, bottom: 72, left: 40 };

// ---------- Leaflet (키 없음) ----------
async function drawLeaflet({ el, pts, paths, kinds, done, click, view, alive }: DrawArgs): Promise<Ctl> {
  const L = (await import("leaflet")).default;
  if (!alive()) return NOOP;
  const map = L.map(el, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap" }).addTo(map);
  const [passed, left] = split(paths, done);
  const all = [...passed, ...left];
  // 구간별 선 묶음: 실제 주행 중엔 지금 구간 선을 숨기고 내 위치 기준으로 다시 그린다
  const legLines: ReturnType<typeof L.polyline>[][] = all.map(() => []);
  const pl = (xs: LL[], j: number, o: object) => legLines[j].push(L.polyline(xs, o).addTo(map));
  // 코스 길: 흰 테두리 → 회색 도로 → 지나온 길 초록 → 가운데 흰 점선
  all.forEach((xs, j) => pl(xs, j, { color: "#fff", weight: 16, opacity: 0.75 }));
  left.forEach((xs, j) => pl(xs, passed.length + j, { color: "#6f7f75", weight: 10, opacity: 1 }));
  passed.forEach((xs, j) => pl(xs, j, { color: "#0f9f4f", weight: 10, opacity: 1 }));
  all.forEach((xs, j) => pl(xs, j, { color: "#fff", weight: 2, opacity: 0.95, dashArray: "6 8" }));
  const sh = shifts(pts);
  // 뒤 칸부터 그려서 앞 칸이 위에 오게, 지금 칸은 맨 위
  [...pts.keys()].reverse().forEach((i) => {
    const icon = L.divIcon({ html: pinHtml(kinds[i][0], kinds[i][1], i, done, sh[i]), className: "course-pin", iconSize: [PIN_W, PIN_H], iconAnchor: [PIN_W / 2, PIN_CY] });
    L.marker(pts[i], { icon, zIndexOffset: i === done ? 1000 : 0 }).addTo(map).on("click", () => click(i));
  });
  let meMarker: ReturnType<typeof L.marker> | null = null;
  const opt = { paddingTopLeft: [PAD.left, PAD.top] as [number, number], paddingBottomRight: [PAD.right, PAD.bottom] as [number, number], maxZoom: 17 };
  const fit = (anim = false) => {
    map.invalidateSize();
    const b = L.latLngBounds(view());
    if (anim) map.flyToBounds(b, { ...opt, duration: 0.8 });
    else map.fitBounds(b, opt);
  };
  // 직전 화면에서 시작해 새 화면으로 날아간다
  if (lastView) { map.fitBounds(L.latLngBounds(lastView), opt); requestAnimationFrame(() => alive() && !followed && fit(true)); } else fit();
  lastView = view();
  const stop = onResize(el, () => { if (!followed) fit(); });
  let rideStop = () => {};
  const stopRide = () => { rideStop(); rideStop = () => {}; };
  // 실제 주행 표시: 남은 길(회색+점선), 지나온 길(초록), 자전거
  let liveLayers: { rest: ReturnType<typeof L.polyline>[]; trail: ReturnType<typeof L.polyline>[]; bike: ReturnType<typeof L.marker> } | null = null;
  let liveLeg = -1, followed = false;
  const clearLive = () => {
    if (liveLayers) { [...liveLayers.rest, ...liveLayers.trail, liveLayers.bike].forEach((x) => x.remove()); liveLayers = null; }
    if (liveLeg >= 0) legLines[liveLeg]?.forEach((x) => x.addTo(map));
    liveLeg = -1; followed = false;
    if (meMarker) meMarker.setOpacity(1);
  };
  const setLive: Ctl["setLive"] = (live, leg, follow) => {
    if (!live || !legLines[leg]) { clearLive(); return; }
    if (liveLeg !== leg) { clearLive(); legLines[leg].forEach((x) => x.remove()); liveLeg = leg; }
    if (!liveLayers) {
      const rest = [
        L.polyline(live.rest, { color: "#fff", weight: 16, opacity: 0.75 }),
        L.polyline(live.rest, { color: "#6f7f75", weight: 10, opacity: 1 }),
        L.polyline(live.rest, { color: "#fff", weight: 2, opacity: 0.95, dashArray: "6 8" }),
      ].map((x) => x.addTo(map));
      const trail = [L.polyline(live.trail, { color: "#fff", weight: 16, opacity: 0.75 }), L.polyline(live.trail, { color: "#0f9f4f", weight: 10, opacity: 1 })].map((x) => x.addTo(map));
      const bike = L.marker(live.at, { icon: L.divIcon({ html: BIKE_HTML, className: "course-me", iconSize: [38, 38], iconAnchor: [19, 19] }), zIndexOffset: 3000, interactive: false }).addTo(map);
      liveLayers = { rest, trail, bike };
    } else {
      liveLayers.rest.forEach((x) => x.setLatLngs(live.rest));
      liveLayers.trail.forEach((x) => x.setLatLngs(live.trail));
      liveLayers.bike.setLatLng(live.at);
    }
    // 자전거가 있으면 파란 점은 감춘다(같은 자리라 겹친다)
    if (meMarker) meMarker.setOpacity(0);
    if (follow) {
      if (!followed) map.setView(live.at, Math.max(16, Math.min(17, map.getZoom())), { animate: true });
      else map.panTo(live.at, { animate: true, duration: 0.5 });
      followed = true;
      lastView = around(live.at);
    } else followed = false;
  };
  return {
    fit: (anim) => { fit(anim); lastView = view(); },
    stopRide,
    setLive,
    ride: (path, tick) => {
      stopRide();
      const trail = L.polyline([path[0]], { color: "#0f9f4f", weight: 10, opacity: 1 }).addTo(map);
      const bike = L.marker(path[0], { icon: L.divIcon({ html: BIKE_HTML, className: "course-me", iconSize: [38, 38], iconAnchor: [19, 19] }), zIndexOffset: 3000, interactive: false }).addTo(map);
      let lastLeft = -1;
      // 자전거에 초점: 확대해서 따라간다
      map.setView(path[0], 17, { animate: true, duration: 0.6 });
      const cancel = animate(rideMs(path), (t) => {
        const a = along(path, t);
        trail.setLatLngs(a.passed);
        bike.setLatLng(a.at);
        map.panTo(a.at, { animate: false });
        lastView = around(a.at);
        // 남은 비율은 1% 단위로만 알린다(화면 다시 그리기 줄이기)
        // 0(도착)은 애니메이션이 끝날 때 한 번만 보낸다. 반올림으로 마지막 몇 프레임에 0이 먼저 나가지 않게 0.01에서 멈춘다
        const left = Math.max(0.01, Math.round((1 - t) * 100) / 100);
        if (left !== lastLeft) { lastLeft = left; tick(left); }
      }, () => tick(0));
      rideStop = () => { cancel(); trail.remove(); bike.remove(); };
    },
    setMe: (p) => {
      if (!p) { meMarker?.remove(); meMarker = null; return; }
      if (meMarker) meMarker.setLatLng(p);
      else meMarker = L.marker(p, { icon: L.divIcon({ html: ME_HTML, className: "course-me", iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 2000, interactive: false, opacity: liveLayers ? 0 : 1 }).addTo(map);
    },
    cleanup: () => { stopRide(); clearLive(); stop(); map.remove(); },
  };
}

// ---------- 카카오맵 (NEXT_PUBLIC_KAKAO_MAP_KEY 필요) ----------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Kakao = any;
let kakaoLoading: Promise<Kakao> | null = null;
function loadKakao(): Promise<Kakao> {
  const w = window as unknown as { kakao?: Kakao };
  if (w.kakao?.maps?.LatLng) return Promise.resolve(w.kakao);
  kakaoLoading ??= new Promise((ok, no) => {
    const sc = document.createElement("script");
    sc.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_KEY}&autoload=false`;
    sc.onload = () => w.kakao ? w.kakao.maps.load(() => ok(w.kakao)) : no(new Error("카카오맵 SDK 없음"));
    sc.onerror = () => { kakaoLoading = null; no(new Error("카카오맵 SDK를 못 받았어요. 키와 등록 도메인을 확인하세요")); };
    document.head.appendChild(sc);
  });
  return kakaoLoading;
}

async function drawKakao({ el, pts, paths, kinds, done, click, view, alive }: DrawArgs): Promise<Ctl> {
  const kakao = await loadKakao();
  if (!alive()) return NOOP;
  const LLk = ([a, b]: LL) => new kakao.maps.LatLng(a, b);
  const map = new kakao.maps.Map(el, { center: LLk(pts[0]), level: 5 });
  map.setZoomable(true);
  const [passed, left] = split(paths, done).map((g) => g.map((xs) => xs.map(LLk)));
  const all = [...passed, ...left];
  const lines: Kakao[] = [];
  // 구간별 선 묶음: 실제 주행 중엔 지금 구간 선을 숨기고 내 위치 기준으로 다시 그린다
  const legLines: Kakao[][] = all.map(() => []);
  const line = (path: Kakao[], j: number, o: object) => { const l = new kakao.maps.Polyline({ map, path, strokeOpacity: 1, ...o }); lines.push(l); legLines[j].push(l); };
  // 코스 길: 흰 테두리 → 회색 도로 → 지나온 길 초록 → 가운데 흰 점선
  all.forEach((xs, j) => line(xs, j, { strokeWeight: 16, strokeColor: "#ffffff", strokeOpacity: 0.75 }));
  left.forEach((xs, j) => line(xs, passed.length + j, { strokeWeight: 10, strokeColor: "#6f7f75" }));
  passed.forEach((xs, j) => line(xs, j, { strokeWeight: 10, strokeColor: "#0f9f4f" }));
  all.forEach((xs, j) => line(xs, j, { strokeWeight: 2, strokeColor: "#ffffff", strokeOpacity: 0.95, strokeStyle: "shortdash" }));
  const sh = shifts(pts);
  const overlays = pts.map((p, i) => {
    const node = document.createElement("div");
    node.innerHTML = pinHtml(kinds[i][0], kinds[i][1], i, done, sh[i]);
    node.onclick = () => click(i);
    return new kakao.maps.CustomOverlay({ map, position: LLk(p), content: node, yAnchor: PIN_CY / PIN_H, zIndex: i === done ? 10 : 5 - i });
  });
  let meOv: Kakao = null;
  const boundsOf = (xs: LL[]) => { const b = new kakao.maps.LatLngBounds(); xs.forEach((p) => b.extend(LLk(p))); return b; };
  const fit = (anim = false) => {
    map.relayout();
    const b = boundsOf(view());
    if (anim) {
      // 확대 단계가 같으면 panTo로 부드럽게, 다르면 단계를 애니메이션으로 바꾼 뒤 가운데로 옮긴다
      const from = { level: map.getLevel(), center: map.getCenter() };
      map.setBounds(b, PAD.top, PAD.right, PAD.bottom, PAD.left);
      const to = { level: Math.max(3, map.getLevel()), center: map.getCenter() };
      map.setLevel(from.level); map.setCenter(from.center);
      if (to.level !== from.level) map.setLevel(to.level, { animate: { duration: 400 } });
      setTimeout(() => alive() && map.panTo(to.center), to.level !== from.level ? 420 : 0);
      return;
    }
    map.setBounds(b, PAD.top, PAD.right, PAD.bottom, PAD.left);
    // 구간이 아주 짧으면 너무 확대되지 않게
    if (map.getLevel() < 3) map.setLevel(3);
  };
  // 직전 화면에서 시작해 새 화면으로 옮겨 간다
  const prev = lastView;
  if (prev) { map.relayout(); map.setBounds(boundsOf(prev), PAD.top, PAD.right, PAD.bottom, PAD.left); }
  // 첫 그리기 직후 맞춘다(레이아웃이 늦게 잡히는 경우 대비)
  const raf = requestAnimationFrame(() => { if (!followed) fit(!!prev); });
  if (!prev) fit();
  lastView = view();
  const stop = onResize(el, () => { if (!followed) fit(); });
  let rideStop = () => {};
  const stopRide = () => { rideStop(); rideStop = () => {}; };
  // 실제 주행 표시: 남은 길(회색+점선), 지나온 길(초록), 자전거
  let liveLayers: { rest: Kakao[]; trail: Kakao[]; bike: Kakao } | null = null;
  let liveLeg = -1, followed = false;
  const clearLive = () => {
    if (liveLayers) { [...liveLayers.rest, ...liveLayers.trail, liveLayers.bike].forEach((x) => x.setMap(null)); liveLayers = null; }
    if (liveLeg >= 0) legLines[liveLeg]?.forEach((x) => x.setMap(map));
    liveLeg = -1; followed = false;
    meOv?.setVisible(true);
  };
  const setLive: Ctl["setLive"] = (live, leg, follow) => {
    if (!live || !legLines[leg]) { clearLive(); return; }
    if (liveLeg !== leg) { clearLive(); legLines[leg].forEach((x) => x.setMap(null)); liveLeg = leg; }
    const rest = live.rest.map(LLk), trail = live.trail.map(LLk);
    if (!liveLayers) {
      const pl = (path: Kakao[], o: object) => new kakao.maps.Polyline({ map, path, strokeOpacity: 1, ...o });
      const node = document.createElement("div");
      node.innerHTML = BIKE_HTML;
      liveLayers = {
        rest: [pl(rest, { strokeWeight: 16, strokeColor: "#ffffff", strokeOpacity: 0.75 }), pl(rest, { strokeWeight: 10, strokeColor: "#6f7f75" }), pl(rest, { strokeWeight: 2, strokeColor: "#ffffff", strokeOpacity: 0.95, strokeStyle: "shortdash" })],
        trail: [pl(trail, { strokeWeight: 16, strokeColor: "#ffffff", strokeOpacity: 0.75 }), pl(trail, { strokeWeight: 10, strokeColor: "#0f9f4f" })],
        bike: new kakao.maps.CustomOverlay({ map, position: LLk(live.at), content: node, zIndex: 30 }),
      };
    } else {
      liveLayers.rest.forEach((x) => x.setPath(rest));
      liveLayers.trail.forEach((x) => x.setPath(trail));
      liveLayers.bike.setPosition(LLk(live.at));
    }
    // 자전거가 있으면 파란 점은 감춘다(같은 자리라 겹친다)
    meOv?.setVisible(false);
    if (follow) {
      if (!followed && map.getLevel() > 3) map.setLevel(3, { animate: { duration: 300 } });
      map.panTo(LLk(live.at));
      followed = true;
      lastView = around(live.at);
    } else followed = false;
  };
  return {
    fit: (anim) => { fit(anim); lastView = view(); },
    stopRide,
    setLive,
    ride: (path, tick) => {
      stopRide();
      const trail = new kakao.maps.Polyline({ map, path: [LLk(path[0])], strokeWeight: 10, strokeColor: "#0f9f4f", strokeOpacity: 1 });
      const node = document.createElement("div");
      node.innerHTML = BIKE_HTML;
      const bike = new kakao.maps.CustomOverlay({ map, position: LLk(path[0]), content: node, zIndex: 30 });
      let lastLeft = -1;
      // 자전거에 초점: 확대해서 따라간다
      map.setLevel(3, { animate: { duration: 400 } });
      const cancel = animate(rideMs(path), (t) => {
        const a = along(path, t);
        trail.setPath(a.passed.map(LLk));
        bike.setPosition(LLk(a.at));
        map.setCenter(LLk(a.at));
        lastView = around(a.at);
        // 0(도착)은 애니메이션이 끝날 때 한 번만 보낸다. 반올림으로 마지막 몇 프레임에 0이 먼저 나가지 않게 0.01에서 멈춘다
        const left = Math.max(0.01, Math.round((1 - t) * 100) / 100);
        if (left !== lastLeft) { lastLeft = left; tick(left); }
      }, () => tick(0));
      rideStop = () => { cancel(); trail.setMap(null); bike.setMap(null); };
    },
    setMe: (p) => {
      if (!p) { meOv?.setMap(null); meOv = null; return; }
      if (meOv) meOv.setPosition(LLk(p));
      else {
        const node = document.createElement("div");
        node.innerHTML = ME_HTML;
        meOv = new kakao.maps.CustomOverlay({ map, position: LLk(p), content: node, zIndex: 20 });
        if (liveLayers) meOv.setVisible(false);
      }
    },
    cleanup: () => { stopRide(); clearLive(); cancelAnimationFrame(raf); stop(); overlays.forEach((o: Kakao) => o.setMap(null)); lines.forEach((l) => l.setMap(null)); meOv?.setMap(null); },
  };
}
