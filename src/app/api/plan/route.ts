import places from "@/data/places.json";
import stations from "@/data/stations.json";
import { aiPrefs, aiReasons, resolveEnd, resolveStart, suggestEnds } from "@/lib/aiPrefs";
import { fillReasons, reasonInputs } from "@/lib/reasons";
import { haversine, planCourses, RULES, snapSpots } from "@/lib/engine";
import { keywordPrefs } from "@/lib/keywordPrefs";
import type { PlanResult } from "@/lib/planResult";
import type { Place, Prefs, Station } from "@/lib/types";

const P = places as Place[];
const S = stations as Record<string, Station>;
const SIGHTS = new Set(P.filter((p) => p.slot === "볼거리").map((p) => p.id));

interface Body { history?: string[]; text?: string; startId?: string; targetKm?: number; spots?: number; seed?: number; skip?: string[]; useText?: boolean; prefs?: Prefs }

export async function POST(req: Request) {
  const b = (await req.json()) as Body;
  const targetKm = b.targetKm ?? 5;
  // 같은 대화에서 앞서 한 말 (후속 요청이 앞 조건을 이어받게 한다). 최근 4개만
  const history = (b.history ?? []).filter((t) => typeof t === "string" && t.trim()).slice(-4);
  let prefs: Prefs | null = null;
  let source: "ai" | "keyword" = "keyword";
  if (b.text && b.useText) {
    try { prefs = await aiPrefs(b.text, targetKm, history); if (prefs) source = "ai"; }
    catch (e) { console.error("AI 조건 추출 실패, 키워드로 대체", e); }
  }
  // "다른 코스"·거리·출발지 변경은 앞서 만든 조건을 그대로 이어 쓴다 (AI를 다시 부르지 않음)
  if (!b.useText && b.prefs) prefs = { ...b.prefs, startId: undefined };
  // 키워드로 읽을 때는 앞서 한 말까지 합쳐서 읽는다 (출발지 등은 이번 문장 것이 우선)
  const said = b.useText ? [...history, b.text ?? ""].join("\n") : "";
  prefs ??= keywordPrefs(said, targetKm);
  if (!b.useText) prefs.targetKm = targetKm;
  // 들를 곳 수(3·5·7): 문장에 "7곳", "여러 군데"가 있으면 그것, 아니면 화면에서 고른 값
  const saidSpots = b.useText ? keywordPrefs(b.text ?? "", targetKm).spots : undefined;
  prefs.spots = snapSpots(saidSpots ?? b.spots ?? prefs.spots);
  // AI 없이 키워드로 읽을 때도 "OO에서 출발", "OO에서 반납/OO까지"면 그곳 옆 대여소를 찾아본다. 이번 문장 → 앞선 말 순
  if (b.useText && source === "keyword") {
    const texts = [b.text ?? "", ...[...history].reverse()];
    const find = (re: RegExp) => texts.map((t) => t.match(re)?.[1]).find(Boolean);
    // "A에서 B까지 / A에서 B로 가는" → 출발 A, 반납 B
    const pair = texts.map((t) => t.match(/([가-힣A-Za-z0-9]+?)\s*(?:에서|부터)\s+([가-힣A-Za-z0-9]+?)\s*(?:까지|으로 가|로 가)/)).find(Boolean);
    const st = find(/([가-힣A-Za-z0-9]+?)\s*(?:에서|부터)\s*(?:출발|시작)/) ?? pair?.[1];
    const sid = st && resolveStart(st);
    if (sid) prefs.startId = sid;
    const en = pair?.[2] ?? find(/([가-힣A-Za-z0-9]+?)\s*(?:근처|부근|쪽)?\s*(?:에서|까지)\s*(?:반납|도착|끝|마무리)/)
      ?? find(/(?<![0-9A-Za-z])([가-힣][가-힣A-Za-z0-9]*?)\s*까지/);
    const e = en && resolveEnd(en);
    if (en) prefs.endSaid = en;
    if (e) Object.assign(prefs, e);
  }
  const picked = b.startId && S[b.startId] ? b.startId : undefined;
  const startId = (b.useText && prefs.startId) || picked || "ST0065";
  // "다른 코스"는 앞서 본 코스의 식사·카페를 빼고 새 가게로 짠다 (가게가 수천 곳이라 충분하다).
  // 볼거리는 37곳뿐이라 다시 나와도 된다. 빼고 나서 코스가 없으면 빼지 않고 다시 찾는다
  const skip = new Set(b.skip ?? []);
  const seenShops = [...skip].flatMap((k) => k.split("-")).filter((id) => !SIGHTS.has(id) && id !== prefs.mustVisit);
  // 거리를 늘렸는지 화면에 알리려고 처음 목표 거리를 기억해 둔다
  const askedKm = prefs.targetKm;
  // 반납지가 출발지 바로 옆이면(같은 대여소) 반납지 없이 한 바퀴 도는 것과 같다
  if (prefs.endId === startId && !prefs.endPlace) prefs.endId = undefined;
  let all = planCourses(P, S, startId, prefs, { seed: b.seed, exclude: seenShops });
  if (!all.length && seenShops.length) all = planCourses(P, S, startId, prefs, { seed: b.seed });
  // 들를 곳이 많거나 반납지가 멀어 목표 거리 안에 코스가 안 나오면 거리를 한 단계씩 늘려 본다
  const grow = () => {
    for (const km of [5, 8, 10]) {
      if (all.length || km <= prefs.targetKm) continue;
      prefs.targetKm = km;
      all = planCourses(P, S, startId, prefs, { seed: b.seed });
    }
  };
  grow();
  // 반납지를 말했지만 맞추지 못한 경우
  // - 위치를 못 찾음: 반납지 없이 짜고 화면에서 이유를 알린다
  // - 너무 멀어 10km 안 코스가 없음: 코스를 만들지 않고 화면에서 "들를 곳 줄이기 / 목적지 빼기"를 고르게 한다 (반납지는 prefs에 남겨 둔다)
  let endIssue: PlanResult["endIssue"];
  if (prefs.endId && !all.length) {
    const e = S[prefs.endId], s0 = S[startId];
    endIssue = { said: prefs.endSaid ?? e.name, reason: "far", km: Math.round((haversine([s0.lat, s0.lng], [e.lat, e.lng]) * RULES.road) / 100) / 10 };
  } else if (b.useText && prefs.endSaid && !prefs.endId) {
    // 비슷한 이름의 대여소를 골라 반납지로 쓸 수 있게 후보를 같이 보낸다
    endIssue = { said: prefs.endSaid, reason: "unknown", options: suggestEnds(prefs.endSaid) };
    prefs.endSaid = undefined; // 못 찾은 반납지는 다음 "다른 코스"에 이어 가지 않는다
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
  const grewKm = course && prefs.targetKm > askedKm ? { from: askedKm, to: prefs.targetKm } : undefined;
  return Response.json({ prefs: { ...prefs, startId }, source, reasonSource, count: all.total, course, endIssue, grewKm });
}
