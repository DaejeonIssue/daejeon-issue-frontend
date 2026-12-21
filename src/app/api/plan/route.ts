import places from "@/data/places.json";
import stations from "@/data/stations.json";
import { aiPrefs, aiReasons, cleanUnmet, findShop, nearestBranch, resolveEnd, resolveStart, suggestEnds } from "@/lib/aiPrefs";
import { fillReasons, reasonInputs } from "@/lib/reasons";
import { haversine, planCourses, RULES, snapSpots } from "@/lib/engine";
import { keywordPrefs, mustSaidOf } from "@/lib/keywordPrefs";
import { bikeRoute } from "@/lib/ors";
import type { PlanResult } from "@/lib/planResult";
import type { Course, Place, Prefs, Station } from "@/lib/types";

const P = places as Place[];
const S = stations as Record<string, Station>;
const SIGHTS = new Set(P.filter((p) => p.slot === "볼거리").map((p) => p.id));

/**
 * 코스 거리를 자전거 길(ORS) 기준으로 바꾼다. 채팅 답장과 지도(같은 좌표로 /api/route를 다시 부르면 캐시에서 같은 값)가 같은 거리를 말하게.
 * 키가 없거나 실패하면 false (엔진 거리 = 직선×1.3 그대로)
 */
async function roadKm(c: Course): Promise<boolean> {
  try {
    const r = await bikeRoute(c.stops.map((x) => [x.lat, x.lng]));
    if (!r || r.legs.length !== c.legs.length) return false;
    c.legs = r.legs; c.meters = r.meters; c.minutes = Math.round((r.meters / 1000 / RULES.bikeKmh) * 60); c.routed = true;
    return true;
  } catch (e) {
    console.error("자전거 길 거리 실패, 엔진 거리로 답함:", e instanceof Error ? e.message.slice(0, 200) : e);
    return false;
  }
}

