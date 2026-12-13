# 타슈 타고 대전 한 바퀴

대전×AI 해커톤용 앱 뼈대. 타슈 대여소에서 출발해 식사 → 카페·디저트 → 볼거리 → 반납까지 5칸 코스를 만들고, 칸마다 도착 인증으로 포인트를 쌓는다.

## 실행

```bash
npm install
cp .env.example .env.local   # ANTHROPIC_API_KEY 입력 (없어도 키워드 대체로 동작)
npm run dev                  # http://localhost:3000
```

## 구조

| 위치 | 내용 |
|---|---|
| `src/data/places.json` | 원도심 시연 40곳 (볼거리 12, 식사 14, 카페·디저트 14). `desc`(설명 한 줄)는 비어 있음 |
| `src/data/stations.json` | 코스에 쓰이는 타슈 대여소 31곳 좌표 (2026년 10월 대여이력에서 추출) |
| `src/lib/engine.ts` | 코스 규칙 v1. 순수 함수 `planCourses` |
| `src/lib/aiPrefs.ts` | 사용자 문장 → 조건 JSON (Claude 구조화 출력) |
| `src/lib/keywordPrefs.ts` | API 키가 없거나 AI 실패 시 키워드 대체 |
| `src/app/api/plan/route.ts` | `POST /api/plan` : `{text, useText, startId, targetKm, seed, skip}` → `{prefs, source, count, course}` |
| `src/components/CourseMountain.tsx` | 언덕 길 5칸 화면 |

## 코스 규칙 v1

- 총 이동은 목표 거리(3/5/8/10km)의 50~100%, 최소 2km, 구간 하나는 4km 이하. 거리는 직선 × 1.3, 타슈 시속 12km.
- 잘 알려진 가게(앵커)는 코스당 최대 1곳, 붐빔 회피 요청이면 0곳.
- 숨은 가게 가산, 취향 일치 가산.
- 포인트: 출발 10, 앵커 30, 숨은 검증 80, 숨은 일반 120, 볼거리 50, 완주 200.

## 당일 남은 일

- 도착 인증: 위치 100m 안 또는 영수증 사진(비전)
- 추천 이유 한 줄 (장소 `desc` 채운 뒤)
- 지도 표시 (카카오맵 키)
