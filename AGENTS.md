# AGENTS.md

이 파일은 이 저장소에서 일하는 AI 코딩 에이전트(Claude Code, Codex 등)를 위한 안내서입니다. 사람이 읽어도 됩니다.

## 프로젝트 한 줄 소개

**갈겨?말겨?** (타슈 타고 대전 한 바퀴). 대전 공영자전거 타슈로 지금 있는 곳 근처를 도는 여행 코스를 만들어 주는 앱입니다. 시연 시나리오는 원도심(성심당 쏠림 분산)입니다. 토스 만보기처럼 코스 길(지도 위) 5칸을 하나씩 열면서 포인트를 쌓습니다. 대전×AI 해커톤(2026-12-21, 120분) 출품작입니다.

코스 5칸은 항상 이 순서입니다.

1. 출발: 타슈 대여소
2. 식사 1곳
3. 카페·디저트 1곳
4. 볼거리 1곳 (시장, 공원, 전시, 골목 등)
5. 도착: 볼거리 옆 타슈 대여소에 반납하고 보상 받기

들를 곳 수는 사용자가 3·5·7곳 중에서 고릅니다(최대 7곳, 기본 3곳, `engine.ts`의 `SPOT_PLANS`). 위 순서는 3곳일 때이고, 5곳은 식사 → 카페 → 볼거리 → 카페 → 볼거리, 7곳은 식사 → 카페 → 볼거리 → 볼거리 → 식사 → 카페 → 볼거리입니다. 장소 수가 바뀌어도 코스 전체 보상이 비슷하도록 들를 곳 포인트에 3/곳수 배율(`spotScale`)을 곱합니다(출발·완주 포인트는 그대로). 5·7곳은 조합이 많아 빔 탐색으로 찾습니다.

목표는 사람이 몰리는 유명 가게(성심당 등)만이 아니라 **덜 알려진 가게로 방문객을 나누는 것**입니다. 코드를 바꿀 때 이 목표를 해치지 마세요.

## 명령어

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # 커밋 전에 반드시 통과
npm run lint
npx next typegen   # 처음 받은 뒤 한 번. 안 하면 tsc가 LayoutProps를 못 찾음
npx tsc --noEmit
```

환경 변수는 `.env.local`에 둡니다. `.env.example`을 복사해서 쓰세요.

- `ANTHROPIC_API_KEY`: 없어도 앱은 돌아갑니다. 없으면 문장 → 조건 추출이 키워드 규칙으로, 추천 이유가 `desc` 기반 대체 문구로 바뀝니다.
- `ORS_API_KEY`: OpenRouteService 키(서버 전용). 있으면 지도 경로선을 자전거 길(cycling-regular)로 그리고, 화면의 총 거리·시간·구간 거리도 실제 경로 기준으로 바뀝니다. 없거나 실패하면 직선과 엔진 거리(직선×1.3)로 대체됩니다. 무료 키는 하루 2,000번이라 서버 메모리에 같은 좌표 결과를 담아 둡니다.
- `NEXT_PUBLIC_KAKAO_MAP_KEY`: 카카오맵 JavaScript 키. 없으면 지도가 OpenStreetMap(Leaflet)으로 나옵니다. 카카오 개발자 콘솔의 플랫폼 > Web에 `http://localhost:3000`과 배포 주소를 등록해야 합니다. 브라우저에 노출되는 공개 키라 `NEXT_PUBLIC_`이 붙습니다.

프롬프트를 고쳤으면 `npx tsx --env-file=.env.local scripts/eval-ai.ts`로 점검합니다(실제 호출 약 10번).

## 깃 컨벤션
1. 브랜치

- `main`: 배포용
- `dev` : 개발용
- `feat/기능명`, `fix/버그명`
- 브랜치 생성 시, 브랜치 명 뒤에 몇 번째인지 명시할 것 (예를들어 'claude/project-thread-f4ojsi#n')

2. 커밋 메시지

