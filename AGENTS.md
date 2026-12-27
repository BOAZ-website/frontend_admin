# AGENTS.md

사람과 AI 도구(Claude Code, Codex 등)가 이 저장소에서 작업할 때 따르는 규칙. `CLAUDE.md`는 이 파일을 불러온다.

<!-- playbook-block:start 2026-11-29f -->

## 필수: engineering-playbook 먼저 받기

- 이 저장소에서 작업하기 전에 이 저장소 폴더에서 아래 명령을 그대로 실행한다. engineering-playbook 공식 저장소의 `main`을 같은 상위 폴더(`../engineering-playbook`)에 받고 확인한다. 처음이면 클론하고, 이미 있으면 최신으로 맞춘다.
  ```bash
  (
    set -e
    P=../engineering-playbook
    fail() { echo "중단: $1" >&2; exit 1; }
    [ -d "$P" ] || git clone -q https://github.com/BOAZ-website/engineering-playbook.git "$P" || fail "클론 실패"
    cdup=$(git -C "$P" rev-parse --show-cdup) || fail "저장소를 읽지 못함"
    [ -z "$cdup" ] || fail "${P}가 저장소 최상위 폴더가 아님"
    url=$(git -C "$P" remote get-url origin) || fail "origin을 읽지 못함"
    u=${url%/}; u=${u%.git}
    case "$u" in
      https://github.com/BOAZ-website/engineering-playbook|git@github.com:BOAZ-website/engineering-playbook|ssh://git@github.com/BOAZ-website/engineering-playbook) ;;
      *) fail "origin이 공식 저장소가 아님(허용: https://github.com/BOAZ-website/engineering-playbook, git@github.com:BOAZ-website/engineering-playbook, ssh://git@github.com/BOAZ-website/engineering-playbook)" ;;
    esac
    hidden() {
      lf=$(git -C "$P" ls-files -v) || fail "파일 목록을 읽지 못함"
      rc=0; printf '%s\n' "$lf" | LC_ALL=C grep -q '^[a-zS] ' || rc=$?
      [ "$rc" -ne 0 ] || fail "변경을 숨기는 표시(assume-unchanged·skip-worktree)가 있음"
      [ "$rc" -eq 1 ] || fail "검사 실패(grep 종료 코드 $rc)"
    }
    st=$(git -C "$P" status --porcelain -uno) || fail "상태를 읽지 못함"
    [ -z "$st" ] || fail "수정한 파일이 있음"
    hidden
    git -C "$P" fetch -q origin +refs/heads/main:refs/remotes/origin/main || fail "받기 실패"
    want=$(git -C "$P" rev-parse --verify refs/remotes/origin/main) || fail "origin/main을 읽지 못함"
    git -C "$P" switch -q main || fail "main으로 바꾸지 못함"
    git -C "$P" merge -q --ff-only "$want" || fail "main을 공식 main으로 맞추지 못함"
    head=$(git -C "$P" rev-parse --verify HEAD) || fail "HEAD를 읽지 못함"
    [ "$head" = "$want" ] || fail "HEAD가 공식 main과 다름"
    st=$(git -C "$P" status --porcelain -uno) || fail "상태를 읽지 못함"
    [ -z "$st" ] || fail "수정한 파일이 있음"
    hidden
    echo "확인 완료: $want"
  )
  ```