const HERE = /(내|제|나의|저의)\s*(현재\s*)?위치|현재\s*위치|(지금|현재)\s*(내가|제가)?\s*(있는|존재하는|계신|서\s*있는)\s*(곳|데|자리|위치)|(내가|제가)\s*(지금\s*)?(있는|존재하는|서\s*있는)\s*(곳|데|자리)|여기\s*(서|에서|부터)|이곳\s*에서|이\s*근처\s*에서/;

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
  if (b.useText) {
    // AI가 놓쳐도 "3km 절대 넘지 마", "맛집만/카페 빼고"는 키워드로 한 번 더 잡는다
    const kw = keywordPrefs(b.text ?? "", targetKm);
    if (kw.strictKm && !prefs.strictKm) { prefs.strictKm = true; prefs.targetKm = kw.targetKm; }
    if (kw.exclude?.length && !prefs.exclude?.length) prefs.exclude = kw.exclude;
    // AI 없이 읽을 때 "OO만 꼭 들르고": 데이터에 있으면 꼭 갈 곳, 없으면 바꾸기 전에 묻는다
    if (source === "keyword" && !prefs.mustVisit) {
      const said = mustSaidOf(b.text ?? "");
      const shop = said ? findShop(said) : undefined;
      const sight = said && !shop ? P.find((p) => p.slot === "볼거리" && p.name.includes(said)) : undefined;
      if (shop) prefs.mustVisit = shop.id;
      // 볼거리(피규어샵 같은 취향 장소 포함)를 꼭 가겠다고 하면 꼭 갈 곳으로 넣는다
      else if (sight) prefs.mustVisit = sight.id;
      else if (said) prefs.mustMissing = said;
    }
  }
  // 뺀 종류의 취향은 지운다 ("카페는 빼고"의 "카페"가 카페 취향으로 잡히지 않게)
  const ex = new Set(prefs.exclude ?? []);
  if (ex.has("식사")) prefs.food = [];
  if (ex.has("카페·디저트")) prefs.cafe = [];
  if (ex.has("볼거리")) prefs.sight = [];
  // 들를 곳 수·거리 같은 조건은 "추천할 수 없는 곳"이 아니다
  if (prefs.unmet) prefs.unmet = cleanUnmet(prefs.unmet);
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
  // "내 위치에서", "지금 있는 곳에서", "여기서" 출발은 화면이 보낸 출발지(앱 시작 때 잡은 내 위치 옆 대여소)를 쓴다.
  // AI가 앞선 말의 출발지를 이어받거나 "곳" 같은 말을 대여소로 잘못 찾지 않게 문장 출발지를 지운다
  if (b.useText && HERE.test(b.text ?? "")) prefs.startId = undefined;
  const picked = b.startId && S[b.startId] ? b.startId : undefined;
  const startId = (b.useText && prefs.startId) || picked || "ST0065";
  // 꼭 갈 가게가 지점이 여러 곳이면(성심당 등) 출발지에서 가장 가까운 지점으로
  if (b.useText && prefs.mustVisit) prefs.mustVisit = nearestBranch(prefs.mustVisit, S[startId].lat, S[startId].lng, [...history, b.text ?? ""].join(" "));
  // 꼭 가겠다고 한 가게가 없거나, 원한 곳을 하나도 못 맞추면: 다른 곳으로 바꾼 코스를 만들기 전에 묻는다
  const matchable = !!(prefs.food.length || prefs.cafe.length || prefs.sight.length || prefs.mustVisit);
  if (prefs.mustMissing || (prefs.unmet?.length && !matchable)) {
    return Response.json({ prefs: { ...prefs, startId }, source, count: 0, course: null, consent: { missing: prefs.mustMissing ? [prefs.mustMissing] : prefs.unmet! } } satisfies PlanResult);
  }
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
  // "3km 절대 넘지 마"면 거리를 늘리지 않는다 (못 지키면 아래에서 코스 없이 묻는다)
  // 이번 문장에서 거리를 직접 말했으면("2~3km", "5km 코스") 말없이 늘리지 않고 늘릴지 묻는다
  const saidKm = b.useText && /\d+(?:\.\d+)?\s*(?:km|킬로)/i.test(b.text ?? "");
  if (!prefs.strictKm && !saidKm) grow();
  // 반납지를 말했지만 맞추지 못한 경우
  // - 위치를 못 찾음: 반납지 없이 짜고 화면에서 이유를 알린다
  // - 너무 멀어 10km 안 코스가 없음: 코스를 만들지 않고 화면에서 "들를 곳 줄이기 / 목적지 빼기"를 고르게 한다 (반납지는 prefs에 남겨 둔다)
  let endIssue: PlanResult["endIssue"];
  let kmIssue: PlanResult["kmIssue"];
  const tryWith = (p: Prefs) => planCourses(P, S, startId, p, { seed: b.seed, limit: 1 }).length > 0;
  /** 거리를 꼭 지키라고 했는데 못 지킬 때: 몇 km면 되는지, 반납지를 빼거나 곳 수를 줄이면 되는지 같이 알려 준다 */
  const strictIssue = (roadKm?: number): PlanResult["kmIssue"] => {
    const limit = prefs.targetKm;
    const needKm = [5, 8, 10].find((km) => km > Math.max(limit, roadKm ?? 0) && tryWith({ ...prefs, targetKm: km }));
    const e = prefs.endId ? S[prefs.endId] : undefined, s0 = S[startId];
    return {
      limit, needKm, roadKm,
      directKm: e ? Math.round((haversine([s0.lat, s0.lng], [e.lat, e.lng]) * RULES.road) / 100) / 10 : undefined,
      noEndOk: e && !roadKm ? tryWith({ ...prefs, endId: undefined, endPlace: undefined }) : undefined,
      fewerOk: (prefs.spots ?? 3) > 3 && !roadKm ? tryWith({ ...prefs, spots: 3 }) : undefined,
    };
  };
  if ((prefs.strictKm || saidKm) && !all.length) {
    kmIssue = strictIssue();
  } else if (prefs.endId && !all.length) {
    const e = S[prefs.endId], s0 = S[startId];
    endIssue = { said: prefs.endSaid ?? e.name, reason: "far", km: Math.round((haversine([s0.lat, s0.lng], [e.lat, e.lng]) * RULES.road) / 100) / 10 };
  } else if (b.useText && prefs.endSaid && !prefs.endId) {
    // 비슷한 이름의 대여소를 골라 반납지로 쓸 수 있게 후보를 같이 보낸다
    endIssue = { said: prefs.endSaid, reason: "unknown", options: suggestEnds(prefs.endSaid) };
    prefs.endSaid = undefined; // 못 찾은 반납지는 다음 "다른 코스"에 이어 가지 않는다
  }
  // 자전거 길로 재면 엔진 거리(직선×1.3)보다 길 수 있다. 위쪽 후보 몇 개를 실제 길로 재서 목표 거리 안인 코스를 고른다.
  // 거리를 꼭 지키라고 했는데 모두 넘으면 코스를 만들지 않고 묻는다. 아니면 가장 좋은 코스를 쓰고 넘는다고 알린다
  let course: Course | null = null;
  let overKm: PlanResult["overKm"];
  const cands = [...all.filter((c) => !skip.has(c.key)), ...all.filter((c) => skip.has(c.key))].slice(0, 3);
  let shortest = Infinity;
  for (const c of cands) {
    if (!(await roadKm(c))) { course ??= c; break; } // 경로를 못 받으면 엔진 거리로 (더 불러도 마찬가지)
    shortest = Math.min(shortest, c.meters);
    if (c.meters <= prefs.targetKm * 1000) { course = c; break; }
    course ??= c;
  }
  if (course?.routed && course.meters > prefs.targetKm * 1000) {
    const km = Math.round(shortest / 100) / 10;
    if (prefs.strictKm) { kmIssue = strictIssue(km); course = null; }
    else overKm = { target: prefs.targetKm, km: Math.round(course.meters / 100) / 10 };
  }

  // 추천 이유 한 줄: 들를 곳마다. AI가 실패해도 설명 기반 문구로 채운다
  let reasonSource: "ai" | "fallback" = "fallback";
  if (course) {
    let reasons: string[] | null = null;
    try { reasons = await aiReasons(b.useText || b.prefs ? b.text ?? "" : "", reasonInputs(course)); if (reasons) reasonSource = "ai"; }
    catch (e) { console.error("추천 이유 생성 실패, 설명으로 대체", e); }
    fillReasons(course, reasons);
  }
  const grewKm = course && prefs.targetKm > askedKm ? { from: askedKm, to: prefs.targetKm } : undefined;
  return Response.json({ prefs: { ...prefs, startId }, source, reasonSource, count: all.total, course, endIssue, grewKm, kmIssue, overKm } satisfies PlanResult);
}
