"use client";
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { BikeRoute } from "@/lib/bikeRoute";
import type { Course } from "@/lib/types";
import type { RouteState } from "@/lib/useBikeRoute";

/**
 * 코스 5칸을 실제 지도 위에 마커와 경로선으로 보여 준다.
 * - NEXT_PUBLIC_KAKAO_MAP_KEY 가 있으면 카카오맵
 * - 없으면 Leaflet + OpenStreetMap (키 없이 바로 동작)
 * 경로선은 서버(/api/route, OpenRouteService)가 준 자전거 길을 따라 그린다.
 * 경로를 못 받으면(ORS_API_KEY 없음, 실패, 받는 중) 칸 사이 직선으로 그린다.
 */
const KAKAO_KEY = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY;

const LABEL = ["출발", "식사", "카페", "볼거리", "반납"];

// 칸 상태별 색: 인증 끝 = 초록, 지금 칸 = 노랑, 잠김 = 흰색
function colors(i: number, done: number) {
  if (i < done) return { bg: "#0f9f4f", fg: "#fff" };
  if (i === done) return { bg: "#b4de2c", fg: "#213400" };
  return { bg: "#fff", fg: "#5f8f74" };
}

function pinHtml(i: number, done: number, shift = 0) {
  const { bg, fg } = colors(i, done);
  const ring = i === done ? "box-shadow:0 0 0 6px #b4de2c55;" : "";
  return `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(${shift}px,-6px);pointer-events:none">
    <div style="pointer-events:auto;cursor:pointer;width:30px;height:30px;border-radius:50%;background:${bg};color:${fg};border:3px solid #fff;${ring}display:grid;place-items:center;font:700 14px/1 sans-serif;box-shadow:0 2px 6px #0004">${i + 1}</div>
    <div style="pointer-events:auto;cursor:pointer;margin-top:2px;padding:1px 6px;border-radius:8px;background:#fffffff0;color:#123;font:700 11px/1.4 sans-serif;white-space:nowrap;box-shadow:0 1px 3px #0003">${LABEL[i]}</div>
  </div>`;
}

