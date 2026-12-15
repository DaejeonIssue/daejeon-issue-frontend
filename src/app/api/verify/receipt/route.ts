import places from "@/data/places.json";
import { aiReceipt, type ReceiptMediaType } from "@/lib/aiPrefs";
import type { Place } from "@/lib/types";
import { RECEIPT_KINDS, type ReceiptCheck } from "@/lib/verify";

const P = places as Place[];
const TYPES: ReceiptMediaType[] = ["image/jpeg", "image/png", "image/webp", "image/gif"];
// Vercel 함수 요청 본문 상한이 4.5MB라 base64 기준 4MB(원본 약 3MB)에서 먼저 막는다.
// 클라이언트가 긴 변 1568px JPEG로 줄여 보내므로 보통 1MB 안쪽이다
const MAX_BYTES = 3 * 1024 * 1024;

interface Body { id?: string; name?: string; image?: string; mediaType?: string }

const reply = (r: ReceiptCheck, status = 200) => Response.json(r, { status });

/** POST /api/verify/receipt  { name: 가게 이름, image: base64(접두어 없이), mediaType } */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Body;
  // 가게 정보는 클라이언트 값을 믿지 않고 places.json에서 찾는다
  // 같은 상호가 여러 곳 있으니 id로 먼저 찾는다
  const ok = (p: Place) => (RECEIPT_KINDS as readonly string[]).includes(p.slot);
  const place = (b.id ? P.find((p) => p.id === b.id && ok(p)) : undefined) ?? P.find((p) => p.name === b.name && ok(p));
  if (!place) return reply({ ok: false, message: "영수증 인증은 식사·카페 칸에서만 할 수 있어요." }, 400);
  if (!b.image || !TYPES.includes(b.mediaType as ReceiptMediaType)) return reply({ ok: false, message: "사진 파일을 다시 골라 주세요." }, 400);
  if ((b.image.length * 3) / 4 > MAX_BYTES) return reply({ ok: false, message: "사진이 너무 커요. 다시 찍어 주세요." }, 413);

  try {
    const r = await aiReceipt(b.image, b.mediaType as ReceiptMediaType, { name: place.name, sub: place.sub, address: place.address });
    if (!r) return reply({ ok: false, message: "지금은 영수증을 읽을 수 없어요. 위치로 인증해 주세요." }, 503);
    if (!r.isReceipt) return reply({ ok: false, storeName: r.storeName, message: `영수증이 아닌 것 같아요. ${r.reason}` });
    return reply({ ok: r.matches, storeName: r.storeName, visitedAt: r.visitedAt, message: r.reason });
  } catch (e) {
    console.error("영수증 인식 실패", e);
    return reply({ ok: false, message: "영수증을 읽다가 문제가 생겼어요. 위치로 인증해 주세요." }, 502);
  }
}
