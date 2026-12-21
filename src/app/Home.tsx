"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import ChatSheet, { type ChatMsg } from "@/components/ChatSheet";
import CourseMap, { type Focus } from "@/components/CourseMap";
import SavedSheet from "@/components/SavedSheet";
import RecommendSheet, { maxPoints, type RecommendResult } from "@/components/RecommendSheet";
import StartPicker from "@/components/StartPicker";
import VerifyBox from "@/components/VerifyBox";
import LateReceipt from "@/components/LateReceipt";
import Welcome from "@/components/Welcome";
import LocationGate from "@/components/LocationGate";
import InfoTip from "@/components/InfoTip";
import { meters, useLiveRide, type LL } from "@/lib/liveRide";
import { DEFAULT_TEXT, type PlanResult, type ReplanResult } from "@/lib/planResult";
import { addSaved, loadSaved, removeSaved, type SavedCourse } from "@/lib/saved";
import { nearestStarts, startName as nameOfStart } from "@/lib/starts";
import { useBikeRoute } from "@/lib/useBikeRoute";
import type { Course } from "@/lib/types";
import { canAddReceiptLater, proofLabel, proofPoints, receiptBonus, type Proof } from "@/lib/verify";
import s from "./page.module.css";

const TARGETS = [3, 5, 8, 10];
// 출발·반납 대여소 사이에 들를 곳 수 (최대 7곳)
const SPOTS = [3, 5, 7];
const KIND_SHORT: Record<string, string> = { 출발: "출발", 식사: "식사", "카페·디저트": "카페", 볼거리: "볼거리", 도착: "반납" };
const KIND_EMOJI: Record<string, string> = { 식사: "🍚", "카페·디저트": "☕", 볼거리: "📍", 도착: "🏁" };


const HELLO: ChatMsg = { role: "ai", text: "안녕하세요! 지금 계신 곳에서 가장 가까운 타슈 대여소에서 출발해요. 뭘 먹고 어떤 곳을 보고 싶은지 편하게 말해 주세요. 다른 곳에서 출발하고 싶으면 그곳 이름을 말해 주세요." };

/** "굿즈샵" → "굿즈샵은", "피규어 가게" → "피규어 가게는" (끝 글자 받침으로 은/는) */
function topic(w: string) {
  const code = w.charCodeAt(w.length - 1) - 0xac00;
  return w + (code >= 0 && code < 11172 && code % 28 ? "은" : "는");
}

/** 요청에서 데이터로 맞출 수 있는 조건이 하나라도 남았는지 (음식·카페·볼거리·꼭 갈 곳) */
const hasMatchable = (p: PlanResult["prefs"]) => !!(p.food.length || p.cafe.length || p.sight.length || p.mustVisit);

/** 버튼 문구: 원한 곳을 하나도 못 맞췄으면 "대신" 만든 코스라는 걸 버튼에도 드러낸다 */
const actionFor = (r: PlanResult) => !r.course ? undefined : r.prefs.unmet?.length && !hasMatchable(r.prefs) ? "대신 이 코스 보기" : "코스 보기";