- 확인 기준: 명령이 `확인 완료`를 출력하고 종료 코드 0으로 끝났을 때만 그 내용을 따른다. 어느 단계든 실패하면 그 자리에서 멈추고 0이 아닌 종료 코드를 낸다. `../engineering-playbook`이 저장소 최상위 폴더가 아니거나 origin이 공식 저장소가 아니거나 수정한 파일·변경을 숨기는 표시가 있으면 받기 전에 멈춰 기존 `main`을 바꾸지 않는다.
- 공식 저장소 주소로 인정하는 것은 `https://github.com/BOAZ-website/engineering-playbook`, `git@github.com:BOAZ-website/engineering-playbook`, `ssh://git@github.com/BOAZ-website/engineering-playbook` 세 가지(끝의 `.git`, `/`는 있어도 됨)뿐이다. 포크나 다른 주소로 받은 폴더는 기준으로 쓰지 않는다.
- 브랜치·커밋·이슈·PR·리뷰·권한·문서 작성을 포함한 모든 개발 규칙은 engineering-playbook의 지침을 따른다. 이 파일과 playbook 내용이 다르면 playbook이 우선한다.
- AI 도구는 위 확인 기준을 만족하지 못하면 개발 작업(코드 수정, 커밋, 이슈·PR 생성)을 시작하지 않고 사용자에게 알린다. playbook 없이 AI로 개발할 수 없다.
- 파일 수정, 커밋, 푸시, 이슈·PR 생성, 댓글·리뷰 게시를 하지 않는 읽기·리뷰·질문 답변은 위 확인 없이 할 수 있다. 읽기 전용 환경에서는 받기 명령을 실행하지 않는다.
- 확인 없이 한 리뷰는 playbook 기준을 확인하지 못했음을 결과에 밝히고, playbook 규칙 위반 여부는 단정하지 않는다. 결과를 댓글로 올리거나 파일을 고치려면 먼저 위 확인 기준을 만족해야 한다.

<!-- playbook-block:end -->

<!-- playbook-block:start 2026-11-29e -->

## 작업별로 먼저 읽을 playbook 문서

공통 규칙은 아래 문서에만 있고 이 파일에 복사하지 않는다. 이 저장소 고유 규칙은 아래 "협업 규칙" 절에만 둔다. 해당 작업을 하기 전에 표의 문서와 "협업 규칙" 절을 함께 읽고 따른다.

| 작업                                       | 먼저 읽을 곳(`../engineering-playbook/` 기준)                                                                               |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| 이슈 만들기                                | `conventions/issue-pr.md` "이슈", "분류 방식", "분류 기준". 이슈는 `gh issue create`가 아니라 `tools/new-issue.sh`로 만든다 |
| 브랜치·커밋                                | `conventions/git.md`, 이 저장소 값은 `conventions/repos.md`의 이 저장소 행                                                  |
| PR 올리기·머지                             | `conventions/issue-pr.md` "PR 제목과 이슈 연결", "PR", "체크리스트 완료와 머지·종료"                                        |
| 리뷰                                       | `conventions/code-review.md`                                                                                                |
| 문서 작성(README, 주석, 이슈·PR 본문 포함) | `conventions/doc-writing.md`                                                                                                |
| AI 도구 사용                               | `conventions/ai-usage.md`                                                                                                   |

- 이 저장소의 Project 기본값: 관리자 페이지 개발

<!-- playbook-block:end -->

## 협업 규칙

이 저장소에만 있는 규칙이다. 공통 규칙은 위 "작업별로 먼저 읽을 playbook 문서"를 따른다.

- 커밋: `type: 설명 (#이슈번호)`(type은 feat fix docs style refactor test chore ci build perf revert, 소문자만), lefthook `commit-msg` 훅 있음(`scripts/check-commit-msg.mjs`)
- PR 저장소별 확인: lint·format·check-types·build 4종 통과, UI 변경 시 전후 화면
- 이 저장소 고유 규칙은 이 절 말고도 아래 "브랜치 관례"(리뷰 반영·`dev` 반영·사용자 확인이 필요한 작업, 이슈·PR 제목의 작업 이름)와 "작성 관례"(WBS 진행 현황표 갱신) 절에 있다. 작업 전에 함께 읽는다
- API 연동, 로그인·인증, 권한을 다루기 전에 비공개 저장소 backend-docs의 해당 명세(`specs/`)를 읽는다. 이 저장소의 `docs/spec/`은 화면 기능을 정리한 문서라 이 명세를 대신하지 않는다. 같은 상위 폴더에 없으면 클론하고, 접근 권한이 없으면 PM에게 요청한다.
  - 이미 구현된 API의 요청·응답은 Swagger가 기준이다. 명세와 다르면 임의로 맞추지 않고 백엔드 담당자에게 확인한다.