- `feat:` 기능 추가
- `fix:` 버그 수정
- `docs:` 문서
- `chore:` 설정·기타

## 폴더 구조

| 위치 | 역할 |
|---|---|
| `src/data/places.json` | 대전 전체 장소 16,153곳 (볼거리 154, 식사 12,440, 카페·디저트 3,559). 체인·주점·구내식당 제외. 손으로 쓴 `desc`는 처음 40곳만이고, 나머지는 공공데이터로 만든 자동 설명(`desc_src`에 "자동"). 약 6MB라 서버에서만 읽는다 |
| `scripts/build-candidates-all.py` | 성심당 3km 후보(`candidates_3km.csv`)에 팀원 원본 CSV(소상공인 음식, TourAPI 관광)로 3km 밖을 더해 `candidates_all.csv`를 만든다 |
| `scripts/build-data.py` | `candidates_all.csv`, `tashu_stations_coords.csv`로 `places.json`·`stations.json`·`starts.json`을 다시 만든다. 손으로 쓴 `desc`는 id 기준으로 지키고, 지점명 때문에 체인 규칙을 빠져나간 대형 프랜차이즈는 이름 목록으로 뺀다 |
| `src/data/starts.json` | 출발지로 고를 수 있는 대여소(4km 안에 식사 장소가 있는 곳, 지금은 대전 전체 1,383곳). 클라이언트에서 검색하려고 작게 만든 목록 |
| `src/lib/starts.ts` | 출발 대여소 이름 검색, 가까운 대여소 찾기 (클라이언트에서도 씀) |
| `src/components/StartPicker.tsx` | 출발 대여소 고르기 시트: 자주 쓰는 4곳, 이름 검색, 내 위치에서 가까운 곳 |
| `src/data/stations.json` | 대전 전체 타슈 대여소 1,383곳 좌표와 26년 10월 대여 수 (정비·관제용 제외) |
| `src/lib/types.ts` | 공용 타입 (`Place`, `Prefs`, `Course` 등) |
| `src/lib/engine.ts` | 코스 엔진. 순수 함수 `planCourses`, 남은 칸만 다시 고르는 `replanRest`. 칸별 점수 상위 `TOP_K`(식사·카페 각 90곳)만 조합해서 한 번에 0.2초 안쪽 |
| `src/lib/aiPrefs.ts` | Claude 호출 네 가지: 사용자 문장 → 조건 JSON, 코스 들를 곳의 추천 이유 한 줄, 영수증 사진 → 가게 확인(비전), 여행 중 문장 → 남은 코스 재설계 지시(`aiReplan`). 모두 구조화 출력 |
| `src/lib/verify.ts` | 도착 인증 규칙: 반경 100m 거리 계산, 인증 기록 타입 (클라이언트에서도 씀) |
| `src/app/api/verify/receipt/route.ts` | `POST /api/verify/receipt` 영수증 사진 인증 API |
| `src/components/VerifyBox.tsx` | 칸별 인증 버튼: 위치(도착 감지), 영수증 사진(가산 포인트), 시연 모드 |
| `src/app/api/recommend/route.ts` | `POST /api/recommend` 출발 대여소 하나에서 서로 다른 추천 코스 3개(식사·카페 가게가 겹치지 않게, `pickDistinct`) |
| `src/components/RecommendSheet.tsx` | 내 주변 추천 코스 시트: 내 위치 → 가장 가까운 대여소 → 1코스·2코스·3코스 카드. 위치를 못 쓰면 지금 출발지 기준 |
| `scripts/eval-receipt.ts` | 영수증 사진 한 장을 실제로 읽혀 보는 점검 스크립트 |
| `src/lib/reasons.ts` | 추천 이유 입력 만들기와 AI 없을 때 쓰는 대체 문구 (클라이언트에서도 씀) |
| `scripts/eval-ai.ts` | 프롬프트 점검: 예시 문장 8개의 조건이 맞는지, 추천 이유가 어떻게 나오는지 출력 |
| `src/lib/keywordPrefs.ts` | AI를 못 쓸 때 쓰는 키워드 대체 파서. AI가 놓쳐도 "N km 절대 넘지 마"(`strictKm`), "맛집만/카페 빼고"(`exclude`)는 서버가 여기로 한 번 더 잡는다 |
| `src/app/api/plan/route.ts` | `POST /api/plan` 코스 생성 API. 사용자 조건을 지킨다: `strictKm`이면 거리를 늘리지 않고 못 지키면 코스 없이 `kmIssue`(몇 km면 되는지, 반납지 빼기 등)로 묻는다. 꼭 갈 가게가 없거나(`mustMissing`) 원한 곳을 하나도 못 맞추면 코스 없이 `consent`로 먼저 묻는다. 고른 코스는 자전거 길(ORS)로 다시 재서 채팅과 지도가 같은 거리를 말하게 하고(`course.routed`), 목표를 넘으면 다음 후보를 보거나 `overKm`으로 알린다 |
| `src/app/api/replan/route.ts` | `POST /api/replan` 여행 중 남은 코스만 다시 짜기(AI ②). 다녀온 칸(0..done-1)과 포인트는 그대로, 지금 칸부터 남은 들를 곳과 반납 대여소만 바꾼다. 뺀 칸은 코스에서 지운다(칸 수가 줄 수 있음). 못 바꾸면 `course: null`과 이유, 새 코스를 원하면 `restart` |
| `src/lib/keywordReplan.ts` | 재설계 지시 타입 `ReplanDirective`와 AI 없을 때 쓰는 키워드 대체(비·배부름·시간·피곤·길 막힘·붐빔·칸 빼기·취향) |
| `src/components/CourseMap.tsx` | 코스 지도(예전 언덕 길 화면을 합침): 경로를 코스 길처럼 회색 도로+흰 점선, 지나온 길 초록으로 그림(자전거 길, 못 받으면 직선). 핀은 코스 순서 번호(회색 바탕 흰 숫자, 도착 인증하면 초록), 지금 칸은 연두 테두리로 깜빡이고 이름 표시. 보기 전체/지금 구간, 내 위치 파란 점. 실제로 구간을 타는 중이면 지금 구간을 자전거 아이콘·지나온 초록 길·남은 점선으로 다시 그리고, 지금 구간 보기에선 자전거를 따라감. 카카오 키 있으면 카카오맵, 없으면 Leaflet+OSM |
| `src/lib/liveRide.ts` | 실제 주행 따라가기 훅 `useLiveRide`: 내 위치를 지금 구간 경로에 붙여 자전거 자리·지나온 길·남은 길·남은 거리를 계산. 경로에서 50m 넘게 두 번 연속 벗어나면 지금 위치 → 다음 칸 경로를 `/api/route`로 다시 받음(15초에 한 번까지, 실패하면 직선). 구간에서 2km 넘게 떨어져 있으면 따라가지 않음 |
| `src/lib/ors.ts` | OpenRouteService 자전거 경로 호출(서버 전용). 구간별 경로 좌표·거리 |
| `src/app/api/route/route.ts` | `POST /api/route` 코스 5칸 좌표 → 자전거 길 경로. 실패하면 `{ route: null }` |
| `src/lib/useBikeRoute.ts` | 코스가 바뀌면 `/api/route`를 불러 거리·시간을 실제 경로로 바꾼 코스를 돌려주는 훅 |
| `src/app/page.tsx` | 서버 컴포넌트. 첫 코스를 키워드 규칙으로 만들어 `Home`에 넘긴다. 장소 데이터(약 1.7MB)를 브라우저로 보내지 않으려고 나눴다 |
| `src/app/Home.tsx` | 메인 화면 (휴대폰 폭 한 화면: 지도(요약 칩, 다음 칸까지 거리) → 5칸 진행 줄 → 지금 칸 카드 → "코스 전체 보기" 시트(목록, 출발/거리, 다른 코스). 지도가 남는 세로 공간을 다 씀, 설정 시트에 시연 모드). 클라이언트 컴포넌트라 `places.json`·`stations.json`을 import하지 않는다 |
| `src/components/ChatSheet.tsx` | 오른쪽 아래 말풍선 버튼으로 여는 AI 대화창. 문장을 보내면 `/api/plan`으로 코스를 만든다. 코스를 도는 중(출발 인증 후 ~ 반납 전)이면 `/api/replan`으로 남은 코스만 다시 짜고, 상황 버튼(비, 길 막힘, 배부름, 시간, 카페 빼기)을 보여 준다 |

