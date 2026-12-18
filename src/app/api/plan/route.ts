import places from "@/data/places.json";
import stations from "@/data/stations.json";
import { aiPrefs, aiReasons, resolveStart } from "@/lib/aiPrefs";
import { fillReasons, reasonInputs } from "@/lib/reasons";
import { planCourses, snapSpots } from "@/lib/engine";
import { keywordPrefs } from "@/lib/keywordPrefs";
import type { Place, Prefs, Station } from "@/lib/types";

const P = places as Place[];
const S = stations as Record<string, Station>;
const SIGHTS = new Set(P.filter((p) => p.slot === "볼거리").map((p) => p.id));

interface Body { text?: string; startId?: string; targetKm?: number; spots?: number; seed?: number; skip?: string[]; useText?: boolean; prefs?: Prefs }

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
  // 들를 곳 수(3·5·7): 문장에 "7곳", "여러 군데"가 있으면 그것, 아니면 화면에서 고른 값
  const said = b.useText ? keywordPrefs(b.text ?? "", targetKm).spots : undefined;
  prefs.spots = snapSpots(said ?? b.spots ?? prefs.spots);
  // AI 없이 키워드로 읽을 때도 "OO에서 출발"이면 그곳 옆 대여소를 찾아본다
  if (b.useText && source === "keyword" && !prefs.startId) {
    const m = (b.text ?? "").match(/([가-힣A-Za-z0-9]+?)\s*(?:에서|부터)\s*(?:출발|시작)/);
    if (m) prefs.startId = resolveStart(m[1]);
  }
  const picked = b.startId && S[b.startId] ? b.startId : undefined;
  const startId = (b.useText && prefs.startId) || picked || "ST0065";
  // "다른 코스"는 앞서 본 코스의 식사·카페를 빼고 새 가게로 짠다 (가게가 수천 곳이라 충분하다).
  // 볼거리는 37곳뿐이라 다시 나와도 된다. 빼고 나서 코스가 없으면 빼지 않고 다시 찾는다
  const skip = new Set(b.skip ?? []);
  const seenShops = [...skip].flatMap((k) => k.split("-")).filter((id) => !SIGHTS.has(id) && id !== prefs.mustVisit);
  let all = planCourses(P, S, startId, prefs, { seed: b.seed, exclude: seenShops });
  if (!all.length && seenShops.length) all = planCourses(P, S, startId, prefs, { seed: b.seed });
  // 들를 곳이 많아 목표 거리 안에 코스가 안 나오면 거리를 한 단계씩 늘려 본다
  for (const km of [5, 8, 10]) {
    if (all.length || km <= prefs.targetKm) continue;
    prefs.targetKm = km;
    all = planCourses(P, S, startId, prefs, { seed: b.seed });
  }
  const course = all.find((c) => !skip.has(c.key)) ?? all[0] ?? null;

  // 추천 이유 한 줄: 들를 곳마다. AI가 실패해도 설명 기반 문구로 채운다
  let reasonSource: "ai" | "fallback" = "fallback";
  if (course) {
    let reasons: string[] | null = null;
    try { reasons = await aiReasons(b.useText || b.prefs ? b.text ?? "" : "", reasonInputs(course)); if (reasons) reasonSource = "ai"; }
    catch (e) { console.error("추천 이유 생성 실패, 설명으로 대체", e); }
    fillReasons(course, reasons);
  }
  return Response.json({ prefs: { ...prefs, startId }, source, reasonSource, count: all.total, course });
}
