import places from "@/data/places.json";
import stations from "@/data/stations.json";
import { planCourses } from "@/lib/engine";
import { keywordPrefs } from "@/lib/keywordPrefs";
import { fillReasons } from "@/lib/reasons";
import type { Place, Station } from "@/lib/types";
import { DEFAULT_TEXT, type PlanResult } from "@/lib/planResult";
import Home from "./Home";

// 첫 화면 코스는 AI 없이 키워드 규칙으로 서버에서 바로 만든다.
// 장소 4천여 곳 데이터는 서버에만 두고 브라우저에는 코스 하나만 보낸다
function initialPlan(text: string): PlanResult {
  const prefs = keywordPrefs(text, 5);
  const startId = prefs.startId ?? "ST0065";
  const all = planCourses(places as Place[], stations as Record<string, Station>, startId, prefs);
  if (all[0]) fillReasons(all[0]);
  return { prefs: { ...prefs, startId }, source: "keyword", count: all.total, course: all[0] ?? null };
}

export default function Page() {
  return <Home initial={initialPlan(DEFAULT_TEXT)} />;
}
