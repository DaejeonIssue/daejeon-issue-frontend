import type { Course, Prefs } from "./types";

// 서버(page.tsx)와 클라이언트(Home.tsx)가 같이 쓰는 값. "use client" 파일에서 export한 값은 서버에서 쓸 수 없어 따로 둔다

export interface PlanResult { prefs: Prefs & { startId: string }; source: "ai" | "keyword"; reasonSource?: "ai" | "fallback"; count: number; course: Course | null }

export const DEFAULT_TEXT = "대전역에서 출발해요. 성심당은 너무 붐벼서 피하고 싶고, 칼국수 먹고 빵집 들렀다가 옛날 건물 구경하고 싶어요.";
