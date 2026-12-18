// 장소 데이터(places.json)에 없는 큰 목적지(백화점, 경기장 등). 사용자가 출발지·반납지로 말하면 가장 가까운 타슈 대여소로 바꾼다.
// 좌표는 같은 주소의 가게들(places.json)에서 가져왔다

export interface Landmark { name: string; aliases: string[]; lat: number; lng: number }

export const LANDMARKS: Landmark[] = [
  { name: "대전신세계 Art & Science", aliases: ["대전신세계", "신세계백화점", "신세계", "아트앤사이언스", "artscience"], lat: 36.37519, lng: 127.38218 },
  { name: "갤러리아 타임월드", aliases: ["갤러리아", "타임월드"], lat: 36.35195, lng: 127.37817 },
  { name: "롯데백화점 대전점", aliases: ["롯데백화점"], lat: 36.34068, lng: 127.38954 },
  { name: "현대프리미엄아울렛 대전점", aliases: ["현대아울렛", "현대프리미엄아울렛", "대전아울렛"], lat: 36.42344, lng: 127.39852 },
  { name: "한화생명 볼파크", aliases: ["볼파크", "이글스파크", "한화야구장", "대전야구장", "야구장"], lat: 36.31734, lng: 127.42801 },
  { name: "대전월드컵경기장", aliases: ["월드컵경기장", "대전축구장"], lat: 36.36383, lng: 127.32659 },
  { name: "대전컨벤션센터", aliases: ["컨벤션센터", "dcc"], lat: 36.37497, lng: 127.39168 },
];

const squash = (t: string) => t.replace(/[\s()·,.&-]/g, "").toLowerCase();

/** 말한 이름이 큰 목적지의 별칭과 맞으면 그 목적지. "대전 신세계 백화점", "신세계 대전점"처럼 앞뒤가 붙어도 찾는다 */
export function findLandmark(said: string): Landmark | undefined {
  const q = squash(said);
  if (q.length < 2) return undefined;
  return LANDMARKS.find((l) => [l.name, ...l.aliases].some((a) => { const k = squash(a); return k === q || q.includes(k) || (q.length >= 3 && k.includes(q)); }));
}
