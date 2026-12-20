import places from "@/data/places.json";
import stations from "@/data/stations.json";
import { aiReasons, aiReplan } from "@/lib/aiPrefs";
import { replanRest, RULES, spotScale, toStop, type ReplanSlot } from "@/lib/engine";
import { keywordReplan, type ReplanDirective } from "@/lib/keywordReplan";
import type { ReplanResult } from "@/lib/planResult";
import { reasonFallback, reasonInputs } from "@/lib/reasons";
import type { Course, Place, Prefs, Slot, Station, Stop } from "@/lib/types";

const P = places as Place[];
const S = stations as Record<string, Station>;
const BY_ID = new Map(P.map((p) => [p.id, p]));
const KM = [2, 3, 5, 8];

interface Body { text?: string; course?: Course; done?: number; prefs?: Prefs }

/**
 * 여행 중 남은 코스만 다시 짜기. 다녀온 칸(0..done-1)과 그 포인트는 그대로 두고,
 * 지금 칸부터 남은 들를 곳과 반납 대여소만 사용자의 말(AI 또는 키워드)에 맞춰 바꾼다
 */
export async function POST(req: Request) {
  const b = (await req.json()) as Body;
  const text = (b.text ?? "").trim();
  const course = b.course, done = b.done ?? 0, prefs = b.prefs;
  const out = (r: Omit<ReplanResult, "source"> & { source?: ReplanResult["source"] }) => Response.json({ source: "keyword", ...r } satisfies ReplanResult);
  if (!course || !prefs || !text) return out({ course: null, reply: "요청을 읽지 못했어요. 다시 한 번 말해 주세요." });
  const last = course.stops.length - 1;
  // 출발 전이거나 완주했으면 새 코스를 짜면 된다
  if (done < 1 || done > last) return out({ course: null, reply: "", restart: true });

  const rest = course.stops.slice(done, last); // 남은 들를 곳 (반납 칸 제외)
  const kinds = rest.map((x) => x.kind as Slot);
  const restM = course.legs.slice(done - 1).reduce((a, x) => a + x, 0);
  const endStop = course.stops[last];
  const endNow = Object.entries(S).find(([, st]) => st.name === endStop.name && Math.abs(st.lat - endStop.lat) < 1e-6 && Math.abs(st.lng - endStop.lng) < 1e-6)?.[0];

  let dir: ReplanDirective | null = null;
  let source: ReplanResult["source"] = "keyword";
  try {
    dir = await aiReplan({ text, done: course.stops.slice(0, done).map((x) => x.name), rest: rest.map((x) => ({ kind: x.kind, name: x.name, sub: x.sub })), end: endStop.name, restKm: restM / 1000, prefs });
    if (dir) source = "ai";
  } catch (e) { console.error("AI 재설계 실패, 키워드로 대체", e); }
  dir ??= keywordReplan(text, kinds);

  if (dir.restart) return out({ course: null, reply: dir.reply, restart: true, source });
  if (dir.cannot) return out({ course: null, reply: `${dir.cannot}\n다녀온 곳과 포인트는 그대로고, 남은 코스도 바꾸지 않았어요.`, source });
  if (!rest.length && !dir.newEnd) return out({ course: null, reply: "이제 반납만 남아서 바꿀 곳이 없어요. 반납 대여소로 가면 완주예요!", source });

  // AI 출력을 믿지 않고 정리: 없는 번호는 지우고, 같은 번호가 skip·keep 둘 다 있으면 skip
  const n = rest.length;
  const skip = new Set(dir.skip.filter((i) => i >= 1 && i <= n));
  const keep = new Set(dir.keep.filter((i) => i >= 1 && i <= n && !skip.has(i)));
  if (!skip.size && keep.size === n && !dir.newEnd) return out({ course: null, reply: "지금 남은 코스가 말씀하신 조건에 이미 맞아서 그대로 둘게요.", source });

  const order: ReplanSlot[] = [];
  rest.forEach((x, j) => {
    if (skip.has(j + 1)) return;
    const fixed = keep.has(j + 1) && x.id ? BY_ID.get(x.id) : undefined;
    order.push({ slot: x.kind as Slot, fixed });
  });
  const p2: Prefs = { ...prefs, food: dir.food ?? prefs.food, cafe: dir.cafe ?? prefs.cafe, sight: dir.sight ?? prefs.sight, avoidAnchor: dir.avoidAnchor ?? prefs.avoidAnchor };
  const kept = rest.filter((_, j) => keep.has(j + 1));
  const usedAnchors = [...course.stops.slice(0, done), ...kept].filter((x) => x.tier === "앵커").length;
  const snap = (km: number) => KM.reduce((a, k) => (Math.abs(k - km) < Math.abs(a - km) ? k : a));
  let maxM = Math.min(RULES.maxTotalM, dir.remainingKm ? snap(dir.remainingKm) * 1000 : Math.max(restM * 1.2, 2500));
  const from = course.stops[done - 1];
  const opts = {
    from, order, maxM, indoor: dir.indoor,
    endId: dir.newEnd ? undefined : prefs.endId,
    // 이미 다녀온 곳과 원래 남은 곳은 새로 고르지 않는다 (유지하는 칸은 fixed로 따로 들어간다)
    exclude: course.stops.map((x) => x.id).filter((x): x is string => !!x),
    excludeEnd: dir.newEnd && endNow ? [endNow] : [],
    anchors: p2.avoidAnchor ? 0 : Math.max(0, RULES.maxAnchor - usedAnchors),
  };
  // 못 찾으면 거리를 늘리고, 그래도 없으면 실내 조건을 푼다
  let r = replanRest(P, S, p2, opts);
  let note = "";
  while (!r && maxM < RULES.maxTotalM) { maxM = Math.min(RULES.maxTotalM, maxM * 1.6); r = replanRest(P, S, p2, { ...opts, maxM }); }
  if (!r && dir.indoor) { r = replanRest(P, S, p2, { ...opts, maxM, indoor: false }); if (r) note = "근처에 실내 볼거리가 없어 가까운 곳으로 골랐어요."; }
  if (!r) return out({ course: null, reply: "근처에서 조건에 맞는 곳을 찾지 못해 지금 코스를 그대로 둘게요. 조건을 조금 바꿔 다시 말해 주세요.", source });

  // 합치기: 다녀온 칸 그대로 + 남은 칸(유지한 칸은 원래 그대로, 새 칸은 새로) + 새 반납 대여소
  const scale = spotScale(Math.max(1, last - 1));
  const fresh = new Set<number>();
  const keptById = new Map(kept.map((x) => [x.id, x]));
  const mid: Stop[] = r.picks.map((p, j) => {
    const k = keptById.get(p.id);
    if (k && order[j].fixed) return k;
    fresh.add(done + j);
    return toStop(p, S, scale);
  });
  const end: Stop = { kind: "도착", name: r.end.name, sub: "타슈 반납 대여소", tier: "도착", lat: r.end.lat, lng: r.end.lng, points: RULES.points["도착"] };
  const stops = [...course.stops.slice(0, done), ...mid, end];
  const legs = [...course.legs.slice(0, done - 1), ...r.legs.map(Math.round)];
  const meters = legs.reduce((a, x) => a + x, 0);
  const next: Course = {
    stops, legs, meters, minutes: Math.round((meters / 1000 / RULES.bikeKmh) * 60),
    points: stops.reduce((a, x) => a + x.points, 0),
    key: [...stops.slice(1, -1).map((x) => x.id), r.endId].join("-"), score: 0,
  };
  // 추천 이유: 새로 고른 칸만 다시 쓴다
  if (fresh.size) {
    let reasons: string[] | null = null;
    try { reasons = await aiReasons(text, reasonInputs(next)); } catch (e) { console.error("추천 이유 생성 실패, 설명으로 대체", e); }
    reasonInputs(next).forEach((m, j) => { if (fresh.has(j + 1)) next.stops[j + 1].reason = reasons?.[j] ?? reasonFallback(m); });
  }
  const names = [...mid.map((x) => x.name), `${end.name}에서 반납`].join(" → ");
  const reply = `${dir.reply}${note ? `\n${note}` : ""}\n\n남은 코스: ${names}\n다녀온 ${done}곳과 포인트는 그대로예요.`;
  return out({ course: next, reply, source });
}
