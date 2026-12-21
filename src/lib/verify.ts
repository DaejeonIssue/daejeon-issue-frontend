// 도착 인증 공용 규칙. 클라이언트와 서버가 같이 쓰므로 SDK나 React를 import하지 않는다.

/** 장소 반경 이 거리 안이면 위치 인증 통과 */
export const VERIFY_RADIUS_M = 100;
/** GPS 오차는 이만큼까지만 봐준다 (실내에서 오차가 수백 m로 튀는 경우를 막는다) */
export const MAX_ACCURACY_SLACK_M = 50;

/** 두 좌표 사이 직선거리(m) */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface LocationCheck { ok: boolean; meters: number }

/** 현재 위치가 장소 반경 100m(+GPS 오차 최대 50m) 안인지 */
export function checkLocation(place: { lat: number; lng: number }, pos: { lat: number; lng: number; accuracy?: number }): LocationCheck {
  const meters = Math.round(distanceM(place, pos));
  const slack = Math.min(pos.accuracy ?? 0, MAX_ACCURACY_SLACK_M);
  return { ok: meters <= VERIFY_RADIUS_M + slack, meters };
}

/** 영수증 인증을 쓸 수 있는 칸 (가게만) */
export const RECEIPT_KINDS = ["식사", "카페·디저트"] as const;

/** 영수증 인증 결과 (API 응답) */
export interface ReceiptCheck {
  ok: boolean;
  storeName?: string | null; // 영수증에서 읽은 상호
  visitedAt?: string | null; // 영수증 날짜 (있으면)
  message: string; // 화면에 보여 줄 한 줄
}

/**
 * 보상 규칙: 위치 인증(가게 반경 안에 도착)은 칸 포인트 그대로(정가),
 * 영수증 인증은 실제로 사 먹었다는 증거라 가게 매출에 더 직접 닿으니 50%를 더 얹어 준다.
 */
export const RECEIPT_BONUS_RATE = 0.5;
export const receiptBonus = (base: number) => Math.round(base * RECEIPT_BONUS_RATE);

/** 인증 기록: 어떤 방법으로 통과했는지 */
export type Proof = { method: "위치"; meters: number } | { method: "영수증"; storeName: string; late?: boolean } | { method: "시연" };

/** 이 칸에서 실제로 받는 포인트 (영수증이면 가산) */
export function proofPoints(base: number, p: Proof): number {
  return p.method === "영수증" ? base + receiptBonus(base) : base;
}

export function proofLabel(p: Proof): string {
  if (p.method === "위치") return `위치 인증 ${p.meters}m`;
  if (p.method === "영수증") return `영수증 인증${p.late ? "(나중에)" : ""} · ${p.storeName}`;
  return "시연 모드 인증";
}

/** 영수증 인증을 쓸 수 있는 칸인지 */
export const isShop = (kind: string) => (RECEIPT_KINDS as readonly string[]).includes(kind);

/**
 * 지나간 칸에 영수증을 나중에 올릴 수 있는지.
 * 가게 칸이고, 이미 인증해 지나간 칸이고, 아직 영수증으로 인증하지 않은 칸만 (한 칸에 영수증 보너스는 한 번)
 */
export function canAddReceiptLater(kind: string, proof: Proof | undefined): boolean {
  return isShop(kind) && !!proof && proof.method !== "영수증";
}
