"use client";
import { useMemo, useState } from "react";
import s from "@/app/page.module.css";
import { QUICK, STARTS, nearestStarts, searchStarts, startName, type StartStation } from "@/lib/starts";

type Near = StartStation & { m: number };

/** 출발 대여소 고르기: 자주 쓰는 곳 4개 + 이름 검색 + 내 위치에서 가까운 곳 */
export default function StartPicker({ value, onPick, onClose }: { value: string; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [near, setNear] = useState<Near[] | null>(null);
  const [geoMsg, setGeoMsg] = useState("");
  const found = useMemo(() => searchStarts(q), [q]);

  const locate = () => {
    if (!navigator.geolocation) { setGeoMsg("이 브라우저에서는 위치를 쓸 수 없어요."); return; }
    setGeoMsg("위치를 찾는 중이에요…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const r = nearestStarts(p.coords.latitude, p.coords.longitude);
        setNear(r);
        setGeoMsg(r[0] && r[0].m > 4000 ? "원도심에서 멀어서 가장 가까운 대여소도 4km 넘게 떨어져 있어요." : "");
      },
      () => setGeoMsg("위치 권한이 없어요. 이름으로 찾아 주세요."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const row = (x: { id: string; name: string }, extra?: string) => (
    <button key={x.id} className={s.startRow} aria-pressed={x.id === value} onClick={() => onPick(x.id)}>
      <span>{x.name}</span>{extra && <small>{extra}</small>}
    </button>
  );

  return (
    <div className={s.backdrop} onClick={onClose}>
      <div className={s.modal} role="dialog" aria-label="출발 대여소 고르기" onClick={(e) => e.stopPropagation()}>
        <div className={s.grab} aria-hidden />
        <h2>어디서 출발할까요?</h2>
        <button className={s.ghostBtn} onClick={locate}>📍 내 위치에서 가까운 대여소</button>
        {geoMsg && <p className={s.small}>{geoMsg}</p>}
        {near && <div className={s.startList}>{near.map((x) => row(x, x.m >= 1000 ? `${(x.m / 1000).toFixed(1)}km` : `${x.m}m`))}</div>}
        <input className={s.startSearch} type="search" placeholder={`대여소 이름 검색 (${STARTS.length}곳)`} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <div className={s.startList}>
          {q
            ? (found.length ? found.map((x) => row(x)) : <p className={s.small}>“{q}” 대여소가 없어요. 동 이름이나 역 이름으로 찾아보세요.</p>)
            : QUICK.map(([id]) => row({ id, name: startName(id) }))}
        </div>
      </div>
    </div>
  );
}
