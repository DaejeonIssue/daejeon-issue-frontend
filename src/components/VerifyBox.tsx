"use client";
import { useEffect, useRef, useState } from "react";
import type { Stop } from "@/lib/types";
import { checkLocation, RECEIPT_KINDS, VERIFY_RADIUS_M, type Proof, type ReceiptCheck } from "@/lib/verify";
import s from "@/app/page.module.css";

// 긴 변 1568px 정도면 영수증 글자를 읽기에 충분하고 업로드도 가볍다
const MAX_SIDE = 1568;

/** 사진을 줄여 JPEG base64(접두어 없이)로 바꾼다 */
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL("image/jpeg", 0.85).split(",")[1];
}

function here(): Promise<GeolocationPosition> {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error("위치를 지원하지 않는 브라우저예요."));
    navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  });
}

const GEO_ERR: Record<number, string> = {
  1: "위치 권한이 꺼져 있어요. 브라우저 설정에서 위치를 허용해 주세요.",
  2: "지금 위치를 찾을 수 없어요. 밖으로 나와서 다시 눌러 주세요.",
  3: "위치를 찾는 데 시간이 오래 걸려요. 다시 눌러 주세요.",
};

export default function VerifyBox({ stop, step, demo, moving, onPass, onBusy }: { stop: Stop; step: number; demo: boolean; moving?: boolean; onPass: (p: Proof) => void; onBusy?: (b: string) => void }) {
  const [busy, setBusy] = useState<"" | "위치" | "영수증">("");
  // 부모(상단 로딩 막대)에 진행 상태를 알린다. 칸이 바뀌어 사라질 때는 꺼 준다
  useEffect(() => { onBusy?.(busy); }, [busy, onBusy]);
  useEffect(() => () => onBusy?.(""), [onBusy]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const shop = (RECEIPT_KINDS as readonly string[]).includes(stop.kind);
  const label = step === 0 ? "타슈 대여하고 출발" : step === 4 ? "반납하고 보상 받기" : "위치로 도착 인증";

  async function byLocation() {
    if (demo) { onPass({ method: "시연" }); return; }
    setBusy("위치"); setMsg(null);
    try {
      const p = await here();
      const r = checkLocation(stop, { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
      if (r.ok) onPass({ method: "위치", meters: r.meters });
      else setMsg({ ok: false, text: `아직 ${r.meters >= 1000 ? `${(r.meters / 1000).toFixed(1)}km` : `${r.meters}m`} 떨어져 있어요. ${VERIFY_RADIUS_M}m 안에서 다시 눌러 주세요.` });
    } catch (e) {
      const code = (e as GeolocationPositionError).code;
      setMsg({ ok: false, text: GEO_ERR[code] ?? (e as Error).message ?? "위치를 확인하지 못했어요." });
    }
    setBusy("");
  }

  async function byReceipt(f: File) {
    setBusy("영수증"); setMsg({ ok: true, text: "AI가 영수증을 읽고 있어요…" });
    try {
      const image = await shrink(f);
      const r = (await fetch("/api/verify/receipt", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: stop.id, name: stop.name, image, mediaType: "image/jpeg" }),
      }).then((x) => x.json())) as ReceiptCheck;
      if (r.ok) onPass({ method: "영수증", storeName: r.storeName || stop.name });
      else setMsg({ ok: false, text: r.storeName ? `영수증 상호: ${r.storeName}. ${r.message}` : r.message });
    } catch {
      setMsg({ ok: false, text: "사진을 읽지 못했어요. 다른 사진으로 다시 해 주세요." });
    }
    setBusy("");
    if (file.current) file.current.value = "";
  }

  return (
    <>
      <div className={s.row}>
        <button className={s.go} disabled={!!busy || moving} onClick={byLocation}>
          {moving ? "🚲 이동 중…" : busy === "위치" ? <><span className={`${s.spinner} ${s.spinSm} ${s.spinW}`} aria-hidden /> 내 위치 확인 중…</> : `${label}${demo ? " (시연)" : ""} +${stop.points}P`}
        </button>
        <a className={s.ghost} href={`https://map.kakao.com/link/to/${encodeURIComponent(stop.name)},${stop.lat},${stop.lng}`} target="_blank" rel="noopener noreferrer">길찾기</a>
      </div>
      {shop && (
        <>
          <button className={`${s.ghostBtn} ${s.wide}`} disabled={!!busy || moving} onClick={() => file.current?.click()}>
            {busy === "영수증" ? <span className={s.inline}><span className={`${s.spinner} ${s.spinSm}`} aria-hidden /> AI가 영수증 읽는 중…</span> : "영수증 사진으로 인증 (AI)"}
          </button>
          <input ref={file} type="file" accept="image/*" capture="environment" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) byReceipt(f); }} />
        </>
      )}
      {msg && <p className={`${s.verifyMsg} ${msg.ok ? "" : s.bad}`} role="status">{busy && <span className={`${s.spinner} ${s.spinSm}`} aria-hidden />}{msg.text}</p>}
    </>
  );
}
