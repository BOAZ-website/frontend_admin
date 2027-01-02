# 프론트엔드 코드 작성 규칙 — 규범

| 기준 커밋 | 최종 갱신 | 운영 주체 | 표기 규칙 |
| --- | --- | --- | --- |
| `da42df2` | 2027-01-01 | 프론트엔드 담당 | 이 문서의 "표기" 절 |

## 이 문서의 목적

- `BOAZ-website/frontend_admin`(관리자 콘솔) 저장소에서 코드를 쓰고 고칠 때 따르는 규칙을 정함
- 이 문서가 관리자 콘솔 코드 스타일의 정본임. 팀 Notion의 `frontend-admin 코드 스타일` 사본(2026-10-31 초안)은 갱신하지 않음(engineering-playbook `conventions/repos.md` "코드 스타일 문서" 표)
- 대상 독자: 이 저장소에서 작업하는 AI 도구(Claude Code, Codex 등), 프론트엔드 팀원, PR 리뷰어. AI 도구가 읽고 그대로 따를 수 있게 썼고, 사람에게도 같은 규칙이 적용됨
- 적용 범위: `src/`, `tests/`, `db/`. 문서(`docs/`) 작성 규칙은 engineering-playbook `conventions/doc-writing.md`를 따름(프로젝트 `AGENTS.md` "작업별로 먼저 읽을 playbook 문서")
- 다른 문서와의 관계
    - 프로젝트 `AGENTS.md`: 저장소 구조와 작업 관례. 이 문서와 다르면 이 문서를 따르고 차이를 프론트엔드 담당에게 알림
    - `docs/spec/`: 화면이 어떻게 동작해야 하는지(목표 동작을 정한 기능 명세). 이 문서는 코드를 어떻게 쓰는지만 정함
- 숫자(위반 건수 등)와 코드 현황 서술은 따로 적지 않으면 상단 표의 기준 커밋(2026-10-31 `dev`) 기준임. "(회의록 기준)"이라고 적은 숫자는 팀 Notion의 2026-10-28 프론트엔드 회의록에서 옮긴 값임

### 표기

| 표기 | 뜻 |
| --- | --- |
| **반드시** | 어기면 리뷰에서 수정을 요청함 |
| **금지** | 쓰지 않음. 어기면 리뷰에서 수정을 요청함 |
| **권장** | 이유가 있으면 달리 해도 됨. 달리 했으면 PR 본문에 이유를 적음 |
| 검사: `tsc` / `ESLint` / `Prettier` | 도구가 막음. 어기면 CI가 실패함 |
| 검사: 테스트 | `tests/`의 테스트가 막음. CI의 `test.yml`이 `npm run test:coverage`(같은 테스트 + 커버리지 측정)로 실행하고 커버리지를 Codecov에 올림(15절). 커버리지는 PR 댓글로만 표시하고 머지를 막지 않음 |
| 검사: 리뷰 | 도구가 막지 않음. 작성자가 스스로 확인하고 리뷰어가 다시 확인함 |
| (표시 없음) | 적용 범위·절차·허용 범위를 정하는 규칙. 문장에 적힌 그대로 따름 |
| 2026-10-31 기준 | 상단 표의 기준 커밋 시점의 코드 상태. 이 날짜 뒤에 코드가 바뀌었을 수 있음 |

### 규칙 ID

- 모든 규칙에 `R<절 번호>-<순서>` 형식의 ID가 있음. 예: `R7-1`은 7절의 첫 번째 규칙
- 리뷰 코멘트, 커밋 설명, 작업 보고, PR 본문에서 `R7-1 위반`처럼 ID로 가리킴
- 규칙을 지우면 그 번호는 비워 두고 다시 쓰지 않음. 새 규칙은 그 절의 마지막 번호 다음에 붙임. 이미 남긴 리뷰 코멘트의 ID가 다른 규칙을 가리키지 않게 하기 위함임

## 용어

| 용어 | 뜻 |
| --- | --- |
| 층(layer) | `src/` 바로 아래 폴더 6개: `app`, `pages`, `widgets`, `features`, `entities`, `shared`. 2절 |
| 화면 폴더 | `pages/<화면>/`. 화면 하나의 코드를 모은 폴더. 예: `pages/system-audit/` |
| 세그먼트 | 층 안 폴더를 다시 나눈 하위 폴더. `ui/`(그리기), `model/`(타입·상수·계산·Hook), `api/`(서버 요청·임시 DB 함수) |
| 컴포넌트 | 대문자로 시작하고 JSX를 돌려주는 함수. 화면의 한 조각을 그림 |
| Hook | `use`로 시작하는 함수. 컴포넌트가 쓸 데이터를 불러오고, 들고 있고, 바꿈. 그리지 않음 |
| API 함수 | `entities/<데이터>/api/<데이터>Api.ts`에 있는 서버 요청 함수. 예: `fetchClubMembers` |
| dto | API 요청·응답 모양을 나타내는 타입. `entities/<데이터>/model/dto.ts`에 둠 |
| 임시 API | 백엔드 대신 응답하는 코드. `shared/api/mock/`. 라우트는 `shared/api/mock/routes/<데이터>Routes.ts` |
| 임시 DB | 브라우저 안에서 도는 SQLite(sql.js). 영역별 파일로 나뉨: 스키마 `db/<영역>-schema.sql`, 초기 데이터 `db/<영역>-seed.sql`, 개발용 데이터 `db/<영역>-seed-dev.sql`. 읽는 순서는 `src/shared/db/sqlFiles.ts` |
| 임시 DB 함수 | 임시 DB를 읽고 쓰는 함수. `entities/<데이터>/api/<데이터>Repository.ts`. 임시 API만 부름 |
| 서버 데이터 | API로 받아 온 데이터(목록, 상세). 화면이 직접 만든 값이 아님 |
| 기존 위반 | 2026-10-31 이전 코드에 이미 있는 규칙 위반. 부록 A 목록 |

## 작업 절차 요약

```
범위 정하기 → 계약 확인 → 위치 정하기 → 코드 작성 → 테스트 → 자동 검사 → 자가 확인 → 보고·PR
(0절)        (7·8절)     (3절)        (1~14·16절) (15절)  (19-1절)    (19-3절)    (17·19절)
```

| 단계 | 할 일 | 완료 확인 방법 |
| --- | --- | --- |
| 범위 정하기 | 고칠 파일 목록을 정함. 0절에 따라 범위 밖 기존 위반은 고치지 않음 | 고칠 파일 목록이 있음 |
| 계약 확인 | 새 API가 필요하면 `docs/spec/`의 해당 도메인 명세에서 경로·요청·응답을 찾음. 없으면 18절에 따라 멈추고 물음 | API 경로와 응답 모양이 정해짐 |
| 위치 정하기 | 새 코드마다 3-1절 판단 순서로 층·세그먼트를 정함 | 새 파일 경로가 정해짐 |
| 코드 작성 | 1~14절 규칙을 지킴. 화면을 추가하면 16절도 지킴 | 코드 |
| 테스트 | 계산 함수·임시 API 라우트를 바꿨으면 테스트를 추가·수정하고 실행함 | `npx tsx --test tests/*.test.ts` 통과 |
| 자동 검사 | 19-1절 명령 4개를 실행함 | 4개 모두 통과 |
| 자가 확인 | 19-3절 체크리스트를 고친 부분에 대해 확인함 | 모든 항목 확인 |
| 보고·PR | 지키지 못한 규칙과 발견한 기존 위반을 ID로 적음. WBS 티켓이면 `docs/03-wbs-fe.md` 진행 현황을 고침 | PR 본문 작성됨 |

## 처음이라면: 빠른 시작

처음 이 저장소 코드를 고치는 사람·AI 도구는 아래를 먼저 끝냄.

- [ ]  개발 환경 표의 Node 버전을 맞추고 `npm ci` 실행
- [ ]  `npm run dev`로 화면이 뜨는지 확인. 서버 주소(`VITE_API_BASE_URL`)가 없으면 임시 API가 응답함
- [ ]  19-1절 명령 4개와 테스트 명령이 로컬에서 통과하는지 확인
- [ ]  0절(적용 범위)을 읽음. 기존 코드를 일부러 고치지 않는다는 원칙을 확인함
- [ ]  2절 그림에서 층 순서를 확인함
- [ ]  3-1절 판단 순서를 한 번 따라가 봄. 예: "회원 관리와 계정 관리가 같이 쓰는 필터 드롭다운"은 어디에 두나(답: `shared/ui/`)
- [ ]  6절 Hook 예시와 7절 데이터 흐름을 읽음. 화면이 데이터를 받는 길은 이것 하나뿐임
- [ ]  18절(멈춰야 하는 경우)을 읽음

## 개발 환경

| 도구 | 버전 | 근거 |
| --- | --- | --- |
| Node.js | 24.15.0 | `.nvmrc`. CI가 같은 파일을 읽음 |
| React | 19 | `package.json` |
| TypeScript | 5.9 | `package.json` |
| Vite | 8.4.4 | `package.json` |
| Tailwind CSS | 4.1.12 (`@tailwindcss/vite`) | `package.json` |
| ESLint / Prettier | 10 / 3 | `eslint.config.js`, `eslint-suppressions.json`, `.prettierrc.json` |
- 경로 별칭 `@/`는 `vite.config.ts`, `tsconfig.json`, `tsconfig.app.json` 세 곳에 따로 정의되어 있음. 별칭을 바꾸면 세 파일을 모두 고침
- Prettier 설정: 작은따옴표, 세미콜론 사용, 끝 쉼표 `all`, 들여쓰기 2칸, 줄 길이 100자, 줄 끝 LF
- `lefthook`은 `commit-msg` 훅으로 커밋 메시지만 검사함(`lefthook.yml`, `scripts/check-commit-msg.mjs`). `npm ci` 때 `prepare` 스크립트로 설치됨

---

## 0. 적용 범위

| ID | 규칙 |
| --- | --- |
| R0-1 | 새로 만드는 파일, 그리고 기존 파일에서 이번 작업으로 고치는 부분에 적용함 |
| R0-2 | **금지**: 이 규칙을 지키려고 이번 작업과 관계없는 기존 코드를 고치는 것. 발견한 기존 위반은 PR 본문·작업 보고에 ID와 파일 경로만 적음 |
| R0-3 | 기존 위반(부록 A)은 예외로 둠. 예외 목록은 줄어들기만 함. **금지**: 새 예외를 만드는 것 |
| R0-4 | 한 파일 안에서 옛 코드와 새 규칙이 섞여 읽기 어려워지면 그 파일만 규칙에 맞춰 정리할 수 있음. 바뀌는 줄이 많으면 기능 변경과 다른 PR로 나눔 |
| R0-5 | 같은 파일 안에서 이 문서가 정하지 않은 것은 그 파일의 지역 관례를 따름 |
| R0-6 | **금지**: `eslint-suppressions.json`에 항목을 추가하거나 건수를 늘리는 것(`--suppress-all`, `--suppress-rule`). 기존 위반을 고치면 `npx eslint . --prune-suppressions`로 건수를 줄임 |
- 근거: 큰 페이지 파일(최대 5,716줄)을 한 번에 고치면 열린 PR과 충돌하고 리뷰가 어려움. 새 코드부터 막으면 위반은 늘지 않고 고칠 때마다 줄어듦. `eslint-suppressions.json`은 ESLint가 기존 위반을 파일별 건수로 기억해 두는 파일이라, 건수를 늘리면 새 위반이 CI를 통과함
- 다시 볼 때: 부록 A가 비면 R0-3을 지움. `eslint-suppressions.json`이 비면 R0-6을 지움

## 1. import

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R1-1 | **반드시** 순서: 외부 라이브러리 → `@/` 경로 → 상대 경로. 그룹 사이에 빈 줄 하나 | 리뷰 |
| R1-2 | **반드시** 타입만 가져올 때는 `import type`. 값과 타입을 함께 가져오면 `import { ApiError, type HttpMethod }`처럼 씀 | `tsc` |
| R1-3 | **반드시** 다른 층·다른 화면 폴더의 파일은 `@/` 경로로 가져옴. 상대 경로(`../`)는 같은 층 아래 같은 폴더(`pages/<화면>/`, `widgets/<조각>/`, `features/<동작>/`, `entities/<데이터>/`) 안에서만 씀 | 리뷰 |
| R1-4 | `tests/`에서는 `../src/...` 상대 경로로 가져옴 | 리뷰 |

```tsx
import { useState } from 'react';

import { api } from '@/shared/api/client';
import { Tooltip } from '@/shared/ui/Tooltip';

import type { AuditLogQuery } from '../model/dto';
```

- 근거: R1-1은 파일 맨 위만 보고 이 파일이 어느 층에 기대는지 알 수 있게 함. R1-2는 import 문을 쓴 그대로 남기는 설정(`verbatimModuleSyntax`) 때문에 지키지 않으면 타입 체크가 실패함. R1-4는 2026-10-31 기준 테스트 34개가 모두 이렇게 씀
- 다시 볼 때: ESLint의 import 순서 정렬 규칙(`simple-import-sort`)을 켜면 R1-1 검사를 `ESLint`로 바꿈

## 2. 층 사이 import 방향

```
app → pages → widgets → features → entities → shared
(왼쪽 층은 오른쪽 층을 가져다 쓸 수 있음. 반대는 안 됨)
```

| 층 | 담는 것 | 예 |
| --- | --- | --- |
| `app` | 앱 시작, 전역 상태(`App.tsx`의 `useState`), 화면 전환 | `App.tsx`, `main.tsx` |
| `pages` | 화면 하나 | `pages/system-audit/` |
| `widgets` | 여러 화면에 붙는 큰 UI 조각 | 사이드바, 로그인 창 |
| `features` | 여러 화면이 같이 쓰는 업무 동작(화면 조각 + 처리 함수 묶음) | 계정 정보 전달(`features/account-delivery/`) |
| `entities` | 업무 데이터별 타입·API·규칙 | 출결, 스터디팀, 회원, 기수 |
| `shared` | 업무와 관계없는 공통 UI·도구 | 버튼, 날짜 함수, API 클라이언트 |

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R2-1 | **반드시** 화살표 왼쪽 층만 오른쪽 층을 가져다 씀 | 리뷰 |
| R2-2 | **금지**: 오른쪽 층이 왼쪽 층을 가져다 쓰는 것 | ESLint(`shared`·`entities`가 상위 층을 가져오는 것만. 나머지 방향은 리뷰) |
| R2-3 | **금지**: 화면 폴더끼리 가져다 쓰는 것(`pages/A` → `pages/B`) | 리뷰 |
| R2-4 | **금지**: `features` 폴더끼리 가져다 쓰는 것. 둘이 같이 쓰는 것은 `entities`나 `shared`로 내림 | 리뷰 |
| R2-5 | 두 화면 이상이 쓰는 코드는 3-1절 판단 순서에 따라 옮긴 뒤 가져다 씀 | 리뷰 |