- backend-docs의 명세 내용을 이 저장소의 PR 본문, 이슈, 코드 주석, 문서에 적지 않는다. 요약도 금지한다. backend-docs는 비공개이고 이 저장소는 공개이기 때문이다. PR에는 확인한 명세의 기능 ID만 적는다.
- backend-docs는 입력을 학습에 쓰지 않도록 설정한 AI 도구로만 읽는다.

## 프로젝트 성격

BOAZ 빅데이터 동아리 관리자 콘솔(`admin.bigdataboaz.com`)의 프론트엔드입니다. Figma Make로 생성된 코드 번들에서 출발했습니다. `dev`는 로그인, 세션 복구, 로그아웃, 사전 알림을 백엔드와 연동했고 나머지 화면은 임시 API로 동작합니다. `main`은 백엔드와 연동되지 않았습니다.

화면은 API 함수(`src/entities/*/api/*Api.ts`)로 데이터를 요청하고, API 함수는 `src/shared/api/client.ts`를 거칩니다. 개발 모드이고 서버 주소(`VITE_API_BASE_URL`)가 없으면 MSW를 거쳐 임시 API(`src/shared/api/mock/`)가 백엔드와 같은 경로(`/api/v1/...`)로 응답합니다. 임시 API는 브라우저 안에서 도는 SQLite(sql.js) 임시 DB를 읽고 씁니다. 스키마와 초기 데이터는 영역별 파일(`db/<영역>-schema.sql`, `db/<영역>-seed.sql`)로 나뉘어 있고, 개발 모드에서만 넣는 데이터는 `db/<영역>-seed-dev.sql`입니다. 읽는 파일과 순서는 `src/shared/db/sqlFiles.ts`에 있습니다.

로그인 상태, 마지막으로 연 화면, 사이드바 펼침 상태 같은 일부 설정은 localStorage에 저장됩니다.

## 명령어

```bash
npm run dev          # Vite 개발 서버
npm run build        # tsc -b && vite build (타입 체크 후 빌드)
npm run check-types  # 타입 체크만 수행
npm run preview      # 빌드 결과 미리보기
npm run lint         # ESLint (경고 0개여야 통과)
npm run lint:fix     # ESLint 자동 수정
npm run format       # Prettier로 정리
npm run format:check # Prettier 형식 검사
npm test             # 테스트 (node:test, tsx --test tests/*.test.ts)
```

검증 수단은 다섯 가지입니다.

- ESLint(`eslint.config.js`), Prettier(`.prettierrc.json`), 타입 체크, 빌드, 테스트: `main`·`dev` 대상 PR에서 CI가 실행합니다(`lint.yml`, `format-check.yml`, `typecheck.yml`, `build-check.yml`, `test.yml`). Node 버전은 `.nvmrc`를 따릅니다.
- 테스트: `tests/*.test.ts`에 `node:test`와 `node:assert/strict`로 작성합니다. 임시 API 라우트, 임시 DB 함수, `model/`의 계산 함수를 검사합니다. PR 전에 로컬에서 `npm test`로 실행합니다. CI(`test.yml`)는 같은 테스트를 `npm run test:coverage`로 실행해 커버리지를 Codecov에 올리고, 커버리지는 PR 댓글로만 표시합니다(머지를 막지 않음). 화면(컴포넌트) 테스트 도구는 없습니다.

`lefthook`은 `commit-msg` 훅으로 커밋 메시지만 검사합니다(`lefthook.yml`, `scripts/check-commit-msg.mjs`, `npm ci` 때 `prepare`로 설치).

## 아키텍처

### 라우팅이 없는 단일 페이지 구조

react-router를 쓰지 않습니다. `src/app/App.tsx`가 `ActivePage` 문자열 유니온(`src/shared/config/activePage.ts`) 상태 하나를 들고, JSX 조건 렌더링으로 모든 화면을 전환합니다. 페이지를 추가하려면 다음 네 곳을 함께 수정해야 합니다.

