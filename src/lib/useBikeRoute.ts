"use client";
import { useEffect, useState } from "react";
import type { BikeRoute } from "./bikeRoute";
import { RULES } from "./engine";
import type { Course } from "./types";

/**
 * 코스가 바뀌면 /api/route로 자전거 길 경로를 받아, 거리·시간을 실제 경로 기준으로 바꾼 코스를 돌려준다.
 * 경로를 못 받으면(키 없음, 실패, 받는 중) 원래 코스(직선×1.3)를 그대로 쓴다.
 */
/** 지도 아래에 보여 줄 경로 상태: 받는 중, 자전거 길, 직선(이유) */
export type RouteState = { kind: "loading" } | { kind: "bike" } | { kind: "line"; reason: string };

export function useBikeRoute(course: Course | null | undefined): { course: Course | null; route: BikeRoute | null; state: RouteState } {
  const [got, setGot] = useState<{ key: string; route: BikeRoute | null; reason?: string } | null>(null);
  const key = course?.key ?? "";
  const pts = course ? JSON.stringify(course.stops.map((s) => [s.lat, s.lng])) : "";
  useEffect(() => {
    if (!pts) return;
    const ac = new AbortController();
    fetch("/api/route", { method: "POST", headers: { "content-type": "application/json" }, body: `{"points":${pts}}`, signal: ac.signal })
      .then((r) => r.json() as Promise<{ route: BikeRoute | null; reason?: string }>)
      .then((j) => setGot({ key, route: j.route, reason: j.reason }))
      .catch((e: unknown) => { if (!ac.signal.aborted) setGot({ key, route: null, reason: `경로 요청 실패: ${String(e)}` }); });
    return () => ac.abort();
  }, [key, pts]);
  const mine = got && got.key === key ? got : null;
  const route = mine?.route ?? null;
  if (!course) return { course: null, route: null, state: { kind: "loading" } };
  if (!mine) return { course, route: null, state: { kind: "loading" } };
  if (!route || route.legs.length !== course.legs.length) return { course, route: null, state: { kind: "line", reason: mine.reason ?? "경로 없음" } };
  return {
    state: { kind: "bike" },
    course: { ...course, legs: route.legs, meters: route.meters, minutes: Math.round((route.meters / 1000 / RULES.bikeKmh) * 60) },
    route,
  };
}
