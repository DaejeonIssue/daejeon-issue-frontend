/** 자전거 길 경로 결과 (서버 /api/route → 클라이언트). 클라이언트에서도 쓰므로 서버 코드를 넣지 않는다 */
export interface BikeRoute {
  /** 칸 사이 구간별 경로 좌표 [lat, lng][] (4구간) */
  paths: [number, number][][];
  /** 구간별 실제 자전거 길 거리(m) */
  legs: number[];
  meters: number;
}
