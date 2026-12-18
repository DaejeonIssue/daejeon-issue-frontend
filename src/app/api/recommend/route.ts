import places from "@/data/places.json";
import stations from "@/data/stations.json";
import { aiReasons } from "@/lib/aiPrefs";
import { pickDistinct, planCourses, snapSpots } from "@/lib/engine";
import { keywordPrefs } from "@/lib/keywordPrefs";
import { fillReasons, reasonInputs } from "@/lib/reasons";
import type { Place, Prefs, Station } from "@/lib/types";

const P = places as Place[];
const S = stations as Record<string, Station>;

interface Body { startId?: string; targetKm?: number; spots?: number; prefs?: Prefs; text?: string }

/**
 * POST /api/recommend  { startId: 내 위치에서 가장 가까운 대여소, targetKm, prefs?(대화로 받은 취향) }
 * → 그 대여소에서 출발하는 서로 다른 추천 코스 3개 (1코스·2코스·3코스).
 * AI 대화 없이 바로 고를 수 있게, 취향이 없으면 등급(숨은 가게 우선)과 거리로만 고른다
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Body;
  const startId = b.startId && S[b.startId] ? b.startId : "ST0065";
  const targetKm = Math.min(10, Math.max(3, b.targetKm ?? 5));
  const prefs: Prefs = b.prefs ? { ...b.prefs, startId: undefined, endId: undefined, endPlace: undefined, endSaid: undefined, targetKm } : keywordPrefs("", targetKm);
  prefs.spots = snapSpots(b.spots ?? prefs.spots);

  let all = planCourses(P, S, startId, prefs);
  // 가까운 거리로 코스가 안 나오면 목표 거리를 한 단계씩 늘려 본다
  for (const km of [5, 8, 10]) {
    if (all.length || km <= targetKm) continue;
    prefs.targetKm = km;
    all = planCourses(P, S, startId, prefs);
  }
  const courses = pickDistinct(all, 3);

  // 추천 이유: 세 코스를 한꺼번에 부른다. 실패하면 설명 기반 문구
  let reasonSource: "ai" | "fallback" = "fallback";
  await Promise.all(courses.map(async (c) => {
    let r: string[] | null = null;
    try { r = await aiReasons(b.text ?? "", reasonInputs(c)); if (r) reasonSource = "ai"; }
    catch (e) { console.error("추천 이유 생성 실패, 설명으로 대체", e); }
    fillReasons(c, r);
  }));

  return Response.json({ prefs: { ...prefs, startId }, source: "keyword", reasonSource, count: all.total, courses });
}
