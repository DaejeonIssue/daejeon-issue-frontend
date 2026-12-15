"use client";
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { BikeRoute } from "@/lib/bikeRoute";
import type { Course, StopKind } from "@/lib/types";
import type { RouteState } from "@/lib/useBikeRoute";

/**
 * 코스 5칸을 실제 지도 위에 "코스 길" 모양으로 그린다.
 * - 경로: 회색 도로 + 가운데 흰 점선, 인증한 칸까지 지나온 길은 초록
 * - 핀: 칸 종류 아이콘(아직 안 연 칸은 자물쇠), 지금 칸은 연두색으로 깜빡이고 이름이 붙는다
 * - 보기: 전체 코스 / 지금 구간(방금 인증한 칸 → 다음 칸) 확대, 내 위치(파란 점)
 * NEXT_PUBLIC_KAKAO_MAP_KEY 가 있으면 카카오맵, 없으면 Leaflet + OpenStreetMap.
 * 경로선은 서버(/api/route)가 준 자전거 길을 따르고, 못 받으면 칸 사이 직선으로 그린다.
 */
const KAKAO_KEY = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY;

type LL = [number, number];
export type Focus = "all" | "leg";

const LABEL = ["출발", "식사", "카페", "볼거리", "반납"];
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
  const label = cur ? `${i + 1}. ${esc(name)}` : LABEL[i];
  return `<div style="width:${PIN_W}px;height:${PIN_H}px;display:flex;flex-direction:column;align-items:center;transform:translateX(${shift}px);pointer-events:none">
    <div class="${cur ? "pin-cur" : ""}" style="pointer-events:auto;cursor:pointer;width:40px;height:40px;margin-top:${PIN_CY - 20}px;border-radius:50%;background:${bg};border:${open ? 4 : 3}px solid ${open ? "#fff" : "#b9d3bf"};box-sizing:border-box;display:grid;place-items:center;box-shadow:0 2px 6px #0005">
      <svg viewBox="-15 -15 30 30" width="22" height="22"><path d="${d}" fill="none" stroke="${fg}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </div>
    <div style="pointer-events:auto;cursor:pointer;margin-top:2px;max-width:${PIN_W}px;overflow:hidden;text-overflow:ellipsis;padding:1px 7px;border-radius:8px;background:${cur ? "#0a5a2c" : "#fffffff0"};color:${cur ? "#fff" : "#123"};font:700 ${cur ? 12 : 11}px/1.4 sans-serif;white-space:nowrap;box-shadow:0 1px 3px #0003">${label}</div>
  </div>`;
}

const ME_HTML = `<div style="width:18px;height:18px;border-radius:50%;background:#1a73e8;border:3px solid #fff;box-sizing:border-box;box-shadow:0 0 0 6px #1a73e833,0 1px 4px #0006"></div>`;

