import type { BikeRoute } from "./bikeRoute";

/**
 * OpenRouteService 자전거(cycling-regular) 경로. 서버에서만 쓴다 (ORS_API_KEY).
 * 키가 없거나 실패하면 null → 화면은 직선 경로와 엔진 거리(직선×1.3)로 대체한다.
 * 무료 키는 하루 2,000번이라 같은 좌표 묶음은 메모리에 담아 둔다.
 */
// 2026-11-24부터 api.openrouteservice.org는 410(Deprecated HeiGIT API URL). 키는 그대로 새 주소에서 쓴다
const URL = "https://api.heigit.org/openrouteservice/v2/directions/cycling-regular/geojson";
const cache = new Map<string, BikeRoute>();

export async function bikeRoute(pts: [number, number][]): Promise<BikeRoute | null> {
  const key = process.env.ORS_API_KEY;
  if (!key || pts.length < 2) return null;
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
  if (!f) return null;
  const line = f.geometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
  const wp = f.properties.way_points ?? [];
  const segs = f.properties.segments ?? [];
  if (wp.length !== pts.length || segs.length !== pts.length - 1) return null;
  const paths = segs.map((_, i) => line.slice(wp[i], wp[i + 1] + 1));
  const legs = segs.map((s) => Math.round(s.distance));
  const out: BikeRoute = { paths, legs, meters: legs.reduce((a, b) => a + b, 0) };
  if (cache.size > 500) cache.clear();
  cache.set(ck, out);
  return out;
}
