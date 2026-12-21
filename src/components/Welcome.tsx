"use client";
import { useEffect, useState, type RefObject } from "react";
import s from "@/app/page.module.css";

type R = { x: number; y: number; w: number; h: number };
const box = (el: Element | null | undefined): R | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

/**
 * 첫 안내(코치마크): 위치 허용 뒤 한 번. 화면을 어둡게 하고 헤더 버튼을 하나씩 화살표 말풍선으로 가리킨다.
 * 1단계 🎬 시연 버튼 → 2단계 AI 채팅 버튼. 가리킨 버튼은 막 위에서 빛나고 바로 누를 수 있다
 */
export default function Welcome({ step, demo, demoRef, chatRef, onDemo, onChat, onNext, onClose }: {
  step: 1 | 2; demo: boolean;
  demoRef: RefObject<HTMLButtonElement | null>; chatRef: RefObject<HTMLButtonElement | null>;
  onDemo: () => void; onChat: () => void; onNext: () => void; onClose: () => void;
}) {
  const [rs, setRs] = useState<{ t: R; app: R } | null>(null);
  useEffect(() => {
    const m = () => {
      const el = (step === 1 ? demoRef : chatRef).current;
      const t = box(el), app = box(el?.closest("header"));
      if (t && app) setRs({ t, app });
    };
    m();
    window.addEventListener("resize", m);
    return () => window.removeEventListener("resize", m);
  }, [step, demoRef, chatRef]);
  if (!rs) return null;

  const { t, app } = rs;
  const W = Math.min(320, app.w - 24);
  const cx = t.x + t.w / 2;
  const left = Math.min(app.x + app.w - 12 - W, Math.max(app.x + 12, cx - W / 2));
  const top = t.y + t.h + 22;

  return (
    <div className={s.coach} role="dialog" aria-label="처음 안내" onClick={onClose}>
      <div className={s.coachTip} style={{ left, top, width: W }} onClick={(e) => e.stopPropagation()}>
        <span className={s.coachArrow} style={{ left: cx - left }} aria-hidden />
        <small className={s.coachStep}>{step}/2</small>
        {step === 1 ? (
          <>
            <b>👆 시연자는 이쪽을 눌러 시연해 보세요</b>
            <p>현장에 가지 않아도 자전거가 지도를 따라 움직이고, 버튼 한 번으로 도착 인증돼요.</p>
            <div className={s.coachBtns}>
              <button className={s.coachGo} onClick={onDemo}>🎬 시연 모드 켜기</button>
              <button className={s.coachNext} onClick={onNext}>다음</button>
            </div>
          </>
        ) : (
          <>
            {demo && <span className={s.coachDone}>✅ 시연 모드를 켰어요. 버튼만 눌러도 도착 인증돼요</span>}
            <b>👆 AI 채팅으로 코스를 추천받아 보세요</b>
            <p>&ldquo;국수 먹고 커피 마시고 공원 산책하고 싶어요&rdquo;처럼 말하면 AI가 코스를 새로 짜 줘요.</p>
            <div className={s.coachBtns}>
              <button className={s.coachGo} onClick={onChat}>💬 AI 채팅 열기</button>
              <button className={s.coachNext} onClick={onClose}>둘러보기</button>
            </div>
          </>
        )}
      </div>
      <button className={s.coachSkip} onClick={onClose}>안내 건너뛰기</button>
    </div>
  );
}
