"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import ChatSheet, { type ChatMsg } from "@/components/ChatSheet";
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
  ["ST0065", "대전역"],
  ["ST1067", "중앙로역 (성심당 앞)"],
  ["ST0043", "중구청역"],
  ["ST0408", "서대전역"],
] as const;
const TARGETS = [3, 5, 8, 10];
const KIND_SHORT: Record<string, string> = { 출발: "출발", 식사: "식사", "카페·디저트": "카페", 볼거리: "볼거리", 도착: "반납" };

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
const HELLO: ChatMsg = { role: "ai", text: "안녕하세요! 오늘 어디서 출발하고, 뭘 먹고 어떤 곳을 보고 싶은지 편하게 말해 주세요. 타슈 코스로 만들어 드릴게요." };

/** AI 답장 문장: 이해한 내용 + 만든 코스 한 줄 */
function replyFor(r: PlanResult): string {
  const c = r.course;
  if (!c) return "조건에 맞는 코스를 못 찾았어요. 거리를 늘리거나 조건을 조금 바꿔서 다시 말해 주세요.";
  const picks = [r.prefs.food[0], r.prefs.cafe[0], r.prefs.sight[0]].filter(Boolean).join(" · ");
  const what = r.prefs.summary ?? (picks && `이렇게 이해했어요: ${picks}`);
  const names = c.stops.slice(1, 4).map((x) => x.name).join(" → ");
  return `${what ? `${what}\n\n` : ""}${(c.meters / 1000).toFixed(1)}km 코스를 만들었어요.\n${names}`;
}