1. `src/shared/config/activePage.ts`의 `ActivePage` 유니온
2. `src/shared/config/pageLabels.ts`의 `PAGE_LABELS` (`Record<ActivePage, string>`이므로 누락 시 타입 에러가 발생합니다)
3. `src/widgets/sidebar/model/navigation.ts`의 `SIDEBAR_NAV`
4. `App.tsx`의 조건 렌더링 블록

`activePage` 접두사(`att-`, `content-`, `recruiting`, `evaluation`, `system`)가 상단 breadcrumb 표시와 사이드바 섹션 선택 판정에 그대로 쓰이므로, 새 ID를 정할 때 접두사 규칙을 지켜야 합니다.

### 전역 상태는 App.tsx의 useState

현재 화면, 사이드바 펼침, 로그인 세션(역할 포함), 내 계정 창 상태가 `App.tsx`의 `useState`에 있고 props로 내려갑니다. 출결·팀·점수 규칙 같은 화면 데이터는 각 화면이 `model/`의 Hook으로 API에서 읽습니다. 상태 관리 라이브러리는 없습니다. 여러 페이지가 공유하는 상태를 추가할 때도 이 패턴을 따르는 것이 일관성 측면에서 유리합니다.

localStorage 키는 `boaz_` 접두사를 씁니다. 출결 점수는 화면에서 계산하지 않습니다. 점수 API(`/api/v1/attendance/scores`, `/api/v1/attendance/score-sheet`)가 적용 중인 점수 규칙(DB)으로 계산하고(`src/entities/score-rule/model/attendanceScore.ts`, `studyScore.ts`), `InternalCategoryAttendancePage`와 점수 집계 화면은 그 결과를 보여 주기만 합니다.

### 역할(Role) 처리

`UserRole`은 `"SUPER" | "TEAM" | "HOST" | "CONTENT_ADMIN"`입니다. 역할은 로그인 후 진입 페이지와 사이드바 메뉴 범위를 정합니다. `src/widgets/sidebar/model/navigation.ts`의 `navigationForRole`이 `HOST`에게는 출결 섹션의 "출결 입력" 그룹만, `CONTENT_ADMIN`에게는 콘텐츠 섹션만 보여 주고, 나머지 역할에는 모든 메뉴를 보여 줍니다. 이 제한은 사이드바에만 걸려 있어 주소 해시로 다른 화면에 들어가는 것은 막지 않습니다. `SIDEBAR_NAV`의 `permission` 필드는 백엔드 권한 이름을 기록해 둔 메타데이터일 뿐, 2026-10-31 기준 필터링에 사용되지 않습니다. permission 기반 게이팅(SYS-GATE)을 구현한다면 이 필드가 출발점입니다.

### FSD 레이어와 경로 별칭

`src/{app,pages,widgets,features,entities,shared}` 구조이며 `@/pages/...`처럼 별칭으로 임포트합니다. 별칭은 `vite.config.ts`와 `tsconfig.json`·`tsconfig.app.json`에 **중복 정의되어 있으므로**, 별칭을 추가하거나 변경할 때 세 파일을 모두 손대야 합니다. `features/`에는 계정 정보 전달(`features/account-delivery/`)만 있습니다.

층 경계는 ESLint(`no-restricted-imports`)가 막습니다. `src/shared`와 `src/entities`는 상위 층(`entities`·`features`·`widgets`·`pages`·`app`)을 가져오지 못하고(임시 API `src/shared/api/mock`만 `entities` 허용), `src/shared/ui`는 `@/shared/api`·`config`·`db`도 가져오지 못합니다. 걸리면 코드를 알맞은 층으로 옮기고 `eslint-disable`이나 `eslint-suppressions.json`으로 덮지 않습니다(R0-6, `docs/04-code-style.md` 2·3절).

레이어 규칙이 엄격하게 지켜지지는 않았습니다. 페이지 컴포넌트가 한 파일에 1,000~6,000줄 규모로 몰려 있고, 자체 타입과 상수, 서브 컴포넌트를 파일 안에 함께 정의합니다. 공용 컴포넌트(`src/shared/ui`)를 쓰는 화면과 Tailwind 클래스를 직접 쓰는 화면이 섞여 있습니다. 기존 파일을 수정할 때는 그 파일의 지역 관례를 따르고, 전면적인 구조 정리는 별도 요청으로 처리하는 편이 안전합니다.

