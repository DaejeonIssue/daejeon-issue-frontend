"use client";
import { useCallback, useState } from "react";
import CourseMap from "@/components/CourseMap";
import CourseMountain from "@/components/CourseMountain";
import VerifyBox from "@/components/VerifyBox";
import places from "@/data/places.json";
import stations from "@/data/stations.json";
import { planCourses } from "@/lib/engine";
import { keywordPrefs } from "@/lib/keywordPrefs";
import { fillReasons } from "@/lib/reasons";
import type { Course, Place, Prefs, Station } from "@/lib/types";
import { proofLabel, type Proof } from "@/lib/verify";
import s from "./page.module.css";

const STARTS = [
  ["ST0065", "대전역 (정동, 대한통운 건너편)"],
  ["ST1067", "중앙로역 3번출구 (성심당 앞)"],
  ["ST0043", "중구청역 1번출구"],
  ["ST0408", "서대전역"],
] as const;
const TARGETS = [3, 5, 8, 10];

interface PlanResult { prefs: Prefs & { startId: string }; source: "ai" | "keyword"; reasonSource?: "ai" | "fallback"; count: number; course: Course | null }

// 첫 화면은 서버 호출 없이 키워드 규칙으로 바로 그린다
function initialPlan(text: string): PlanResult {
  const prefs = keywordPrefs(text, 5);
  const startId = prefs.startId ?? "ST0065";
  const all = planCourses(places as Place[], stations as Record<string, Station>, startId, prefs);
  if (all[0]) fillReasons(all[0]);
  return { prefs: { ...prefs, startId }, source: "keyword", count: all.length, course: all[0] ?? null };
}

const DEFAULT_TEXT = "대전역에서 출발해요. 성심당은 너무 붐벼서 피하고 싶고, 칼국수 먹고 빵집 들렀다가 옛날 건물 구경하고 싶어요.";
const INITIAL = initialPlan(DEFAULT_TEXT);

