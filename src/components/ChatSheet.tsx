"use client";
import { useEffect, useRef, useState } from "react";
import s from "@/app/page.module.css";

export interface ChatMsg {
  role: "ai" | "me";
  text: string;
  /** AI 답장 아래 버튼 문구 (누르면 창을 닫고 코스를 보여 준다) */
  action?: string;
  /** 조건을 실제 AI가 뽑았는지 (false면 키워드 대체) */
  ai?: boolean;
  /** AI 답장 아래 고르기 버튼 (예: 목적지가 멀 때 "들를 곳 줄이기", "목적지 빼고 짜기") */
  choices?: { label: string; run: () => void }[];
}

/** 말풍선 버튼을 누르면 아래에서 올라오는 대화창. 사용자의 문장을 받아 코스를 만든다 */
export default function ChatSheet({ open, onClose, msgs, busy, onSend, suggestions, chips }: {
  open: boolean; onClose: () => void; msgs: ChatMsg[]; busy: boolean; onSend: (t: string) => void; suggestions: string[];
  /** 코스를 도는 중에 보여 줄 상황 버튼 (누르면 남은 코스를 다시 짠다). 있으면 대화 중에도 항상 보인다 */
  chips?: string[];
}) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (open) end.current?.scrollIntoView({ block: "end" }); }, [open, msgs, busy]);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => input.current?.focus(), 250);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => { clearTimeout(t); window.removeEventListener("keydown", esc); };
  }, [open, onClose]);

  const submit = (t = text) => {
    const v = t.trim();
    if (!v || busy) return;
    onSend(v);
    setText("");
  };
  const fresh = msgs.length === 1;

  return (
    <div className={`${s.chatWrap} ${open ? s.chatOn : ""}`} aria-hidden={!open}>
      <div className={s.chatDim} onClick={onClose} />
      <div className={s.chat} role="dialog" aria-label="AI 코스 도우미" aria-modal="true">
        <div className={s.chatHead}>
          <span className={s.botFace} aria-hidden>🚲</span>
          <div><b>타슈 코스 도우미</b><small>말하면 AI가 코스를 짜 줘요</small></div>
          <button className={s.iconBtn} aria-label="대화창 닫기" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 9l6 6 6-6" /></svg>
          </button>
        </div>
        <div className={s.chatBody}>
          {msgs.map((m, i) => (
            <div key={i} className={`${s.bubbleRow} ${m.role === "me" ? s.mine : ""}`}>
              <div className={s.bubble}>
                {m.text}
                {m.role === "ai" && m.ai === false && <small className={s.fallback}>AI 키가 없어 키워드로 이해했어요</small>}
                {m.action && <button className={s.bubbleBtn} onClick={onClose}>{m.action} →</button>}
                {m.choices?.map((c) => <button key={c.label} className={s.bubbleBtn} disabled={busy} onClick={c.run}>{c.label}</button>)}
              </div>
            </div>
          ))}
          {busy && (
            <div className={s.bubbleRow}><div className={`${s.bubble} ${s.typing}`} role="status"><i /><i /><i /><span>AI가 코스를 짜는 중이에요</span></div></div>
          )}
          {chips && !busy && (
            <div className={s.sugs}>
              <small>여행 중에 상황이 바뀌었나요? 남은 코스만 다시 짜 드려요</small>
              {chips.map((t) => <button key={t} onClick={() => submit(t.replace(/^\S+\s/, ""))}>{t}</button>)}
            </div>
          )}
          {!chips && fresh && !busy && (
            <div className={s.sugs}>
              <small>이렇게 말해 보세요</small>
              {suggestions.map((t) => <button key={t} onClick={() => submit(t)}>{t}</button>)}
            </div>
          )}
          <div ref={end} />
        </div>
        <form className={s.chatInput} onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <textarea id="chat-input" ref={input} rows={1} value={text} placeholder="예) 칼국수 먹고 조용한 카페 가고 싶어요"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
          <button type="submit" aria-label="보내기" disabled={busy || !text.trim()}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
          </button>
        </form>
      </div>
    </div>
  );
}
