import type { BikeRoute } from "./bikeRoute";
import { haversine } from "./engine";

/**
 * OpenRouteService 자전거(cycling-regular) 경로. 서버에서만 쓴다 (ORS_API_KEY).
 * 키가 없거나 실패하면 오류를 던진다 → 화면은 직선 경로와 엔진 거리(직선×1.3)로 대체한다.
 * 무료 키는 하루 2,000번이라 같은 좌표 묶음은 메모리에 담아 둔다.
 */
// 2026-11-24부터 api.openrouteservice.org는 410(Deprecated HeiGIT API URL). 키는 그대로 새 주소에서 쓴다
const URL = "https://api.heigit.org/openrouteservice/v2/directions/cycling-regular/geojson";
const cache = new Map<string, BikeRoute>();

export async function bikeRoute(pts: [number, number][]): Promise<BikeRoute | null> {
  const key = process.env.ORS_API_KEY;
  if (!key) throw new Error("ORS_API_KEY 없음 (.env.local에 넣고 dev 서버를 다시 켜야 함)");
  if (pts.length < 2) return null;
  const ck = pts.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join("|");
  const hit = cache.get(ck);
  if (hit) return hit;
  const r = await fetch(URL, {
    method: "POST",
    headers: { Authorization: key, "Content-Type": "application/json", Accept: "application/geo+json" },
    // ORS 좌표는 [경도, 위도] 순서
    body: JSON.stringify({ coordinates: pts.map(([lat, lng]) => [lng, lat]), instructions: false }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`ORS ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = (await r.json()) as {
    features?: { geometry: { coordinates: [number, number][] }; properties: { way_points?: number[]; segments?: { distance: number }[] } }[];
  };
  const f = j.features?.[0];
  if (!f) throw new Error(`ORS 응답에 경로 없음: ${JSON.stringify(j).slice(0, 200)}`);
  const line = f.geometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
  const wp = f.properties.way_points ?? [];
  const segs = f.properties.segments ?? [];
  if (wp.length !== pts.length) throw new Error(`ORS 칸 수가 안 맞음: way_points ${wp.length}, 칸 ${pts.length}`);
  const paths = wp.slice(1).map((end, i) => line.slice(wp[i], end + 1));
  // instructions:false면 segments가 비어 온다. 그때는 경로 좌표를 따라 거리를 더한다
  const legs = segs.length === paths.length
    ? segs.map((s) => Math.round(s.distance))
    : paths.map((ps) => Math.round(ps.slice(1).reduce((a, q, i) => a + haversine(ps[i], q), 0)));
  const out: BikeRoute = { paths, legs, meters: legs.reduce((a, b) => a + b, 0) };
  if (cache.size > 500) cache.clear();
  cache.set(ck, out);
  return out;
}