## 코스 규칙 v1

규칙은 `src/lib/engine.ts`의 `RULES`에 모여 있습니다. 규칙을 바꾸면 이 표도 같이 고치세요.

| 항목 | 값 |
|---|---|
| 총 이동 거리 | 목표 거리(3/5/8/10km)의 50~100%, 최소 2km, 최대 10km |
| 구간 하나 | 4km 이하 |
| 반납지 | 사용자가 "OO에서 반납/OO까지"라고 하면 그 근처 대여소로 고정. 볼거리 이름이면 마지막 들를 곳으로 넣고 옆에서 반납. 들를 곳은 출발→반납 동선에서 덜 벗어나는 곳을 고름. 10km 안에 안 되면 반납지 없이 짜고 이유를 알림 |
| 거리 계산 | 코스 고를 때는 직선거리 × 1.3 (도로 보정), 타슈 시속 12km. 화면 표시는 자전거 길 경로가 있으면 그 거리 |
| 되돌아감 | 순서(식사→카페→볼거리)가 고정이라, 세 곳을 가장 짧게 도는 순서보다 더 달린 1km마다 1.5점 감점 (`backtrackPerKm`) |
| 앵커(유명 가게) | 코스당 최대 1곳, "붐비는 곳 피하기"면 0곳 |
| 점수 | 숨은 가게 가산, 취향 일치 가산, 거리가 짧을수록 약간 가산 |
| 포인트 | 출발 10, 앵커 30, 숨은 검증 80, 숨은 일반 120, 볼거리 50, 완주 200 |