```tsx
// 금지 (R2-3): 감사 로그 화면이 행사 출결 화면 폴더의 입력칸을 가져옴
import { ComboInput } from '@/pages/attendance-events/ui/ComboInput';

// 허용: 여러 화면이 쓰는 조각은 shared/ui에 두고 거기서 가져옴
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
```

허용하는 예외(이 두 가지만)

| 경우 | 허용 범위 | 이유 |
| --- | --- | --- |
| `shared/api/mock/` → `entities` | 임시 DB 함수와 그 타입 | 임시 API는 임시 DB 함수를 불러야 동작함. 백엔드 연결 뒤 폴더째 지울 코드임. ESLint가 mock에는 `entities`만 허용함 |
| `entities/A` → `entities/B` | 연결된 업무 데이터의 타입·규칙. **반드시** 순환 참조가 없게 함 | 출결·스터디팀·기수·점수는 원래 연결된 데이터라, 막으면 같은 타입을 두 곳에 만들어야 함 |
- 근거: 파일을 고쳤을 때 영향받는 범위를 폴더 위치만 보고 알 수 있게 함
- 다시 볼 때: `pages`·`widgets`·`features` 방향과 R2-3·R2-4를 ESLint로 켜면 해당 행의 검사를 `ESLint`로 바꿈. 층 구조를 바꿀 때

## 3. 코드를 어디에 두나

### 3-1. 판단 순서

새 코드(컴포넌트·함수·타입·상수)마다 위에서부터 차례로 묻고, 처음 "예"가 나온 곳에 둠.

```
1. 한 화면만 쓰는가?                          → pages/<화면>/
2. 앱 전체 설정인가? (화면 목록, 화면 이름)     → shared/config/
3. 특정 업무 데이터에 묶여 있는가?              → entities/<데이터>/
   (출결 상태 타입, 점수 계산, 기수 선택 드롭다운)
4. 여러 화면이 같이 쓰는 업무 동작인가?         → features/<동작>/
   (계정 정보 전달: 창 + 전달문 만드는 함수)
5. 업무와 관계없는 UI인가?                     → shared/ui/
6. 업무와 관계없는 함수·Hook인가?              → shared/lib/
7. 서버 요청 도구인가?                         → shared/api/
```

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R3-1 | **금지**: 다른 화면도 쓸 것 같다는 이유만으로 공통 폴더에 미리 만드는 것. 두 번째 화면이 실제로 쓸 때 옮김 | 리뷰 |
| R3-2 | **금지**: 업무 데이터·동작에 묶인 코드를 `shared`에 두는 것 | 리뷰(`shared/ui`의 `api`·`config`·`db` import는 ESLint) |
| R3-3 | **반드시** 버튼과, 창 안에서 고르거나 입력하는 팝업은 공통 컴포넌트를 씀. 팝업은 `shared/ui/dialog/Dialog.tsx`(머리글·닫기·바닥글 틀)를 씀. 버튼 공통 컴포넌트가 생기기 전까지 팝업 밖 버튼은 `shared/ui/modalStyles.ts`의 클래스를 씀. **금지**: 새 클래스 조합으로 `<button>`·팝업 바탕을 만드는 것. 확인·안내 창은 12-4절 R12-15·R12-16대로 브라우저 기본 창을 씀 | 리뷰 |
| R3-4 | 공통 폴더로 옮길 때는 옮기는 PR에서 가져다 쓰는 파일의 import를 모두 고침. 옛 위치에 다시 내보내는 파일을 남기지 않음 | `tsc`(깨진 import)·리뷰(다시 내보내는 파일) |
| R3-10 | **반드시** 탭(사이드바 메뉴 하나)이 제공하는 기능의 코드는 그 탭의 파일에 둠. 한 탭을 고칠 때 다른 탭의 파일을 고쳐야 하는 구조로 만들지 않음. 감사 로그는 각 탭이 남긴 기록을 읽어 보여 주기만 하고, 어떤 요청을 어떤 동작으로 기록할지는 기능을 가진 탭이 정함(R8-5) | 리뷰 |
| R3-9 | **반드시** 같은 공통 코드(`shared`·`entities`·`features`)를 고치는 PR이 두 개 열려 있으면, 나중에 머지하는 PR이 최신 `dev`를 받아 먼저 머지된 코드에 맞춰 합침. **금지**: 이미 있는 공통 코드와 같은 일을 하는 파일을 새로 만드는 것, 먼저 머지된 공통 코드를 되돌리는 것 | 리뷰 |
- 근거: `<button>` 태그 310개가 36개 파일에 직접 쓰였고, 주요 버튼만 세어도 클래스 조합이 25가지임(회의록 기준). 화면을 어둡게 덮는 팝업 바탕(`fixed inset-0`)은 20개 파일이 각자 만들어 겹침 순서(`z-50`, `z-60`, `z-[9999]`)가 달라 다른 팝업 아래에 깔릴 수 있음
- 다시 볼 때: 공통 `Modal`·`Button`이 생기면 R3-3의 `modalStyles.ts` 문장을 컴포넌트 이름으로 바꿈. 2026-11-13에 확인·안내 창을 R3-3에서 빼고 12-4절(기본 창)로 옮김

### 3-2. 세그먼트: `ui/`, `model/`, `api/`

| 내용 | 위치 |
| --- | --- |
| JSX, 화면 구성, 화면 모양에 관한 값(분류별 배지 색 등) | `ui/` |
| 타입, 업무 상수, 계산 함수 | `model/` |
| 데이터 불러오기, 상태, 처리 함수 | `model/`의 Hook |
| API 요청·응답 타입 | `entities/<데이터>/model/dto.ts` |
| 여러 곳이 쓰는 업무 타입 | `entities/<데이터>/model/types.ts` |
| API 함수 | `entities/<데이터>/api/<데이터>Api.ts` |
| 임시 DB 함수 | `entities/<데이터>/api/<데이터>Repository.ts` |

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R3-5 | **반드시** 컴포넌트는 Hook이 준 값을 그리고, 사용자 입력을 Hook이 준 처리 함수에 연결하기만 함 | 리뷰 |
| R3-6 | **반드시** 하나의 데이터만 다루는 Hook은 `entities/<데이터>/model/`에, 화면 하나가 여러 데이터를 모아 쓰는 Hook은 `pages/<화면>/model/`에 둠. 예: `useWithdrawnMembers`(탈동 회원 데이터), `useInputPageData`(출결 입력 화면) | 리뷰 |
| R3-7 | 큰 파일을 나눌 때는 목록 조회·편집·저장처럼 책임을 기준으로 나눔 | 리뷰 |
| R3-8 | **권장** 파일 하나가 800줄을 넘으면 나눌지 검토함 | 리뷰 |

FAQ 데이터는 아직 없음. 아래와 7·8절의 FAQ 코드는 폴더·함수 모양을 보여 주는 예시임.

```
pages/content-faq/
├─ ui/FaqSection.tsx         화면만
└─ model/
   ├─ faqCategories.ts       이 화면만 쓰는 상수
   └─ useFaqData.ts          데이터 불러오기·상태·처리 함수
entities/faq/
├─ model/
│  ├─ dto.ts                 FaqListResponse 같은 요청·응답 타입
│  └─ types.ts               FaqItem, FaqCategory
└─ api/
   ├─ faqApi.ts              fetchFaqs 같은 API 함수
   └─ faqRepository.ts       임시 DB 함수(임시 API만 부름)
shared/api/mock/routes/faqRoutes.ts   임시 API 라우트
```

- 근거: 컴포넌트 안의 계산은 화면을 띄우지 않으면 테스트할 수 없음. 테스트 34개 중 28개가 `model/` 함수를 테스트하고 `ui/`는 1개뿐임(회의록 기준). 2026-10-31 기준 `dto.ts` 9개, `<데이터>Api.ts` 14개, `<데이터>Repository.ts` 9개가 이 위치에 있음
- 다시 볼 때: 상태 관리·캐시 라이브러리를 들일 때

## 4. 이름

| 대상 | 형식 | 예 |
| --- | --- | --- |
| 컴포넌트, 타입, interface | PascalCase | `AuditLogPage`, `AuditLogQuery` |
| props 타입 | `<컴포넌트이름>Props` | `TooltipProps` |
| Hook이 돌려주는 타입 | `<무엇>State` | `AuditLogsState`, `ClubMembersState` |
| 변수, 함수 | camelCase | `selectedTeam`, `saveEvaluation` |
| 고정된 기준값 상수 | UPPER_SNAKE_CASE | `DEFAULT_AUDIT_PAGE_SIZE`, `REQUEST_TIMEOUT_MS` |
| 참·거짓 값 | `is`·`has`·`can`·`should`로 시작 | `isLoading`, `hasError`, `canEdit` |
| Hook | `use`로 시작 | `useAuditLogs` |
| 이벤트 처리 함수 | `handle`로 시작 | `handleSave` |
| 이벤트를 받는 props | `on`으로 시작 | `onSave={handleSave}` |
| API 함수 | 동작 + 대상. 조회 `fetch`, 생성 `create`, 수정 `update`, 삭제 `delete`, 제출 `submit` | `fetchClubMembers`, `createClubMember` |
| 임시 DB 함수 | 동작 + 대상. 조회 `list`·`find`, 쓰기 `insert`·`update`·`delete` | `listSemesterUsers` |
| 쓰지 않는 매개변수 | `_`로 시작 | `_index` |
| 컴포넌트 파일 | PascalCase | `AuditLogPage.tsx` |
| Hook 파일 | Hook 이름과 같게 | `useAuditLogs.ts` |
| 그 밖의 파일 | camelCase | `auditLogApi.ts` |
| 테스트 파일 | `<대상>.test.ts` | `auditLogRoutes.test.ts` |
| 폴더 | 영어 소문자와 하이픈 | `audit-log` |
| 화면 폴더 | `<메뉴 접두사>-<화면>` | `attendance-events`, `system-audit`, `content-faq` |
| localStorage 키 | `boaz_` + snake_case | `boaz_score_rules` |

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R4-1 | **반드시** 위 표를 따름. 예외: 앱 진입 파일 `main.tsx` | `_` 접두사는 `tsc`, 나머지는 리뷰 |
| R4-2 | **금지**: `const`로 선언했다는 이유만으로 대문자로 쓰는 것. 대문자는 고정된 기준값에만 씀 | 리뷰 |
| R4-3 | **반드시** 식별자·타입 이름은 영어, 화면에 보이는 문구와 주석은 한국어 | 리뷰 |
| R4-4 | **반드시** 단위가 있는 숫자 상수는 이름 끝에 단위를 붙임. 예: `REQUEST_TIMEOUT_MS` | 리뷰 |
| R4-5 | **금지**: 뜻 없는 줄임말(`tmp`, `data2`, `cb`). 업계에서 널리 쓰는 것(`id`, `url`, `api`, `db`)은 허용 | 리뷰 |
- 근거: 새 규칙이 아니라 2026-10-31 코드의 방식을 확정한 것임. `.tsx` 60개 중 59개가 PascalCase, `.ts` 137개가 모두 camelCase(회의록 기준). `...Props` 타입 51곳, `handle...` 함수 160곳. React와 ESLint의 컴포넌트 파일 내보내기 검사(`react-refresh`)가 대문자 여부로 컴포넌트를 구분함
- 다시 볼 때: 없음

## 5. 컴포넌트 작성

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R5-1 | **반드시** 컴포넌트는 `export function 이름`으로 내보냄. **금지**: `export default`(예외: `app/App.tsx`) | 리뷰 |
| R5-2 | **권장** 파일 하나에 주 컴포넌트 하나. 그 파일에서만 쓰는 작은 컴포넌트는 같은 파일 아래쪽에 둘 수 있음 | 리뷰 |
| R5-3 | **반드시** props 타입은 컴포넌트 바로 위에 `interface <이름>Props`로 적음 | 리뷰 |
| R5-4 | **반드시** 목록의 `key`는 데이터의 안정된 ID를 씀. **금지**: 순서가 바뀌거나 항목이 추가·삭제되는 목록에서 배열 인덱스를 `key`로 쓰는 것 | 리뷰 |
| R5-5 | **반드시** 누를 수 있는 요소는 `<button type="button">`으로 만듦. 폼 제출 버튼만 `type="submit"`. **금지**: `onClick`을 붙인 `<div>`·`<span>` | 리뷰 |
| R5-6 | **반드시** 입력칸에는 라벨을 붙임(`<label>` 또는 `aria-label`) | 리뷰 |
| R5-7 | **금지**: `dangerouslySetInnerHTML` | 리뷰 |
| R5-8 | **권장** props가 8개를 넘으면 묶을 수 있는지 검토함 | 리뷰 |

```tsx
interface StatusBadgeProps {
  status: AttendanceStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  return <span className={STATUS_STYLES[status].badge}>{STATUS_STYLES[status].label}</span>;
}
```

- 근거: R5-1은 이름으로 찾기·바꾸기가 되게 함. 2026-10-31 기준 `export default`는 `App.tsx` 1곳뿐임. R5-5·R5-6은 키보드와 화면 낭독기로 조작할 수 있게 함
- 다시 볼 때: 접근성 primitive(Radix 등)를 들일 때 R5-5·R5-6을 그 사용법으로 바꿈

## 6. 상태와 Hook

### 6-1. 상태를 어디에 두나

| 상태 종류 | 소유자 | 예 |
| --- | --- | --- |
| 서버 데이터 | `model/`의 Hook | 회원 목록, 감사 로그 한 쪽 |
| 여러 화면이 공유하는 상태 | `app/App.tsx`의 `useState`, props로 내려보냄 | 로그인 역할, 보고 있는 화면 |
| 컴포넌트 하나의 상태 | 그 컴포넌트의 `useState` | 입력 중인 값, 열린 창 |
| 새로고침 뒤에도 남길 설정 | localStorage(`boaz_` 키) | 점수 규칙 초안, 전달문 양식 |

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R6-1 | **반드시** 상태 하나에는 소유자를 하나만 둠 | 리뷰 |
| R6-2 | **금지**: Hook이 준 서버 데이터를 컴포넌트 `useState`에 복사해 두는 것. 편집 중인 초안은 예외이며, 이름에 `draft`를 붙여 구분함 | 리뷰 |
| R6-3 | **금지**: 다른 상태나 props로 계산할 수 있는 값을 `useState`에 두는 것. 그리는 중에 계산함 | 리뷰 |
| R6-4 | **금지**: 상태 관리 라이브러리를 새로 들이는 것. 필요하면 18절에 따라 멈추고 물음 | 리뷰 |
| R6-5 | **반드시** localStorage 키는 상수로 정의하고 `boaz_`로 시작함. 읽을 때는 값이 없거나 깨진 경우를 처리함(10절 예시) | 리뷰 |
| R6-6 | **금지**: localStorage에 토큰·비밀번호·회원 개인정보를 저장하는 것 | 리뷰 |

