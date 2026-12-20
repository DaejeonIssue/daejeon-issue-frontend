import type { PlanResult } from "./planResult";
import type { Course } from "./types";

/** 저장한 코스 (로그인이 없어서 이 브라우저 localStorage에만 둔다) */
export interface SavedCourse {
  key: string; // course.key (같은 코스는 한 번만 저장)
  savedAt: number;
  title: string; // 목록에 보일 이름: 출발 대여소 + 들를 곳 수
  course: Course;
  prefs: PlanResult["prefs"];
}

const KEY = "tashu-trip:saved-courses";
const MAX = 20;

export function loadSaved(): SavedCourse[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => x && x.key && x.course?.stops?.length) : [];
  } catch {
    return [];
  }
}

function write(list: SavedCourse[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 저장 공간이 없거나 사생활 보호 모드: 화면 목록만 바뀐다 */ }
}

/** 새로 저장하면 맨 앞에. 최대 20개까지 두고 오래된 것부터 지운다 */
export function addSaved(list: SavedCourse[], item: SavedCourse): SavedCourse[] {
  const next = [item, ...list.filter((x) => x.key !== item.key)].slice(0, MAX);
  write(next);
  return next;
}

export function removeSaved(list: SavedCourse[], key: string): SavedCourse[] {
  const next = list.filter((x) => x.key !== key);
  write(next);
  return next;
}
