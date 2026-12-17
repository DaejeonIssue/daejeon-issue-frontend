import { bikeRoute } from "@/lib/ors";

/** POST /api/route { points: [lat, lng][] } → BikeRoute | { route: null } (키 없음·실패 → 화면은 직선으로 대체) */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { points?: unknown };
  const pts = Array.isArray(b.points) ? b.points : [];
  // 코스 5·7·9칸, 대전 근처 좌표만 받는다 (무료 키 한도를 아무나 못 쓰게)
  const ok = pts.length >= 2 && pts.length <= 9 && pts.every((p) =>
    Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && typeof p[1] === "number" &&
    p[0] > 35.9 && p[0] < 36.6 && p[1] > 127.1 && p[1] < 127.7);
  if (!ok) return Response.json({ route: null, error: "bad points" }, { status: 400 });
  try {
    return Response.json({ route: await bikeRoute(pts as [number, number][]) });
  } catch (e) {
    const reason = e instanceof Error ? e.message.slice(0, 300) : String(e);
    console.error("자전거 경로 실패, 직선으로 대체:", reason);
    // 왜 직선인지 화면(지도 아래 작은 글씨)과 개발자 도구에서 볼 수 있게 이유를 같이 보낸다
    return Response.json({ route: null, reason });
  }
}
