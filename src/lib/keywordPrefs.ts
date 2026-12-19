import { snapSpots } from "./engine";
import type { Prefs } from "./types";

/** 데이터에 없는 장소 종류. AI 없이 읽을 때도 엉뚱한 곳으로 채우지 않고 "추천할 수 없어요"라고 알린다 */
const UNSUPPORTED: [RegExp, string][] = [
  [/굿즈/, "굿즈샵"], [/피규어|프라모델|애니(메이션)? ?(샵|가게|숍)/, "피규어 가게"], [/복권/, "복권방"],
  [/옷가게|옷 ?쇼핑|의류/, "옷가게"], [/소품샵|소품 ?가게/, "소품샵"], [/노래방|코인노래/, "노래방"],
  [/pc방|피시방/i, "PC방"], [/방탈출/, "방탈출"], [/술집|이자카야|호프집/, "술집"],
];

/** API 키가 없거나 AI 호출이 실패할 때 쓰는 키워드 대체 파서 */
export function keywordPrefs(t: string, targetKm: number): Prefs {
  const p: Prefs = { food: [], cafe: [], sight: [], avoidAnchor: false, targetKm };
  const add = (re: RegExp, arr: string[], v: string[]) => { if (re.test(t)) arr.push(...v); };
  add(/칼국수|국수|우동/, p.food, ["국수/칼국수"]);
  add(/냉면|밀면/, p.food, ["냉면"]);
  add(/고기|삼겹|한우|갈비/, p.food, ["돼지고기", "소고기"]);
  add(/닭갈비|오리/, p.food, ["닭/오리"]);
  add(/곱창|막창/, p.food, ["곱창"]);
  add(/족발|보쌈/, p.food, ["족발/보쌈"]);
  add(/중식|짜장|짬뽕|중국/, p.food, ["중국집"]);
  add(/마라|훠궈/, p.food, ["마라탕"]);
  add(/떡볶이|분식|김밥/, p.food, ["분식"]);
  add(/백반|한식|한정식/, p.food, ["백반/한정식"]);
  add(/국밥|해장국|찌개|삼계탕/, p.food, ["국/탕/찌개"]);
  add(/치킨/, p.food, ["치킨"]);
  add(/돈가스|돈까스|카레|덮밥/, p.food, ["경양식", "돈가스"]);
  add(/초밥|스시|라멘|일식/, p.food, ["일식"]);
  add(/횟집|회 먹/, p.food, ["횟집"]);
  add(/해산물|조개|해물/, p.food, ["해산물"]);
  add(/쌀국수|베트남|동남아/, p.food, ["베트남"]);
  add(/피자/, p.food, ["피자"]);
  add(/파스타|스테이크|양식/, p.food, ["파스타"]);
  add(/빵|베이커리|도넛|디저트/, p.cafe, ["빵/도넛"]);
  add(/떡집|한과|전통 디저트/, p.cafe, ["떡/한과"]);
  add(/커피|카페|라떼/, p.cafe, ["카페"]);
  add(/옛|근현대|역사|건물|전시|미술/, p.sight, ["문화시설", "근현대", "관사", "헤레디움", "기념관"]);
  add(/골목|벽화|사진|거리/, p.sight, ["거리", "벽화", "소제동", "관광지"]);
  const unmet = UNSUPPORTED.filter(([re]) => re.test(t)).map(([, label]) => label);
  if (unmet.length) p.unmet = unmet;
  if (/피하|붐비|줄|웨이팅|안 유명|숨은|덜 알려/.test(t)) p.avoidAnchor = true;
  if (/서대전/.test(t)) p.startId = "ST0408";
  else if (/대전역/.test(t)) p.startId = "ST0065";
  else if (/중앙로|성심당 앞/.test(t)) p.startId = "ST1067";
  else if (/중구청/.test(t)) p.startId = "ST0043";
  else if (/유성온천/.test(t)) p.startId = "ST0770";
  else if (/시청역|대전시청/.test(t)) p.startId = "ST0012";
  else if (/충남대/.test(t)) p.startId = "ST1016";
  else if (/엑스포/.test(t)) p.startId = "ST0398";
  // "7곳", "다섯 군데", "여러 군데" → 들를 곳 수 3·5·7
  const n = t.match(/(\d+)\s*(곳|군데|개 ?장소)/);
  const word: Record<string, number> = { 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7 };
  const w = t.match(/(세|네|다섯|여섯|일곱)\s*(곳|군데)/);
  if (n) p.spots = snapSpots(+n[1]);
  else if (w) p.spots = snapSpots(word[w[1]]);
  else if (/여러 ?(곳|군데)|많이 (돌|들르)|알차게/.test(t)) p.spots = 5;
  const k = t.match(/(\d+)\s*(km|킬로)/);
  if (k) p.targetKm = Math.min(10, Math.max(3, +k[1]));
  return p;
}