### 6-2. Hook 작성

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R6-7 | **반드시** 서버 데이터를 읽는 Hook은 `{ 데이터, isLoading, error }` 모양을 돌려주고, 돌려주는 타입을 `interface <무엇>State`로 적음 | 리뷰 |
| R6-8 | **반드시** `error`는 `Error` 또는 `null`로 맞춰 돌려줌. `catch`로 받은 값은 `unknown`이므로 `Error`로 바꿈 | 리뷰 |
| R6-9 | **반드시** `useEffect`에서 요청을 보내면 정리 함수에서 취소 표시를 남겨, 늦게 도착한 옛 응답이 새 결과를 덮지 않게 함 | 리뷰 |
| R6-10 | **반드시** `isLoading`처럼 다른 상태로 알 수 있는 값은 따로 저장하지 않고 계산함 | 리뷰 |
| R6-11 | **금지**: `react-hooks/exhaustive-deps` 경고를 `eslint-disable`로 끄는 것. 의존성이 객체면 `JSON.stringify`한 키를 의존성으로 씀 | 의존성 누락은 `ESLint`, `eslint-disable` 사용은 리뷰 |
| R6-12 | **반드시** `useEffect`는 외부와 맞출 때(요청, 구독, 타이머, 이벤트 리스너)만 씀. 버튼을 눌러 생긴 일은 이벤트 처리 함수에서 처리함 | 리뷰 |
| R6-13 | **반드시** 구독·타이머·이벤트 리스너는 정리 함수에서 해제함 | 리뷰 |
| R6-14 | **권장** `useMemo`·`useCallback`은 계산이 실제로 무겁거나 같은 참조가 필요할 때만 씀 | 리뷰 |

```tsx
// pages/system-audit/model/useAuditLogs.ts (2026-10-31 코드를 줄인 것)
/** 감사 로그 한 쪽의 상태. */
export interface AuditLogsState {
  page: AuditLogPage | null;
  isLoading: boolean;
  error: Error | null;
}

interface LoadedAuditLogs {
  page: AuditLogPage | null;
  error: Error | null;
  loadedKey: string | null;
}

const toError = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

/** 조회 조건에 맞는 감사 로그 한 쪽을 읽는다. 조건이 바뀌면 옛 응답은 버린다. */
export function useAuditLogs(query: AuditLogQuery): AuditLogsState {
  const key = JSON.stringify(query); // 객체 의존성은 문자열 키로 (R6-11)
  const [state, setState] = useState<LoadedAuditLogs>({
    page: null,
    error: null,
    loadedKey: null,
  });

  useEffect(() => {
    let isCancelled = false; // 늦게 온 옛 응답을 버림 (R6-9)
    // 같은 Hook에서 만든 키를 되돌리는 것이라 단언을 허용함 (R9-3 예외)
    fetchAuditLogs(JSON.parse(key) as AuditLogQuery)
      .then((page) => {
        if (!isCancelled) setState({ page, error: null, loadedKey: key });
      })
      .catch((error: unknown) => {
        if (isCancelled) return;
        setState((current) => ({ ...current, error: toError(error), loadedKey: key }));
      });
    return () => {
      isCancelled = true;
    };
  }, [key]);

  // 읽는 중인지는 저장하지 않고 계산함 (R6-10)
  return { page: state.page, error: state.error, isLoading: state.loadedKey !== key };
}
```

- 근거: 조회 조건을 빠르게 바꾸면 응답이 보낸 순서와 다르게 올 수 있음. 취소 표시가 없으면 옛 조건의 결과가 화면에 남음
- 다시 볼 때: 캐시 라이브러리(TanStack Query 등)를 들이면 6-2절을 그 라이브러리 사용법으로 바꿈

## 7. API 함수와 데이터 흐름

```
컴포넌트(ui/) → Hook(model/) → API 함수(entities/*/api/*Api.ts) → client.ts → fetch → 서버
                                                                                    └ 개발 모드에서 서버 주소가 없으면 MSW → 임시 API
```

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R7-1 | **금지**: 컴포넌트가 API 함수를 직접 호출하는 것. Hook을 거침 | 리뷰 |
| R7-2 | **반드시** API 함수는 `Promise<응답 타입>`을 돌려주고, 반환 타입을 적음 | 리뷰 |
| R7-3 | **반드시** API 함수는 `shared/api/client.ts`의 `api`(`get`·`post`·`put`·`patch`·`delete`)로만 요청함. **금지**: `fetch`를 직접 부르는 것 | 리뷰 |
| R7-4 | **반드시** API 경로 문자열(`/api/v1/...`)은 API 함수 안에만 씀. 쿼리 문자열은 `withQuery`로 붙임 | 리뷰 |
| R7-5 | **반드시** 서버 응답을 화면용 모양으로 바꾸는 코드는 API 함수에만 둠 | 리뷰 |
| R7-6 | **반드시** 저장·수정·삭제 뒤에는 목록을 다시 불러옴. **금지**: 화면에서 목록 배열을 직접 고쳐 맞추는 것 | 리뷰 |
| R7-7 | **반드시** 저장 성공과 그 뒤 목록 다시 불러오기 실패를 구분함. 저장은 됐는데 목록만 실패하면 저장 실패로 알리지 않음 | 리뷰 |
| R7-8 | **반드시** 저장 버튼은 요청이 끝날 때까지 비활성화해 같은 요청이 두 번 가지 않게 함 | 리뷰 |
| R7-9 | **반드시** 새 API의 경로·요청·응답 모양은 `docs/spec/`의 해당 도메인 명세를 따름. 명세에 없으면 18절에 따라 멈춤 | 리뷰 |
| R7-10 | **반드시** 백엔드 명세에 있는 API는 요청·응답 필드 이름을 명세 그대로(snake_case) 씀. 예: 비밀번호 변경 `{ current_password, new_password }`(ADMIN-06). 임시 API도 같은 이름으로 받음. **금지**: 화면 편의로 camelCase 이름을 따로 만드는 것 | 리뷰 |
| R7-11 | **반드시** 백엔드와 연동한 API의 응답 타입은 백엔드 `dev`에서 만든 `shared/api/schema.d.ts`에서 가져옴. 백엔드 문서에 필수 표시가 없어 모든 필드가 선택으로 나오므로, 항상 값이 있는 것을 백엔드 코드에서 확인한 필드만 `Required<Pick<...>>`로 하나씩 적음. **금지**: 응답 타입 전체를 `Required`로 덮는 것, `schema.d.ts`를 직접 고치는 것. 임시 API만 쓰는 화면은 직접 적은 타입을 두고, 백엔드와 연동할 때 바꿈 | 리뷰 |

```tsx
// entities/faq/api/faqApi.ts
import { api, withQuery } from '@/shared/api/client';

import type { FaqListResponse } from '../model/dto';
import type { FaqCategory, FaqItem } from '../model/types';

/** FAQ 목록을 분류별로 읽는다. 순서는 서버가 정한다. */
export async function fetchFaqs(category?: FaqCategory): Promise<FaqItem[]> {
  const response = await api.get<FaqListResponse>(withQuery('/api/v1/admin/faqs', { category }));
  return response.items; // 응답 모양 바꾸기는 여기서만 (R7-5)
}
```

```tsx
// R7-7: 저장과 목록 다시 불러오기를 따로 처리함
const handleSave = async () => {
  setIsSaving(true); // R7-8
  try {
    await save(draft);
  } catch (error) {
    alertApiError(error); // 저장 실패: 입력은 그대로 둠 (R10-4)
    return;
  } finally {
    setIsSaving(false);
  }
  try {
    await reload();
  } catch {
    window.alert('저장했습니다. 목록을 새로 불러오지 못했으니 새로고침해 주세요.');
  }
};
```

