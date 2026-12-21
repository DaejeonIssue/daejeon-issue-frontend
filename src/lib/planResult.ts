import type { Course, Prefs } from "./types";

// 서버(page.tsx)와 클라이언트(Home.tsx)가 같이 쓰는 값. "use client" 파일에서 export한 값은 서버에서 쓸 수 없어 따로 둔다

export interface PlanResult { prefs: Prefs & { startId: string }; source: "ai" | "keyword"; reasonSource?: "ai" | "fallback"; count: number; course: Course | null;
  /** 반납지를 말했지만 못 맞춘 이유. unknown = 위치를 못 찾음, far = 출발지에서 너무 멀어 10km 안 코스가 없음(km = 출발→반납 거리) */
  endIssue?: { said: string; reason: "unknown" | "far"; km?: number; options?: { id: string; name: string }[] };
  /** 목표 거리 안에 코스가 없어 서버가 거리를 늘렸으면 처음 값과 늘린 값 (답장에서 알린다) */
  grewKm?: { from: number; to: number };
  /** 꼭 갈 가게가 없거나 원한 곳을 하나도 못 맞춰서, 다른 곳으로 바꾼 코스를 만들기 전에 묻는다 (course는 null) */
  consent?: { missing: string[] };
  /** "N km 절대 넘지 마"를 못 지켜 코스를 만들지 않았다. needKm = 이 거리면 됨, roadKm = 자전거 길로 잰 가장 짧은 후보,
   *  directKm = 출발→반납 거리, noEndOk/fewerOk = 반납지를 빼거나 3곳으로 줄이면 limit 안에 됨 */
  kmIssue?: { limit: number; needKm?: number; roadKm?: number; directKm?: number; noEndOk?: boolean; fewerOk?: boolean };
  /** 자전거 길로 재니 목표 거리를 넘는다 (거리 제한을 꼭 지키라고 하진 않았을 때) */
  overKm?: { target: number; km: number } }

export const DEFAULT_TEXT = "대전역에서 출발해요. 성심당은 너무 붐벼서 피하고 싶고, 칼국수 먹고 빵집 들렀다가 옛날 건물 구경하고 싶어요.";

/** POST /api/replan 응답. course가 null이면 코스를 바꾸지 않았다(reply에 이유). restart면 새 코스를 처음부터 짠다 */
export interface ReplanResult { course: Course | null; reply: string; source: "ai" | "keyword"; restart?: boolean }
