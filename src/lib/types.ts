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
  desc: string; // 장소 설명 한 줄 (추천 이유 문장에 쓰임)
  /** desc 근거. "웹 미확인"이 붙은 곳은 공공데이터(업종·위치·백년가게 지정)만으로 썼으니 팀 확인 필요 */
  desc_src: string;
  /** 팀원 기원 수집 데이터에서 합친 곳이면 "kiwon" (scripts/merge-kiwon.py) */
  from?: string;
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
  /** 출발·반납 대여소를 뺀 들를 곳 수: 3, 5, 7 (없으면 3) */
  spots?: number;
  startId?: string;
  /** 반납 대여소 id. 사용자가 "OO에서 반납/OO까지"라고 했을 때만. 없으면 마지막 곳 옆 대여소 */
  endId?: string;
  /** 반납지로 말한 곳이 볼거리나 가게면 그 장소 id. 마지막 들를 곳으로 넣고 바로 옆 대여소에 반납한다 */
  endPlace?: string;
  /** 반납지로 말한 말 그대로 (답장 문장에 쓴다) */
  endSaid?: string;
  /** 반납지가 장소 데이터에 없는 큰 목적지(백화점 등)면 그 정식 이름과 반납 대여소까지 거리(m) */
  endLabel?: string;
  endM?: number;
  mustVisit?: string; // 꼭 넣을 장소 id (유명 가게여도 이 한 곳은 허용)
  summary?: string; // AI가 이해한 내용 한 문장 (AI 추출일 때만)
  /** 원했지만 데이터에 없어 맞출 수 없는 장소 종류(예: "굿즈샵"). 비슷한 다른 곳으로 바꿔 넣지 않고 화면에서 "추천할 수 없어요"라고 알린다 */
  unmet?: string[];
  /** 사용자가 "3km 절대 넘지 마"처럼 거리를 꼭 지키라고 했으면 true. 서버가 목표 거리를 늘리지 않고, 못 지키면 코스를 만들지 않고 묻는다 */
  strictKm?: boolean;
  /** 빼 달라고 한 칸 종류(예: "맛집만" → 카페·디저트, 볼거리). 남은 종류로 들를 곳 수를 채운다 */
  exclude?: Slot[];
  /** 꼭 가겠다고 했지만 데이터에 없는 가게 이름. 다른 곳으로 바꾸기 전에 사용자에게 묻는다 */
  mustMissing?: string;
}

export type StopKind = "출발" | "식사" | "카페·디저트" | "볼거리" | "도착";

export interface Stop {
  id?: string; // places.json id (식사·카페·볼거리 칸만)
  kind: StopKind;
  name: string;
  sub: string;
  tier: Tier | "출발" | "도착";
  note?: string;
  desc?: string;
  address?: string; // 영수증 인증 때 AI에게 같이 보여 준다
  reason?: string; // 추천 이유 한 줄 (AI 또는 대체 문구)
  lat: number;
  lng: number;
  tashuName?: string;
  tashuM?: number;
  points: number;
}

export interface Course {
  stops: Stop[]; // 출발 + 들를 곳 3·5·7곳 + 반납 = 5·7·9칸
  legs: number[]; // 칸 사이 거리(m), 칸 수 - 1개
  meters: number;
  minutes: number;
  points: number;
  key: string;
  score: number;
  /** legs·meters가 자전거 길(ORS) 기준이면 true, 아니면 엔진 거리(직선×1.3) */
  routed?: boolean;
}
