"use client";
import type { Course, StopKind } from "@/lib/types";

// 5칸 위치: 1 오른쪽 아래(출발) → 2 왼쪽 → 3 오른쪽 → 4 가운데 위 → 5 꼭대기
const POS: [number, number][] = [[300, 445], [95, 365], [255, 300], [150, 200], [205, 95]];
const PATH = `M300 445 C 230 430, 120 420, 95 365 S 210 330, 255 300 S 140 250, 150 200 S 230 140, 205 95`;
const ICON: Record<StopKind, string> = {
  출발: "M-9 4a5 5 0 1 0 0.1 0M9 4a5 5 0 1 0 0.1 0M-9 4l5-10h8l5 10M-4-6l-2-4h-3M4-6l2-3",
  식사: "M-6-10v8a3 3 0 0 0 6 0v-8M-3-10v20M5-10c-3 2-3 9 0 10v10",
  "카페·디저트": "M-9-4h14v6a7 7 0 0 1-14 0zM5-2h3a3 3 0 0 1 0 6h-4M-5-12c-1 2 1 3 0 5M0-12c-1 2 1 3 0 5",
  볼거리: "M-10 10h20M-8 10V-2M0 10V-2M8 10V-2M-11-2h22L0-10z",
  도착: "M-9-2h18v12h-18zM-11-7h22v5h-22zM0-7v17M0-7c-4-6-10-3-6 0M0-7c4-6 10-3 6 0",
};
const LOCK = "M-6-1h12v10h-12zM-4-1v-4a4 4 0 0 1 8 0v4";

export default function CourseMountain({ course, done, onNode }: { course: Course; done: number; onNode: (i: number) => void }) {
  const cum = course.legs.reduce<number[]>((a, l) => [...a, a[a.length - 1] + l], [0]);
  const prog = Math.min(done, 4) / 4;
  return (
    <svg viewBox="0 0 400 520" role="img" aria-label="코스 진행 지도" overflow="visible" style={{ display: "block", width: "100%", height: "clamp(260px, 40dvh, 400px)" }}>
      <defs>
        <linearGradient id="skyG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c9ecf7" /><stop offset="1" stopColor="#eaf8d6" /></linearGradient>
      </defs>
      <rect x="-300" width="1000" height="520" fill="url(#skyG)" />
      <circle cx="330" cy="78" r="24" fill="#fff6c9" />
      {/* 대전 도심 실루엣 (한빛탑 + 빌딩) */}
      <g fill="#9fd3a9" opacity=".7">
        <path d="M18 250v-46h18v-14h16v60zM60 250v-70h22v70zM88 250v-38h16v38zM300 250v-58h20v58zM326 250v-84h18v84zM350 250v-40h30v40z" />
        <path d="M118 250v-36h6v-40l6-28 6 28v40h6v36z" />
        <circle cx="130" cy="146" r="6" />
      </g>
      <path d="M-300 330 H-10 Q 90 120 190 250 T 410 230 H700 V520 H-300Z" fill="var(--h1)" />
      <path d="M60 380 Q 200 20 330 300 T 420 330 H700 V520 H60Z" fill="var(--h2)" />
      <path d="M-300 420 H-10 Q 120 300 250 400 T 410 380 H700 V520 H-300Z" fill="var(--h3)" />
      <path d="M-300 490 H-10 Q 120 450 220 480 T 410 465 H700 V520 H-300Z" fill="var(--river)" opacity=".85" />
      <text x="20" y="508" fontSize="13" fill="#fff" opacity=".9">대전천</text>
      {/* 자전거 도로: 회색 길 + 가운데 흰 점선, 지나온 구간은 초록으로 칠한다 */}
      <path d={PATH} fill="none" stroke="#ffffff" strokeWidth="22" strokeLinecap="round" opacity=".55" />
      <path d={PATH} fill="none" stroke="#6f7f75" strokeWidth="16" strokeLinecap="round" />
      <path d={PATH} fill="none" stroke="#0f9f4f" strokeWidth="16" strokeLinecap="round" pathLength={100} strokeDasharray={`${prog * 100} 100`} />
      <path d={PATH} fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="7 8" opacity=".9" />
      {course.stops.map((s, i) => {
        const [x, y] = POS[i];
        const open = i <= done, cur = i === done, fin = i < done;
        const fill = fin ? "#0f9f4f" : cur ? "#b4de2c" : "#ffffff";
        const col = fin ? "#fff" : cur ? "#213400" : "#5f8f74";
        return (
          <g key={i} className="node" tabIndex={0} role="button" aria-label={`${i + 1}번 ${s.kind} ${open ? s.name : "잠김"}`}
            opacity={open ? 1 : 0.92} onClick={() => onNode(i)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onNode(i); } }}>
            <g transform={`translate(${x} ${y})`}>
              <g className={cur ? "pulse" : undefined}>
                <circle r="30" fill={fill} stroke={open ? "#ffffff" : "#b9d3bf"} strokeWidth={open ? 6 : 3} />
                <path d={open ? ICON[s.kind] : LOCK} fill="none" stroke={col} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            </g>
            <text x={x} y={y + 50} textAnchor="middle" fontSize="14" fontWeight="700" fill="#fff" stroke="#0a5a2c" strokeWidth="3" paintOrder="stroke">
              {i === 0 ? "출발" : `${(cum[i] / 1000).toFixed(1)}km`}
            </text>
            {cur && (
              <text x={x} y={y - 40} textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff" stroke="#0a5a2c" strokeWidth="3" paintOrder="stroke">
                {done === 0 ? "여기서 출발!" : "다음은 여기!"}
              </text>
            )}
          </g>
        );
      })}
      <g transform="translate(18 395)">
        <rect width="58" height="50" rx="10" fill={done > 4 ? "#b4de2c" : "#0f9f4f"} />
        <path d="M6 14h46M29 14v36M29 14c-8-14-22-6-10 0M29 14c8-14 22-6 10 0" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
}