## 도착 인증

칸 하나를 인증하면 그 칸의 포인트가 쌓이고 다음 칸이 열립니다. 위치와 영수증 중 하나를 골라 인증하고, 영수증은 가산을 받습니다.

| 방법 | 쓰는 칸 | 통과 조건 | 포인트 |
|---|---|---|---|
| 위치 | 다섯 칸 모두 | 장소 반경 100m 안. GPS 오차(accuracy)는 최대 50m까지 더해 줌 | 칸 포인트 그대로 |
| 영수증 사진 | 식사, 카페·디저트 | Claude 비전이 영수증 상호(또는 법인명이면 주소)가 그 가게와 같다고 판단. 가게 정보는 서버가 `places.json`에서 찾음 | 칸 포인트 + 50% (`RECEIPT_BONUS_RATE`) |
| 시연 모드 | 다섯 칸 모두 | 오른쪽 위 설정에서 켜면 위치 확인 없이 통과. 영수증 인증은 시연 모드에서도 실제 AI가 확인 | 위치와 같음 |

- 도착 감지: 위치 권한을 이미 허용한 브라우저면 칸 카드가 위치를 계속 받아 남은 거리를 보여 주고, 반경 안에 들어오면 "도착했어요"와 함께 버튼이 깜빡입니다. 권한을 안 물어본 상태에서는 팝업을 먼저 띄우지 않고 버튼을 누를 때 확인합니다.

