import type { Prefs } from "./types";

/** API 키가 없거나 AI 호출이 실패할 때 쓰는 키워드 대체 파서 */
export function keywordPrefs(t: string, targetKm: number): Prefs {
  const p: Prefs = { food: [], cafe: [], sight: [], avoidAnchor: false, targetKm };
  const add = (re: RegExp, arr: string[], v: string[]) => { if (re.test(t)) arr.push(...v); };
  add(/칼국수|국수|냉면|우동/, p.food, ["국수/칼국수"]);
  add(/고기|삼겹|구이|한우/, p.food, ["돼지고기", "소고기"]);
  add(/중식|짜장|짬뽕|중국/, p.food, ["중국집"]);
  add(/떡볶이|분식|김밥/, p.food, ["분식"]);
  add(/백반|한식|한정식/, p.food, ["백반/한정식"]);
  add(/쌀국수|베트남|동남아/, p.food, ["베트남"]);
  add(/빵|베이커리|도넛|디저트/, p.cafe, ["빵/도넛"]);
  add(/커피|카페|라떼/, p.cafe, ["카페"]);
  add(/옛|근현대|역사|건물|전시|미술/, p.sight, ["문화시설", "근현대", "관사", "헤레디움", "기념관"]);
  add(/골목|벽화|사진|거리/, p.sight, ["거리", "벽화", "소제동", "관광지"]);
  if (/피하|붐비|줄|웨이팅|안 유명|숨은|덜 알려/.test(t)) p.avoidAnchor = true;
  if (/서대전/.test(t)) p.startId = "ST0408";
  else if (/대전역/.test(t)) p.startId = "ST0065";
  else if (/중앙로|성심당 앞/.test(t)) p.startId = "ST1067";
  else if (/중구청/.test(t)) p.startId = "ST0043";
  const k = t.match(/(\d+)\s*(km|킬로)/);
  if (k) p.targetKm = Math.min(10, Math.max(3, +k[1]));
  return p;
}
