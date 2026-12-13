export type Slot = "볼거리" | "식사" | "카페·디저트";
export type Tier = "앵커" | "숨은 검증" | "숨은 일반" | "볼거리";

export interface Place {
  id: string;
  name: string;
  slot: Slot;
  tier: Tier;
  sub: string;
  note: string;
  address: string;
  lat: number;
  lng: number;
  tashu_id: string;
  tashu_m: number;
  desc: string; // 장소 설명 한 줄 (팀이 채울 예정)
}

export interface Station {
  name: string;
  lat: number;
  lng: number;
  rentals: number;
}

/** 문장 → 조건. AI(또는 키워드 대체)가 만든다. */
export interface Prefs {
  food: string[];
  cafe: string[];
  sight: string[];
  avoidAnchor: boolean;
  targetKm: number;
  startId?: string;
}

export type StopKind = "출발" | "식사" | "카페·디저트" | "볼거리" | "도착";

export interface Stop {
  kind: StopKind;
  name: string;
  sub: string;
  tier: Tier | "출발" | "도착";
  note?: string;
  lat: number;
  lng: number;
  tashuName?: string;
  tashuM?: number;
  points: number;
}

export interface Course {
  stops: Stop[]; // 항상 5칸
  legs: number[]; // 칸 사이 거리(m), 4개
  meters: number;
  minutes: number;
  points: number;
  key: string;
  score: number;
}