/** AI 답장 문장: 이해한 내용 + (추천할 수 없는 곳 안내) + 만든 코스 한 줄 */
function replyFor(r: PlanResult): string {
  const c = r.course;
  const unmet = r.prefs.unmet ?? [];
  // "굿즈샵·피규어 가게는" — 데이터에 없는 곳을 비슷한 다른 곳으로 채우지 않고 솔직하게 말한다
  const sorry = unmet.length ? `${topic(unmet.join("·"))} 아직 앱에 정보가 없어서 추천할 수 없어요.` : "";
  // 꼭 갈 가게가 없거나 원한 곳을 하나도 못 맞춤: 다른 곳으로 바꾸지 않고 먼저 묻는다
  if (r.consent) {
    const miss = r.consent.missing;
    return r.prefs.mustMissing
      ? `'${r.prefs.mustMissing}'${topic(r.prefs.mustMissing).slice(-1)} 앱에 등록되지 않은 가게라 코스에 넣을 수 없어요. 다른 가게로 바꾸지 않고, 코스도 아직 만들지 않았어요.\n다른 곳으로 바꾼 코스를 원하시면 아래 버튼을 눌러 주세요. 다른 가게 이름을 말해 주셔도 돼요.`
      : `${topic(miss.join("·"))} 아직 앱에 정보가 없어서 추천할 수 없어요. 비슷한 다른 곳으로 바꾸지 않고 코스를 만들지 않았어요.\n대신 동네 가게로 코스를 원하시면 아래 버튼을 눌러 주세요.`;
  }
  // 거리를 꼭 지키라고 했는데 못 지킴: 코스를 만들지 않고 어떻게 할지 묻는다
  const ki = r.kmIssue;
  if (!c && ki) {
    const p = r.prefs;
    const where = p.endId ? `${nameOfStart(p.startId)} 출발, ${p.endSaid ?? p.endLabel ?? "말씀하신 곳"} 반납` : `들를 곳 ${p.spots ?? 3}곳`;
    const why = ki.roadKm ? `자전거 길로 재면 가장 짧은 코스도 약 ${ki.roadKm}km예요.`
      : ki.directKm && ki.directKm > ki.limit ? `출발지에서 반납지까지만 약 ${ki.directKm}km예요.` : `조건에 맞는 곳을 넣으면 ${ki.limit}km를 넘어요.`;
    return `말씀하신 ${ki.limit}km 안으로는 ${where} 코스를 만들 수 없어서 코스를 만들지 않았어요. ${why}\n거리를 늘리거나 조건을 바꿀까요? 아래에서 골라 주세요.`;
  }
  const ef = r.endIssue?.reason === "far" ? r.endIssue : undefined;
  if (!c && ef) return `${ef.said}까지는 출발지에서 약 ${ef.km}km라, ${(ef.km ?? 0) >= 10 ? "타슈 코스 최대 거리(10km)를 넘어요" : `들를 곳 ${r.prefs.spots ?? 3}곳을 넣으면 10km 안에 코스를 만들 수 없어요`}.\n아래에서 고르거나, 출발지를 ${ef.said} 쪽으로 옮겨 다시 말해 주세요.`;
  if (!c) return `${sorry ? `${sorry}\n` : ""}조건에 맞는 코스를 못 찾았어요. 거리를 늘리거나 조건을 조금 바꿔서 다시 말해 주세요.`;
  const picks = [r.prefs.food[0], r.prefs.cafe[0], r.prefs.sight[0]].filter(Boolean).join(" · ");
  const what = r.prefs.summary ?? (picks && `이렇게 이해했어요: ${picks}`);
  const names = c.stops.slice(1, -1).map((x) => x.name).join(" → ");
  // 거리는 지도와 같은 기준으로: 서버가 자전거 길로 쟀으면 그 값(지도도 같은 경로를 그린다)
  const km = `${(c.meters / 1000).toFixed(1)}km${c.routed ? "(자전거 길 기준)" : ""}`;
  // 반납지: AI 요약이 아니라 실제 코스의 마지막 칸으로 말한다 (채팅과 지도 마지막 핀이 항상 같게)
  const endName = c.stops[c.stops.length - 1].name;
  const ei = r.endIssue;
  const p = r.prefs;
  const endNote = ei ? `'${ei.said}'의 위치를 찾지 못해 반납지로 쓰지 못했어요. 반납은 마지막 곳 옆 ${endName}에서 해요.\n${ei.options?.length ? "혹시 아래 중에 있으면 골라 주세요. 없으면 " : ""}근처 역이나 동 이름으로 다시 말해 주세요.`
    : p.endLabel ? `요청하신 ${p.endLabel} 근처 ${endName}(약 ${p.endM ?? 0}m)에서 반납해요.`
    : p.endId ? `요청하신 대로 ${endName}에서 반납해요.` : `반납: ${endName}`;
  // 말없이 거리를 늘리지 않는다: 목적지(반납지) 때문인지 들를 곳 수 때문인지 같이 말한다
  const g = r.grewKm;
  const grew = g ? ` ${r.prefs.endId ? "목적지까지 가려고" : "들를 곳을 다 넣으려고"} 목표 거리를 ${g.from}km에서 ${g.to}km로 늘렸어요.` : "";
  // 사용자 조건을 지켰다는 걸 답장에서도 말한다: 뺀 종류, 꼭 지킬 거리, 자전거 길로 재니 넘는 거리
  const ex = r.prefs.exclude ?? [];
  const exNote = ex.length ? ` ${topic(ex.map((k) => KIND_SHORT[k]).join("·"))} 빼고 ${[...new Set(c.stops.slice(1, -1).map((x) => KIND_SHORT[x.kind]))].join("·")} ${c.stops.length - 2}곳으로 짰어요.` : "";
  const strictNote = r.prefs.strictKm ? ` 말씀하신 ${r.prefs.targetKm}km 안이에요.` : "";
  const o = r.overKm;
  const overNote = o ? ` 자전거 길로 재니 목표 ${o.target}km보다 ${(o.km - o.target).toFixed(1)}km 길어요. 더 짧게 원하시면 "더 짧게"라고 말해 주세요.` : "";
  const made = !sorry ? `${km} 코스를 만들었어요.${grew}${strictNote}${exNote}${overNote}`
    : hasMatchable(r.prefs) ? `${sorry}\n그곳은 빼고 나머지 조건으로 ${km} 코스를 만들었어요.${strictNote}${exNote}${overNote}`
    : `${sorry}\n대신 출발지 근처 동네 가게로 ${km} 기본 코스를 만들어 봤어요.${overNote}`;
  return `${what ? `${what}\n\n` : ""}${made}\n${names}\n${endNote}`;
}

