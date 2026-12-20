"use client";
import s from "@/app/page.module.css";
import type { SavedCourse } from "@/lib/saved";

const EMOJI: Record<string, string> = { 식사: "🍚", "카페·디저트": "☕", 볼거리: "📍" };

function when(t: number) {
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** 저장한 코스 목록: 눌러서 불러오기, 🗑로 지우기 */
export default function SavedSheet({ list, current, onPick, onRemove, onClose }: {
  list: SavedCourse[]; current?: string;
  onPick: (x: SavedCourse) => void; onRemove: (key: string) => void; onClose: () => void;
}) {
  return (
    <div className={s.backdrop} onClick={onClose}>
      <div className={s.modal} role="dialog" aria-label="저장한 코스" onClick={(e) => e.stopPropagation()}>
        <div className={s.grab} aria-hidden />
        <h2>저장한 코스</h2>
        {!list.length && <p className={s.small}>아직 저장한 코스가 없어요. 마음에 드는 코스에서 ☆ 저장을 눌러 주세요.</p>}
        <ol className={s.recList}>
          {list.map((x) => {
            const c = x.course;
            return (
              <li key={x.key} className={s.savedItem}>
                <button className={s.recCard} onClick={() => onPick(x)} aria-current={x.key === current || undefined}>
                  <span className={s.recHead}>
                    <b>{x.title}</b>
                    <span>{(c.meters / 1000).toFixed(1)}km · {c.minutes}분</span>
                    {x.key === current && <span className={`${s.tag} ${s.hid}`}>지금 코스</span>}
                  </span>
                  <span className={s.recStops}>{c.stops.slice(1, -1).map((st) => `${EMOJI[st.kind] ?? ""} ${st.name}`).join(" → ")}</span>
                  <span className={s.recPts}>{when(x.savedAt)} 저장</span>
                </button>
                <button className={s.savedDel} aria-label={`${x.title} 저장 지우기`} onClick={() => onRemove(x.key)}>🗑</button>
              </li>
            );
          })}
        </ol>
        <button className={s.go} onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}
