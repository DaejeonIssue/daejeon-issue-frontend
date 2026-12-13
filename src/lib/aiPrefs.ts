import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { Prefs } from "./types";

// 데이터에 실제로 있는 분류만 고르게 한다 (엔진이 이 문자열로 매칭)
const FOOD = ["국수/칼국수", "돼지고기", "소고기", "중국집", "분식", "백반/한정식", "베트남", "음식점"] as const;
const CAFE = ["카페", "빵/도넛"] as const;
const SIGHT = ["문화시설", "관광지", "근현대", "관사", "소제동", "벽화", "거리", "기념관", "헤레디움"] as const;
const STARTS = ["ST0065", "ST1067", "ST0043", "ST0408"] as const;

const PrefsSchema = z.object({
  food: z.array(z.enum(FOOD)),
  cafe: z.array(z.enum(CAFE)),
  sight: z.array(z.enum(SIGHT)),
  avoidAnchor: z.boolean(),
  targetKm: z.number(),
  startId: z.enum(STARTS).nullable(),
});

const SYSTEM = `너는 대전 원도심 타슈(공영자전거) 여행 앱의 조건 추출기야.
사용자의 문장을 읽고 코스 조건 JSON만 만든다. 코스는 항상 식사 1곳 → 카페·디저트 1곳 → 볼거리 1곳 순서다.
- food / cafe / sight: 사용자가 원하거나 암시한 것만 허용 목록에서 고른다. 말이 없으면 빈 배열.
- avoidAnchor: 붐비는 곳, 웨이팅, 유명한 곳을 피하고 싶다는 뜻이 있으면 true.
- targetKm: 총 자전거 이동 거리. 언급 없으면 기본값을 그대로 쓴다. "가볍게/짧게"는 3, "오래/많이"는 8~10. 3~10 사이.
- startId: 출발지가 대전역이면 ST0065, 중앙로역·성심당 근처면 ST1067, 중구청역이면 ST0043, 서대전역이면 ST0408, 언급 없으면 null.`;

/** 문장 → 조건. API 키가 없으면 null을 돌려 키워드 대체 파서를 쓰게 한다. */
export async function aiPrefs(text: string, defaultKm: number): Promise<Prefs | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const client = new Anthropic();
  const res = await client.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 2000,
    output_config: { effort: "low", format: zodOutputFormat(PrefsSchema) },
    system: SYSTEM,
    messages: [{ role: "user", content: `기본 목표 거리: ${defaultKm}km\n사용자 문장: ${text}` }],
  });
  if (res.stop_reason === "refusal" || !res.parsed_output) return null;
  const o = res.parsed_output;
  return {
    food: [...o.food], cafe: [...o.cafe], sight: [...o.sight], avoidAnchor: o.avoidAnchor,
    targetKm: Math.min(10, Math.max(3, Math.round(o.targetKm))), startId: o.startId ?? undefined,
  };
}