export default function CourseMap({ course, route, routeState, done, onNode }: { course: Course; route?: BikeRoute | null; routeState?: RouteState; done: number; onNode: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState("");
  const pts = course.stops.map((s) => [s.lat, s.lng] as [number, number]);
  // 같은 코스·같은 진행이면 다시 그리지 않는다
  const sig = `${course.key}|${done}|${route ? "bike" : "line"}`;
  // 구간별 경로: 자전거 길이 있으면 그 좌표, 없으면 두 칸을 잇는 직선
  const paths = route?.paths ?? pts.slice(1).map((p, i) => [pts[i], p]);
  const onNodeRef = useRef(onNode);
  useEffect(() => { onNodeRef.current = onNode; });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // 그릴 때마다 새 하위 요소를 쓴다. 개발 모드(StrictMode)는 effect를 두 번 실행하는데,
    // 같은 요소에 지도를 두 번 만들고 앞의 것을 치우면 뒤 지도의 DOM까지 지워져 회색 화면이 된다
    const inner = document.createElement("div");
    inner.style.cssText = "width:100%;height:100%";
    el.appendChild(inner);
    let cleanup = () => {};
    let cancelled = false;
    const click = (i: number) => onNodeRef.current(i);
    (KAKAO_KEY ? drawKakao : drawLeaflet)(inner, pts, paths, done, click, () => !cancelled)
      .then((c) => { if (cancelled) c(); else cleanup = c; })
      .catch((e: unknown) => { if (!cancelled) setErr(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; cleanup(); inner.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  return (
    <div style={{ position: "relative" }}>
      <div ref={box} style={{ width: "100%", height: "clamp(260px, 40dvh, 400px)" }} role="img" aria-label="코스 지도: 출발 대여소, 식사, 카페, 볼거리, 반납 대여소" />
      {routeState && (
        <p title={routeState.kind === "line" ? routeState.reason : undefined}
          style={{ position: "absolute", left: 8, bottom: 8, zIndex: 500, margin: 0, padding: "3px 8px", borderRadius: 10, background: "#fffffff0", boxShadow: "0 1px 3px #0003", fontSize: 11, fontWeight: 700, color: routeState.kind === "bike" ? "#0b7a3c" : "#7a5a00" }}>
          {routeState.kind === "bike" ? "자전거 길 경로" : routeState.kind === "loading" ? "자전거 길 찾는 중…" : "직선 연결 (자전거 길을 못 받았어요)"}
        </p>
      )}
      {err && <p style={{ position: "absolute", inset: "auto 8px 8px", margin: 0, padding: 8, borderRadius: 8, background: "#fff", color: "#a00", fontSize: 13 }}>지도를 불러오지 못했어요: {err}</p>}
    </div>
  );
}

// 반납 대여소가 볼거리 바로 옆이면 핀이 겹친다. 앞 칸과 150m 안이면 오른쪽으로 비켜 그린다
function shifts(pts: [number, number][]) {
  const near = (a: [number, number], b: [number, number]) =>
    Math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 89000) < 150;
  return pts.map((p, i) => (pts.slice(0, i).some((q) => near(p, q)) ? 34 : 0));
}

type Draw = (el: HTMLDivElement, pts: [number, number][], paths: [number, number][][], done: number, click: (i: number) => void, alive: () => boolean) => Promise<() => void>;

// 인증한 칸까지의 구간(지나온 길)과 남은 구간으로 나눠 각각 한 줄로 잇는다
function split(paths: [number, number][][], done: number): [[number, number][], [number, number][]] {
  const cut = Math.min(done, paths.length);
  return [paths.slice(0, cut).flat(), paths.slice(cut).flat()];
}

// 컨테이너 크기가 바뀌면(탭 전환, 화면 회전 등) 지도를 다시 맞춘다
function onResize(el: HTMLElement, fn: () => void) {
  const ro = new ResizeObserver(() => fn());
  ro.observe(el);
  return () => ro.disconnect();
}

// ---------- Leaflet (키 없음) ----------
const drawLeaflet: Draw = async (el, pts, paths, done, click, alive) => {
  const L = (await import("leaflet")).default;
  if (!alive()) return () => {};
  const map = L.map(el, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap",
  }).addTo(map);
  const [passed, left] = split(paths, done);
  // 지나온 구간은 진하게, 남은 구간은 점선
  // 흰 테두리를 먼저 깔아 지도 위에서 선이 잘 보이게 한다
  [passed, left].forEach((xs) => { if (xs.length) L.polyline(xs, { color: "#fff", weight: 11, opacity: 0.9 }).addTo(map); });
  if (passed.length) L.polyline(passed, { color: "#0b7a3c", weight: 7, opacity: 1 }).addTo(map);
  if (left.length) L.polyline(left, { color: "#0f9f4f", weight: 6, opacity: 1, dashArray: "10 8" }).addTo(map);
  const sh = shifts(pts);
  // 뒤 칸부터 그려서 앞 칸(출발)이 위에 오게
  [...pts.keys()].reverse().forEach((i) => {
    const icon = L.divIcon({ html: pinHtml(i, done, sh[i]), className: "course-pin", iconSize: [60, 52], iconAnchor: [30, 20] });
    L.marker(pts[i], { icon, zIndexOffset: i === done ? 1000 : 0 }).addTo(map).on("click", () => click(i));
  });
  const fit = () => { map.invalidateSize(); map.fitBounds(L.latLngBounds([...pts, ...paths.flat()]), { paddingTopLeft: [36, 68], paddingBottomRight: [36, 44] }); };
  fit();
  const stop = onResize(el, fit);
  return () => { stop(); map.remove(); };
};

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

const drawKakao: Draw = async (el, pts, paths, done, click, alive) => {
  const kakao = await loadKakao();
  if (!alive()) return () => {};
  const ll = pts.map(([a, b]) => new kakao.maps.LatLng(a, b));
  const map = new kakao.maps.Map(el, { center: ll[0], level: 5 });
  map.setZoomable(true);
  const [passed, left] = split(paths, done).map((xs) => xs.map(([a, b]) => new kakao.maps.LatLng(a, b)));
  const lines: Kakao[] = [];
  // 흰 테두리를 먼저 깔아 지도 위에서 선이 잘 보이게 한다
  [passed, left].forEach((xs) => { if (xs.length) lines.push(new kakao.maps.Polyline({ map, path: xs, strokeWeight: 11, strokeColor: "#ffffff", strokeOpacity: 0.9 })); });
  if (passed.length) lines.push(new kakao.maps.Polyline({ map, path: passed, strokeWeight: 7, strokeColor: "#0b7a3c", strokeOpacity: 1 }));
  if (left.length) lines.push(new kakao.maps.Polyline({ map, path: left, strokeWeight: 6, strokeColor: "#0f9f4f", strokeOpacity: 1, strokeStyle: "shortdash" }));
  const sh = shifts(pts);
  const overlays = ll.map((pos: Kakao, i: number) => {
    const node = document.createElement("div");
    node.innerHTML = pinHtml(i, done, sh[i]);
    node.onclick = () => click(i);
    return new kakao.maps.CustomOverlay({ map, position: pos, content: node, yAnchor: 0.4, zIndex: i === done ? 10 : 5 - i });
  });
  const b = new kakao.maps.LatLngBounds();
  // 경로가 핀 바깥으로 돌아 나가도 화면에 들어오게 경로 좌표까지 넣는다
  [...pts, ...paths.flat()].forEach(([a, c]) => b.extend(new kakao.maps.LatLng(a, c)));
  const fit = () => { map.relayout(); map.setBounds(b, 68, 40, 48, 40); };
  fit();
  // 첫 그리기 직후 한 번 더 맞춘다(레이아웃이 늦게 잡히는 경우 대비)
  const raf = requestAnimationFrame(fit);
  const stop = onResize(el, fit);
  return () => { cancelAnimationFrame(raf); stop(); overlays.forEach((o: Kakao) => o.setMap(null)); lines.forEach((l) => l.setMap(null)); };
};
