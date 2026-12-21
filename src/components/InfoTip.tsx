"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** 작은 ⓘ 버튼. 누르거나(휴대폰) 마우스를 올리면(PC) 설명 말풍선이 뜬다.
 *  children을 주면 ⓘ 대신 그 내용(목록 한 줄 등)이 통째로 누를 수 있는 자리가 된다.
 *  목록이 스크롤 상자 안에 있어도 잘리지 않게 화면 기준(fixed)으로 띄운다. */
export default function InfoTip({ text, label, children, className }: { text: string; label: string; children?: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const hover = useRef(false);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const W = Math.min(260, window.innerWidth - 24);
    const left = Math.max(12, Math.min(r.left + r.width / 2 - W / 2, window.innerWidth - W - 12));
    const up = r.bottom + 90 > window.innerHeight; // 아래 공간이 모자라면 위로
    setPos({ left, top: up ? r.top - 6 : r.bottom + 6, up });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!btn.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={children ? undefined : `${label} 설명 보기`}
        aria-expanded={open}
        onClick={() => { if (!hover.current) setOpen((o) => !o); }}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") { hover.current = true; setOpen(true); } }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") { hover.current = false; setOpen(false); } }}
        className={className}
        style={children ? undefined : { flex: "none", alignSelf: "center", width: 26, height: 26, minWidth: 26, minHeight: 26, maxHeight: 26, padding: 0, border: 0, borderRadius: "50%", background: open ? "var(--brand, #0f9f4f)" : "var(--soft, #eef3ee)", color: open ? "#fff" : "var(--mute, #5f6f66)", font: "700 13px/26px sans-serif", textAlign: "center", cursor: "pointer" }}
      >{children ?? "i"}</button>
      {open && pos && (
        <div
          role="tooltip"
          style={{ position: "fixed", left: pos.left, top: pos.top, transform: pos.up ? "translateY(-100%)" : undefined, width: Math.min(260, window.innerWidth - 24), zIndex: 1000, padding: "9px 12px", borderRadius: 12, background: "#173d2a", color: "#fff", fontSize: 13, lineHeight: 1.45, boxShadow: "0 6px 18px #0004", pointerEvents: "none" }}
        >{text}</div>
      )}
    </>
  );
}