- 영수증 날짜는 읽어 오지만 아직 통과 조건에 쓰지 않습니다(시연 때 지난 영수증을 쓰기 위해).
- 위치 인증은 HTTPS 또는 localhost에서만 됩니다. 휴대폰으로 `http://내 IP:3000`에 접속하면 위치 권한이 막히니 배포 주소나 시연 모드를 쓰세요.
- 키가 없으면 영수증 인증은 "위치로 인증해 주세요"로 안내하고, 위치·시연 인증은 그대로 돌아갑니다.

가게 등급은 세 가지입니다.

- **앵커**: 관광공사 등재 또는 지자체 중심 관광지 TOP100에 든 곳
- **숨은 검증**: 비등재, 비체인이면서 백년가게·모범음식점 같은 공인 이력이 있는 곳
- **숨은 일반**: 비등재, 비체인인 나머지 가게

## 작업 원칙

- **화면 문구는 한국어로** 씁니다. 코드 식별자는 영어, 주석은 한국어로 씁니다.
- `engine.ts`는 **순수 함수로 유지**합니다. 네트워크 호출이나 React 코드를 넣지 마세요.
- AI 호출은 `aiPrefs.ts` 한 곳에서만 합니다. 실패하거나 키가 없으면 반드시 대체되어야 합니다(조건은 `keywordPrefs`, 추천 이유는 `reasonFallback`, 영수증은 위치·시연 인증 안내). 시연 중에 AI가 죽어도 앱은 돌아가야 합니다.
- 추천 이유는 `desc`에 있는 사실만 씁니다. 메뉴·가격·맛 평가를 지어내지 않게 프롬프트로 막아 두었으니 이 규칙을 지우지 마세요.
- AI가 고를 수 있는 분류(`FOOD`, `CAFE`)는 `places.json`의 업종(`sub`)이나 이름에 실제로 들어 있는 글자여야 합니다. 볼거리(`sight`)는 `places.json`의 이름에서 자동으로 만들어지고, 볼거리 `desc`가 프롬프트에 들어갑니다. 출발지(`start`)는 사용자가 말한 그대로 받아 `resolveStart`가 대여소 이름 → 가게·볼거리 옆 대여소 순으로 찾습니다. 꼭 갈 곳(`mustVisit`)은 가게가 수천 곳이라 enum 대신 문자열로 받아 `findShop`으로 찾습니다.
- 클라이언트 컴포넌트에서 `places.json`·`stations.json`을 import하지 마세요. 번들이 약 2MB 커집니다.
- **API 키는 서버에서만** 씁니다. 클라이언트 컴포넌트에서 키를 읽거나 Claude를 직접 부르지 마세요.
- `places.json`의 가게를 지우거나 등급을 바꾸는 일은 팀과 먼저 확인합니다. 영업 확인이 안 된 숨은 가게가 있습니다.
- 커밋 전에 `npm run build`와 `npm run lint`가 통과해야 합니다.

## 아직 안 된 것 (당일 구현 예정)

- 코스를 고를 때 거리 조건(목표 거리, 구간 4km)은 직선 × 1.3으로 판단합니다. 실제 자전거 길 거리는 고른 뒤에 받아 표시만 하므로 목표보다 조금 길게 나올 수 있습니다.
- 숨은 가게 영업 여부 확인 (4천여 곳은 공공데이터 기준이라 폐업한 곳이 섞여 있을 수 있음)
- 자동 설명만 있는 곳은 추천 이유가 "업종·구·대여소 거리" 수준으로 짧게 나옴

## Next.js 주의 사항

이 프로젝트는 Next.js 16을 씁니다. 학습 데이터에 있는 예전 Next.js와 API, 규칙, 폴더 구조가 다를 수 있습니다. 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 먼저 읽고, 사용 중단(deprecation) 안내를 따르세요.

아래 영어 블록 두 개는 `next dev`가 자동으로 관리합니다. 블록 안을 번역하거나 고쳐도 `next dev`를 실행하면 영어 원문으로 다시 덮어씌워지니 **그대로 두세요.** 한국어 내용은 항상 블록 바깥에 씁니다.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
<!-- 배포용 -->