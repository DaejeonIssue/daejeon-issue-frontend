import { keywordPrefs } from "./keywordPrefs";
import type { Slot } from "./types";

/** 여행 중 남은 코스를 어떻게 바꿀지 (AI 또는 키워드 대체가 만든다). 번호는 남은 들를 곳 목록의 1부터 */
export interface ReplanDirective {
  /** 대화창 답장 (상황 공감 + 무엇을 바꾸는지) */
  reply: string;
  situation: string;
  /** 남은 칸이 아니라 완전히 새 코스를 원함 */
  restart: boolean;
  /** 남은 코스를 바꿔서는 들어줄 수 없는 요청이면 그 이유 (이미 다녀온 곳 바꾸기, 포인트 요청, 데이터에 없는 곳 등) */
  cannot: string | null;
  /** 남은 곳 중 아예 뺄 번호 */
  skip: number[];
  /** 남은 곳 중 그대로 둘 번호 (나머지는 다른 곳으로 바꾼다) */
  keep: number[];
  /** 볼거리를 실내로만 */
  indoor: boolean;
  /** 지금 위치 → 반납까지 남은 이동 거리(km). null이면 지금 남은 거리 정도 */
  remainingKm: number | null;
  food: string[] | null;
  cafe: string[] | null;
  sight: string[] | null;
  avoidAnchor: boolean | null;
  /** 반납 대여소도 바꿀지 (길이 막혀 원래 반납지로 못 갈 때) */
  newEnd: boolean;
}

/** 끝 글자 받침으로 은/는 */
function topic(w: string) {
  const code = w.charCodeAt(w.length - 1) - 0xac00;
  return w + (code >= 0 && code < 11172 && code % 28 ? "은" : "는");
}

const nums = (kinds: Slot[], f: (k: Slot, i: number) => boolean) => kinds.map((k, i) => (f(k, i) ? i + 1 : 0)).filter(Boolean);

/** AI를 못 쓸 때 쓰는 키워드 대체. kinds = 남은 들를 곳 종류(순서대로) */
export function keywordReplan(t: string, kinds: Slot[]): ReplanDirective {
  const d: ReplanDirective = { reply: "", situation: "기타", restart: false, cannot: null, skip: [], keep: [], indoor: false, remainingKm: null, food: null, cafe: null, sight: null, avoidAnchor: null, newEnd: false };
  const all = nums(kinds, () => true);
  const isCafe = (k: Slot) => k === "카페·디저트";
  if (/처음부터|새 ?코스|아예 다른 코스|완전히 다른/.test(t)) {
    return { ...d, restart: true, reply: "새 코스를 처음부터 짜 볼게요." };
  }
  if (/바로 반납|그만 ?(탈|할)|여기서 끝|이제 끝/.test(t)) {
    return { ...d, situation: "빼기", skip: all, reply: "남은 곳은 빼고 가장 가까운 대여소에서 반납하도록 바꿀게요." };
  }
  // "카페 빼줘", "밥은 건너뛸래"
  if (/빼|안 갈|안 가도|건너뛰|생략|말고 바로/.test(t)) {
    const out: Slot[] = [];
    if (/카페|커피|디저트|빵/.test(t)) out.push("카페·디저트");
    if (/식사|밥|음식|식당/.test(t)) out.push("식사");
    if (/볼거리|구경|관광|공원|전시/.test(t)) out.push("볼거리");
    if (out.length) {
      const skip = nums(kinds, (k) => out.includes(k));
      if (!skip.length) return { ...d, situation: "빼기", cannot: `남은 코스에 ${out.join("·")} 칸이 없어요.` };
      return { ...d, situation: "빼기", skip, keep: all.filter((i) => !skip.includes(i)), reply: `남은 코스에서 ${out.join("·")} 칸을 빼고 나머지는 그대로 둘게요.` };
    }
  }
  if (/(비|눈)(가|이)? ?(와|오|내|온다)|소나기|우산|추워|추운|더워|더운|덥다/.test(t)) {
    return { ...d, situation: "날씨", indoor: true, remainingKm: 3, keep: nums(kinds, isCafe), reply: "날씨가 안 좋다니 남은 볼거리를 가까운 실내로 바꿀게요. 카페는 원래 실내라 그대로 둘게요." };
  }
  if (/배불|배부르|많이 먹/.test(t)) {
    const skip = nums(kinds, (k) => k === "식사");
    return { ...d, situation: "배부름", skip, cafe: ["카페"], keep: nums(kinds, (k) => k === "볼거리"), reply: skip.length ? "배부르시다니 남은 식사는 빼고 가볍게 음료 마실 곳으로 바꿀게요." : "배부르시다니 남은 카페는 가볍게 음료 마실 곳으로 바꿀게요." };
  }
  if (/시간 ?(이 )?없|바빠|급해|빨리|\d+\s*시까지/.test(t)) {
    const skip = nums(kinds, (k) => k === "볼거리");
    // 볼거리만 남았으면 한 곳은 남긴다
    const sk = skip.length === kinds.length ? skip.slice(1) : skip;
    return { ...d, situation: "시간 부족", skip: sk, remainingKm: 2, reply: "시간이 없으시다니 남은 곳을 줄이고 가까운 곳으로 바꿀게요." };
  }
  if (/다리|힘들|피곤|지쳐|지친/.test(t)) {
    return { ...d, situation: "피곤", indoor: true, remainingKm: 2, keep: nums(kinds, isCafe), reply: "많이 힘드시죠. 남은 곳을 가까운 곳으로 바꾸고 볼거리는 앉아서 볼 수 있는 실내로 할게요." };
  }
  if (/막히|막혀|막혔|막힌|공사|통제|못 지나|못 가|길이 없|통행/.test(t)) {
    return { ...d, situation: "길 막힘", newEnd: true, reply: "길이 막혔다니 남은 곳을 다른 방향의 가까운 곳으로 바꿀게요." };
  }
  if (/줄이|줄 ?서|웨이팅|붐비|사람 ?많/.test(t)) {
    return { ...d, situation: "붐빔", avoidAnchor: true, keep: all.slice(1), reply: "붐빈다니 지금 가려던 곳만 덜 붐비는 동네 가게로 바꿀게요." };
  }
  // 그 외: 취향을 읽어 그 종류 칸만 바꾼다. 아무것도 못 읽으면 남은 곳 전체를 새로
  const p = keywordPrefs(t, 5);
  if (p.unmet?.length && !p.food.length && !p.cafe.length && !p.sight.length) {
    return { ...d, situation: "기타", cannot: `${topic(p.unmet.join("·"))} 아직 앱에 정보가 없어서 넣을 수 없어요.` };
  }
  const want: Slot[] = [...(p.food.length ? ["식사" as Slot] : []), ...(p.cafe.length ? ["카페·디저트" as Slot] : []), ...(p.sight.length ? ["볼거리" as Slot] : [])];
  if (want.length) {
    const change = nums(kinds, (k) => want.includes(k));
    if (!change.length) return { ...d, situation: "취향 변경", cannot: `남은 코스에 ${want.join("·")} 칸이 없어서 바꿀 수 없어요.` };
    return {
      ...d, situation: "취향 변경", keep: all.filter((i) => !change.includes(i)),
      food: p.food.length ? p.food : null, cafe: p.cafe.length ? p.cafe : null, sight: p.sight.length ? p.sight : null,
      avoidAnchor: p.avoidAnchor || null, reply: "말씀하신 취향에 맞게 남은 칸을 바꿀게요.",
    };
  }
  return { ...d, situation: "기타", reply: "남은 곳을 근처의 다른 곳으로 바꿀게요." };
}
