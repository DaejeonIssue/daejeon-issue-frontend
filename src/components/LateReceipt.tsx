"use client";
import { useRef, useState } from "react";
import type { Stop } from "@/lib/types";
import { receiptBonus, type Proof } from "@/lib/verify";
import { checkReceipt, receiptFailText } from "@/lib/receipt";
import s from "@/app/page.module.css";

/**
 * 지나간 가게 영수증 나중에 인증: 위치(또는 시연)로 지나간 식사·카페 칸에 영수증을 올리면
 * 영수증 가산분만 더 받는다. 처음부터 영수증으로 인증한 것과 합계가 같다.
 */
export default function LateReceipt({ stop, step, onPass, onClose }: {
  stop: Stop; step: number; onPass: (p: Proof) => void; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const bonus = receiptBonus(stop.points);

  async function send(f: File) {
    setBusy(true); setMsg({ ok: true, text: "AI가 영수증을 읽고 있어요…" });
    const r = await checkReceipt(stop, f);
    setBusy(false);
    if (file.current) file.current.value = "";
    if (r.ok) onPass({ method: "영수증", storeName: r.storeName || stop.name, late: true });
    else setMsg({ ok: false, text: receiptFailText(r) });
  }

  return (
    <div className={s.backdrop} onClick={() => !busy && onClose()}>
      <div className={s.modal} role="dialog" aria-label="영수증 나중에 인증" onClick={(e) => e.stopPropagation()}>
        <div className={s.grab} aria-hidden />
        <h2>🧾 영수증 나중에 인증</h2>
        <p><b>{step + 1}. {stop.name}</b></p>
        <p className={s.small}>깜빡했던 영수증을 지금 찍어 올리면 AI가 상호를 확인하고 <b className={s.bonus}>+{bonus}P</b>를 더 드려요. 한 가게에 한 번만 받을 수 있어요.</p>
        <div className={s.row}>
          <button className={s.go} disabled={busy} onClick={() => file.current?.click()}>
            {busy ? <><span className={`${s.spinner} ${s.spinSm} ${s.spinW}`} aria-hidden /> 확인 중…</> : <>영수증 사진 올리기 +{bonus}P</>}
          </button>
          <button className={s.ghostBtn} disabled={busy} onClick={onClose}>닫기</button>
        </div>
        <input ref={file} type="file" accept="image/*" capture="environment" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) send(f); }} />
        {msg && <p className={`${s.verifyMsg} ${msg.ok ? "" : s.bad}`} role="status">{busy && <span className={`${s.spinner} ${s.spinSm}`} aria-hidden />}{msg.text}</p>}
      </div>
    </div>
  );
}
