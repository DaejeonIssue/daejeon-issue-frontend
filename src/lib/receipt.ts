// 영수증 사진을 줄여 AI(/api/verify/receipt)에 보내는 브라우저 쪽 공용 코드.
// 도착 인증(VerifyBox)과 지나간 가게 나중에 인증(LateReceipt)이 같이 쓴다.
import type { Stop } from "@/lib/types";
import type { ReceiptCheck } from "@/lib/verify";

// 긴 변 1568px 정도면 영수증 글자를 읽기에 충분하고 업로드도 가볍다
const MAX_SIDE = 1568;

/** 사진을 줄여 JPEG base64(접두어 없이)로 바꾼다 */
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL("image/jpeg", 0.85).split(",")[1];
}

/** 영수증 사진을 AI로 확인한다. 실패하면 ok:false와 화면에 보여 줄 문구 */
export async function checkReceipt(stop: Stop, f: File): Promise<ReceiptCheck> {
  try {
    const image = await shrink(f);
    return (await fetch("/api/verify/receipt", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: stop.id, name: stop.name, image, mediaType: "image/jpeg" }),
    }).then((x) => x.json())) as ReceiptCheck;
  } catch {
    return { ok: false, message: "사진을 읽지 못했어요. 다른 사진으로 다시 해 주세요." };
  }
}

/** 실패 응답을 화면 문구로 */
export const receiptFailText = (r: ReceiptCheck) => (r.storeName ? `영수증 상호: ${r.storeName}. ${r.message}` : r.message);
