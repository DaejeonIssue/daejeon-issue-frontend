/**
 * AI 프롬프트 점검 스크립트. 실제 Claude를 부르므로 ANTHROPIC_API_KEY가 필요하다(호출 약 10번).
 *   npx tsx --env-file=.env.local scripts/eval-ai.ts
 * 각 문장에서 꼭 맞아야 하는 조건만 확인하고, 추천 이유는 사람이 눈으로 본다.
 */
import places from "../src/data/places.json";
import stations from "../src/data/stations.json";
import { aiPrefs, aiReasons } from "../src/lib/aiPrefs";
import { planCourses } from "../src/lib/engine";
import { reasonInputs } from "../src/lib/reasons";
import { startName } from "../src/lib/starts";
import type { Place, Prefs, Station } from "../src/lib/types";

const P = places as Place[];
const id = (name: string) => P.find((p) => p.name === name)!.id;

type Check = (p: Prefs) => boolean;
const CASES: [string, Record<string, Check>][] = [
  ["대전역에서 출발해요. 성심당은 너무 붐벼서 피하고 싶고, 칼국수 먹고 빵집 들렀다가 옛날 건물 구경하고 싶어요.", {
    "대전역 출발": (p) => p.startId === "ST0065", "앵커 피함": (p) => p.avoidAnchor, "칼국수": (p) => p.food.includes("국수/칼국수"),
    "빵": (p) => p.cafe.includes("빵/도넛"), "볼거리 고름": (p) => p.sight.length > 0, "성심당 안 넣음": (p) => !p.mustVisit,
  }],
  ["성심당 튀소는 꼭 먹고 싶어요! 그다음엔 조용한 카페", {
    "성심당 필수": (p) => p.mustVisit === id("성심당"), "카페": (p) => p.cafe.includes("카페"),
  }],
  ["아이랑 같이라 짧게 돌고 싶어요. 떡볶이 좋아해요", { "3km": (p) => p.targetKm === 3, "분식": (p) => p.food.includes("분식") }],
  ["운동 삼아 10킬로 정도 달리고 고기 먹을래요", {
    "10km": (p) => p.targetKm === 10, "고기 둘 다": (p) => p.food.includes("돼지고기") && p.food.includes("소고기"),
  }],
  ["서대전역에서 2시간 정도 여유 있어요. 쌀국수랑 커피", {
    "서대전역": (p) => p.startId === "ST0408", "베트남": (p) => p.food.includes("베트남"), "3~5km": (p) => p.targetKm <= 5,
  }],
  ["관광객 많은 데 말고 현지인만 아는 골목 느낌으로", { "앵커 피함": (p) => p.avoidAnchor, "볼거리 고름": (p) => p.sight.length > 0 }],
  ["사진 찍기 좋은 벽화 보고 싶어요", { "벽화마을": (p) => p.sight.includes("대동벽화마을") }],
  ["선화동에서 출발해서 국밥 한 그릇 먹고 싶어요", { "선화동 출발": (p) => !!p.startId && startName(p.startId).includes("선화"), "국밥": (p) => p.food.includes("국/탕/찌개") }],
  ["중앙로역에서 굿즈샵 투어 좀 하고 돈가스 먹고 로컬 빵집도 들르고 싶어요", {
    "굿즈샵 취향": (p) => p.sight.includes("피규어·굿즈샵") && !p.unmet?.length, "돈가스": (p) => p.food.some((f) => f.includes("돈가스") || f === "경양식"),
    "빵": (p) => p.cafe.includes("빵/도넛"),
  }],
  ["일본 애니메이션 굿즈나 피규어 파는 가게, 제일복권 같은 곳 추천해 줘", {
    "피규어·굿즈샵": (p) => p.sight.includes("피규어·굿즈샵"), "추천 못함 없음": (p) => !p.unmet?.length,
  }],
  ["점심 먹고 코인노래방 갔다가 카페 가고 싶어요", {
    "노래방 못 맞춤": (p) => !!p.unmet?.some((u) => u.includes("노래")), "엉뚱한 볼거리 안 채움": (p) => !p.sight.length,
  }],
  ["비래등까지 가는 코스 짜 줘", { "비래등에 들러 반납": (p) => !!p.endPlace && !!p.endId }],
  ["노은역에서 출발해서 국립중앙과학관에서 반납할래. 3km는 절대 넘으면 안 돼. 둘 다 안 되면 코스를 만들지 말고 알려줘.", {
    "거리 꼭 지킴": (p) => !!p.strictKm, "3km 그대로": (p) => p.targetKm === 3, "반납지": (p) => !!p.endId,
  }],
  ["대전역에서 맛집만 추천해 줘. 카페랑 관광지는 빼고", {
    "카페·볼거리 뺌": (p) => !!p.exclude?.includes("카페·디저트") && !!p.exclude?.includes("볼거리"), "추천 못함 없음": (p) => !p.unmet?.length,
  }],
  ["세상에없는 QA가게 999호만 꼭 들르고 없으면 다른 곳으로 바꾸지 마", { "없는 가게 표시": (p) => !!p.mustMissing && !p.mustVisit }],
  ["대전역에서 방문지 7곳으로 돌고 싶어요", { "7곳을 추천 못함에 안 넣음": (p) => !p.unmet?.length }],
  ["그냥 아무거나 추천해 주세요", { "조건 비움": (p) => !p.food.length && !p.cafe.length && !p.avoidAnchor && p.targetKm === 5 && !p.unmet?.length }],
];

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) { console.log("ANTHROPIC_API_KEY가 없어 건너뜀 (.env.local 확인)"); return; }
  let pass = 0, total = 0;
  for (const [text, checks] of CASES) {
    const t = Date.now();
    const p = await aiPrefs(text, 5);
    console.log(`\n■ ${text}  (${Date.now() - t}ms)`);
    if (!p) { console.log("  ✗ 결과 없음(거절)"); total += Object.keys(checks).length; continue; }
    console.log(`  이해: ${p.summary}`);
    console.log(`  조건: ${JSON.stringify({ ...p, summary: undefined })}`);
    for (const [name, fn] of Object.entries(checks)) { total++; const ok = fn(p); if (ok) pass++; console.log(`  ${ok ? "✓" : "✗"} ${name}`); }
  }
  console.log(`\n조건 추출: ${pass}/${total} 통과`);

  // 추천 이유: 첫 문장으로 코스를 만들고 세 칸 이유를 본다
  const text = CASES[0][0];
  const prefs = (await aiPrefs(text, 5))!;
  const course = planCourses(P, stations as Record<string, Station>, prefs.startId ?? "ST0065", prefs)[0];
  const t = Date.now();
  const r = await aiReasons(text, reasonInputs(course));
  console.log(`\n■ 추천 이유 (${Date.now() - t}ms)`);
  reasonInputs(course).forEach((s, i) => console.log(`  ${s.kind} ${s.name} [${s.tier}]\n    설명: ${s.desc}\n    이유: ${r?.[i]}`));
}
main();
