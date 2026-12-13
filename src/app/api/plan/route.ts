import places from "@/data/places.json";
import stations from "@/data/stations.json";
import { aiPrefs } from "@/lib/aiPrefs";
import { planCourses } from "@/lib/engine";
import { keywordPrefs } from "@/lib/keywordPrefs";
import type { Place, Prefs, Station } from "@/lib/types";

const P = places as Place[];
const S = stations as Record<string, Station>;

interface Body { text?: string; startId?: string; targetKm?: number; seed?: number; skip?: string[]; useText?: boolean }

export async function POST(req: Request) {
  const b = (await req.json()) as Body;
  const targetKm = b.targetKm ?? 5;
  let prefs: Prefs | null = null;
  let source: "ai" | "keyword" = "keyword";
  if (b.text && b.useText) {
    try { prefs = await aiPrefs(b.text, targetKm); if (prefs) source = "ai"; }
    catch (e) { console.error("AI 조건 추출 실패, 키워드로 대체", e); }
  }
  prefs ??= keywordPrefs(b.useText ? b.text ?? "" : "", targetKm);
  if (!b.useText) prefs.targetKm = targetKm;
  const startId = (b.useText && prefs.startId) || b.startId || "ST0065";
  const all = planCourses(P, S, startId, prefs, { seed: b.seed });
  const skip = new Set(b.skip ?? []);
  const course = all.find((c) => !skip.has(c.key)) ?? all[0] ?? null;
  return Response.json({ prefs: { ...prefs, startId }, source, count: all.length, course });
}