### 출결 모델이 두 갈래로 나뉘어 있음

이 저장소에서 가장 혼동하기 쉬운 지점입니다.

- `src/entities/attendance/model/types.ts`의 `AttendanceStatus`는 `present`, `late`, `absent`, `earlyLeave`, `excusedAbsent`, `remote`, `unexcusedLate`, `unexcusedAbsent`, `unmarked` 9가지입니다. `InputPage`, `StudyInputPage`, `ScoresPage`가 이 모델을 사용하고, 세션 식별자는 `sessionKey(week, activity, team)`으로 만든 `"w1|study|A팀"` 형태의 문자열 키입니다.
- `src/pages/attendance-internal-category/ui/InternalCategoryAttendancePage.tsx`는 **자체적으로** 같은 9가지 값의 `AttendStatus`를 정의하고, 데이터는 `model/useCategoryAttendanceData.ts`가 API에서 읽습니다. BASE/ADV/STUDY 세 페이지가 이 컴포넌트를 `category` prop으로 구분해 공유합니다.

출결 상태를 다루는 작업을 할 때는 어느 타입을 쓰는 화면인지 먼저 확인해야 합니다. 두 타입은 값이 같지만 따로 정의되어 있습니다.

## 스타일

Tailwind CSS v4를 `@tailwindcss/vite` 플러그인으로 사용합니다. `postcss.config.mjs`는 의도적으로 빈 설정입니다.

`src/app/styles/index.css`가 `fonts.css` → `tailwind.css` → `theme.css` → `review-design.css`(서류 평가 탭 전용) 순서로 임포트하는 구조이며, `tailwind.css`는 `source(none)`으로 자동 탐색을 끄고 `@source '../../**/*.{js,ts,jsx,tsx}'`로 스캔 범위를 명시합니다. 클래스가 적용되지 않는다면 이 `@source` 범위를 먼저 확인해야 합니다.

관리자 콘솔의 색·모서리·포커스 표시 등 디자인 값은 서류 평가 앱(`frontend_recruiting_admin`) 배포본에 맞춥니다. 표의 글자·행 높이도 서류 평가 표와 같게 맞추고, 표 상자 모양·칸 좌우 여백·출결 상태 글자 색만 화면마다 지금 값을 둡니다(`docs/05-design-system.md` 예외 E4). 모서리는 종류마다 하나로 맞춥니다: 입력칸·버튼·드롭다운은 `rounded-sm`, 표·카드·목록 상자는 `rounded-md`, 팝업 창과 사이드바 메뉴 항목은 `rounded-lg`이고, 서류 평가 탭 전용 조각은 서류 평가 앱 `review-design.css`의 px 값을 그대로 씁니다. 예외와 실제 크기는 `docs/04-code-style.md` 12-1절, 디자인 기준 값은 `docs/05-design-system.md` 6절을 따릅니다.

`theme.css`에 `:root` CSS 변수(shadcn 계열 토큰과 `--sidebar-*`)가 정의되어 있고 `.dark` 블록도 있지만, 다크 모드 토글은 구현되어 있지 않습니다. 서류 평가 앱과 같게 화면은 Tailwind 클래스(`slate-*` 등, `docs/05-design-system.md` 6-3절)를 직접 쓰고, `theme.css` 역할 변수는 서류 평가 앱과 같은 값으로 그대로 둡니다. `--primary`가 `--destructive`와 같은 빨강이라 `bg-primary` 같은 역할 클래스는 새로 쓰지 않습니다(`docs/04-code-style.md` R12-6). `.dark` 블록은 ADOPT-05-06에 따라 지울 대상입니다. 폰트는 Pretendard(`index.html`에서 CDN으로 로드, `fonts.css`는 기본 글꼴·자간 지정)입니다. design-system에서 받는 것은 `core/` 글꼴뿐이고 `home/` 토큰은 쓰지 않으며, 관리자 디자인 값은 `docs/05-design-system.md` 6절이 정합니다(engineering-playbook 결정 0017). 서류 평가 앱과 다르게 두는 것은 그 절의 예외 표(E1~E7)뿐입니다.