export default function Home() {
  const [text, setText] = useState(DEFAULT_TEXT);
  const [startId, setStartId] = useState<string>("ST0065");
  const [target, setTarget] = useState(5);
  const [res, setRes] = useState<PlanResult | null>(INITIAL);
  const [seen, setSeen] = useState<string[]>(INITIAL.course ? [INITIAL.course.key] : []);
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [proofs, setProofs] = useState<Proof[]>([]);
  // 시연 모드: 위치 확인 없이 인증 (발표장이 원도심이 아니라서). 영수증 인증은 시연 모드에서도 실제 AI로 확인한다
  const [demo, setDemo] = useState(false);
  // 언덕 길 화면과 실제 지도 화면 전환
  const [view, setView] = useState<"hill" | "map">("hill");

  const plan = useCallback(async (o: { useText: boolean; reroll?: boolean; start?: string; km?: number }) => {
    setBusy(true);
    const skip = o.reroll ? seen : [];
    const r = await fetch("/api/plan", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, useText: o.useText, startId: o.start ?? startId, targetKm: o.km ?? target, seed: o.reroll ? skip.length * 7919 + 1 : 0, skip, prefs: o.useText ? undefined : res?.prefs }),
    }).then((x) => x.json() as Promise<PlanResult>);
    setRes(r);
    setDone(0);
    setProofs([]);
    if (o.useText) { setStartId(r.prefs.startId); setTarget(r.prefs.targetKm); }
    setSeen(r.course ? [...skip, r.course.key] : skip);
    setBusy(false);
  }, [text, startId, target, seen, res]);


  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(""), 1800); };
  const c = res?.course;
  // 인증하면 다음 칸이 열리고 그 칸의 포인트가 쌓인다
  const pass = (p: Proof) => {
    if (!c) return;
    flash(`${c.stops[done].name} 인증 완료 +${c.stops[done].points}P`);
    setProofs([...proofs, p]);
    setDone(done + 1);
  };
  const earned = c ? c.stops.slice(0, done).reduce((a, x) => a + x.points, 0) : 0;
  const cur = c ? c.stops[Math.min(done, 4)] : null;

  return (
    <>
      <header className={s.header}>
        <div className={s.headIn}>
          <div><h1>타슈 타고 대전 한 바퀴</h1><p>대여소에서 출발해 식사, 카페, 볼거리를 거쳐 반납하면 코스 완주.</p></div>
          <span className={s.small}>원도심 40곳 시연 데이터</span>
        </div>
      </header>
      <main className={s.main}>
        <section className={s.phone} aria-label="앱 화면">
          <div className={s.scene}>
            {c && (
              <div className={s.viewTabs} role="tablist" aria-label="코스 보기 방식">
                <button role="tab" aria-selected={view === "hill"} onClick={() => setView("hill")}>언덕 길</button>
                <button role="tab" aria-selected={view === "map"} onClick={() => setView("map")}>지도</button>
              </div>
            )}
            {c ? (view === "map"
              ? <CourseMap course={c} done={done} onNode={(i) => flash(`${i + 1}. ${c.stops[i].name}`)} />
              : <CourseMountain course={c} done={done} onNode={(i) => flash(i <= done ? c.stops[i].name : "앞 칸을 먼저 인증하면 열려요")} />)
              : <p className={s.empty}>조건에 맞는 코스가 없어요. 목표 거리를 늘려 보세요.</p>}
          </div>
          {c && cur && (
            <>
              <div className={s.stats}>
                <div><span className={s.big}>{(c.meters / 1000).toFixed(1)}</span><span className={s.unit}>km</span><div className={s.small}>타슈로 약 {c.minutes}분 · 머무는 시간 제외</div></div>
                <div className={s.pts}><div className={s.small}>모은 포인트 / 코스 전체</div><b>{earned}P</b><span className={s.unit}>/ {c.points}P</span></div>
              </div>
              <div className={s.card}>
                {done > 4 ? (
                  <><h3>대전 한 바퀴 끝!</h3><p>{c.points}P를 받았어요.</p><button className={s.go} onClick={() => plan({ useText: false, reroll: true })}>새 코스 받기</button></>
                ) : (
                  <>
                    <div className={s.small}>{done + 1}번째 칸 · {cur.kind}{done > 0 && ` · 이전 칸에서 ${(c.legs[done - 1] / 1000).toFixed(1)}km`}</div>
                    <h3>{cur.name}</h3>
                    <span className={s.tag}>{cur.sub}</span>
                    {/숨은/.test(cur.tier) && <span className={`${s.tag} ${s.hid}`}>{cur.tier}</span>}
                    {cur.tier === "앵커" && <span className={`${s.tag} ${s.anc}`}>앵커</span>}
                    {cur.note && <span className={`${s.tag} ${s.hid}`}>{cur.note}</span>}
                    {cur.reason && <p className={s.reason}>{cur.reason}</p>}
                    {cur.tashuName && <div className={s.small}>가까운 타슈: {cur.tashuName} ({cur.tashuM}m)</div>}
                    <VerifyBox key={`${c.key}-${done}`} stop={cur} step={done} demo={demo} onPass={pass} />
                  </>
                )}
              </div>
              <ul className={s.list}>
                {c.stops.map((x, j) => (
                  <li key={j} className={j < done ? s.done : j === done ? s.cur : undefined}>
                    <span className={s.n}>{j + 1}</span>
                    <div><b>{x.name}</b><div className={s.small}>{x.kind} · {x.sub}{proofs[j] && <> · <span className={s.proof}>{proofLabel(proofs[j])}</span></>}</div></div>
                    <span className={s.km}>{j ? `${(c.legs[j - 1] / 1000).toFixed(1)}km` : ""}<br />+{x.points}P</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className={s.panel}>
          <h2>오늘 코스 만들기</h2>
          <label htmlFor="ask">AI에게 오늘 상황 말하기</label>
          <textarea id="ask" value={text} onChange={(e) => setText(e.target.value)} />
          <label htmlFor="start">출발 대여소</label>
          <select id="start" value={startId} onChange={(e) => { setStartId(e.target.value); plan({ useText: false, start: e.target.value }); }}>
            {STARTS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
          <label>목표 거리 (총 이동)</label>
          <div className={s.seg}>
            {TARGETS.map((t) => <button key={t} aria-pressed={t === target} onClick={() => { setTarget(t); plan({ useText: false, km: t }); }}>{t}km</button>)}
          </div>
          <div className={s.row}>
            <button className={s.go} disabled={busy} onClick={() => plan({ useText: true })}>{busy ? "만드는 중…" : "코스 만들기"}</button>
            <button className={s.ghostBtn} disabled={busy} onClick={() => plan({ useText: false, reroll: true })}>다른 코스</button>
          </div>
          <label className={s.check}>
            <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
            시연 모드: 위치 확인 없이 도착 인증 (영수증 인증은 그대로 AI가 확인)
          </label>
          {res?.prefs.summary && <p className={s.summary}><b>AI가 이해한 내용</b> {res.prefs.summary}</p>}
          {res && (
            <pre className={s.pre}>{`// 조건 (${res.source === "ai" ? "AI 추출" : "키워드 대체: API 키 없음"})\n${JSON.stringify({ ...res.prefs, summary: undefined }, null, 1)}\n// 조건을 만족한 코스 ${res.count}개`}</pre>
          )}
        </section>
      </main>
      <div className={`${s.toast} ${toast ? s.on : ""}`} role="status">{toast}</div>
    </>
  );
}