export default function CourseMap({ course, route, routeState, done, focus, me, onNode }: {
  course: Course; route?: BikeRoute | null; routeState?: RouteState; done: number; focus: Focus; me?: LL | null; onNode: (i: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState("");
  const pts = course.stops.map((s) => [s.lat, s.lng] as LL);
  // 같은 코스·같은 진행이면 다시 그리지 않는다
  const sig = `${course.key}|${done}|${route ? "bike" : "line"}`;
  // 구간별 경로: 자전거 길이 있으면 그 좌표, 없으면 두 칸을 잇는 직선
  const paths = route?.paths ?? pts.slice(1).map((p, i) => [pts[i], p]);
  // 지금 구간 = 방금 인증한 칸(done-1) → 다음 칸(done). 출발 전·완주 뒤에는 전체
  const leg = done >= 1 && done <= 4;
  const view: LL[] = focus === "leg" && leg ? [pts[done - 1], pts[done], ...paths[done - 1]] : [...pts, ...paths.flat()];

  const onNodeRef = useRef(onNode);
  const viewRef = useRef(view);
  const meRef = useRef(me);
  const ctl = useRef<Ctl | null>(null);
  useEffect(() => { onNodeRef.current = onNode; viewRef.current = view; meRef.current = me; });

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
      })
      .catch((e: unknown) => { if (!cancelled) setErr(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; ctl.current?.cleanup(); ctl.current = null; inner.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  // 보기 전환(전체/지금 구간)은 지도를 다시 만들지 않고 화면만 옮긴다
  const viewSig = `${sig}|${focus}`;
  useEffect(() => { ctl.current?.fit(); }, [viewSig]);
  const meSig = me ? `${me[0].toFixed(5)},${me[1].toFixed(5)}` : "";
  useEffect(() => { ctl.current?.setMe(meRef.current ?? null); }, [meSig]);

  return (
    <div ref={box} style={{ position: "absolute", inset: 0 }} role="img" aria-label="코스 지도: 출발 대여소, 식사, 카페, 볼거리, 반납 대여소">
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

type Ctl = { cleanup: () => void; fit: () => void; setMe: (p: LL | null) => void };
type DrawArgs = { el: HTMLDivElement; pts: LL[]; paths: LL[][]; kinds: [StopKind, string][]; done: number; click: (i: number) => void; view: () => LL[]; alive: () => boolean };

// 인증한 칸까지의 구간(지나온 길)과 남은 구간
function split(paths: LL[][], done: number): [LL[][], LL[][]] {
  const cut = Math.min(done, paths.length);
  return [paths.slice(0, cut), paths.slice(cut)];
}

// 컨테이너 크기가 바뀌면(화면 회전, 시트 펼침 등) 지도를 다시 맞춘다
function onResize(el: HTMLElement, fn: () => void) {
  const ro = new ResizeObserver(() => fn());
  ro.observe(el);
  return () => ro.disconnect();
}

// 위아래 여백: 위에 숫자 칩, 아래에 "다음 칸까지" 칩이 지도 위에 떠 있다
const PAD = { top: 64, right: 40, bottom: 72, left: 40 };

// ---------- Leaflet (키 없음) ----------
async function drawLeaflet({ el, pts, paths, kinds, done, click, view, alive }: DrawArgs): Promise<Ctl> {
  const L = (await import("leaflet")).default;
  if (!alive()) return { cleanup: () => {}, fit: () => {}, setMe: () => {} };
  const map = L.map(el, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap" }).addTo(map);
  const [passed, left] = split(paths, done);
  const all = [...passed, ...left];
  // 코스 길: 흰 테두리 → 회색 도로 → 지나온 길 초록 → 가운데 흰 점선
  all.forEach((xs) => L.polyline(xs, { color: "#fff", weight: 16, opacity: 0.75 }).addTo(map));
  left.forEach((xs) => L.polyline(xs, { color: "#6f7f75", weight: 10, opacity: 1 }).addTo(map));
  passed.forEach((xs) => L.polyline(xs, { color: "#0f9f4f", weight: 10, opacity: 1 }).addTo(map));
  all.forEach((xs) => L.polyline(xs, { color: "#fff", weight: 2, opacity: 0.95, dashArray: "6 8" }).addTo(map));
  const sh = shifts(pts);
  // 뒤 칸부터 그려서 앞 칸이 위에 오게, 지금 칸은 맨 위
  [...pts.keys()].reverse().forEach((i) => {
    const icon = L.divIcon({ html: pinHtml(kinds[i][0], kinds[i][1], i, done, sh[i]), className: "course-pin", iconSize: [PIN_W, PIN_H], iconAnchor: [PIN_W / 2, PIN_CY] });
    L.marker(pts[i], { icon, zIndexOffset: i === done ? 1000 : 0 }).addTo(map).on("click", () => click(i));
  });
  let meMarker: ReturnType<typeof L.marker> | null = null;
  const fit = () => {
    map.invalidateSize();
    map.fitBounds(L.latLngBounds(view()), { paddingTopLeft: [PAD.left, PAD.top], paddingBottomRight: [PAD.right, PAD.bottom], maxZoom: 17 });
  };
  fit();
  const stop = onResize(el, fit);
  return {
    fit,
    setMe: (p) => {
      if (!p) { meMarker?.remove(); meMarker = null; return; }
      if (meMarker) meMarker.setLatLng(p);
      else meMarker = L.marker(p, { icon: L.divIcon({ html: ME_HTML, className: "course-me", iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 2000, interactive: false }).addTo(map);
    },
    cleanup: () => { stop(); map.remove(); },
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
  if (!alive()) return { cleanup: () => {}, fit: () => {}, setMe: () => {} };
  const LLk = ([a, b]: LL) => new kakao.maps.LatLng(a, b);
  const map = new kakao.maps.Map(el, { center: LLk(pts[0]), level: 5 });
  map.setZoomable(true);
  const [passed, left] = split(paths, done).map((g) => g.map((xs) => xs.map(LLk)));
  const all = [...passed, ...left];
  const lines: Kakao[] = [];
  const line = (path: Kakao[], o: object) => lines.push(new kakao.maps.Polyline({ map, path, strokeOpacity: 1, ...o }));
  // 코스 길: 흰 테두리 → 회색 도로 → 지나온 길 초록 → 가운데 흰 점선
  all.forEach((xs) => line(xs, { strokeWeight: 16, strokeColor: "#ffffff", strokeOpacity: 0.75 }));
  left.forEach((xs) => line(xs, { strokeWeight: 10, strokeColor: "#6f7f75" }));
  passed.forEach((xs) => line(xs, { strokeWeight: 10, strokeColor: "#0f9f4f" }));
  all.forEach((xs) => line(xs, { strokeWeight: 2, strokeColor: "#ffffff", strokeOpacity: 0.95, strokeStyle: "shortdash" }));
  const sh = shifts(pts);
  const overlays = pts.map((p, i) => {
    const node = document.createElement("div");
    node.innerHTML = pinHtml(kinds[i][0], kinds[i][1], i, done, sh[i]);
    node.onclick = () => click(i);
    return new kakao.maps.CustomOverlay({ map, position: LLk(p), content: node, yAnchor: PIN_CY / PIN_H, zIndex: i === done ? 10 : 5 - i });
  });
  let meOv: Kakao = null;
  const fit = () => {
    const b = new kakao.maps.LatLngBounds();
    view().forEach((p) => b.extend(LLk(p)));
    map.relayout();
    map.setBounds(b, PAD.top, PAD.right, PAD.bottom, PAD.left);
    // 구간이 아주 짧으면 너무 확대되지 않게
    if (map.getLevel() < 3) map.setLevel(3);
  };
  fit();
  // 첫 그리기 직후 한 번 더 맞춘다(레이아웃이 늦게 잡히는 경우 대비)
  const raf = requestAnimationFrame(fit);
  const stop = onResize(el, fit);
  return {
    fit,
    setMe: (p) => {
      if (!p) { meOv?.setMap(null); meOv = null; return; }
      if (meOv) meOv.setPosition(LLk(p));
      else {
        const node = document.createElement("div");
        node.innerHTML = ME_HTML;
        meOv = new kakao.maps.CustomOverlay({ map, position: LLk(p), content: node, zIndex: 20 });
      }
    },
    cleanup: () => { cancelAnimationFrame(raf); stop(); overlays.forEach((o: Kakao) => o.setMap(null)); lines.forEach((l) => l.setMap(null)); meOv?.setMap(null); },
  };
}