/** 첫 코스(INITIAL)는 서버(page.tsx)에서 만들어 넘긴다. 장소 데이터가 커서 브라우저로 보내지 않는다 */
export default function Home({ initial: INITIAL }: { initial: PlanResult }) {
  const [startId, setStartId] = useState<string>("ST0065");
  const [target, setTarget] = useState(5);
  const [spots, setSpots] = useState(INITIAL.prefs.spots ?? 3);
  const [lastText, setLastText] = useState(DEFAULT_TEXT);
  const [res, setRes] = useState<PlanResult | null>(INITIAL);
  const [seen, setSeen] = useState<string[]>(INITIAL.course ? [INITIAL.course.key] : []);
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  // 여행 중 남은 코스를 다시 짜는 중 (로딩 문구만 다르다)
  const [replanning, setReplanning] = useState(false);
  const [toast, setToast] = useState("");
  const [proofs, setProofs] = useState<Proof[]>([]);
  // 시연 모드: 위치 확인 없이 인증 (발표장이 원도심이 아니라서). 영수증 인증은 시연 모드에서도 실제 AI로 확인한다
  const [demo, setDemo] = useState(false);
  // 지도 보기: 타고 가는 중엔 지금 구간을 확대, 버튼으로 전체 코스
  const [focus, setFocus] = useState<Focus>("leg");
  const [listOpen, setListOpen] = useState(false);
  // 시연 모드 이동 애니메이션: 지금 달리는 구간 번호, 남은 거리, 도착하면 쓸 인증 기록
  const [riding, setRiding] = useState<number | null>(null);
  const [rideLeft, setRideLeft] = useState(0);
  const pending = useRef<Proof | null>(null);
  // 도착 후 잠깐 멈췄다 다음 칸으로 넘기는 타이머. 코스가 바뀌면 지운다
  const rideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [chatOpen, setChatOpen] = useState(false);
  const [msgs, setMsgs] = useState<ChatMsg[]>([HELLO]);
  const [setOpen, setSetOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [recOpen, setRecOpen] = useState(false);
  const [talked, setTalked] = useState(false);
  // 저장한 코스: 이 브라우저(localStorage)에만 둔다. 서버 렌더와 어긋나지 않게 화면이 뜬 뒤에 읽는다
  const [saved, setSaved] = useState<SavedCourse[]>([]);
  const [savedOpen, setSavedOpen] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setSaved(loadSaved()); }, []);
  // 도착 인증 중 ("위치" | "영수증" | ""): 상단 로딩 막대에 같이 쓴다
  const [verifying, setVerifying] = useState("");
  // 지나간 가게 영수증 나중에 인증: 열려 있는 칸 번호
  const [lateJ, setLateJ] = useState<number | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const plan = useCallback(async (o: { text?: string; history?: string[]; reroll?: boolean; start?: string; km?: number; spots?: number; prefs?: PlanResult["prefs"] }) => {
    setBusy(true);
    const useText = o.text !== undefined;
    const skip = o.reroll ? seen : [];
    try {
      const r = await fetch("/api/plan", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: o.text ?? lastText, history: o.history ?? [], useText, startId: o.start ?? startId, targetKm: o.km ?? target, spots: o.spots ?? spots, seed: o.reroll ? skip.length * 7919 + 1 : 0, skip, prefs: useText ? undefined : o.prefs ?? res?.prefs }),
      }).then((x) => x.json() as Promise<PlanResult>);
      // 코스를 못 만들었으면(목적지가 너무 먼 경우 등) 보고 있던 코스는 그대로 둔다. 무엇을 할지는 대화창에서 고른다
      if (!r.course && res?.course) return r;
      setRes(r);
      setRiding(null);
      pending.current = null; clearTimeout(rideTimer.current);
      setDone(0);
      setProofs([]); setLateJ(null);
      if (useText) { setStartId(r.prefs.startId); setLastText(o.text!); }
      // 코스가 안 나와 서버가 거리를 늘렸을 수도 있으니 결과 값으로 맞춘다
      setTarget(r.prefs.targetKm); setSpots(r.prefs.spots ?? 3);
      setSeen(r.course ? [...skip, r.course.key] : skip);
      return r;
    } finally {
      setBusy(false);
    }
  }, [lastText, startId, target, spots, seen, res]);

  // 목적지가 너무 멀어 코스를 못 만들었을 때 고를 수 있는 것: 들를 곳 3곳으로 줄이기(5·7곳일 때만), 목적지 빼고 짜기
  function choicesFor(r: PlanResult): ChatMsg["choices"] {
    // 반납지 이름을 못 찾았으면 비슷한 이름의 대여소를 골라 반납지로
    if (r.endIssue?.reason === "unknown") return r.endIssue.options?.map((o) => ({
      label: `${o.name}에서 반납`, run: () => choose(`${o.name}에서 반납`, { ...r.prefs, endId: o.id, endPlace: undefined, endSaid: o.name, endLabel: undefined, endM: undefined }, r.prefs.spots ?? 3),
    }));
    const base = { ...r.prefs, mustMissing: undefined };
    if (r.consent) return [{ label: r.prefs.mustMissing ? "다른 가게로 코스 만들기" : "대신 동네 가게로 코스 만들기", run: () => choose("다른 곳으로 바꿔서 만들어 줘", { ...base, unmet: [] }, r.prefs.spots ?? 3) }];
    const ki = r.kmIssue;
    if (!r.course && ki) {
      const out: NonNullable<ChatMsg["choices"]> = [];
      const noEnd = { endId: undefined, endPlace: undefined, endSaid: undefined, endLabel: undefined, endM: undefined };
      if (ki.needKm) out.push({ label: `${ki.needKm}km로 늘려서 만들기`, run: () => choose(`${ki.needKm}km로 늘려서 만들어 줘`, { ...base, strictKm: false, targetKm: ki.needKm! }, r.prefs.spots ?? 3, ki.needKm) });
      if (ki.fewerOk) out.push({ label: `들를 곳 3곳으로 줄여 ${ki.limit}km 안으로`, run: () => choose("들를 곳 3곳으로 줄여 줘", { ...base, spots: 3 }, 3, ki.limit) });
      if (ki.noEndOk) out.push({ label: `반납지 빼고 ${ki.limit}km 안으로`, run: () => choose("반납지 빼고 만들어 줘", { ...base, ...noEnd }, r.prefs.spots ?? 3, ki.limit) });
      return out.length ? out : undefined;
    }
    if (r.course || r.endIssue?.reason !== "far") return undefined;
    const out: NonNullable<ChatMsg["choices"]> = [];
    // 출발→목적지만 10km가 넘으면 곳 수를 줄여도 안 되니 그 버튼은 뺀다
    if ((r.prefs.spots ?? 3) > 3 && (r.endIssue.km ?? 0) < 10) out.push({ label: "들를 곳 3곳으로 줄여서 다시", run: () => choose("들를 곳 3곳으로 줄여서 다시", { ...r.prefs, spots: 3 }, 3) });
    out.push({ label: "목적지 빼고 짜기", run: () => choose("목적지 빼고 짜기", { ...r.prefs, endId: undefined, endPlace: undefined, endSaid: undefined, endLabel: undefined, endM: undefined }, r.prefs.spots ?? 3) });
    return out;
  }
  async function choose(label: string, prefs: PlanResult["prefs"], n: number, km?: number) {
    setMsgs((m) => [...m.map((x) => ({ ...x, choices: undefined })), { role: "me", text: label }]);
    try {
      const r = await plan({ prefs, start: prefs.startId, spots: n, km });
      setStartId(r.prefs.startId);
      setMsgs((m) => [...m, { role: "ai", text: replyFor(r), action: actionFor(r), choices: choicesFor(r) }]);
    } catch {
      setMsgs((m) => [...m, { role: "ai", text: "앗, 연결이 잠깐 끊겼어요. 다시 한 번 눌러 주세요." }]);
    }
  }

  // 코스를 도는 중(출발 인증 후 ~ 반납 전)에 대화창에 말하면: 다녀온 칸·포인트는 그대로 두고 남은 코스만 다시 짠다.
  // 새 코스를 원하는 말이면 false를 돌려 plan()으로 넘긴다
  async function replan(text: string): Promise<boolean> {
    const cur = res?.course;
    if (!res || !cur || done < 1 || done > cur.stops.length - 1) return false;
    setBusy(true); setReplanning(true);
    try {
      const r = await fetch("/api/replan", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, course: cur, done, prefs: res.prefs }),
      }).then((x) => x.json() as Promise<ReplanResult>);
      if (r.restart) return false;
      if (r.course) {
        const next = r.course;
        // done·proofs는 그대로 둔다 (plan()처럼 0으로 돌리지 않는다)
        setRes({ ...res, course: next });
        setRiding(null); pending.current = null; clearTimeout(rideTimer.current);
        setSeen((xs) => [...xs, next.key]);
        setFocus("leg");
        flash("남은 코스를 바꿨어요");
      }
      setMsgs((m) => [...m, { role: "ai", text: r.reply, action: r.course ? "바뀐 코스 보기" : undefined, ai: r.source === "ai" }]);
      return true;
    } finally {
      setBusy(false); setReplanning(false);
    }
  }

  async function send(text: string) {
    // 같은 대화에서 앞서 한 말: "반납은 과학관에서" 같은 후속 요청이 앞 조건(출발지·취향)을 이어받게 같이 보낸다
    const history = msgs.filter((m) => m.role === "me").map((m) => m.text);
    setMsgs((m) => [...m, { role: "me", text }]);
    try {
      if (await replan(text)) { setTalked(true); return; }
      const r = await plan({ text, history });
      setTalked(true);
      setMsgs((m) => [...m, { role: "ai", text: replyFor(r), action: actionFor(r), ai: r.source === "ai", choices: choicesFor(r) }]);
    } catch {
      setMsgs((m) => [...m, { role: "ai", text: "앗, 연결이 잠깐 끊겼어요. 다시 한 번 보내 주세요." }]);
    }
  }

  const flash = (t: string) => { setToast(t); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(""), 1800); };
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  // 자전거 길 경로를 받으면 거리·시간·구간 거리를 실제 경로 기준으로 바꿔 보여 준다 (못 받으면 직선×1.3)
  const { course: c, route, state: routeState } = useBikeRoute(res?.course);
  // 마지막 칸(반납 대여소) 번호: 들를 곳 3·5·7곳이면 4·6·8
  const last = c ? c.stops.length - 1 : 4;
  // 인증하면 다음 칸이 열리고 그 칸의 포인트가 쌓인다
  const finish = (p: Proof) => {
    if (!c) return;
    const base = c.stops[done].points, got = proofPoints(base, p);
    flash(`${c.stops[done].name} 인증 완료 +${got}P${got > base ? ` (영수증 +${got - base}P)` : ""}`);
    setProofs([...proofs, p]);
    setDone(done + 1);
    setFocus("leg");
  };
  // 시연 모드: 바로 다음 칸으로 넘기지 않고, 자전거가 지도 위 경로를 따라 다음 칸까지 슬금슬금 간 뒤 인증한다
  const pass = (p: Proof) => {
    if (p.method === "시연" && done >= 1 && done <= last) {
      pending.current = p;
      setFocus("leg");
      setRideLeft(1);
      setRiding(done - 1);
      return;
    }
    finish(p);
  };
  const onRide = (left: number) => {
    setRideLeft(left);
    if (left > 0 || riding === null || !pending.current) return;
    // 도착 기록은 한 번만 쓴다. 도착 알림이 두 번 와도(예전엔 마지막 몇 프레임에 0이 먼저 오고 끝날 때 또 왔다)
    // 두 번째가 다음 칸에서 막 누른 인증을 지우고 진행을 되돌리지 않게, 여기서 바로 꺼내 비운다
    const p = pending.current;
    pending.current = null;
    clearTimeout(rideTimer.current);
    // 도착하고 잠깐 멈췄다가 다음 칸으로
    rideTimer.current = setTimeout(() => {
      setRiding(null);
      finish(p);
    }, 500);
  };
  useEffect(() => () => clearTimeout(rideTimer.current), []);
  // 칸(지도 표시·칸 줄·목록)을 눌렀을 때: 지나간 가게 칸이면 영수증 나중에 인증 창을 연다
  const tapStop = (j: number) => {
    if (!c) return;
    const x = c.stops[j];
    if (j > done) { flash("앞 칸을 먼저 인증하면 열려요"); return; }
    if (j < done && canAddReceiptLater(x.kind, proofs[j])) { setListOpen(false); setLateJ(j); return; }
    if (j < done && proofs[j]?.method === "영수증") { flash(`${j + 1}. ${x.name} · 이미 영수증 인증했어요`); return; }
    flash(`${j + 1}. ${x.name}`);
  };
  // 나중에 올린 영수증이 통과하면 그 칸 기록만 영수증으로 바꾼다 (가산분만 더해짐, 진행 칸은 그대로)
  const lateDone = (j: number, p: Proof) => {
    if (!c) return;
    setLateJ(null);
    setProofs((ps) => (ps[j] && ps[j].method !== "영수증" ? ps.map((x, i) => (i === j ? p : x)) : ps));
    flash(`${c.stops[j].name} 영수증 인증 +${receiptBonus(c.stops[j].points)}P`);
  };
  // 위치 인증은 칸 포인트 그대로, 영수증 인증은 가산 (verify.ts RECEIPT_BONUS_RATE)
  const earned = c ? proofs.reduce((a, p, j) => a + proofPoints(c.stops[j].points, p), 0) : 0;
  const bonusEarned = c ? earned - c.stops.slice(0, proofs.length).reduce((a, x) => a + x.points, 0) : 0;
  const maxP = c ? maxPoints(c) : 0;
  // 추천 리스트에서 코스를 고르면 그 코스로 바꾼다. 나머지 추천 코스는 "다른 코스"에서 다시 안 나오게 본 것으로 둔다
  const pickRec = (r: RecommendResult, picked: Course) => {
    setRecOpen(false);
    setRes({ prefs: r.prefs, source: res?.source ?? "keyword", reasonSource: r.reasonSource, count: r.count, course: picked });
    setStartId(r.prefs.startId);
    setTarget(r.prefs.targetKm);
    setSpots(r.prefs.spots ?? 3);
    setSeen(r.courses.map((x) => x.key));
    setRiding(null); pending.current = null; clearTimeout(rideTimer.current);
    setDone(0); setProofs([]); setLateJ(null);
    setFocus("leg");
    flash(`${r.courses.indexOf(picked) + 1}코스로 출발해요`);
  };
  const curKey = res?.course?.key;
  const isSaved = !!curKey && saved.some((x) => x.key === curKey);
  const toggleSave = () => {
    if (!res?.course) return;
    if (isSaved) { setSaved((l) => removeSaved(l, res.course!.key)); flash("저장을 취소했어요"); return; }
    const co = res.course;
    const title = `${nameOfStart(res.prefs.startId)} 출발 ${co.stops.length - 2}곳`;
    setSaved((l) => addSaved(l, { key: co.key, savedAt: Date.now(), title, course: co, prefs: res.prefs }));
    flash("코스를 저장했어요 ⭐");
  };
  // 저장한 코스를 불러오면 처음(출발 전)부터 다시 시작한다
  const pickSaved = (x: SavedCourse) => {
    setSavedOpen(false);
    setRes({ prefs: x.prefs, source: res?.source ?? "keyword", count: 1, course: x.course });
    setStartId(x.prefs.startId);
    setTarget(x.prefs.targetKm);
    setSpots(x.prefs.spots ?? 3);
    setSeen((xs) => [...xs, x.key]);
    setRiding(null); pending.current = null; clearTimeout(rideTimer.current);
    setDone(0); setProofs([]); setLateJ(null);
    setFocus("leg");
    flash(`저장한 코스를 불러왔어요`);
  };
  const cur = c ? c.stops[Math.min(done, last)] : null;
  const startName = nameOfStart(startId);
  const loading = busy || !!verifying;

  const onLeg = !!c && done >= 1 && done <= last;
  // 실제 주행: 지금 구간(방금 인증한 칸 → 다음 칸)의 추천 경로를 내 위치로 따라간다. 시연 이동 중·시연 모드에선 끈다
  const legPath: LL[] | null = onLeg && c ? (route?.paths[done - 1] ?? [[c.stops[done - 1].lat, c.stops[done - 1].lng], [c.stops[done].lat, c.stops[done].lng]]) : null;
  const legKey = onLeg && c && !demo && riding === null ? `${c.key}|${done}|${route ? "bike" : "line"}` : null;

  // 내 위치: 버튼을 누르면 위치를 계속 받아 지도에 보여 준다 (구간을 타는 중이면 자전거 아이콘)
  const [me, setMe] = useState<LL | null>(null);
  const watch = useRef<number | null>(null);
  const fixRef = useRef<(p: LL) => void>(() => {});
  const startWatch = (quiet = false) => {
    if (watch.current !== null || typeof navigator === "undefined" || !navigator.geolocation) { if (!quiet && !navigator.geolocation) flash("위치를 지원하지 않는 브라우저예요"); return; }
    watch.current = navigator.geolocation.watchPosition(
      (p) => { const ll: LL = [p.coords.latitude, p.coords.longitude]; setMe(ll); fixRef.current(ll); },
      // 터널·건물 사이에서 잠깐 위치를 못 잡는 오류(시간 초과 등)로는 끄지 않는다. 권한이 거부됐을 때만 끈다
      (e) => {
        if (e.code !== e.PERMISSION_DENIED) return;
        if (!quiet) flash("내 위치를 못 찾았어요. 위치 권한을 확인해 주세요");
        if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
        watch.current = null; setMe(null);
      },
      { enableHighAccuracy: true, maximumAge: 3000 },
    );
  };
  const toggleMe = () => {
    if (watch.current !== null) { navigator.geolocation.clearWatch(watch.current); watch.current = null; setMe(null); return; }
    startWatch();
  };
  useEffect(() => () => { if (watch.current !== null) navigator.geolocation.clearWatch(watch.current); }, []);
  // 출발 인증을 하고 구간을 타기 시작하면, 위치 권한을 이미 허용한 경우 내 위치를 자동으로 켠다 (팝업은 먼저 띄우지 않는다)
  const autoLeg = !!legKey;
  useEffect(() => {
    if (!autoLeg || watch.current !== null || !navigator.permissions) return;
    let dead = false;
    navigator.permissions.query({ name: "geolocation" }).then((st) => { if (!dead && st.state === "granted") startWatch(true); }).catch(() => {});
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLeg]);
  // 앱을 시작하려면 위치 권한이 있어야 한다. 내 위치에서 가장 가까운 대여소가 기본 출발지가 된다
  const [located, setLocated] = useState(false);
  // 첫 안내(시연 모드·AI 채팅): 위치 허용 뒤 탭마다 한 번
  const [welcome, setWelcome] = useState<0 | 1 | 2>(1);
  const demoBtnRef = useRef<HTMLButtonElement>(null);
  const chatBtnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { if (sessionStorage.getItem("welcomed")) setWelcome(0); } catch {}
  }, []);
  const closeWelcome = () => { setWelcome(0); try { sessionStorage.setItem("welcomed", "1"); } catch {} };
  const toggleDemo = (on: boolean, quiet = false) => {
    setDemo(on);
    if (!quiet) flash(on ? "🎬 시연 모드: 현장에 가지 않아도 버튼으로 도착 인증돼요" : "시연 모드를 껐어요. 실제 위치로 인증해요");
  };
  const onLocated = useCallback((lat: number, lng: number) => {
    setLocated(true);
    setMe([lat, lng]);
    startWatch(true);
    const [n] = nearestStarts(lat, lng, 1);
    // 대전 밖(가장 가까운 대여소가 4km 넘음)이면 대전역 예시 코스를 그대로 둔다
    if (!n || n.m > 4000) { flash("대전 밖이라 대전역 출발 예시 코스를 보여 드려요"); return; }
    setStartId(n.id);
    plan({ start: n.id }).then(() => flash(`내 위치에서 가까운 ${n.name} 대여소에서 출발해요`)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { live, onFix } = useLiveRide(legKey, legPath, me);
  useEffect(() => { fixRef.current = onFix; }, [onFix]);
  // 다음 칸까지 남은 거리: 타고 가는 중이면 내 위치에서 남은 경로, 아니면 구간 전체
  // 자전거 길 경로가 없으면 칸 거리는 직선×1.3이라, 남은 직선 거리에도 같은 비율을 곱해 숫자가 튀지 않게 한다
  const lineK = !route && legPath ? c!.legs[done - 1] / Math.max(1, meters(legPath[0], legPath[legPath.length - 1])) : 1;
  const legM = onLeg ? (live ? live.restM * lineK : c.legs[done - 1]) : 0;

  return (
    <div className={s.page}>
      <div className={s.app}>
        <header className={`${s.bar} ${located && welcome > 0 ? s.barCoach : ""}`}>
          <div className={s.logo} aria-hidden>
            <svg viewBox="0 0 40 28" width="30" height="21"><g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="19" r="6.5" /><circle cx="32" cy="19" r="6.5" /><path d="M8 19 15 7h12l5 12M15 7l6 12h-13M24 3h5" /></g></svg>
          </div>
          <div className={s.title}><b>갈겨?말겨?</b></div>
          <button ref={demoBtnRef} className={`${s.demoBtn} ${demo ? s.demoOn : ""} ${located && welcome === 1 ? s.coachOn : ""}`} aria-pressed={demo} aria-label={demo ? "시연 모드 끄기" : "시연 모드 켜기"}
            onClick={() => { if (welcome === 1) setWelcome(2); else closeWelcome(); toggleDemo(!demo, welcome === 1); }}>
            🎬 <span>{demo ? "시연 중" : "시연"}</span>
          </button>
          <button ref={chatBtnRef} className={`${s.chatBtn} ${located && welcome === 2 ? s.coachOn : ""}`} aria-label="AI에게 말하기" onClick={() => { closeWelcome(); setChatOpen(true); }}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16v11H9l-5 4z" /><path d="M8 10h.01M12 10h.01M16 10h.01" strokeWidth="3" /></svg>
            <span>AI 채팅</span>
          </button>
          <button className={s.iconBtn} aria-label="설정" onClick={() => setSetOpen(true)}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
          </button>
        </header>
        <div className={`${s.loadBar} ${loading ? s.loadOn : ""}`} role="progressbar" aria-hidden={!loading} aria-label="처리 중" />

        <section className={s.scene}>
          {c ? (
            <>
              <CourseMap course={c} route={route} routeState={routeState} done={done} focus={focus} me={me} live={live} ride={riding} onRide={onRide}
                onNode={tapStop} />
              <div className={s.chips} aria-label="코스 요약">
                <span><b>{(c.meters / 1000).toFixed(1)}</b>km</span>
                <span><b>{c.minutes}</b>분</span>
                <span className={s.ptsChip}><b>{earned}</b>/{maxP}P</span>
              </div>
              <div className={s.mapBtns}>
                {onLeg && (
                  <button aria-label={focus === "leg" ? "전체 코스 보기" : "지금 구간 보기"} onClick={() => setFocus(focus === "leg" ? "all" : "leg")}>
                    {focus === "leg" ? "전체" : "구간"}
                  </button>
                )}
                <button aria-label={me ? "내 위치 끄기" : "내 위치 보기"} aria-pressed={!!me} onClick={toggleMe}>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
                </button>
              </div>
              <div className={s.nextChip} role="status">
                {done > last ? <>🎉 완주! <b>{earned}P</b></>
                  : done === 0 ? <>🚲 <b>{startName}</b>에서 타슈를 빌려 출발해요</>
                  : riding !== null ? <>🚲 <b>{c.stops[done].name}</b>까지 가는 중 · 남은 <b>{((legM * rideLeft) / 1000).toFixed(1)}km</b></>
                  : <>{live?.off ? "새 길로 " : "다음 "}<b>{c.stops[done].name}</b>까지 <b>{(legM / 1000).toFixed(1)}km</b> · 약 {Math.max(1, Math.round((legM / 1000 / 12) * 60))}분</>}
              </div>
            </>
          ) : <p className={s.empty}>조건에 맞는 코스가 없어요. 목표 거리를 늘려 보세요.</p>}
          {busy && !chatOpen && (
            <div className={s.sceneLoad} role="status"><span className={s.spinner} aria-hidden />{replanning ? "남은 코스를 다시 짜는 중이에요…" : "코스를 새로 짜는 중이에요…"}</div>
          )}
        </section>

        {c && cur && (
          <section className={`${s.sheet} ${busy ? s.dim : ""}`} aria-busy={busy}>
            <ol className={s.strip} aria-label={`${Math.min(done, last + 1)}/${last + 1}칸 완료`}>
              {c.stops.map((x, j) => (
                <li key={j} className={j < done ? s.done : j === done ? s.cur : undefined}>
                  <button aria-label={`${j + 1}. ${KIND_SHORT[x.kind]} ${j <= done ? x.name : "잠김"}${j < done && canAddReceiptLater(x.kind, proofs[j]) ? " · 영수증 나중에 인증" : ""}`}
                    onClick={() => tapStop(j)}>
                    {j < done ? "✓" : j + 1}
                  </button>
                  <small>{KIND_SHORT[x.kind]}</small>
                </li>
              ))}
            </ol>

            <div className={s.card}>
              {done > last ? (
                <div className={s.finish}>
                  <div className={s.trophy} aria-hidden>🎉</div>
                  <h3>대전 한 바퀴 완주!</h3>
                  <p>{earned}P를 받았어요.{bonusEarned > 0 && <> (영수증 보너스 +{bonusEarned}P 포함)</>}</p>
                  {c.stops.some((x, j) => canAddReceiptLater(x.kind, proofs[j])) && (
                    <p className={s.small}>🧾 영수증을 깜빡했다면 아래 코스 전체 보기에서 가게별로 올릴 수 있어요</p>
                  )}
                  <button className={s.go} disabled={busy} onClick={() => plan({ reroll: true })}>{busy ? <><span className={`${s.spinner} ${s.spinSm} ${s.spinW}`} aria-hidden /> 만드는 중…</> : "새 코스 받기"}</button>
                </div>
              ) : (
                <>
                  <div className={s.step}>
                    <span>{cur.kind}<span className={s.stepSub}> · {cur.sub}</span></span>
                    {/숨은/.test(cur.tier) && <span className={`${s.tag} ${s.hid}`}>{cur.tier}</span>}
                    {cur.tier === "앵커" && <span className={`${s.tag} ${s.anc}`}>인기 가게</span>}
                    {done === 0 && !busy && (
                      <button className={s.star} aria-pressed={isSaved} aria-label={isSaved ? "코스 저장 취소" : "코스 저장"} title={isSaved ? "저장됨" : "코스 저장"} onClick={toggleSave}>
                        {isSaved ? "★" : "☆"}
                      </button>
                    )}
                  </div>
                  <h3>{cur.name}</h3>
                  {cur.reason && <p className={s.reason}><span aria-hidden>💬</span> {cur.reason}</p>}
                  {done === 0 && (
                    <ol className={s.preview} aria-label="출발 전 코스 미리보기">
                      {c.stops.slice(1).map((x, k) => {
                        const row = (
                          <>
                            <span className={s.pvIcon} aria-hidden>{KIND_EMOJI[x.kind]}</span>
                            <span className={s.pvName}>{x.name}</span>
                            <span className={s.pvKm}>{c.legs[k] ? (c.legs[k] < 50 ? "바로 옆" : `${(c.legs[k] / 1000).toFixed(1)}km`) : ""}</span>
                          </>
                        );
                        return (
                          <li key={k}>
                            {x.reason ? <InfoTip text={x.reason} label={x.name} className={s.pvRow}>{row}</InfoTip> : <div className={s.pvRow}>{row}</div>}
                          </li>
                        );
                      })}
                    </ol>
                  )}
                  <VerifyBox key={`${c.key}-${done}`} stop={cur} step={done} last={last} demo={demo} moving={riding !== null} onPass={pass} onBusy={setVerifying} />
                </>
              )}
            </div>

            <button className={s.more} onClick={() => setListOpen(true)}>
              {done === 0 ? "코스 바꾸기 · 저장한 코스 · 내 주변 추천" : "코스 전체 보기"}<span aria-hidden>▴</span>
            </button>
          </section>
        )}


        {listOpen && c && (
          <div className={s.backdrop} onClick={() => setListOpen(false)}>
            <div className={s.modal} role="dialog" aria-label="코스 전체 보기" onClick={(e) => e.stopPropagation()}>
                  <div className={s.moreBody}>
                    <div className={s.grab} />
                    <h2>{talked ? "내 코스" : "예시 코스"}</h2>
                    <ol className={s.list}>
                      {c.stops.map((x, j) => (
                        <li key={j} className={j < done ? s.done : j === done ? s.cur : undefined}>
                          <span className={s.n}>{j < done ? "✓" : j + 1}</span>
                          <div className={s.liBody}>
                            <b>{x.name}</b>
                            <small>{KIND_SHORT[x.kind]} · {x.sub}{proofs[j] && <> · <span className={s.proof}>{proofLabel(proofs[j])}</span></>}</small>
                            {j < done && canAddReceiptLater(x.kind, proofs[j]) && (
                              <button className={s.lateBtn} onClick={() => tapStop(j)}>🧾 영수증 추가 <b className={s.bonus}>+{receiptBonus(x.points)}P</b></button>
                            )}
                          </div>
                          <span className={s.km}>{j ? `${(c.legs[j - 1] / 1000).toFixed(1)}km` : ""}<b>+{proofs[j] ? proofPoints(x.points, proofs[j]) : x.points}P</b>{!proofs[j] && (x.kind === "식사" || x.kind === "카페·디저트") && <small className={s.bonus}>🧾+{receiptBonus(x.points)}</small>}</span>
                        </li>
                      ))}
                    </ol>
                    <div className={s.opts}>
                      <div className={s.selWrap}>
                        <span className={s.optLabel}>출발</span>
                        <button className={s.startBtn} aria-label={`출발 대여소: ${startName}. 바꾸기`} disabled={busy} onClick={() => { setListOpen(false); setPickOpen(true); }}>
                          <span>{startName}</span><span aria-hidden>▾</span>
                        </button>
                      </div>
                      <div className={s.seg} role="group" aria-label="목표 거리">
                        {TARGETS.map((t) => <button key={t} aria-pressed={t === target} disabled={busy} onClick={() => { setListOpen(false); setTarget(t); plan({ km: t }); }}>{t}km</button>)}
                      </div>
                      <div className={s.seg} role="group" aria-label="들를 곳 수">
                        {SPOTS.map((n) => <button key={n} aria-pressed={n === spots} disabled={busy} onClick={() => { setListOpen(false); setSpots(n); plan({ spots: n }); }}>{n}곳</button>)}
                      </div>
                    </div>
                    <div className={s.row}>
                      <button className={s.ghostBtn} style={{ flex: 1 }} aria-pressed={isSaved} onClick={toggleSave}>{isSaved ? "⭐ 저장됨" : "☆ 코스 저장"}</button>
                      <button className={s.ghostBtn} style={{ flex: 1 }} onClick={() => { setListOpen(false); setSavedOpen(true); }}>📂 저장한 코스{saved.length ? ` ${saved.length}` : ""}</button>
                    </div>
                    <div className={s.row}>
                      <button className={s.ghostBtn} style={{ flex: 1 }} disabled={busy} onClick={() => { setListOpen(false); setRecOpen(true); }}>📍 내 주변 추천 코스</button>
                      <button className={s.ghostBtn} style={{ flex: 1 }} disabled={busy} onClick={() => { setListOpen(false); plan({ reroll: true }); }}>
                        {busy ? "만드는 중…" : "다른 코스 받기"}
                      </button>
                    </div>
                  </div>
              <button className={s.go} onClick={() => setListOpen(false)}>닫기</button>
            </div>
          </div>
        )}

        <ChatSheet open={chatOpen} onClose={() => setChatOpen(false)} msgs={msgs} busy={busy} onSend={send}
          chips={onLeg ? ["☔ 비가 와요", "🚧 길이 막혔어요", "🍚 배불러요", "⏱ 시간이 없어요", "☕ 카페는 빼 줘"] : undefined}
          suggestions={[DEFAULT_TEXT, "서대전역에서 출발, 국수 먹고 커피 마시고 공원 산책하고 싶어요", "중앙로역 근처에서 3km만 가볍게, 디저트 맛집 위주로"]} />

        {pickOpen && (
          <StartPicker value={startId} onClose={() => setPickOpen(false)}
            onPick={(id) => { setPickOpen(false); if (id !== startId) { setStartId(id); plan({ start: id }); } }} />
        )}

        {recOpen && (
          <RecommendSheet startId={startId} target={target} spots={spots} prefs={talked ? res?.prefs : undefined}
            onPick={pickRec} onClose={() => setRecOpen(false)} />
        )}

        {c && lateJ !== null && c.stops[lateJ] && (
          <LateReceipt stop={c.stops[lateJ]} step={lateJ} onPass={(p) => lateDone(lateJ, p)} onClose={() => setLateJ(null)} />
        )}
        {savedOpen && (
          <SavedSheet list={saved} current={curKey} onPick={pickSaved} onClose={() => setSavedOpen(false)}
            onRemove={(k) => setSaved((l) => removeSaved(l, k))} />
        )}

        {!located && <LocationGate onReady={onLocated} />}
        {located && welcome !== 0 && (
          <Welcome step={welcome} onClose={closeWelcome} demoRef={demoBtnRef} chatRef={chatBtnRef} onNext={() => setWelcome(2)}
            demo={demo}
            onDemo={() => { setWelcome(2); toggleDemo(true, true); }}
            onChat={() => { closeWelcome(); setChatOpen(true); }} />
        )}

        {setOpen && (
          <div className={s.backdrop} onClick={() => setSetOpen(false)}>
            <div className={s.modal} role="dialog" aria-label="설정" onClick={(e) => e.stopPropagation()}>
              <div className={s.grab} />
              <h2>설정</h2>
              <label className={s.switch}>
                <span><b>시연 모드</b><small>위치 확인 없이 도착 인증해요. 영수증 인증은 그대로 AI가 확인해요.</small></span>
                <input type="checkbox" role="switch" checked={demo} onChange={(e) => toggleDemo(e.target.checked)} />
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
