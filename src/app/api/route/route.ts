import { bikeRoute } from "@/lib/ors";

/** POST /api/route { points: [lat, lng][] } → BikeRoute | { route: null } (키 없음·실패 → 화면은 직선으로 대체) */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { points?: unknown };
  const pts = Array.isArray(b.points) ? b.points : [];
  // 코스 5칸, 대전 근처 좌표만 받는다 (무료 키 한도를 아무나 못 쓰게)
  const ok = pts.length >= 2 && pts.length <= 6 && pts.every((p) =>
    Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && typeof p[1] === "number" &&
    p[0] > 35.9 && p[0] < 36.6 && p[1] > 127.1 && p[1] < 127.7);
  if (!ok) return Response.json({ route: null, error: "bad points" }, { status: 400 });
  try {
    return Response.json({ route: await bikeRoute(pts as [number, number][]) });
  } catch (e) {
    console.error("자전거 경로 실패, 직선으로 대체", e);
    return Response.json({ route: null });
  }
}
