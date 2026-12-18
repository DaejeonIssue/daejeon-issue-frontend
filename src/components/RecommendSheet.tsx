"use client";
import { useCallback, useEffect, useState } from "react";
import s from "@/app/page.module.css";
import { nearestStarts, startName } from "@/lib/starts";
import type { Course, Prefs } from "@/lib/types";
import { receiptBonus } from "@/lib/verify";

export interface RecommendResult { prefs: Prefs & { startId: string }; source: "keyword"; reasonSource?: "ai" | "fallback"; count: number; courses: Course[] }

/** 영수증까지 모두 인증하면 받을 수 있는 최대 포인트 */
export const maxPoints = (c: Course) => c.points + c.stops.reduce((a, x) => a + (x.kind === "식사" || x.kind === "카페·디저트" ? receiptBonus(x.points) : 0), 0);

const EMOJI: Record<string, string> = { 식사: "🍚", "카페·디저트": "☕", 볼거리: "📍" };
const hidden = (c: Course) => c.stops.filter((x) => /숨은/.test(x.tier)).length;

/**
 * 내 위치 기반 추천 코스 리스트: 위치 → 가장 가까운 타슈 대여소 → 서로 다른 코스 3개(1코스·2코스·3코스).
 * 위치를 못 쓰면 지금 출발 대여소 기준으로 추천한다
 */
export default function RecommendSheet({ startId, target, spots, prefs, onPick, onClose }: {
  startId: string; target: number; spots: number; prefs?: Prefs;
  onPick: (r: RecommendResult, c: Course) => void; onClose: () => void;
}) {
  const [state, setState] = useState<"locating" | "loading" | "ready" | "error">("locating");
  const [note, setNote] = useState("");
  const [res, setRes] = useState<RecommendResult | null>(null);

  const load = useCallback(async (id: string, why: string) => {
    setState("loading"); setNote(why);
    try {
      const r = (await fetch("/api/recommend", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ startId: id, targetKm: target, spots, prefs }),
      }).then((x) => x.json())) as RecommendResult;
      setRes(r); setState("ready");
    } catch {
      setState("error"); setNote("추천 코스를 불러오지 못했어요. 다시 눌러 주세요.");
    }
  }, [target, spots, prefs]);

  const locate = useCallback(() => {
    if (!navigator.geolocation) { load(startId, `위치를 쓸 수 없어 ${startName(startId)} 기준으로 골랐어요.`); return; }
    setState("locating"); setNote("");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const [n] = nearestStarts(p.coords.latitude, p.coords.longitude, 1);
        // 대전 밖(가장 가까운 대여소가 4km 넘음)이면 지금 출발지로 추천
        if (!n || n.m > 4000) load(startId, `대전 밖이라 ${startName(startId)} 기준으로 골랐어요.`);
        else load(n.id, `내 위치에서 가장 가까운 ${n.name} 대여소(${n.m >= 1000 ? `${(n.m / 1000).toFixed(1)}km` : `${n.m}m`})에서 출발해요.`);
      },
      () => load(startId, `위치 권한이 없어 ${startName(startId)} 기준으로 골랐어요.`),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  }, [load, startId]);

  // 시트를 열면 바로 내 위치부터 찾는다
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { locate(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const busy = state === "locating" || state === "loading";

  return (
    <div className={s.backdrop} onClick={onClose}>
      <div className={s.modal} role="dialog" aria-label="내 주변 추천 코스" onClick={(e) => e.stopPropagation()}>
        <div className={s.grab} aria-hidden />
        <h2>내 주변 추천 코스</h2>
        {busy ? (
          <p className={s.recLoad} role="status"><span className={s.spinner} aria-hidden />{state === "locating" ? "내 위치를 찾는 중이에요…" : "가까운 코스를 고르는 중이에요…"}</p>
        ) : (
          <>
            {note && <p className={s.small}>📍 {note}</p>}
            {res && !res.courses.length && <p className={s.small}>이 근처에서는 조건에 맞는 코스를 못 찾았어요. 출발지를 바꿔 보세요.</p>}
            <ol className={s.recList}>
              {res?.courses.map((c, i) => (
                <li key={c.key}>
                  <button className={s.recCard} onClick={() => onPick(res, c)}>
                    <span className={s.recHead}>
                      <b>{i + 1}코스</b>
                      <span>{(c.meters / 1000).toFixed(1)}km · {c.minutes}분</span>
                      {hidden(c) > 0 && <span className={`${s.tag} ${s.hid}`}>숨은 가게 {hidden(c)}</span>}
                    </span>
                    <span className={s.recStops}>
                      {c.stops.slice(1, -1).map((x) => `${EMOJI[x.kind] ?? ""} ${x.name}`).join(" → ")}
                    </span>
                    <span className={s.recPts}>최대 <b>{maxPoints(c)}P</b> <small>(위치 인증만 {c.points}P)</small></span>
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}
        <div className={s.row}>
          <button className={s.ghostBtn} style={{ flex: 1 }} disabled={busy} onClick={locate}>📍 내 위치로 다시 찾기</button>
          <button className={s.ghost} onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}
