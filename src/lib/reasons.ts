import type { Course } from "./types";

// 추천 이유에 쓰는 공용 타입과 AI 없이 만드는 대체 문구. 클라이언트에서도 쓰므로 SDK를 import하지 않는다.

export interface ReasonInput {
  kind: string;
  name: string;
  tier: string;
  sub: string;
  desc: string;
  nextM?: number; // 다음 칸까지 거리(m)
}

/** AI 없이 만드는 추천 이유: 설명을 그대로 쓰되 등급에 따라 한마디 붙인다 */
export function reasonFallback(s: ReasonInput): string {
  const tail = s.tier === "숨은 검증" && !/백년가게/.test(s.desc) ? " · 오래 이어 온 공인 가게" : s.tier === "숨은 일반" ? " · 관광객이 덜 찾는 동네 가게" : "";
  return (s.desc || s.sub) + tail;
}

/** 코스의 식사·카페·볼거리 세 칸을 추천 이유 입력으로 바꾼다 */
export function reasonInputs(course: Course): [ReasonInput, ReasonInput, ReasonInput] {
  return [1, 2, 3].map((i) => {
    const s = course.stops[i];
    return { kind: s.kind, name: s.name, tier: s.tier, sub: s.sub, desc: s.desc ?? "", nextM: course.legs[i] };
  }) as [ReasonInput, ReasonInput, ReasonInput];
}

/** 대체 문구로 세 칸을 채운다 (AI 결과가 있으면 그것을 쓴다) */
export function fillReasons(course: Course, reasons?: string[] | null) {
  reasonInputs(course).forEach((m, j) => { course.stops[j + 1].reason = reasons?.[j] ?? reasonFallback(m); });
}