export default function Home() {
  const [startId, setStartId] = useState<string>("ST0065");
  const [target, setTarget] = useState(5);
  const [lastText, setLastText] = useState(DEFAULT_TEXT);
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
  const [chatOpen, setChatOpen] = useState(false);
  const [msgs, setMsgs] = useState<ChatMsg[]>([HELLO]);
  const [setOpen, setSetOpen] = useState(false);
  const [talked, setTalked] = useState(false);
  // 도착 인증 중 ("위치" | "영수증" | ""): 상단 로딩 막대에 같이 쓴다
  const [verifying, setVerifying] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const plan = useCallback(async (o: { text?: string; reroll?: boolean; start?: string; km?: number }) => {
    setBusy(true);
    const useText = o.text !== undefined;
    const skip = o.reroll ? seen : [];
    try {
      const r = await fetch("/api/plan", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: o.text ?? lastText, useText, startId: o.start ?? startId, targetKm: o.km ?? target, seed: o.reroll ? skip.length * 7919 + 1 : 0, skip, prefs: useText ? undefined : res?.prefs }),
      }).then((x) => x.json() as Promise<PlanResult>);
      setRes(r);
      setDone(0);
      setProofs([]);
      if (useText) { setStartId(r.prefs.startId); setTarget(r.prefs.targetKm); setLastText(o.text!); }
      setSeen(r.course ? [...skip, r.course.key] : skip);
      return r;
    } finally {
      setBusy(false);
    }
  }, [lastText, startId, target, seen, res]);

  async function send(text: string) {
    setMsgs((m) => [...m, { role: "me", text }]);
    try {
      const r = await plan({ text });
      setTalked(true);
      setMsgs((m) => [...m, { role: "ai", text: replyFor(r), action: r.course ? "코스 보기" : undefined, ai: r.source === "ai" }]);
    } catch {
      setMsgs((m) => [...m, { role: "ai", text: "앗, 연결이 잠깐 끊겼어요. 다시 한 번 보내 주세요." }]);
    }
  }

  const flash = (t: string) => { setToast(t); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(""), 1800); };
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  // 스크롤을 내리면 말풍선 버튼을 동그라미로 줄여 아래 버튼을 덜 가리게 한다
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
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
  const startName = STARTS.find(([id]) => id === startId)?.[1] ?? "대여소";
  const loading = busy || !!verifying;

  return (
    <div className={s.page}>
      <div className={s.app}>
        <header className={s.bar}>
          <div className={s.logo} aria-hidden>
            <svg viewBox="0 0 40 28" width="34" height="24"><g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="19" r="6.5" /><circle cx="32" cy="19" r="6.5" /><path d="M8 19 15 7h12l5 12M15 7l6 12h-13M24 3h5" /></g></svg>
          </div>
          <div className={s.title}><b>타슈 타고 대전 한 바퀴</b><span>대여소 → 식사 → 카페 → 볼거리 → 반납</span></div>
          {demo && <span className={s.demoBadge}>시연</span>}
          <button className={s.iconBtn} aria-label="설정" onClick={() => setSetOpen(true)}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
          </button>
        </header>
        <div className={`${s.loadBar} ${loading ? s.loadOn : ""}`} role="progressbar" aria-hidden={!loading} aria-label="처리 중" />

        <section className={s.scene}>
          {c && (
            <div className={s.viewTabs} role="tablist" aria-label="코스 보기 방식">
              <button role="tab" aria-selected={view === "hill"} onClick={() => setView("hill")}>코스 길</button>
              <button role="tab" aria-selected={view === "map"} onClick={() => setView("map")}>지도</button>
            </div>
          )}
          {c ? (view === "map"
            ? <CourseMap course={c} done={done} onNode={(i) => flash(`${i + 1}. ${c.stops[i].name}`)} />
            : <CourseMountain course={c} done={done} onNode={(i) => flash(i <= done ? c.stops[i].name : "앞 칸을 먼저 인증하면 열려요")} />)
            : <p className={s.empty}>조건에 맞는 코스가 없어요. 목표 거리를 늘려 보세요.</p>}
          {busy && !chatOpen && (
            <div className={s.sceneLoad} role="status"><span className={s.spinner} aria-hidden />코스를 새로 짜는 중이에요…</div>
          )}
        </section>

        {c && cur && (
          <section className={`${s.sheet} ${busy ? s.dim : ""}`} aria-busy={busy}>
            <div className={s.stats}>
              <div><b>{(c.meters / 1000).toFixed(1)}</b><span>km</span><small>총 거리</small></div>
              <div><b>{c.minutes}</b><span>분</span><small>타슈 이동</small></div>
              <div className={s.ptsBox}><b>{earned}</b><span>/ {c.points}P</span><small>모은 포인트</small></div>
            </div>
            <div className={s.progress} aria-label={`${done}/5칸 완료`}><i style={{ width: `${(done / 5) * 100}%` }} /></div>

            <div className={s.opts}>
              <label className={s.selWrap}>
                <span className={s.optLabel}>출발</span>
                <select aria-label="출발 대여소" value={startId} disabled={busy} onChange={(e) => { setStartId(e.target.value); plan({ start: e.target.value }); }}>
                  {STARTS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                </select>
              </label>
              <div className={s.seg} role="group" aria-label="목표 거리">
                {TARGETS.map((t) => <button key={t} aria-pressed={t === target} disabled={busy} onClick={() => { setTarget(t); plan({ km: t }); }}>{t}km</button>)}
              </div>
            </div>

            <div className={s.card}>
              {done > 4 ? (
                <div className={s.finish}>
                  <div className={s.trophy} aria-hidden>🎉</div>
                  <h3>대전 한 바퀴 완주!</h3>
                  <p>{c.points}P를 받았어요.</p>
                  <button className={s.go} disabled={busy} onClick={() => plan({ reroll: true })}>{busy ? <><span className={`${s.spinner} ${s.spinSm} ${s.spinW}`} aria-hidden /> 만드는 중…</> : "새 코스 받기"}</button>
                </div>
              ) : (
                <>
                  <div className={s.step}><span className={s.stepNo}>{done + 1}/5</span>{cur.kind}{done > 0 && <em>이전 칸에서 {(c.legs[done - 1] / 1000).toFixed(1)}km</em>}</div>
                  <h3>{cur.name}</h3>
                  <div className={s.tags}>
                    <span className={s.tag}>{cur.sub}</span>
                    {/숨은/.test(cur.tier) && <span className={`${s.tag} ${s.hid}`}>{cur.tier}</span>}
                    {cur.tier === "앵커" && <span className={`${s.tag} ${s.anc}`}>인기 가게</span>}
                    {cur.note && <span className={`${s.tag} ${s.hid}`}>{cur.note}</span>}
                  </div>
                  {cur.reason && <p className={s.reason}><span aria-hidden>💬</span> {cur.reason}</p>}
                  {cur.tashuName && <div className={s.small}>🚲 가까운 타슈 {cur.tashuName} · {cur.tashuM}m</div>}
                  <VerifyBox key={`${c.key}-${done}`} stop={cur} step={done} demo={demo} onPass={pass} onBusy={setVerifying} />
                </>
              )}
            </div>

            <div className={s.listHead}>
              <h2>{talked ? "내 코스" : "예시 코스"}</h2>
              <button className={s.textBtn} disabled={busy} onClick={() => plan({ reroll: true })}>
                {busy ? <span className={`${s.spinner} ${s.spinSm}`} aria-hidden /> : <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>}
                {busy ? "만드는 중…" : "다른 코스"}
              </button>
            </div>
            <ol className={s.list}>
              {c.stops.map((x, j) => (
                <li key={j} className={j < done ? s.done : j === done ? s.cur : undefined}>
                  <span className={s.n}>{j < done ? "✓" : j + 1}</span>
                  <div className={s.liBody}>
                    <b>{x.name}</b>
                    <small>{KIND_SHORT[x.kind]} · {x.sub}{proofs[j] && <> · <span className={s.proof}>{proofLabel(proofs[j])}</span></>}</small>
                  </div>
                  <span className={s.km}>{j ? `${(c.legs[j - 1] / 1000).toFixed(1)}km` : startName}<b>+{x.points}P</b></span>
                </li>
              ))}
            </ol>
            {!talked && <p className={s.hint}>오른쪽 아래 말풍선을 눌러 오늘 상황을 말하면 AI가 코스를 새로 짜 줘요.</p>}
          </section>
        )}

        {!chatOpen && (
          <button className={s.fab} aria-label="AI에게 말하기" onClick={() => setChatOpen(true)}>
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16v11H9l-5 4z" /><path d="M8 10h.01M12 10h.01M16 10h.01" strokeWidth="3" /></svg>
            {!talked && !scrolled && <span className={s.fabLabel}>AI에게 코스 부탁하기</span>}
          </button>
        )}

        <ChatSheet open={chatOpen} onClose={() => setChatOpen(false)} msgs={msgs} busy={busy} onSend={send}
          suggestions={[DEFAULT_TEXT, "서대전역에서 출발, 국수 먹고 커피 마시고 공원 산책하고 싶어요", "중앙로역 근처에서 3km만 가볍게, 디저트 맛집 위주로"]} />

        {setOpen && (
          <div className={s.backdrop} onClick={() => setSetOpen(false)}>
            <div className={s.modal} role="dialog" aria-label="설정" onClick={(e) => e.stopPropagation()}>
              <div className={s.grab} />
              <h2>설정</h2>
              <label className={s.switch}>
                <span><b>시연 모드</b><small>위치 확인 없이 도착 인증해요. 영수증 인증은 그대로 AI가 확인해요.</small></span>
                <input type="checkbox" role="switch" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
              </label>
              {res && (
                <details className={s.dev}>
                  <summary>AI가 뽑은 조건 보기 ({res.source === "ai" ? "AI 추출" : "키워드 대체"})</summary>
                  {res.prefs.summary && <p>{res.prefs.summary}</p>}
                  <pre>{JSON.stringify({ ...res.prefs, summary: undefined }, null, 1)}{`\n// 조건을 만족한 코스 ${res.count}개`}</pre>
                </details>
              )}
              <button className={s.go} onClick={() => setSetOpen(false)}>닫기</button>
            </div>
          </div>
        )}

        <div className={`${s.toast} ${toast ? s.on : ""}`} role="status">{toast}</div>
      </div>
    </div>
  );
}