- 근거: 데이터를 가져오는 방법이 바뀌어도(임시 API → 실제 서버, 캐시 라이브러리 도입) Hook과 API 함수만 고치고 화면 파일은 그대로 둘 수 있음. `client.ts`가 시간 초과(10초), 오류 응답 읽기, 응답 없는 성공(204)을 한곳에서 처리함 R7-10(2026-11-23, #92): 비밀번호 변경 요청을 camelCase로 보내고 있어 백엔드 ADMIN-06(snake_case)과 맞지 않았음
- R7-11(2026-12-30, #424): 생성한 타입은 실행 중 응답을 검사하지 않으므로 `responseData()`와 필드 확인은 그대로 둠. 지금은 내 계정, 사전 알림, 콘텐츠, 모집 영역을 바꿈. 다시 만드는 방법은 `git -C ../backend fetch origin` 뒤 `JAVA_HOME`을 JDK 21로 두고 `npm run generate:types`. 기준 커밋은 `schema.d.ts` 첫 줄에 남음
- 다시 볼 때: 캐시 라이브러리를 들이면 R7-6을 "캐시 무효화"로 바꿈

## 8. 임시 API와 임시 DB

백엔드가 없는 동안 쓰는 코드임. 백엔드와 같은 경로·같은 응답 모양으로 동작해야 연결할 때 화면 코드를 바꾸지 않음.

임시 API는 MSW(Mock Service Worker)를 거쳐 응답함.

- `client.ts`는 허용된 요청을 `fetch`로 보냄. 개발 모드에서 서버 주소(`VITE_API_BASE_URL`)가 없으면 같은 출처(`/api/v1/...`)로 보내며, 운영 모드에서 주소가 없으면 요청 전에 `NETWORK_ERROR` 오류("서버 주소가 설정되지 않아…")를 반환함
- 개발 모드(`npm run dev`)이고 서버 주소가 없을 때만 `src/app/main.tsx`가 MSW를 켬. MSW 핸들러(`shared/api/mock/browser.ts`)는 `/api/v1/*` 요청을 받아 `mockTransport.ts`의 `mockRequest`로 넘김. 기존 감사 기록 경로를 유지함
- `npm run dev`에서 `DEV_API_PROXY_TARGET`이 있으면 `vite.config.ts`가 `/api`를 그 서버로 프록시하고 서버 주소를 `/`로 덮어 MSW를 끔(`VITE_API_BASE_URL` 값이 있어도 프록시가 우선). 대상은 `dev.bigdataboaz.com`(https)과 로컬 서버만 허용함
- 운영 빌드(`npm run build`)에는 MSW, 임시 API, 임시 DB가 들어가지 않음. 서버 주소 없이 만든 빌드는 데이터를 불러오지 못함
- 도입 목적: 이 저장소의 개발 요청도 `fetch`로 통일하고, 운영 빌드에서 임시 API와 초기 데이터를 제외함. 별도 저장소의 세팅은 이 작업 범위에 포함하지 않음
- 초기 DB 생성 뒤 워커를 시작하고 화면을 그림. 초기화 실패 또는 10초 대기 시간 초과는 콘솔에 남기고, App 대신 "임시 API를 시작하지 못했습니다." 안내 화면(다시 시도 버튼)을 보여 줌(워커 없이 App을 그리면 세션 복원 요청이 개발 서버로 가서 저장한 로그인 정보가 지워짐). 시간 초과가 초기화 작업 자체를 취소하지는 않음
- MSW 핸들러는 `mockRequest` 결과를 추가 포장 없이 JSON으로 반환하며, `undefined`는 204로 반환함. `client.ts`는 실제 서버와 같은 응답 처리 경로를 사용함. 기존 라우트가 반환하는 포장은 각 API 함수에서 처리하며, 실제 API 응답 형식 통일은 PLT-CLIENT 범위임

| 실행 조건 | 요청 처리 |
| --- | --- |
| 개발 모드 + 서버 주소·프록시 대상 없음 | MSW → 기존 임시 API |
| 개발 모드 + 프록시 대상 있음 | 개발 서버가 `/api`를 프록시 대상으로 넘김 |
| 개발 모드 + 프록시 대상 + `DEV_API_MIXED=true` | `shared/api/mixedMode.ts`의 `MOCK_PAGES` 화면의 조회와 `MOCK_WRITE_PATHS` 경로의 쓰기만 MSW → 임시 API, 나머지는 프록시 대상 |
| 서버 주소 있음 | 해당 서버로 요청 |
| 운영 빌드 + 서버 주소 없음 | `NETWORK_ERROR` 오류. 로그인할 수 없음 |

MSW는 `/mockServiceWorker.js`를 개발 서버에서만 제공함. 이전 워커를 해제하려면 개발자 도구 Application → Service Workers에서 해당 출처의 `mockServiceWorker.js`를 Unregister한 뒤 새로고침함. 서버 주소를 지정하거나 같은 포트로 다른 프로젝트를 실행할 때도 적용함.

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R8-1 | **반드시** 임시 API 라우트는 `shared/api/mock/routes/<데이터>Routes.ts`에 `MockRoute` 배열로 두고 `mockRoutes.ts`에 등록함 | 리뷰 |
| R8-2 | **반드시** 라우트마다 `method`, `pattern`, `summary`(무엇을 하는지 한국어 한 줄), `handler`를 적음 | `tsc`·리뷰 |
| R8-3 | **반드시** 요청 값은 `shared/api/mock/validate.ts`의 함수로 검사하고, 잘못된 요청은 `ApiError(상태 코드, 오류 코드, 한국어 문구)`로 거절함 | 리뷰 |
| R8-4 | **반드시** "할 수 없다"는 제약(권한, 탈퇴 불가 조건, 중복, 형식 검사 등)은 임시 API에서 먼저 막음. 화면과 같은 형식 검사를 `inputFormat.ts`로 두고 어기면 400으로 거절함(R10-15·R10-19). 화면에서 버튼을 숨기거나 막는 것은 그다음에 더함(11절) | 리뷰 |
| R8-5 | **반드시** 쓰기 API(POST·PUT·PATCH·DELETE)를 추가하면 그 라우트의 `audit`에 감사 기록(액션·대상)을 적음. 기록하지 않는 쓰기는 `audit: null`로 적음. **금지**: 새 라우트의 감사 규칙을 `shared/api/mock/audit.ts`에 추가하는 것(R3-10) | 테스트 |
| R8-6 | **반드시** 임시 DB 함수는 임시 API에서만 부름. **금지**: 화면·Hook·API 함수가 임시 DB 함수를 부르는 것 | 리뷰 |
| R8-7 | **반드시** 테이블을 바꾸면 그 영역의 `db/<영역>-schema.sql`과 `db/<영역>-seed.sql`(개발용 데이터가 있으면 `db/<영역>-seed-dev.sql`)을 같은 PR에서 고침. SQL 파일을 더하거나 지우면 `src/shared/db/sqlFiles.ts`의 목록도 고침 | 테스트 |
| R8-8 | **반드시** 초기 데이터의 사람 이름·연락처·이메일은 가짜 값을 씀. **금지**: 실제 회원 정보를 넣는 것 | 리뷰 |
| R8-9 | **반드시** 새 라우트에는 `tests/<데이터>Routes.test.ts`에 성공 1건과 거절 1건 이상의 테스트를 추가함 | 리뷰 |
| R8-10 | **금지**: 이 저장소에서 API마다 MSW 핸들러를 따로 만드는 것. 새 API는 R8-1대로 `MockRoute`로 추가함. 다시 볼 때: API 단위 실제 연동을 시작할 때 | 리뷰 |

```tsx
// shared/api/mock/routes/faqRoutes.ts
export const faqRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: '/api/v1/admin/faqs',
    summary: 'FAQ 목록 조회(분류로 거를 수 있음)',
    handler: ({ db, query }) => {
      // 잘못된 분류 값은 validate.ts 함수가 ApiError(400)로 거절함 (R8-3)
      const category = oneOf(query.get('category') || undefined, FAQ_CATEGORIES, 'category');
      return listFaqs(db, category);
    },
  },
];
```

- 근거: R8-5는 `tests/auditLogRoutes.test.ts`의 "모든 쓰기 API는 감사 액션이 정해져 있다" 테스트가 막음. R8-4는 화면에서만 막으면 주소 해시로 다른 화면에 들어가거나 다른 경로로 요청할 때 막히지 않기 때문임
- 다시 볼 때: 백엔드가 연결되면 이 절을 지우고, 백엔드 계약 문서를 가리키는 절로 바꿈

## 9. 타입

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R9-1 | **금지**: `any` | `ESLint` |
| R9-2 | **반드시** 타입을 모르는 외부 값(API 응답, localStorage, `JSON.parse` 결과, `catch`의 오류)은 `unknown`으로 받고, 값을 확인한 뒤 씀 | 리뷰 |
| R9-3 | **금지**: 타입 오류를 없애려고 `as`로 단언하는 것. 외부 값은 확인하는 코드로 좁힘. 허용하는 것: `as const`, `client.ts` 안의 응답 타입 지정, R6-11에 따라 같은 Hook에서 `JSON.stringify`로 만든 키를 되돌리는 `JSON.parse(key) as <타입>`(6-2절 예시) | 리뷰 |
| R9-4 | **반드시** 내보내는 함수는 매개변수와 반환 타입을 적음. 지역 변수는 추론에 맡김 | 리뷰 |
| R9-5 | 객체 모양은 `interface`, 합집합·유틸리티 타입은 `type`으로 적음 | 리뷰 |
| R9-6 | **반드시** 정해진 값만 오는 문자열은 합집합 타입으로 적음(아래 예) | 리뷰 |
| R9-7 | **금지**: `enum`, `namespace`. 지워도 동작이 같은 TypeScript 문법만 허용하는 설정(`erasableSyntaxOnly`) 때문에 쓸 수 없음. 합집합 타입과 `as const` 객체를 씀 | `tsc` |
| R9-8 | **금지**: `@ts-ignore`, `@ts-expect-error` | 리뷰 |

```tsx
// 금지
const parse = (data: any) => data.items;

// 허용
const parse = (data: FaqListResponse) => data.items;

// R9-6
type AttendanceStatus = 'present' | 'late' | 'absent';
```

- 근거: `any`와 `as`는 타입 검사를 끄는 것이라, 실제 서버 응답 모양이 다를 때 화면에서 처음 오류가 남. 기존 `any` 1건은 `eslint-suppressions.json`에 억제되어 있어 CI가 통과하지만, 새 `any`는 ESLint가 막음
- 다시 볼 때: 응답 검증 도구(zod 등)를 들일 때 R9-2에 그 도구 사용을 넣음

## 10. 오류 처리와 로그

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R10-1 | **반드시** API 실패는 `ApiError`(`shared/api/apiError.ts`)로 판단함. 오류인지·특정 상태나 오류 코드인지 판별할 때는 `isApiError(error, { status, code })`(`shared/api/apiError.ts`)로 씀. 예: `isApiError(error, { code: '...' })`. **금지**: `shared/api` 밖에서 `error instanceof ApiError`를 직접 쓰는 것 | 리뷰 |
| R10-2 | **반드시** API 오류를 알림창(아래 표 ①)으로 알릴 때는 `alertApiError`(`shared/lib/alertApiError.ts`)를 씀. 불러오기 실패 안내(②)와 로그인의 `INVALID_CREDENTIALS`와 내 계정 비밀번호 변경의 `INVALID_CURRENT_PASSWORD`·`INVALID_INPUT_VALUE` 창 안 문구(③ 예외)는 알림창이 아니라 화면 안에 표시함. 두 곳의 그 밖의 실패는 알림창으로 알림. 창 안 문구는 `formatApiError`로 만들고(R10-11), 불러오기 실패 안내는 코드·상태만 보임(R10-5). **금지**: 화면마다 API 오류 문구를 따로 쓰는 것. 알림창은 모두 브라우저 기본 창(`window.alert`·`window.confirm`)이며 R12-16과 같은 창임. 둘의 차이는 문구를 만드는 쪽뿐임: API 오류 문구는 `alertApiError`(내부에서 `formatApiError`)가 만들고, API 오류가 아닌 상황 안내(예: 7절 R7-7 예시의 "저장했습니다. 목록을 새로 불러오지 못했으니…")는 화면이 `window.alert`로 직접 씀 | 리뷰 |
| R10-3 | 에러 코드별 한국어 문구는 공통 메시지 표 한 곳에서 관리함(WBS 티켓 PLT-ERRMSG). 프론트는 서버 에러 코드를 새로 만들지 않고 문구만 붙임. 프론트의 전송·응답 코드는 `NETWORK_ERROR`, `HTTP_ERROR`, `TIMEOUT`, `INVALID_RESPONSE`임. `INVALID_RESPONSE`는 읽기·로그인 응답의 계약 불일치로 쓰기 결과 불명과 구분함. `TIMEOUT`은 쓰기 요청이 제한 시간을 넘긴 경우로(상태 0), 서버가 이미 저장했을 수 있어 다시 누르기 전에 저장 여부를 확인하게 함. 쓰기의 해석 불가능한 2xx는 `HTTP_ERROR`로 남겨 재조회함. 임시 API(`shared/api/mock/`)는 서버 역할이라 코드를 직접 만들되, 공통 오류 코드는 백엔드 `ErrorCode`와 같은 이름을 씀(`ACCESS_DENIED`, `TOKEN_NOT_FOUND`, `INVALID_INPUT_VALUE`, `INTERNAL_SERVER_ERROR`). **금지**: `FORBIDDEN`·`UNAUTHORIZED`·`BAD_REQUEST`·`INTERNAL` 같은 따로 만든 이름 | 리뷰 |
| R10-4 | **반드시** 저장에 실패하면 실패를 알리고 사용자가 입력한 내용은 지우지 않음 | 리뷰 |
| R10-5 | **반드시** 데이터를 읽지 못하면 빈 목록처럼 보이게 두지 않고, 읽지 못했다는 안내와 다시 시도할 방법을 보여 줌. 불러오기 실패 안내는 `shared/ui/status/`(#191에서 추가)의 공통 조각을 쓰고(화면에서 새로 만들지 않음. 조각에는 `toLoadFailure(error)`로 만든 요약을 `failure`로 넘김), 본문 영역 가운데에 제목 → 오류 코드·HTTP 상태(`errorCodeLine`, 예: `INTERNAL_SERVER_ERROR (500)`) → 다시 시도 버튼 순서로 보임. 서버 문구와 "오류:" 접두어는 넣지 않음. 권한이 없어서(403) 못 읽은 경우는 다시 시도 버튼 없이 권한 안내와 오류 코드·상태만 보임 | 리뷰 |
| R10-6 | **금지**: 중요한 실패를 빈 `catch`로 숨기는 것. 빈 `catch`에는 실패를 무시해도 되는 이유를 한 줄 주석으로 적음. localStorage 접근 실패는 `shared/lib/storage.ts`(#193에서 추가) 한 곳에서만 무시함(R10-14) | 리뷰 |
| R10-7 | **금지**: `console.log`를 커밋하는 것 | 리뷰 |
| R10-8 | `console.error`는 예상하지 못한 오류를 진단할 때만 씀. 오류 종류와 메시지만 남김 | 리뷰 |
| R10-9 | **금지**: 로그·오류 메시지에 비밀번호, 토큰, 회원 정보, 평가 내용을 넣는 것 | 리뷰 |
| R10-10 | **반드시** 오류는 아래 "오류 표시 다섯 가지"만 씀. 새 표시 방식을 화면에서 만들지 않음 | 리뷰 |
| R10-11 | **반드시** API 오류를 사용자에게 보일 때는 `formatApiError`(`shared/lib/formatApiError.ts`)로 만든 문구를 씀. 형식은 서버 문구 + 빈 줄 + `오류: <오류 코드> (<HTTP 상태>)`. 예외: 불러오기 실패 안내(②)는 코드·상태만 보임(R10-5, `errorCodeLine`) | 리뷰 |
| R10-12 | **금지**: API 실패를 토스트로 알리는 것. 토스트는 금방 사라져 오류 코드·상태를 확인하기 어려움. API 실패를 어디에 보일지는 아래 "오류 표시 다섯 가지"를 따름. 토스트 컴포넌트 자체는 유지함. 성공 안내(저장·복사 등)는 화면이 상태·타이머를 따로 만들지 않고 `useToast`(`shared/ui/useToast.tsx`)로 띄움 | 리뷰 |
| R10-13 | **반드시** 오류 경계는 오류 이름(`TypeError` 등)만 보이고 오류 메시지는 보이지 않음(R10-9: 회원 정보 등이 섞일 수 있음). 처음 알림창과 되풀이 안내 모두 `boundaryAlertText`(`app/errorBoundaryMessage.ts`)로 만듦. 되풀이 오류도 알림창을 띄우며, 닫으면 안내와 새로고침 버튼이 남음(자동 새로고침 없음) | 리뷰 |
| R10-14 | **반드시** `localStorage`는 `shared/lib/storage.ts`(#193에서 추가)를 거쳐서만 읽고 씀. 직접 호출하지 않음. 예외: `src/app/errorReload.ts`는 저장소를 못 쓰면 동작이 바뀌어 실패를 알아야 하므로 직접 씀. | 리뷰 |
| R10-15 | **반드시** 비밀번호·이메일·전화번호·기수의 형식 검사는 `shared/lib/inputFormat.ts`의 함수와 문구를 씀. 함수는 `(값) => 오류 문구 \| null`이고 형식만 봄. 필수 여부(빈 값을 막을지)는 부르는 쪽이 정함. **금지**: 화면·임시 API에서 같은 정규식을 직접 쓰는 것. 날짜는 `shared/lib/date.ts`의 `isValidIsoDate`를 씀 | 리뷰 |
| R10-16 | **반드시** 비밀번호·이메일·전화번호 규칙은 백엔드 정규식과 같게 둠(비밀번호 8자 이상·영문·숫자·`!@#$%^&*` 각 1개 이상, 이메일 255자 이하, 전화번호 `01`로 시작하는 숫자 10~11자리). 새로 정하는 비밀번호는 앞뒤 공백을 지우지 않고 검사·전송함. 로그인·현재 비밀번호 확인도 같은 값을 공백째 비교함(임시 API의 `optionalPassword`·`requiredPassword`). 아이디는 계정 발급(생성)에서만 백엔드 `AdminCreateRequest`와 같은 `^[a-z0-9_]{4,20}$`(영문 소문자·숫자·밑줄 4~20자)로 검사하고, 로그인은 빈 값만 검사함 | 리뷰 |
| R10-17 | **반드시** 입력 칸 오류(③)는 `shared/ui/field/FieldError.tsx`로 틀린 칸 아래에 띄우고, 틀린 칸에 `aria-invalid`와 그 문구를 가리키는 `aria-describedby`를 붙임. 저장을 눌렀을 때도 알림창·토스트·브라우저 기본 말풍선을 쓰지 않음(폼에 `noValidate`). 비밀번호처럼 규칙 안내가 있는 칸은 `FieldError`의 `hint`로 넣어, 오류가 나면 안내 자리에 오류 문구 하나만 보이게 함. 내 계정 비밀번호 변경은 세 칸 묶음 아래에 첫 오류 하나만 보이고, 나머지 오류 칸은 강조와 `aria-invalid`만 둠(#232). 오류는 그 칸을 고칠 때만 지움(포커스만으로 지우지 않음. 화면 낭독기 사용자가 칸에 돌아왔을 때 오류를 들을 수 있어야 함). 저장을 눌러 검사에 실패하면 요청을 보내지 않고 첫 오류 칸으로 포커스를 옮김. 오류 문구는 `<label>` 안에 넣지 않음(입력칸 이름에 문구가 섞여 읽히고 `aria-describedby`로 두 번 읽힘). 예외: 출결 규칙 화면의 "규칙 생성" 기수는 입력칸이 아니라 고른 규칙에서 오는 값이라 칸 아래에 문구를 띄울 곳이 없으므로, 동작 전 조건 안내(①)로 알림창을 씀 | 리뷰 |
| R10-18 | **반드시** 전화번호는 하이픈 없는 숫자만 저장·전송함. 화면에 보일 때만 `formatPhone`으로 하이픈을 넣고, 검색은 `phoneMatches`로 하이픈을 지우고 비교함. 파일(CSV)에서 읽은 값은 `stripHyphens`로 하이픈을 지워서 받음. 행사 명단처럼 열 이름이 자유로운 곳은 `isPhoneLabel`로 정한 전화번호 열에만 이 정규화를 적용함(`normalizeAnswer`. 인라인 수정과 가져오기가 같은 판정을 씀). "연락 방법" 같은 다른 열은 바꾸지 않고 참가자 전화번호로도 옮기지 않음. 동아리원 추가·수정과 행사 참가자 추가 창에 직접 넣은 값도 `stripHyphens`로 하이픈·공백·점을 지운 뒤 `validatePhone`으로 검사하고 숫자만 보냄(#236) | 리뷰 |
| R10-19 | **반드시** 임시 API가 형식 검사로 거절할 때는 백엔드 `ErrorCode`와 같은 이름을 씀: 일반 입력 `INVALID_INPUT_VALUE`(비밀번호 규칙 포함), 이메일 `INVALID_EMAIL_FORMAT`, 전화번호 `INVALID_PHONE_FORMAT` | 테스트 |

### 오류 표시 다섯 가지

| # | 종류 | 언제 | 어떻게 |
| --- | --- | --- | --- |
| ① | 알림창 | 누른 동작(저장·삭제·제출)이 실패하거나 진행할 수 없음. API 실패, 동작 전 조건 안내, 고른 파일이 조건에 안 맞음 | `window.alert`. API 오류는 `alertApiError` |
| ② | 불러오기 실패 안내 | 화면·구역 데이터를 못 읽음 | 본문 영역 가운데에 제목 + 오류 코드·상태 + 다시 시도 버튼. 403은 권한 안내 + 오류 코드·상태, 다시 시도 버튼 없음 |
| ③ | 입력 칸 오류 문구 | 칸에 넣은 값의 필수·형식·범위 검사 실패 | 틀린 칸 아래 빨간 문구(`FieldError`) + `aria-invalid`·`aria-describedby`(R10-17). 예외: 로그인의 `INVALID_CREDENTIALS`, 내 계정 비밀번호 변경의 `INVALID_CURRENT_PASSWORD`·`INVALID_INPUT_VALUE`는 창 안 문구로 띄우고 `formatApiError` 결과를 줄바꿈이 보이게 표시(그 밖의 API 오류는 ①) |
| ④ | 오류 경계 | 예상하지 못한 화면 오류 | 알림창에 공통 안내 + 오류 이름만(R10-13). 되풀이 오류는 알림창을 닫으면 안내와 새로고침 버튼이 남음 |
| ⑤ | 무시 | 실패해도 화면을 쓸 수 있음(localStorage 기억 실패 등) | 표시하지 않음. 이유를 한 줄 주석으로 적은 빈 오류 처리만 허용(R10-6) |

- 판단 기준: 사용자가 누른 동작의 실패면 ①, 화면에 보여 줄 데이터를 못 읽었으면 ②, 입력한 값이 틀렸으면 ③, 렌더링 중 예상 못 한 오류면 ④, 실패해도 사용자가 할 일이 없으면 ⑤
- 형식 검사는 화면이 먼저 ③으로 막고, 서버의 400(`INVALID_INPUT_VALUE` 등)은 화면이 놓친 경우의 안전장치로 보고 ①로 띄움(내 계정 비밀번호 변경만 ③의 예외대로 창 안 문구)

### 오류 문구 형식 (`formatApiError`)

| 받은 오류 | 보여 줄 문구 |
| --- | --- |
| `ApiError` (`HTTP_ERROR` 포함) | 서버 문구 + 빈 줄 + `오류: <오류 코드> (<HTTP 상태>)`. 예: `오류: SEMESTER_LOCKED (409)`, `오류: HTTP_ERROR (500)` |
| `NETWORK_ERROR`, `TIMEOUT` (상태 0) | 서버 문구 + 빈 줄 + `오류: NETWORK_ERROR` 또는 `오류: TIMEOUT`. 상태 0은 실제 HTTP 상태가 아니므로 적지 않음. `TIMEOUT`의 문구는 저장 여부를 확인하라는 안내를 유지함(R10-3) |
| `ApiError`가 아닌 `Error` | 공통 문구 "요청을 처리하지 못했습니다." + 빈 줄 + `오류: <오류 이름>` |
| 그 밖의 값 | 공통 문구만 |

```tsx
try {
  await saveFaq(item);
} catch (error) {
  alertApiError(error);
}

function readDraft(): ScoreRuleDraft | null {
  const raw = readStorage(SCORE_RULES_KEY); // storage.ts(#193에서 추가)
  try {
    return parseDraft(JSON.parse(raw ?? 'null'));
  } catch {
    // 저장값이 깨졌으면 초안 없이 시작해도 됨
    return null;
  }
}
```

- 근거: 브라우저 콘솔은 배포된 사이트에서도 누구나 볼 수 있음. `console.log`로 찍은 회원 명단 같은 응답 데이터가 그대로 노출됨
- 다시 볼 때: ESLint의 `console` 사용 금지 규칙(`no-console`)을 켜면 R10-7 검사를 `ESLint`로 바꿈. 빈 `catch`를 막도록 ESLint의 빈 `catch` 허용 설정(`allowEmptyCatch: true`, 2026-10-31 기준 켜져 있음)을 바꾸면 R10-6도 같음. 배포 뒤 오류 수집 서비스(Sentry 등)를 들이면 R10-8을 고침 R10-15~R10-19(#94): 백엔드가 비밀번호·이메일·전화번호 규칙을 바꾸면(`AdminCreateRequest`·`AdminPasswordResetRequest`·`RecruitmentService`) `inputFormat.ts`와 그 시험을 먼저 맞춤. 두 비밀번호 요청의 오류 문구 표현이 달라 화면·임시 API는 변경 요청(ADMIN-06) 문구 하나를 씀.

## 11. 권한, 보안, 개인정보

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R11-1 | **반드시** 권한 확인은 서버(백엔드 연결 전에는 임시 API)가 최종 판단함. 화면에서 메뉴·버튼을 숨기는 것은 사용자 편의임. **금지**: 화면 숨김만으로 권한을 막았다고 보는 것 | 리뷰 |
| R11-2 | **반드시** 권한이 없어 막을 때는 버튼을 숨기기보다 비활성화하고 이유를 보여 줌. 단, 존재 자체를 알면 안 되는 메뉴는 숨김 | 리뷰 |
| R11-3 | **금지**: 비밀값(API 키, 토큰, 비밀번호)을 코드에 넣는 것. `VITE_`로 시작하는 환경 변수는 배포 결과물에 그대로 들어가 누구나 볼 수 있음 | 리뷰 |
| R11-4 | **금지**: `.env*` 파일을 커밋하는 것 | 리뷰 |
| R11-5 | **반드시** 사용자 입력이 들어가는 링크(`href`, `src`)는 `http`·`https`로 시작하는지 확인함 | 리뷰 |
| R11-6 | **반드시** 화면에 비밀번호를 보여 줘야 하는 곳(초기 비밀번호 전달 등)은 그 창 안에서만 보여 주고, 목록·로그·감사 기록에는 남기지 않음 | 리뷰 |
| R11-7 | **금지**: 코드·테스트·초기 데이터·커밋·PR에 실제 사람 이름, 이메일, 전화번호를 넣는 것. `홍길동`, `name@example.com`, `010-0000-0000` 같은 가짜 값을 씀 | 리뷰 |
| R11-8 | **반드시** 본인 비밀번호는 화면 위 프로필의 내 계정 창에서만 바꿈. 다른 계정의 비밀번호 재설정은 그 계정을 다루는 탭(운영진: 권한 관리, HOST: 그룹 계정 관리)에서 권한(`ADMIN_ACCOUNT_WRITE`, `HOST_ACCOUNT_WRITE`)으로 판단함. 등급(MASTER 등)으로 판단하지 않음. 예외: 서비스운영팀장(MASTER) 계정은 본인만 바꿈. 표는 `docs/spec/06-system.md` 3.5절(계정 권한: 화면·API·백엔드 대조) | 리뷰 |
| R11-9 | **반드시** 개발용 계정 값(개발 모드 기본 계정 id, 개발용 기능 켜기 여부)은 `src/shared/config/devAccounts.ts`에만 둠. **금지**: 다른 파일에서 `import.meta.env.DEV`로 개발용 계정 동작을 따로 켜는 것 | 리뷰 |
- 근거: 2026-10-31 기준 역할별 메뉴 제한은 사이드바에만 걸려 있어 주소 해시로 다른 화면에 들어가는 것을 막지 않음(프로젝트 `AGENTS.md`). 관리자 콘솔은 회원 개인정보와 평가 내용을 다룸 R11-8·R11-9(2026-11-23, #92): 본인 비밀번호를 바꾸는 곳이 내 계정 창과 권한 관리 화면 두 곳이었고, HOST 계정 재설정 버튼은 권한을 보지 않았음. 개발용 계정 값은 로그인 창·인증 API·App·임시 DB 네 곳에 흩어져 있었음
- 다시 볼 때: permission 기반 화면 게이팅(SYS-GATE)을 구현할 때 R11-1·R11-2를 그 방식으로 구체화함 R11-9: 실제 로그인 연동(PLT-SESSION) 뒤 `devAccounts.ts`와 개발용 시드(`db/*-seed-dev.sql`)를 지우고 R11-9도 지움. R11-8: 백엔드 ADMIN-06이 `HOST_ACCOUNT_WRITE`를 받게 되면 표를 그 기준으로 다시 확인함

## 12. 화면 스타일과 팝업

- 적용 범위: 12절 규칙은 새로 만든 파일과 이번 작업으로 고친 줄에 적용함(R0-1). 이미 있는 위반(`.css` 파일의 모서리 값, `text-[Npx]`, 반 단위 간격, `rounded-xl` 이상 등)은 부록 A 목록대로 #114·#115·#116에서 정리하고, 이 규칙을 지키려고 관계없는 줄을 고치지 않음(R0-2).

### 12-1. 모서리

| 대상 | 클래스 | 실제 크기 |
| --- | --- | --- |
| 입력칸, 버튼, 드롭다운 | `rounded-sm` | 6.5px |
| 표, 카드, 목록 상자, 알림 | `rounded-md` | 8.5px |
| 팝업 창, 사이드바 메뉴 항목, 떠 있는 사이드바 | `rounded-lg` | 10.5px |
| 배지, 프로필 사진 | `rounded-full` | 둥근 끝 |
| 서류 평가 탭 전용 조각(`review-design.css`) | 서류 평가 앱 `review-design.css`와 같은 px 값 | 4·6·8·10·12·16px(`docs/05-design-system.md` 6-4절) |

- 실제 크기는 `theme.css`의 `--radius`(0.75rem, 기본 글자 14px에서 10.5px)에서 계산된 값임. 서류 평가 앱도 같은 `--radius`라 같은 클래스는 같은 크기로 그려짐.
- 서류 평가 앱 2026-12-06 배포본과 똑같이 맞춤(2026-12-07 확정). 서류 평가 탭 전용 조각만 서류 평가 앱처럼 `.css`에 px 값을 적고, 그 밖은 위 클래스를 씀.
- 관리자 콘솔 `src/app/styles/review-design.css`의 모서리 값은 #115에서 서류 평가 앱 `review-design.css`의 같은 규칙 값으로 맞춤(부록 A의 R12-1 줄).

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R12-1 | **반드시** 모서리는 12-1절 표의 클래스로 씀. 예외: 서류 평가 탭 전용 조각(`review-design.css`)은 서류 평가 앱과 같은 px 값을 씀. **금지**: `rounded-xl` 이상과 그 밖의 모서리 임의 값 | 리뷰 |
| R12-2 | **금지**: 배지 원형 표시·프로필 사진이 아닌 곳에 `rounded-full`. 예외: 사이드바 현재 메뉴 표시선, 밑줄 탭의 선택 막대, 새 항목 생성 버튼(`shared/ui/CreateButton.tsx`, 2026-12-11 채택) | 리뷰 |

### 12-2. 간격

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R12-3 | **반드시** padding·margin·gap은 Tailwind 간격 숫자가 정수인 클래스만 씀. 기본 글자가 14px라 간격 숫자 1은 3.5px(0.25rem)임. 예: `p-1`(3.5px), `p-2`(7px), `gap-4`(14px) | 리뷰 |
| R12-4 | **금지**: 임의 값(`p-[13px]`, `mt-[7px]`) | 리뷰 |
| R12-5 | **금지**: 간격 숫자가 정수가 아닌 기본 클래스(`p-0.5`, `gap-1.5`, `py-2.5`) | 리뷰 |

### 12-3. 색, 글자, 꾸밈

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R12-6 | **반드시** 색은 `docs/05-design-system.md` 6-3절의 클래스·값을 씀(관리자 색의 정본, 결정 0017). 서류 평가 앱과 같게 Tailwind 클래스(`slate-*`, `red-600` 등)를 직접 쓰고, 6-3절에 없는 색(`sky-*`, `blue-*`, `rose-*`, 직접 적은 hex 등)은 새로 쓰지 않음. `theme.css`의 역할 변수(`--primary` 등)는 서류 평가 앱과 같은 값으로 두므로, 역할 클래스(`bg-primary`, `text-destructive` 등)는 새로 쓰지 않음(두 앱 모두 `--primary`가 `--destructive`와 같은 빨강). 상태는 의미 색(판정·위험)으로 나타내되 색만으로 구분하지 않고, 배지·알림에 아이콘이나 문구를 함께 둠(ADOPT-05-04). 빨강·초록은 오류·정상, 추가·제외처럼 뜻이 있을 때만 씀. 예외: 출결·시스템 및 계정 화면 표(R12-19)의 표 클래스 색과 열 머리 색은 2026-12-01 기준 구현을 유지하고, 출결 화면 표 안의 상태·점수 글자 색은 R12-23의 공용 정의를 씀. 출결 화면의 삭제 메뉴 항목(팀 삭제, 행사 삭제)은 `shared/ui/systemStyles.ts`의 `MENU_DANGER`(`rose-600`)를 씀 | 리뷰 |
| R12-7 | **반드시** 본문 글자는 12px(`text-xs`) 이상. 글자 크기는 `theme.css`의 글자 단계(`text-xs` 12px, `text-sm` 14px, `text-base` 16px, `text-lg` 18px, `text-xl` 20px, `text-2xl` 24px)로 씀. 이 단계는 서류 평가 앱과 같은 배율로, 기본 글자(14px)와 글자 클래스가 없는 기본 요소(제목, `label`, `button`, `input`)의 크기는 그대로 두고 글자 단계만 16px 기준으로 둠(#111). 이 글자 단계는 2026-12-06 ADOPT-06-07로 확정됨. `text-3xl` 이상은 서류 평가 앱처럼 14px 기준 그대로 둠(예: `ApplicantsOverview.tsx`의 지원자 수, 26.25px). 읽어야 하는 글자의 색은 본문 `slate-900`, 보조 `slate-500`, 메뉴 글자·글자 버튼 `slate-600`, 서류 평가 탭 본문·보조 글자, 판정·위험 글자색, 어두운 바탕 위의 흰 글자 중에서 쓰고, 값과 대비 조건은 `docs/05-design-system.md` 6-3절을 따름. `slate-500`보다 밝은 회색(`slate-400` 등, 경계 값은 6-3절)은 읽는 글자에 쓰지 않음 | 리뷰 |
| R12-8 | **반드시** 서체는 Pretendard 하나이고, 아이디·코드만 고정폭 서체를 씀. **금지**: 새 서체를 들이는 것 | 리뷰 |
| R12-9 | **반드시** 표·목록·폼은 왼쪽 정렬, 숫자는 오른쪽 정렬 | 리뷰 |
| R12-10 | **금지**: 그라데이션, 반투명 흐림 효과(`backdrop-blur`), 이모지 장식, 뜻 없는 장식 아이콘. 그림자는 팝업·드롭다운처럼 떠 있는 것에만 씀. 예외: 사이드바의 옅은 그림자(`docs/05-design-system.md` 6-1절, 서류 평가 앱과 같음), 출결 관리형 표 상자의 `shadow-2xs`(R12-19, 6-6절), 넘친 글자 끝 흐림(`FadeOverflowText`, R12-19), 가로로 넘기는 줄의 가려진 끝 흐림(`useScrollFade`를 쓰는 `FadeScrollRow`·`ArrowScrollRow`·`UnderlineTabs`, `docs/05-design-system.md` 6-5절), 표에 고정한(`sticky`) 칸의 왼쪽 줄을 그리는 안쪽 그림자(`shadow-[inset_1px_0_0_…]`, 고정한 칸이 표의 칸 사이 선을 덮어 테두리 대신 씀) | 리뷰 |
| R12-18 | **반드시** 키보드 포커스는 서류 평가 앱 방식으로 보임(`docs/05-design-system.md` 6-5절 키보드 포커스 표): (1) 입력칸이 아닌 요소는 브라우저 윤곽선을 끔. (2) 글자 입력칸·`select`·`textarea`와 드롭다운 버튼(`role="combobox"`)은 1px 테두리 색만 `slate-400`으로 진해짐. (3) 그 밖의 버튼과 포커스를 받는 영역은 Tab으로 왔을 때만 안쪽 1px `slate-400` 선(`box-shadow: inset`)과 `slate-100` 70% 바탕으로 보이고, 원래 바탕이 있는 선택된 버튼은 선만 더함. 주 버튼은 바깥 2px(`ring-2`), 사이드바 메뉴·상단바 로그아웃은 바깥 1px(`ring-1`) 선을 씀. (4) Windows 고대비 모드(`forced-colors: active`)에서는 입력칸을 포함한 모든 요소에 1px `CanvasText` 윤곽선을 되살림. 예외: 밑줄 탭(`src/shared/ui/tabs/UnderlineTabs.tsx`)은 글자 둘레 여백 상자의 테두리가 이 모드에서도 남으므로 윤곽선을 겹쳐 그리지 않음. 목록을 `document.body`에 그리는 컴포넌트(Radix Popover 등)는 페이지 CSS가 닿지 않으므로 이 표시를 컴포넌트 클래스에 둠. 오류가 난 입력칸은 평소 테두리를 `red-600`로 두고, 입력칸 아래 문구와 `aria-invalid`로 알림. 포커스 중에는 테두리가 `slate-400`으로 바뀌고 오류 문구는 그대로 남아, 포커스 표시와 오류 표시가 다른 요소로 구분됨. **금지**: (4) 없이 `box-shadow`로만 포커스를 그리는 것(고대비 모드에서 사라짐). 지금 어기는 곳과 맡을 이슈는 부록 | 리뷰 |
| R12-19 | **반드시** 서류 평가 탭 밖 표의 머리글·본문 글자(크기·굵기·색), 행 높이, 칸 사이 선은 서류 평가 표와 같은 값을 씀(`docs/05-design-system.md` 6-6절, #138). 새 표는 표 컴포넌트(`shared/ui/table/`)나 표 클래스(`shared/ui/table/tableStyles.ts`의 `TH_CLASS`·`TD_CLASS`·`ROW_CLASS`, 출결·점수 표는 R12-22)를 씀. 화면마다 그대로 두는 것: 표 상자 모양(`TABLE_BOX` 등), 칸 좌우 여백·열 너비, 칸 안 버튼·입력칸 크기. 출결 상태 글자 색은 화면마다 두지 않음(R12-23). 이름 칸은 semibold `text-slate-900`을 씀. 머리글 바탕은 `bg-slate-100` 하나만 씀(예외: 동아리원 명단 표의 오른쪽에 고정한 상세 열은 다른 열과 구분하려고 머리 `bg-slate-200`, 본문 `bg-slate-50`을 씀). 열 너비를 고정한 표(`table-fixed`)의 글자 칸은 옆 칸으로 넘치지 않게 함. 머리글 칸(`TH_CLASS`, `Th`)은 `truncate`, 본문 칸(`Td`, `TD_CLASS`와 `FadeTd`)은 말줄임표 대신 끝을 흐리고(`FadeOverflowText`, 흐림 너비 `min(2.5rem, 40%)`) 마우스를 올리면 전체 글자를 보임. `TD_CLASS`의 가운데 정렬은 R12-9(왼쪽 정렬, 숫자는 오른쪽)의 예외임. 예외: 대비 기준(R12-7)에 못 미치는 상태 글자·열 머리 색은 기준에 맞게 올림(예: '미정' `slate-400` → `slate-500`). 표 상자의 `shadow-2xs`도 유지함(R12-10 예외). 사이드바를 접으면 표가 바로 전체 폭으로 넓어지는 동작(모션 없음), 분할 화면(`SplitView.tsx`)의 패널을 닫으면 목록이 즉시 전체 폭으로 넓어지는 동작도 유지함. 서류 평가 탭의 표는 서류 평가 앱 표와 같게 맞춤(#115). 표 값은 `docs/05-design-system.md` 6-6절. **금지**: 표 칸 글자에 12px(`text-xs`)·`slate-*` 글자색·`font-bold`를 새로 쓰는 것(상태 글자 색, 이름 칸 `slate-900`, 머리 칸 보조 줄 12px `#73757b` 제외) | 리뷰 |
| R12-20 | **반드시** 넘치는 표는 `shared/ui/table/ScrollTableBox.tsx`로 넘김(`Table`·`DataTable`은 `scroll` 옵션). 직접 만든 `<table>`은 `TABLE_BOX`(`shared/ui/table/tableStyles.ts`) 상자 안에서 이 상자로 감쌈. 화면 높이에 맞출 때는 `reservedPx`(1440×900에서 잰 표 위·아래 영역 px)를 줌. 스크롤 막대는 앱 전체의 `shared/ui/scrollbar/FloatingScrollbars.tsx`가 내용 위에 겹쳐 그리고, 색·두께·사라지는 시간은 `shared/ui/scrollbar/scrollbarStyles.ts`에서만 정함(2026-12-13 채택). **금지**: 표 바로 바깥 상자에 `overflow-auto`·`overflow-x-auto`를 직접 쓰는 것, 화면 코드에서 `scrollbar-width`·`scrollbar-gutter`·`::-webkit-scrollbar`로 막대를 꾸미거나 자리를 잡는 것(브라우저 막대는 `app/styles/tailwind.css` 한 곳에서 모두 숨김). 예외: 서류 평가 탭 표(`review-design.css`의 `.review-table-scroll`)는 서류 평가 앱 조각을 그대로 둠 근거: 브라우저 막대가 11px 자리를 차지해 표·패널 오른쪽과 아래에 빈 줄이 생겼음 | `tests/scrollbarGuard.test.ts` |
| R12-21 | **반드시** 칸 아래 오류 문구는 `FieldError`의 모양(`mt-1 text-xs text-red-600`, 오류가 없어도 한 줄 높이를 잡아 아래 칸이 밀리지 않게 함)을 씀. 입력 조각(`ComboInput`·`DateTextInput`·`DatePickerField`·`SelectDropdown`)은 `id`와 오류 문구 id를 받아 실제 입력 요소(버튼)에 `aria-invalid`·`aria-describedby`를 붙임. 화면에서 오류 문구 클래스를 따로 만들지 않음. 예외: `FormField`는 칸이 많은 창(지원서 문항)이 화면보다 길어지지 않게 오류가 있을 때만 `FieldError`를 그림(#182) | 리뷰 |

### 12-4. 팝업

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R12-11 | **반드시** 팝업은 `shared/lib/useDialogKeyboard.ts`를 써서 Escape로 닫히고, Tab 이동이 팝업 안에서만 돌고, 닫으면 팝업을 연 요소로 포커스가 돌아가게 함 | 리뷰 |
| R12-12 | **반드시** 팝업 창에는 `role="dialog"`, `aria-modal="true"`, 제목을 가리키는 `aria-labelledby`를 붙임 | 리뷰 |
| R12-13 | **반드시** 팝업이 겹치면 맨 위 팝업만 키보드에 반응함 | 리뷰 |
| R12-14 | **반드시** 저장하지 않은 입력이 있는 팝업을 닫을 때는 확인을 받음. 저장하지 않은 수정이 있는 화면은 `shared/lib/leaveGuard.ts`의 `registerLeaveGuard`로 확인 함수를 등록해, 다른 메뉴로 옮기기 전에 묻게 함 | 리뷰 |
| R12-15 | **반드시** "할까요?"를 묻는 확인 창은 브라우저 기본 창 `window.confirm`을 씀. 제목과 설명은 줄바꿈(`\n`)으로 나눠 한 문자열에 넣음. **금지**: 제목·설명·확인·취소 버튼만 있는 확인 창을 컴포넌트로 만드는 것 | 리뷰 |
| R12-16 | **반드시** 알리기만 하는 안내 창은 `window.alert`을 씀. API 오류는 R10-2대로 `alertApiError`를 씀 | 리뷰 |
| R12-17 | **반드시** 창 안에서 고르거나 입력해야 하는 팝업만 컴포넌트로 만들고, 그 틀은 `shared/ui/dialog/Dialog.tsx`를 씀. `Dialog`가 R12-11~R12-13(키보드, `role="dialog"`·`aria-labelledby`, 겹친 팝업)을 맡음. 사진 크게 보기처럼 `Dialog`의 카드 모양을 쓸 수 없는 창은 `shared/ui/dialog/DialogOverlay.tsx`를 바탕으로 씀(키보드 동작은 `Dialog`와 같고, 열 때 포커스는 늘 창 자체에 둠. 보이는 제목이 없는 창은 `aria-labelledby` 대신 `label`로 이름을 붙임). **금지**: 화면에서 `fixed inset-0` 바탕과 카드를 새로 만드는 것 | 리뷰 |
- 근거: 같은 종류의 요소가 화면마다 같은 모양이어야 함
- 근거(R12-18): 서류 평가 앱 2026-12-06 배포본(BOAZ-website/frontend_recruiting_admin#39·#49·#61)과 같게 맞춤(2026-12-07). `slate-400`은 흰 바탕 2.56:1, 두께 1px로 engineering-playbook `products/admin.md` "접근성 최소 기준"(3:1·2px 이상)과 다르며, 그 기준의 "예외는 저장소 명세"에 따라 `docs/05-design-system.md` 6-7절에 예외로 적음. engineering-playbook 결정 0020(#179)으로 정함. `box-shadow`와 바탕색은 Windows 고대비 모드에서 지워지므로 그 모드에서만 윤곽선을 되살림
- 근거(R12-15~R12-17): 확인·안내 창이 어떤 화면은 기본 창, 어떤 화면은 직접 만든 창이면 같은 종류의 물음이 다르게 보여 쓰는 사람이 헷갈림. 2026-11-13 기준 `window.confirm` 38곳·`window.alert` 20곳으로 이미 대부분이 기본 창임(프론트엔드 담당 결정, 2026-11-13). 화면 조각 정리 계획은 [`05-design-system.md`](05-design-system.md)
- 다시 볼 때: Tailwind 테마에 간격·색·모서리 토큰을 따로 정의할 때. 입력하는 팝업용 공통 `Modal`이 생기면 R12-11~R12-13을 "`Modal`을 씀"으로 줄임. 기본 창으로 표현할 수 없는 확인(대상 이름을 직접 입력해야 실행 등)이 필요해지면 R12-15를 다시 봄

### 12-5. 출결·점수 표

대상: BASE·ADV·스터디 출결 관리, 출결 점수 집계, 행사 출결·점수 집계, 출결 입력의 표. 값은 `docs/05-design-system.md` 6-6절.

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R12-22 | **반드시** 표의 줄·칸 클래스와 글자 회색은 `shared/ui/table/tableStyles.ts`의 상수(`HEAD_ROW`, `HEAD_CELL`, `BODY_CELL`, `NUMBER_CELL`, `TEXT_BODY`, `TEXT_MUTED` 등)를, 공통 열의 기본 너비는 `columnWidths.ts`·`nameColumn.ts`의 상수를 씀. 한 사람이 두 줄인 표(멘멘·친바, 본래 부문·병행 부문)의 줄은 `pairRowClass(줄 번호, 줄 수)`를 써서 어느 줄에 마우스를 올려도 두 줄이 함께 칠해지게 하고, 합친 칸에 흰 바탕을 따로 주지 않음(열 바탕 `TOTAL_BG`는 예외). **금지**: 같은 값을 화면에 클래스 문자열이나 숫자로 다시 적는 것 | 리뷰 |
| R12-23 | **반드시** 출결 상태 글자·버튼 색과 점수·횟수 글자, 주차·안내 머리글은 `entities/attendance/ui/`의 정의(`ATTEND_STATUS_TEXT`, `ATTEND_STATUS_STYLES`, `ScoreValue`, `CountValue`, `WeekHeading`, `NoteHeading`)를 씀. 점수 문자열은 `entities/attendance/model/scoreText.ts`의 `scoreText`로 만듦. **금지**: 화면에 상태별 색 표나 점수 부호 처리를 따로 두는 것 | 리뷰 |
| R12-24 | **반드시** 표의 열은 `model/`의 열 목록 하나에 적고 머리글·너비·본문 순서·CSV 열이 그 목록에서 나오게 함. **금지**: `model/`에 Tailwind 클래스를 두는 것. 열 모양은 `ui/`에 둠(예: `attendance-scores/ui/scoreColumnClass.ts`) | 리뷰 |
| R12-25 | **반드시** 표의 행·열 순서는 서버가 준 순서를 따름. **금지**: 화면에서 다시 정렬하는 것 | 리뷰 |
| R12-26 | **반드시** 같은 뜻의 머리글 안내 문구는 상수 하나를 정해 여러 표가 함께 씀(예: `studyScoreTable.ts`의 `STUDY_TEAM_SCORE_NOTE`) | 리뷰 |

- 근거: 같은 표 모양·색·열이 화면마다 따로 정의돼 있어 화면끼리 값이 달라졌음(2026-12-30 공용 정의로 모음)

## 13. 화면 문구

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R13-1 | **반드시** 문구는 무엇을 하는지만 짧게 씀. **금지**: "스마트한", "한눈에", "손쉽게" 같은 꾸밈말 | 리뷰 |
| R13-2 | **반드시** 버튼 문구는 누르면 일어나는 동작을 나타내는 말로 끝냄("확인", "목록" 같은 이름이 아님). 예: "저장", "계정 발급", "탈퇴 처리" | 리뷰 |
| R13-3 | **반드시** 지우거나 다른 데이터에 영향을 주는 동작(삭제, 탈퇴 처리, 비밀번호 재설정)은 확인 창을 띄우고, 무엇이 바뀌고 무엇이 남는지 적음. 예: "홍길동님을 정말 탈퇴 처리할까요? 활동 상태만 탈퇴로 바뀌고, 출결 기록과 팀 소속은 그대로 남습니다." | 리뷰 |
| R13-4 | **반드시** 동작을 막을 때는 이유와 먼저 해야 할 일을 함께 알림. 예: "현재 반기 A팀의 팀장입니다. 출결 화면에서 팀장을 먼저 바꿔 주세요." | 리뷰 |
| R13-5 | **반드시** 같은 대상은 화면마다 같은 이름으로 부름. 메뉴·화면 이름은 `shared/config/pageLabels.ts`의 `PAGE_LABELS`를 따름 | 리뷰 |
| R13-6 | **반드시** 날짜는 `shared/lib/date.ts`의 함수로 만듦. **금지**: 화면마다 날짜 형식을 직접 만드는 것 | 리뷰 |
| R13-7 | **금지**: 실제처럼 보이게 꾸민 가짜 통계 숫자, 장식용 요약 카드 | 리뷰 |
- 근거: 관리자 콘솔 사용자는 운영진이며, 막힌 이유를 모르면 같은 문의가 반복됨. R13-3·R13-4 예시는 회원 관리 화면(`MemberManagementPage`)과 `entities/club-member/model/withdrawBlock.ts`의 실제 문구임
- 다시 볼 때: 문구 표준표(용어집)를 만들 때

## 14. 주석

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R14-1 | **반드시** 내보내는 함수·Hook·타입에는 한국어 `/** */` 주석 한두 줄로 무엇을 하는지, 코드만 보고 알 수 없는 조건을 적음 | 리뷰 |
| R14-2 | **반드시** 코드 안 주석은 "왜"만 적음. 코드가 보여 주는 "무엇"은 적지 않음 | 리뷰 |
| R14-3 | **금지**: 주석으로 막아 둔 옛 코드를 남기는 것. 기록은 Git이 함 | 리뷰 |
| R14-4 | 한계를 알고도 임시로 택한 구현은 주석에 `shortcut: <한계>, <고칠 조건>` 형식으로 적음. 예: `shortcut: 페이지 나누기 없이 전체를 읽음, 회원이 1,000명을 넘으면 서버 페이지 나누기로 바꿈` | 리뷰 |
| R14-5 | **금지**: 주석에 실명, 개인 GitHub 계정명, 비밀값을 적는 것 | 리뷰 |

```tsx
/** 수행자 필터 선택지를 읽는다. 못 읽으면 error를 채우고 actors는 빈 배열로 둔다(R10-5). */
export function useAuditActors(): AuditActorsState { ... }

// 임시 API는 세션이 없으면 요청자가 없다. 시험은 1번 계정으로 로그인한 채 시작한다.
call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
```

- 근거: 2026-10-31 기준 `client.ts`, `apiError.ts`, Hook 파일이 이 방식으로 씀
- 다시 볼 때: 없음

## 15. 테스트

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R15-1 | **반드시** 테스트는 `tests/<대상>.test.ts`에 두고, `node:test`와 `node:assert/strict`로 씀 | 리뷰 |
| R15-2 | **반드시** `model/`의 계산 함수, 임시 API 라우트, 임시 DB 함수를 바꾸면 테스트를 함께 추가·수정함 | 리뷰 |
| R15-3 | **반드시** 테스트할 수 있는 코드(`model/`의 함수, 임시 API 라우트, 임시 DB 함수)의 버그를 고칠 때는 버그를 재현하는 테스트를 먼저 쓰고, 실패하는 것을 확인한 뒤 고침 | 리뷰 |
| R15-4 | **반드시** 테스트 이름은 확인하는 동작을 한국어 문장으로 씀. 예: `'모든 쓰기 API는 감사 액션이 정해져 있다'` | 리뷰 |
| R15-5 | **반드시** 테스트는 준비 → 실행 → 확인 순서로 쓰고, 테스트끼리 상태를 나누지 않음. 임시 DB는 테스트마다 새로 만듦 | 리뷰 |
| R15-6 | **반드시** PR 전에 로컬에서 `npm test`를 실행하고 결과를 PR 본문에 적음. CI의 `test.yml`은 같은 테스트를 커버리지 측정과 함께 실행함(`npm run test:coverage`) | 리뷰 |
| R15-7 | 테스트가 실패하면 테스트가 틀린 경우가 아닌 한 구현을 고침. 원래 실패하던 테스트와 새로 깨진 테스트를 구분해 보고함 | 리뷰 |
- 근거: 2026-10-31 기준 테스트 34개가 이 방식으로 씀. 화면 테스트 도구는 없으므로, 로직을 `model/`로 빼야 테스트할 수 있음(3-2절)
- 다시 볼 때: CI에 테스트 단계를 넣으면 R15-6을 지우고 검사를 `테스트`로 바꿈. 화면 테스트 도구를 들이면 화면 테스트 규칙을 추가함

## 16. 화면 추가

이 저장소는 라우터를 쓰지 않고, `App.tsx`의 `activePage` 상태 하나로 화면을 바꿈.

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R16-1 | **반드시** 화면을 추가하면 네 곳을 같은 PR에서 고침: `shared/config/activePage.ts`의 `ActivePage`, `shared/config/pageLabels.ts`의 `PAGE_LABELS`, `widgets/sidebar/ui/Sidebar.tsx`의 `SIDEBAR_NAV`, `app/App.tsx`의 조건 렌더링 | `tsc`(`PAGE_LABELS` 누락만)·리뷰 |
| R16-2 | **반드시** 화면 ID는 메뉴 접두사 규칙을 따름: `att-`, `content-`, `recruiting`, `evaluation`, `system`. 상단 경로 표시와 사이드바 선택 판정이 이 접두사를 씀. 화면 ID 접두사(`att-`)와 화면 폴더 이름(`attendance-events`)은 다르며, 폴더 이름은 4절을 따름 | 리뷰 |
| R16-3 | **반드시** `SIDEBAR_NAV`의 `permission`에는 `docs/spec/06-system.md`의 권한 이름을 적음 | 리뷰 |
| R16-4 | **반드시** 메뉴 구조를 바꾸기 전에 `docs/ia/01-ia-strategy.md`를 읽음. 메뉴 구조 변경은 18절에 따라 묻고 진행함 | 리뷰 |
| R16-5 | **반드시** 화면을 추가·삭제하면 `docs/screens/06-screen-inventory.md`를 같은 PR에서 고침 | 리뷰 |
- 근거: 네 곳 중 하나라도 빠지면 화면이 사이드바에 안 보이거나, 눌러도 아무것도 그려지지 않음
- 다시 볼 때: 라우터(react-router 등)를 들이면 이 절을 라우트 추가 규칙으로 바꿈

## 17. 브랜치, 커밋, PR

| ID | 규칙 | 검사 |
| --- | --- | --- |
| R17-1 | **반드시** 이슈는 루트 `README.md` "이슈와 PR" 절의 기준에 맞는 작업 단위로만 만듦. WBS 티켓 하나에 이슈 하나가 기본이고, 그 티켓 이슈가 이미 있으면 새로 만들지 않음. PR 리뷰 반영과 문구·오타 몇 줄 수정은 이슈를 만들지 않고 관련 PR에서 고침. 작업 브랜치는 최신 `dev`에서 `<type>/#<이슈 번호>-<영문 설명>`으로 만듦. 예: `feat/#12-attendance-export`. 이슈 제목은 `[type][작업 이름] 할 일`, PR 제목은 `type: [작업 이름] 한 일 (#<이슈 번호>)`(`README.md` "이름 규칙") | 리뷰 |
| R17-2 | **반드시** 커밋 메시지는 `<type>: <한국어 설명> (#<이슈 번호>)` 한 줄. type은 `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `style`, `perf`, `revert` | 리뷰 |
| R17-3 | **반드시** 커밋 하나에는 한 가지 변경만 담음. 기능 변경과 이동·이름 바꾸기·포맷 정리는 다른 커밋으로 나눔 | 리뷰 |
| R17-4 | **반드시** PR은 `dev`를 대상으로 하고, `.github/PULL_REQUEST_TEMPLATE.md`의 섹션 이름과 순서를 지킴 | 리뷰 |
| R17-5 | **반드시** PR "검증 결과"에 19-1절 명령 4개 결과와 테스트 결과를 적고, UI를 바꿨으면 "UI 변경 전후"에 화면 사진을 붙임 | 리뷰 |
| R17-6 | **반드시** WBS 티켓 작업이면 같은 PR에서 `docs/03-wbs-fe.md` 진행 현황표의 그 티켓 행을 고침 | 리뷰 |
| R17-7 | PR 하나 = 이슈 하나. PR 본문에 `Closes #<번호>` 1개를 씀. 여러 PR로 나뉘는 작업은 하위 이슈로 나누고 `Refs`는 쓰지 않음. 기본 브랜치가 `dev`이므로 `Closes` PR이 `dev`에 병합되면 이슈가 자동으로 닫힘. `dev`가 아닌 브랜치로 병합한 PR은 이슈가 닫히지 않으므로 PR 작성자가 직접 닫음 | 리뷰 |
| R17-8 | **금지**: 커밋·PR·이슈에 AI 도구 기여 표시(`Co-Authored-By`, "Generated with ...")를 넣는 것 | 리뷰 |
| R17-9 | **금지**: `--no-verify`로 검사를 건너뛰는 것 | 리뷰 |
| R17-10 | **반드시** 화면 동작이 바뀌면 같은 PR에서 `docs/screens/01~05` 중 해당 도메인 문서와 그 문서 상단 표의 기준 커밋을 고침(`docs/README.md` "문서를 고칠 때") | 리뷰 |
- 근거: 원격 브랜치와 커밋 기록이 이미 이 형식을 씀
- 다시 볼 때: 커밋 메시지 검사 훅을 넣으면 R17-2 검사를 그 훅으로 바꿈

## 18. 멈춰야 하는 경우

아래 중 하나라도 해당하면 작업을 멈추고, 이슈나 PR에 상황을 적은 뒤 프론트엔드 담당에게 물음. AI 도구는 사용자에게 물음.

- 규칙을 지키려면 이번 작업 범위 밖 파일을 크게 고쳐야 하는 경우(R0-2)
- 새 의존성(라이브러리)을 들여야 하는 경우
- 메뉴 구조, 권한 체계, 역할별 접근 범위를 바꿔야 하는 경우
- 새 API가 필요한데 `docs/spec/`에 경로·응답 모양이 없는 경우(추정한 경로를 쓰지 않음)
- 두 출결 모델(`entities/attendance`의 3가지 상태, `InternalCategoryAttendancePage`의 9가지 상태) 중 어느 쪽에 속하는 작업인지 확실하지 않은 경우
- 자동 검사나 테스트가 실패하는데 원인이 이번 작업이 아닌 기존 코드인 경우
- 비밀값, 실제 개인정보를 코드·데이터에 넣어야만 진행되는 경우
- 이 문서의 규칙끼리, 또는 이 문서와 `docs/spec/`이 서로 맞지 않는 경우

## 19. 끝내기 전 확인

### 19-1. 명령

PR 템플릿의 "로컬 검사 4종"임. 모두 통과해야 끝났다고 보고함. 로직을 바꿨으면 테스트도 실행함.

```bash
npm run lint
npm run format:check
npm run check-types
npm run build

npm test   # tsx --test tests/*.test.ts. CI(test.yml)는 커버리지와 함께 npm run test:coverage로 실행
```

### 19-2. CI 작업과 실패할 때 할 일

`main`·`dev` 대상 PR에서 아래 4개가 돎. Node 버전은 `.nvmrc`를 따름.

| 작업(워크플로) | 실행 명령 | 실패할 때 할 일 |
| --- | --- | --- |
| Lint (`lint.yml`) | `npm run lint` (경고 0개여야 통과) | `npm run lint:fix` 후 남은 것을 직접 고침. `eslint-disable`로 끄거나 `eslint-suppressions.json`에 추가하지 않음(R0-6) |
| Format (`format-check.yml`) | `npm run format:check` | `npm run format` 후 커밋 |
| Typecheck (`typecheck.yml`) | `npm run check-types` | 로컬에서 같은 명령으로 재현해 고침. `as`·`any`로 덮지 않음(R9) |
| Build (`build-check.yml`) | `npm run build` | 로컬에서 재현. 별칭 문제면 세 설정 파일을 모두 확인함 |

### 19-3. 작성자 자가 확인

- [ ]  19-1절 명령 4개 통과, 로직을 바꿨으면 테스트 통과
- [ ]  고친 파일이 이번 작업 범위 안에 있음(R0-2)
- [ ]  `eslint-suppressions.json`의 건수를 늘리지 않음(R0-6)
- [ ]  새 import가 층 방향을 지킴(R2)
- [ ]  새 코드의 위치를 3-1절 판단 순서로 정함(R3)
- [ ]  컴포넌트가 API 함수를 직접 부르지 않음(R7-1)
- [ ]  요청하는 Hook에 취소 표시가 있음(R6-9)
- [ ]  저장 실패 때 입력이 남고, 저장 성공과 목록 실패를 구분함(R10-4, R7-7)
- [ ]  쓰기 API를 추가했으면 그 라우트에 `audit`이 있음(R8-5)
- [ ]  `any`·`as` 단언·빈 `catch`·`console.log`를 새로 넣지 않음(R9-1, R9-3, R10-6, R10-7)
- [ ]  오류 표시는 다섯 가지만 쓰고 API 오류 문구는 `formatApiError`로 만듦. API 실패를 토스트로 알리지 않음(R10-10~R10-12)
- [ ]  오류 판별은 `isApiError`로 함(R10-1)
- [ ]  새 클래스에 `rounded-xl` 이상, 임의 간격, 반 단위 간격이 없음(R12)
- [ ]  팝업이면 키보드로 닫고 이동할 수 있음(R12-11)
- [ ]  백엔드 명세에 있는 API면 필드 이름이 명세와 같음(R7-10)
- [ ]  비밀번호·계정 버튼은 권한으로 막고 이유를 보임(R11-2, R11-8)
- [ ]  입력 형식 검사는 `inputFormat.ts`를 쓰고, 입력 오류는 `FieldError`로 칸 아래에 띄움. 고칠 때만 오류를 지우고 첫 오류 칸에 포커스함(R10-15, R10-17)
- [ ]  실제 개인정보·비밀값이 없음(R11)
- [ ]  화면 목록·화면 동작을 바꿨으면 해당 `docs/screens/` 문서를 고침(R16-5, R17-10)
- [ ]  지키지 못한 규칙이 있으면 PR 본문에 ID와 이유를 적음
- [ ]  발견한 기존 위반을 고치지 않고 PR 본문에 ID와 파일 경로로 적음(R0-2)

### 19-4. 리뷰어 체크리스트

리뷰어는 아래를 모두 확인한 뒤 승인함.

- [ ]  CI 4개 통과, PR 본문에 테스트 결과가 있음(로직 변경 시)
- [ ]  수정 파일이 PR 목적과 관계있음. 관계없는 정리는 다른 PR로 나뉨
- [ ]  `eslint-suppressions.json`이 바뀌었으면 건수가 줄기만 했음(R0-6)
- [ ]  19-3절 항목 중 `검사: 리뷰`인 규칙을 고친 부분에서 확인함
- [ ]  화면을 바꿨으면 "UI 변경 전후" 사진이 있고, 좁은 폭에서 넘치지 않음
- [ ]  WBS 티켓이면 `docs/03-wbs-fe.md`가 갱신됨(R17-6)
- [ ]  리뷰 코멘트에는 규칙 ID를 붙임. 예: `R7-1: 이 호출은 useFaqData로 옮겨 주세요`

---

## 부록 A. 기존 위반 목록

R0-3에 따라 예외로 두는 위반임. R0-4 범위 안에서 해당 파일을 크게 고치는 PR(기능 변경과 다른 PR)에서 정리하고, 정리하면 이 표에서 그 줄을 지움. ESLint가 잡는 위반은 `eslint-suppressions.json`에도 건수가 있으므로, 정리하면 `npx eslint . --prune-suppressions`로 그 파일도 함께 줄임.

| 규칙 | 위치 | 정리 방법 |
| --- | --- | --- |
| R3-3 | 직접 쓴 `<button>` 310개(36개 파일, 회의록 기준) | 공통 `Button`이 생긴 뒤 화면을 고칠 때 바꿈 |
| R12-17 | 공통 `Dialog` 없이 직접 만든 팝업: 17개 파일(`shared/ui/PdfPreviewModal.tsx`, `systemStyles.ts`, `pages/` 아래 15개. `PasswordResetDialog.tsx`는 `pages/system-accounts/ui/`로 옮겼고 이 15개에 든다. 2026-11-23 `grep -rln "fixed inset-0" src` 기준, 드롭다운 바탕 포함) | 그 화면을 고칠 때 `Dialog`로 바꿈. 내 계정 창(`app/App.tsx`)과 로그인 창(`widgets/login-modal/`)은 #92에서 바꿈 |
| R8-5 | 반기 관리 밖 탭의 감사 규칙이 `shared/api/mock/audit.ts`의 `AUDIT_RULES`·`IGNORED_WRITES`에 모여 있음 (2026-11-20 기준) | 그 탭의 라우트를 고칠 때 규칙을 라우트의 `audit`으로 옮기고 `audit.ts`에서 지움 |
| R6-11 | `eslint-disable` 2곳(`app/App.tsx`, `EventAttendanceManagePage`) | 의존성을 고쳐 지움 |
| R6-11 | `InternalCategoryAttendancePage`의 `exhaustive-deps` 2건(`eslint-suppressions.json`) | 의존성을 고치고 억제 파일의 건수를 줄임 |
| R7-1 | `ui/` 파일 8개(회의록 기준, 지금 7개): `InternalCategoryAttendancePage`, `BaseAttendanceCreateModal`, `StudyMemberPicker`, `RulesPage`, `ScoresPage`, `MemberManagementPage`, `SystemAccountsPage` (`LoginModal`은 #172에서 삭제) | API 호출을 `model/`의 Hook으로 옮김 |
| R9-1 | `any` 1건: `InternalCategoryAttendancePage` (`eslint-suppressions.json` 기준) | 구체 타입으로 바꾸고 억제 파일의 건수를 줄임 |
| R10-6 | 빈 `catch` 13곳 (회의록 기준) | 무시해도 되는 곳은 주석을 달고, 아니면 `alertApiError`로 바꿈 |
| R12-1 | `rounded-xl` 이상과 모서리 임의 값 67곳(9개 파일, 2026-12-02 기준): `RecruitmentManagePage.tsx` 39, `ArchivingSection.tsx` 10, `FaqSection.tsx` 6, `CurriculumSection.tsx` 5, `Sidebar.tsx` 2, `ReviewsSection.tsx` 2, `CheckListPopover.tsx`·`SemesterCalendar.tsx`·`InternalCategoryAttendancePage.tsx` 각 1 | 12-1절 표의 클래스로 바꿈. 사이드바·공통 조각은 #114, 출결·반기 관리는 #116. 콘텐츠 화면은 #140, 리크루팅 공고 화면(`RecruitmentManagePage.tsx`)은 #141에서 바꿈 |
| R12-1 | 관리자 콘솔 `src/app/styles/review-design.css`의 모서리 직접 값(2026-12-02 기준): 16px(`:132`), 12px(`:158`, `:182`, `:209`, `:306`), 8px(`:29`, `:47`), 6px(`:327`, `:572`, `:654`), 0.25rem(`:59`) | #115에서 서류 평가 앱 `review-design.css`의 같은 규칙과 같은 값으로 맞춤(R12-1 예외) |
| R12-5 | 반 단위 간격 약 640곳(49개 파일) | 화면을 다시 디자인할 때 정수 클래스로 바꿈 |
| R12-6 | 6-3절에 없는 색 클래스(`sky-*`, `blue-*`, `rose-*` 등)와 화면에 직접 적은 hex | `docs/05-design-system.md` 5-2절 1단계에서 화면 단위로 6-3절 클래스로 바꿈. 출결·시스템 및 계정 화면 표(R12-19)는 그대로 둠 |
| R12-7 | 글자색 `text-slate-400` 255곳(37개 파일, 2026-12-02 기준) | 맡은 화면 범위대로 #114·#115·#116에서 `text-muted-foreground` 이상으로 올림. 콘텐츠·리크루팅 공고 화면은 담당 이슈를 정해야 함 [확인 필요: 담당 이슈] |
| R12-4·R12-7 | 글자 크기를 직접 적은 `text-[Npx]` 261곳(21개 파일, 2026-12-01 `grep -rhoE "text-\[[0-9.]+px\]" src` 기준) | 글자 단계 이름(`text-xs` 등)으로 바꿈. 공통 파일은 #114, 서류 평가 탭은 #115, 출결·시스템 화면은 #116 |
| R12-7 | 관리자 콘솔 `src/app/styles/review-design.css`에 직접 적은 12px 미만 글자(2026-12-04 기준): 11px(`:94`, `:422`), 0.75rem(10.5px, `:62`) | #115에서 12px 이상으로 바꿈 |
| R12-11 | 팝업 바탕을 직접 만든 20개 파일 중 `useDialogKeyboard`를 쓰지 않는 파일 | 팝업을 고칠 때 붙임 |
| R12-18 | 공통 입력칸 클래스 `FIELD_INPUT`(`systemStyles.ts`)의 평소 테두리 `slate-200` | #116에서 화면별로 `docs/05-design-system.md` 6-5절 입력칸 값으로 바꿈. 포커스 표시는 앱 전체에 한 규칙으로 걸리므로 입력칸까지 #114에서 한 번에 바꿈 |
| R12-18 | `FIELD_INPUT`을 쓰지 않고 `<input>`·`<textarea>`가 있는 26개 파일(2026-12-02 기준, 체크박스만 있는 파일 포함) | 서류 평가 탭은 #115, 출결·시스템 및 계정 화면은 #116. 공통 입력 조각과 콘텐츠·리크루팅 공고 화면은 담당 이슈를 정해야 함 [확인 필요: 담당 이슈] |
| R12-18 | 모든 요소(입력칸 포함)의 포커스가 반투명 윤곽선(`theme.css`의 `outline-ring/50`)임 | #114에서 R12-18 (1)~(4)로 바꿈 |
| R12-18 | 포커스를 테두리 색으로만 보이는 `focus:border-slate-400`·`focus:border-blue-500` 42곳과 `focus-visible:ring-slate-300`(`CreateButton` 등 9개 파일) 13곳, 모두 55곳(26개 파일, 2026-12-02 기준) | #114의 전역 규칙(R12-18)으로 대신하고, 화면 파일에 붙은 포커스 클래스는 맡은 화면 범위대로 #115·#116에서 지움 |

## 부록 B. 자동으로 검사되는 것

2026-12-18 기준 `eslint.config.js`, `tsconfig.app.json`, CI 워크플로를 정리함.

| 도구 | 검사하는 것 | 이 문서의 규칙 |
| --- | --- | --- |
| TypeScript (`tsc`) | 타입 오류, 타입 import 표시(import 문을 쓴 그대로 남기는 설정 `verbatimModuleSyntax`), 쓰지 않는 변수·매개변수(쓰지 않는 지역 변수 금지 `noUnusedLocals`, 쓰지 않는 매개변수 금지 `noUnusedParameters`), `enum`·`namespace` 금지(지워도 동작이 같은 문법만 허용 `erasableSyntaxOnly`), `PAGE_LABELS` 누락 | R1-2, R4-1(`_` 접두사), R9-7, R16-1 일부 |
| ESLint | `any`(`typescript-eslint` 권장 규칙), Hook 호출 규칙, `useEffect` 의존성 배열 누락(`react-hooks/exhaustive-deps`), 컴포넌트 파일이 컴포넌트만 내보내는지(`react-refresh`). 기존 위반은 `eslint-suppressions.json`에 파일별 건수로 억제되어 있어, 새 위반만 실패함 | R9-1, R6-11(의존성 누락만) |
| ESLint 층 경계(`no-restricted-imports`) | `src/shared`·`src/entities`가 `@/entities\|features\|widgets\|pages\|app`(상대 경로 포함)을 가져오는 것, `src/shared/ui`가 `@/shared/api\|config\|db`를 가져오는 것, 임시 API가 `entities` 밖 상위 층을 가져오는 것. 동적 `import()`는 검사하지 않음 | R2-2, R3-2 일부, D1-2 일부 |
| Prettier | 따옴표, 세미콜론, 들여쓰기, 줄 길이 100자 | 코드 모양 전체 |
| 테스트(로컬) | 쓰기 API의 감사 기록 규칙, 임시 API 응답, 계산 함수 | R8-5, R8-7 |

도구가 검사하지 않는 것: R0-6(억제 파일 건수 증가), R1-1(import 순서), R2-1, R2-3, R2-4와 `shared`·`entities` 밖의 층 방향, R3-4의 다시 내보내는 파일, R6-11의 `eslint-disable` 사용, R7-1(컴포넌트의 API 직접 호출), R10-6(빈 `catch`, 허용 설정이 켜져 있음), R10-7(`console.log`), R12(스타일). 도구를 켜기 전까지 리뷰로 확인함.

## 부록 C. 회의록 규칙 번호와의 대응

| 회의록·팀 문서 | 이 문서 |
| --- | --- |
| ① import 순서 | 1절 (R1-1, R1-2) |
| ② 폴더 사이 import 방향 | 2절 |
| ③ 공통 코드 배치 | 3-1절 |
| ④ 이름 | 4절 |
| ⑤ UI와 로직 분리 | 3-2절 |
| ⑥ 데이터 흐름 | 7절 |
| ⑦ `any` 금지 | 9절 |
| ⑧ 오류 처리와 로그 | 10절 |
| ⑨ 화면 스타일 | 12절 |
| (새로 추가) | 5절 컴포넌트, 6절 상태와 Hook, 8절 임시 API, 11절 권한·보안, 13절 문구, 14절 주석, 15절 테스트, 16절 화면 추가, 17절 브랜치·커밋, 18절 멈춰야 하는 경우 |

## 부록 D. 자주 묻는 질문

| 질문 | 답 |
| --- | --- |
| 기존 파일을 고치는데 그 파일에 `any`가 많음. 다 고쳐야 하나 | 아님. 이번에 고치는 줄에만 적용함(R0-1). 나머지는 PR 본문에 적기만 함 |
| 기존 파일에 `any`가 있는데 왜 lint가 통과하나 | 기존 위반이 `eslint-suppressions.json`에 파일별 건수로 억제되어 있음. 그 파일에 `any`를 하나 더 넣으면 건수를 넘어 실패함(R0-6) |
| 두 화면이 같은 드롭다운을 씀. `shared`인가 `entities`인가 | 특정 데이터를 고르는 드롭다운(기수 선택 등)이면 `entities/<데이터>/ui/`, 데이터와 관계없는 모양만의 드롭다운이면 `shared/ui/`(3-1절 3번·5번) |
| Hook은 `entities`와 `pages` 중 어디에 두나 | 데이터 하나만 다루면 `entities/<데이터>/model/`, 화면 하나가 여러 데이터를 모으면 `pages/<화면>/model/`(R3-6) |
| 백엔드 API 경로를 모름 | `docs/spec/`에서 찾고, 없으면 멈추고 물음(18절). 추정한 경로를 쓰지 않음 |
| 테스트가 CI에서는 통과하는데 로컬에서 실패함 | Node 버전(`.nvmrc`)과 `npm ci` 설치 여부를 CI와 맞추고 다시 실행함(R15-6) |
| `npm run lint`가 다른 사람 파일에서 실패함 | 이번 작업이 원인이 아니면 고치지 않고 멈춤(18절) |
| 반 단위 간격(`gap-1.5`)이 꼭 필요해 보임 | 쓰지 않음(R12-5). `gap-1` 또는 `gap-2` 중 가까운 쪽을 씀. 어느 쪽도 맞지 않으면 PR 본문에 이유를 적고 리뷰에서 정함 |
| 화면에서 버튼을 숨겼는데 권한 처리가 끝난 것인가 | 아님. 임시 API에서도 막아야 함(R8-4, R11-1) |
