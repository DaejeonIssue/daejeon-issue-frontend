import type { Course, Prefs } from "./types";

// 서버(page.tsx)와 클라이언트(Home.tsx)가 같이 쓰는 값. "use client" 파일에서 export한 값은 서버에서 쓸 수 없어 따로 둔다

export interface PlanResult { prefs: Prefs & { startId: string }; source: "ai" | "keyword"; reasonSource?: "ai" | "fallback"; count: number; course: Course | null;
  /** 반납지를 말했지만 못 맞춘 이유. unknown = 위치를 못 찾음, far = 출발지에서 너무 멀어 10km 안 코스가 없음(km = 출발→반납 거리) */
  endIssue?: { said: string; reason: "unknown" | "far"; km?: number; options?: { id: string; name: string }[] };
  /** 목표 거리 안에 코스가 없어 서버가 거리를 늘렸으면 처음 값과 늘린 값 (답장에서 알린다) */
  grewKm?: { from: number; to: number } }

export const DEFAULT_TEXT = "대전역에서 출발해요. 성심당은 너무 붐벼서 피하고 싶고, 칼국수 먹고 빵집 들렀다가 옛날 건물 구경하고 싶어요.";

/** POST /api/replan 응답. course가 null이면 코스를 바꾸지 않았다(reply에 이유). restart면 새 코스를 처음부터 짠다 */
export interface ReplanResult { course: Course | null; reply: string; source: "ai" | "keyword"; restart?: boolean }
