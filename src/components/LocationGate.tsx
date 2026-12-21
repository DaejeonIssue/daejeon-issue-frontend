"use client";
import { useCallback, useEffect, useState } from "react";
import s from "@/app/page.module.css";

type State = "check" | "ask" | "locating" | "denied" | "error" | "unsupported";

const MSG: Partial<Record<State, string>> = {
  denied: "위치 권한이 꺼져 있어요. 주소창 옆 자물쇠(또는 브라우저 설정)에서 이 사이트의 위치를 '허용'으로 바꾼 뒤 다시 눌러 주세요.",
  error: "위치를 찾지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  unsupported: "이 브라우저에서는 위치를 쓸 수 없어요. 휴대폰 기본 브라우저나 크롬으로 열어 주세요.",
};

/**
 * 앱 첫 화면: 위치 권한을 받아야 시작할 수 있다. 내 위치가 코스의 기본 출발지가 된다.
 * 이미 허용돼 있으면 버튼 없이 바로 위치를 찾는다. 거부하면 다시 허용할 때까지 앱을 쓸 수 없다
 */
export default function LocationGate({ onReady }: { onReady: (lat: number, lng: number) => void }) {
  const [state, setState] = useState<State>("check");

  const locate = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) { setState("unsupported"); return; }
    setState("locating");
    navigator.geolocation.getCurrentPosition(
      (p) => onReady(p.coords.latitude, p.coords.longitude),
      (e) => setState(e.code === e.PERMISSION_DENIED ? "denied" : "error"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }, [onReady]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!navigator.geolocation) { setState("unsupported"); return; }
    let dead = false;
    const ask = () => { if (!dead) setState("ask"); };
    if (!navigator.permissions) { ask(); return; }
    navigator.permissions.query({ name: "geolocation" }).then((st) => {
      if (dead) return;
      if (st.state === "granted") locate();
      else if (st.state === "denied") setState("denied");
      else ask();
    }).catch(ask);
    return () => { dead = true; };
  }, [locate]);

  const busy = state === "check" || state === "locating";
  return (
    <div className={s.gate} role="dialog" aria-modal="true" aria-label="위치 권한 요청">
      <div className={s.gateBox}>
        <div className={s.gateIcon} aria-hidden>📍</div>
        <h2>내 위치에서 출발해요</h2>
        <p>지금 계신 곳에서 가장 가까운 타슈 대여소를 출발지로 코스를 짜고, 도착하면 위치로 인증해요. 위치 권한을 허용해야 시작할 수 있어요.</p>
        {MSG[state] && <p className={s.gateErr} role="alert">{MSG[state]}</p>}
        {state !== "unsupported" && (
          <button className={s.go} disabled={busy} onClick={locate}>
            {busy ? <><span className={`${s.spinner} ${s.spinSm} ${s.spinW}`} aria-hidden /> 위치 찾는 중…</> : state === "ask" ? "위치 허용하고 시작하기" : "다시 시도"}
          </button>
        )}
      </div>
    </div>
  );
}