## 참고 문서

설계·스펙·화면 정의 문서는 `docs/`에 있습니다. 어떤 문서가 무엇에 답하는지와 읽는 순서는 `docs/README.md`의 문서 지도를 따릅니다. 메뉴 구조를 바꿀 때는 `docs/ia/01-ia-strategy.md`, 권한 화면을 다룰 때는 backend-docs의 명세("협업 규칙" 절)와 `docs/spec/06-system.md`(권한 체계. 기본 권한의 원본은 백엔드 `DefaultPermissions`)를 함께 확인합니다.

## 브랜치 관례

`README.md` "브랜치" 절이 기준입니다. AI 도구로 작업할 때 특히 지킬 것만 적습니다.

- 리뷰 반영은 그 PR 브랜치에만 커밋합니다. 그 변경을 다른 작업 브랜치로 병합해 옮기지 않습니다.
- `dev`의 새 변경이 필요할 때 `git pull`은 개인 설정에 따라 rebase되거나 멈추므로 쓰지 않고, `git fetch origin +refs/heads/dev:refs/remotes/origin/dev && git merge --ff origin/dev`를 씁니다.
- 다음 일은 하기 전에 사용자에게 묻습니다: 작업 브랜치 위에 브랜치 만들기, 작업 브랜치끼리 병합하기, 강제 푸시, `main`·`dev`에 직접 커밋·푸시하기.
- 이슈 제목은 `[Type] [작업 이름] 할 일`, PR 제목은 `[Type] [작업 이름] 한 일` 형식입니다(`README.md` "이름 규칙"). 작업 이름은 WBS 티켓이면 티켓의 한국어 이름, 아니면 바뀌는 영역의 한국어 이름이고, 티켓 ID는 본문에 적습니다.
- 이슈는 `README.md` "이슈와 PR" 절의 기준에 맞을 때만 만듭니다. 리뷰 반영이나 작은 후속 작업으로 새 이슈를 만들지 않고, 같은 티켓 이슈가 있으면 그 이슈를 씁니다. 티켓 하나에 이슈 하나가 기본이며, 나눠야 할 것 같으면 운영진과 정하도록 사용자에게 알리고 나눈 이슈 번호는 진행 현황표에 모두 적습니다. 새 이슈가 필요해 보이면 만들기 전에 사용자에게 묻습니다.

## 작성 관례

- UI 문구와 커밋 메시지는 한국어를 사용하고, 식별자와 타입 이름은 영어를 사용합니다.
- WBS 티켓 작업을 끝내면 같은 PR에서 `docs/03-wbs-fe.md` 진행 현황표의 그 티켓 행을 고칩니다. `현재 상태`를 바뀐 단계로 바꾸고, 완료 기준을 채웠으면 `완료`로 적습니다. GitHub 이슈 칸이 비어 있으면 이슈 번호도 적습니다.
  - 화면 티켓의 완료: 티켓 What의 핵심 기능마다 화면이 있음. 데이터가 목업·임시 API여도 됨(실제 API 연동은 별도)
  - 플랫폼 기반(PLT) 티켓의 완료: 티켓 Acceptance를 모두 충족함
- `tsconfig.app.json`에 `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`, `erasableSyntaxOnly`가 켜져 있습니다. 사용하지 않는 매개변수는 기존 코드처럼 `_onToggleRole`, `_sIdx`와 같이 밑줄 접두사를 붙여 처리하고, 타입 임포트는 반드시 `import type`으로 작성해야 합니다.
- 코드를 쓰고 고칠 때는 [`docs/04-code-style.md`](docs/04-code-style.md)의 규칙을 따릅니다. 이 파일과 그 문서가 다르면 그 문서를 따릅니다. 리뷰 코멘트와 PR 본문에서는 그 문서의 규칙 ID(`R7-1` 등)로 가리킵니다.
