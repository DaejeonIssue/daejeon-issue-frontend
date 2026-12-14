// 영수증 인증 점검: 사진 한 장이 어떤 가게 영수증으로 읽히는지 본다 (실제 호출 1번)
// 사용법: npx tsx --env-file=.env.local scripts/eval-receipt.ts <사진 경로> <가게 이름>
// 예:     npx tsx --env-file=.env.local scripts/eval-receipt.ts ~/receipt.jpg 사리원푸드
import { readFileSync } from "node:fs";
import places from "../src/data/places.json";
import { aiReceipt, type ReceiptMediaType } from "../src/lib/aiPrefs";
import type { Place } from "../src/lib/types";

const [path, name] = process.argv.slice(2);
if (!path || !name) { console.error("사용법: scripts/eval-receipt.ts <사진 경로> <가게 이름>"); process.exit(1); }
const place = (places as Place[]).find((p) => p.name === name);
if (!place) { console.error(`places.json에 없는 이름: ${name}`); process.exit(1); }
const ext = path.toLowerCase().split(".").pop();
const mediaType: ReceiptMediaType = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";

async function main() {
  const t = Date.now();
  const r = await aiReceipt(readFileSync(path).toString("base64"), mediaType, { name: place!.name, sub: place!.sub, address: place!.address });
  console.log(r ?? "ANTHROPIC_API_KEY가 없어요", `\n${((Date.now() - t) / 1000).toFixed(1)}초`);
}
main();
