import places from "@/data/places.json";
import stations from "@/data/stations.json";
import { aiPrefs, aiReasons } from "@/lib/aiPrefs";
import { fillReasons, reasonInputs } from "@/lib/reasons";
import { planCourses } from "@/lib/engine";
import { keywordPrefs } from "@/lib/keywordPrefs";
import type { Place, Prefs, Station } from "@/lib/types";

const P = places as Place[];
const S = stations as Record<string, Station>;

interface Body { text?: string; startId?: string; targetKm?: number; seed?: number; skip?: string[]; useText?: boolean; prefs?: Prefs }

export async function POST(req: Request) {
  const b = (await req.json()) as Body;
  const targetKm = b.targetKm ?? 5;
  let prefs: Prefs | null = null;
  let source: "ai" | "keyword" = "keyword";
  if (b.text && b.useText) {
    try { prefs = await aiPrefs(b.text, targetKm); if (prefs) source = "ai"; }
    catch (e) { console.error("AI 조건 추출 실패, 키워드로 대체", e); }
  }
  // "다른 코스"·거리·출발지 변경은 앞서 만든 조건을 그대로 이어 쓴다 (AI를 다시 부르지 않음)
  if (!b.useText && b.prefs) prefs = { ...b.prefs, startId: undefined };
  prefs ??= keywordPrefs(b.useText ? b.text ?? "" : "", targetKm);
  if (!b.useText) prefs.targetKm = targetKm;
  const startId = (b.useText && prefs.startId) || b.startId || "ST0065";
  const all = planCourses(P, S, startId, prefs, { seed: b.seed });
  const skip = new Set(b.skip ?? []);
  const course = all.find((c) => !skip.has(c.key)) ?? all[0] ?? null;

  // 추천 이유 한 줄: 식사·카페·볼거리 세 칸. AI가 실패해도 설명 기반 문구로 채운다
  let reasonSource: "ai" | "fallback" = "fallback";
  if (course) {
    let reasons: string[] | null = null;
    try { reasons = await aiReasons(b.useText || b.prefs ? b.text ?? "" : "", reasonInputs(course)); if (reasons) reasonSource = "ai"; }
    catch (e) { console.error("추천 이유 생성 실패, 설명으로 대체", e); }
    fillReasons(course, reasons);
  }
  return Response.json({ prefs: { ...prefs, startId }, source, reasonSource, count: all.length, course });
}
