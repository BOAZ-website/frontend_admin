# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 필수: engineering-playbook 먼저 받기

- 이 저장소에서 처음 작업하기 전에 engineering-playbook을 이 저장소와 같은 상위 폴더에 클론한다. 이미 있으면 작업 전에 최신으로 받는다.
  ```bash
  git clone https://github.com/BOAZ-website/engineering-playbook.git ../engineering-playbook
  git -C ../engineering-playbook pull --ff-only   # 이미 있을 때
  ```
- 브랜치·커밋·이슈·PR·리뷰·권한을 포함한 모든 개발 규칙은 engineering-playbook의 지침을 따른다. 이 파일과 playbook 내용이 다르면 playbook이 우선한다.
- AI 도구는 `../engineering-playbook`이 없거나 최신으로 받지 못하면 개발 작업(코드 수정, 커밋, 이슈·PR 생성)을 시작하지 않고 사용자에게 클론을 요청한다. playbook 없이 AI로 개발할 수 없다.

## 프로젝트 성격

BOAZ 빅데이터 동아리 관리자 콘솔(`admin.bigdataboaz.com`)의 프론트엔드입니다. Figma Make로 생성된 코드 번들에서 출발했고, 2026-10-31 기준 **백엔드가 연결되지 않은 UI 프로토타입**입니다.

화면은 API 함수(`src/entities/*/api/*Api.ts`)로 데이터를 요청하고, API 함수는 `src/shared/api/client.ts`를 거칩니다. 서버 주소(`VITE_API_BASE_URL`)가 없으면 임시 API(`src/shared/api/mock/`)가 백엔드와 같은 경로(`/api/v1/...`)로 응답합니다. 임시 API는 브라우저 안에서 도는 SQLite(sql.js) 임시 DB를 읽고 씁니다. 스키마는 `db/schema.sql`, 초기 데이터는 `db/seed.sql`입니다.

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
npx tsx --test tests/*.test.ts  # 테스트 (node:test)
```

검증 수단은 다섯 가지입니다.

- ESLint(`eslint.config.js`), Prettier(`.prettierrc.json`), 타입 체크, 빌드: `main`·`dev` 대상 PR에서 CI가 실행합니다(`lint.yml`, `format-check.yml`, `typecheck.yml`, `build-check.yml`). Node 버전은 `.nvmrc`를 따릅니다.
- 테스트: `tests/*.test.ts`에 `node:test`와 `node:assert/strict`로 작성합니다. 임시 API 라우트, 임시 DB 함수, `model/`의 계산 함수를 검사합니다. **CI가 테스트를 실행하지 않으므로** PR 전에 로컬에서 실행합니다. 화면(컴포넌트) 테스트 도구는 없습니다.

`stylelint`, `lefthook`은 devDependencies에 들어 있지만 설정 파일이 없어서 실행되지 않습니다.

## 아키텍처

### 라우팅이 없는 단일 페이지 구조

react-router를 쓰지 않습니다. `src/app/App.tsx`가 `ActivePage` 문자열 유니온(`src/shared/config/activePage.ts`) 상태 하나를 들고, JSX 조건 렌더링으로 모든 화면을 전환합니다. 페이지를 추가하려면 다음 네 곳을 함께 수정해야 합니다.

1. `src/shared/config/activePage.ts`의 `ActivePage` 유니온
2. `src/shared/config/pageLabels.ts`의 `PAGE_LABELS` (`Record<ActivePage, string>`이므로 누락 시 타입 에러가 발생합니다)
3. `src/widgets/sidebar/ui/Sidebar.tsx`의 `SIDEBAR_NAV`
4. `App.tsx`의 조건 렌더링 블록

`activePage` 접두사(`att-`, `content-`, `recruiting`, `evaluation`, `system`)가 상단 breadcrumb 표시와 사이드바 섹션 선택 판정에 그대로 쓰이므로, 새 ID를 정할 때 접두사 규칙을 지켜야 합니다.

### 전역 상태는 App.tsx의 useState

출결(`attendance`), 스터디팀, HOST 계정, 예외 요청, 점수 규칙, 로그인 역할이 모두 `App.tsx`의 `useState`에 있고 props로 내려갑니다. 상태 관리 라이브러리는 없습니다. 여러 페이지가 공유하는 상태를 추가할 때도 이 패턴을 따르는 것이 일관성 측면에서 유리합니다.

localStorage 키는 `boaz_score_rules`, `boaz_delivery_template`, `boaz_custom_notify_template`입니다. 출결 점수는 화면에서 계산하지 않습니다. 점수 API(`/api/v1/attendance/scores`, `/api/v1/attendance/score-sheet`)가 적용 중인 점수 규칙(DB)으로 계산하고(`src/entities/score-rule/model/attendanceScore.ts`, `studyScore.ts`), `InternalCategoryAttendancePage`와 점수 집계 화면은 그 결과를 보여 주기만 합니다. `App.tsx:55`의 `window.dispatchEvent(new Event("storage"))`는 듣는 리스너가 없고, `InternalCategoryAttendancePage.tsx:1402`의 `boaz_score_rules_changed` 리스너는 발행하는 곳이 없습니다. 이 두 이벤트는 이름이 어긋난 죽은 코드 한 쌍이므로 동기화 수단으로 의존하면 안 되며, 정리 대상입니다.

### 역할(Role) 처리

`UserRole`은 `"SUPER" | "TEAM" | "HOST" | "CONTENT_ADMIN"`입니다. 역할은 로그인 후 진입 페이지와 사이드바 메뉴 범위를 정합니다. `src/widgets/sidebar/ui/Sidebar.tsx`의 `filteredNav`가 `HOST`에게는 출결 섹션의 "출결 입력" 그룹만, `CONTENT_ADMIN`에게는 콘텐츠 섹션만 보여 주고, 나머지 역할에는 모든 메뉴를 보여 줍니다. 이 제한은 사이드바에만 걸려 있어 주소 해시로 다른 화면에 들어가는 것은 막지 않습니다. `SIDEBAR_NAV`의 `permission` 필드는 백엔드 권한 이름을 기록해 둔 메타데이터일 뿐, 2026-10-31 기준 필터링에 사용되지 않습니다. permission 기반 게이팅(SYS-GATE)을 구현한다면 이 필드가 출발점입니다.

### FSD 레이어와 경로 별칭

`src/{app,pages,widgets,features,entities,shared}` 구조이며 `@/pages/...`처럼 별칭으로 임포트합니다. 별칭은 `vite.config.ts`와 `tsconfig.json`·`tsconfig.app.json`에 **중복 정의되어 있으므로**, 별칭을 추가하거나 변경할 때 세 파일을 모두 손대야 합니다. `features/`에는 계정 정보 전달(`features/account-delivery/`)만 있습니다.

레이어 규칙이 엄격하게 지켜지지는 않았습니다. 페이지 컴포넌트가 한 파일에 1,000~6,000줄 규모로 몰려 있고, 자체 타입과 상수, 서브 컴포넌트를 파일 안에 함께 정의합니다. `src/shared/ui`의 `Btn`, `SectionCard`, `Tag`, `CardHeader`는 출결 계열 5개 파일에서만 쓰이고, 나머지 페이지는 Tailwind 클래스를 직접 씁니다. 기존 파일을 수정할 때는 그 파일의 지역 관례를 따르고, 전면적인 구조 정리는 별도 요청으로 처리하는 편이 안전합니다.

### 출결 모델이 두 갈래로 나뉘어 있음

이 저장소에서 가장 혼동하기 쉬운 지점입니다.

- `src/entities/attendance/model/types.ts`의 `AttendanceStatus`는 `present | late | absent` 세 가지입니다. `App.tsx`, `InputPage`, `DashboardPage`, `ScoresPage`가 이 모델을 사용하고, 세션 식별자는 `sessionKey(week, activity, team)`으로 만든 `"w1|study|A팀"` 형태의 문자열 키입니다.
- `src/pages/attendance-internal-category/ui/InternalCategoryAttendancePage.tsx`는 **자체적으로** `AttendStatus`(`earlyLeave`, `excusedAbsent`, `remote`, `unexcusedLate`, `unexcusedAbsent`, `unmarked` 포함 9가지)를 정의하고 독립적인 목 데이터로 동작합니다. BASE/ADV/STUDY 세 페이지가 이 컴포넌트를 `category` prop으로 구분해 공유합니다.

출결 상태를 다루는 작업을 할 때는 어느 모델에 속한 화면인지 먼저 확인해야 합니다. 두 모델은 서로 연결되어 있지 않습니다.

`src/pages/attendance-internal-legacy/ui/InternalAttendanceManagePage.tsx`는 어디에서도 임포트되지 않는 구버전 화면입니다.

## 스타일

Tailwind CSS v4를 `@tailwindcss/vite` 플러그인으로 사용합니다. `postcss.config.mjs`는 의도적으로 빈 설정입니다.

`src/app/styles/index.css`가 `fonts.css` → `tailwind.css` → `theme.css` 순서로 임포트하는 구조이며, `tailwind.css`는 `source(none)`으로 자동 탐색을 끄고 `@source '../../**/*.{js,ts,jsx,tsx}'`로 스캔 범위를 명시합니다. 클래스가 적용되지 않는다면 이 `@source` 범위를 먼저 확인해야 합니다.

모서리는 종류마다 하나로 맞춥니다: 입력칸·버튼·드롭다운은 `rounded-sm`(4px), 표·카드·목록 상자는 `rounded-md`(6px), 팝업 창은 `rounded-lg`(8px)입니다. 완전히 둥근 `rounded-full`은 배지·프로필 사진에만 쓰고, 12px 이상(`rounded-xl`, `rounded-2xl`)은 쓰지 않습니다. 출결 화면(`src/pages/attendance-*`)과 `src/shared/ui`는 이 기준으로 맞춰져 있습니다.

`theme.css`에 `:root` CSS 변수(shadcn 계열 토큰과 `--sidebar-*`)가 정의되어 있고 `.dark` 블록도 있지만, 다크 모드 토글은 구현되어 있지 않습니다. 실제 화면은 대부분 Tailwind의 slate 계열 클래스를 직접 쓰며, 폰트는 Pretendard(`index.html`과 `fonts.css`에서 CDN으로 이중 로드)입니다.

## 참고 문서

설계·스펙·화면 정의 문서는 `docs/`에 있습니다. 어떤 문서가 무엇에 답하는지와 읽는 순서는 `docs/README.md`의 문서 지도를 따릅니다. 메뉴 구조를 바꿀 때는 `docs/ia/01-ia-strategy.md`, 권한을 다룰 때는 `docs/spec/06-system.md`(권한 정본)를 먼저 확인합니다.

`src/imports/pasted_text/`의 설계 근거 문서는 `docs/`로 옮겨졌습니다. `admin-ia.md`는 `docs/ia/02-ia-tree.md`, `admin-ia-strategy.md`는 `docs/ia/01-ia-strategy.md`, `recruitment-dashboard.md`는 `docs/spec/01-attendance-system.md`의 원본입니다. `recruitment-dashboard-1.md`는 `recruitment-dashboard.md`와 같은 파일입니다. 폴더는 Git에 남아 있지만 판단 근거로는 `docs/`의 문서를 씁니다. `guidelines/Guidelines.md`는 Figma가 넣어 둔 빈 템플릿이므로 참고 가치가 없습니다.

## 브랜치 관례

`README.md` "브랜치" 절이 기준입니다. AI 도구로 작업할 때 특히 지킬 것만 적습니다.

- 작업 브랜치는 최신 `dev`에서 만들고, 다른 작업 브랜치 위에 쌓지 않습니다(`main` ← `dev` ← 작업 브랜치 한 층).
- 리뷰 반영은 그 PR 브랜치에만 커밋합니다. 그 변경을 다른 작업 브랜치로 병합해 옮기지 않습니다.
- PR에 충돌이 표시되거나 `dev`의 새 변경이 필요할 때 `git fetch origin && git merge origin/dev`로 최신 `dev`를 작업 브랜치에 병합하고, 충돌을 푼 뒤 이어서 작업합니다. `git pull`은 개인 설정에 따라 rebase되거나 멈추므로 쓰지 않습니다. rebase와 강제 푸시는 쓰지 않습니다.
- 다음 일은 하기 전에 사용자에게 묻습니다: 작업 브랜치 위에 브랜치 만들기, 작업 브랜치끼리 병합하기, 강제 푸시, `main`·`dev`에 직접 커밋·푸시하기.
- 이슈 제목은 `[Type] [작업 이름] 할 일`, PR 제목은 `[Type] [작업 이름] 한 일` 형식입니다(`README.md` "이름 규칙"). 작업 이름은 WBS 티켓이면 티켓의 한국어 이름, 아니면 바뀌는 영역의 한국어 이름이고, 티켓 ID는 본문에 적습니다.
- 이슈는 `README.md` "이슈와 PR" 절의 기준에 맞을 때만 만듭니다. 리뷰 반영이나 작은 후속 작업으로 새 이슈를 만들지 않고, 같은 티켓 이슈가 있으면 그 이슈를 씁니다. 티켓 하나에 이슈 하나가 기본이며, 나눠야 할 것 같으면 운영진과 정하도록 사용자에게 알리고 나눈 이슈 번호는 진행 현황표에 모두 적습니다. 새 이슈가 필요해 보이면 만들기 전에 사용자에게 묻습니다.

## 작성 관례

- UI 문구와 커밋 메시지는 한국어를 사용하고, 식별자와 타입 이름은 영어를 사용합니다.
- 커밋 메시지는 `feat:`, `refactor:` 접두사를 사용하는 Conventional Commits 형식입니다.
- WBS 티켓 작업을 끝내면 같은 PR에서 `docs/03-wbs-fe.md` 진행 현황표의 그 티켓 행을 고칩니다. `현재 상태`를 바뀐 단계로 바꾸고, 완료 기준을 채웠으면 `완료`로 적습니다. GitHub 이슈 칸이 비어 있으면 이슈 번호도 적습니다.
  - 화면 티켓의 완료: 티켓 What의 핵심 기능마다 화면이 있음. 데이터가 목업·임시 API여도 됨(실제 API 연동은 별도)
  - 플랫폼 기반(PLT) 티켓의 완료: 티켓 Acceptance를 모두 충족함
- `tsconfig.app.json`에 `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`, `erasableSyntaxOnly`가 켜져 있습니다. 사용하지 않는 매개변수는 기존 코드처럼 `_onToggleRole`, `_sIdx`와 같이 밑줄 접두사를 붙여 처리하고, 타입 임포트는 반드시 `import type`으로 작성해야 합니다.
- 코드를 쓰고 고칠 때는 [`docs/04-code-style.md`](docs/04-code-style.md)의 규칙을 따릅니다. 이 파일과 그 문서가 다르면 그 문서를 따릅니다. 리뷰 코멘트와 PR 본문에서는 그 문서의 규칙 ID(`R7-1` 등)로 가리킵니다.

## 문서 작성 규칙

Notion 문서, PR·이슈 본문, 저장소 안 문서를 쓰거나 고칠 때 적용합니다. AI 도구에 문서 작성을 맡길 때도 이 절을 따르게 합니다.

- 문서만 읽고 이해할 수 있게 씁니다. 작성 당시 맥락(회의, 대화)을 모르는 팀원이 처음 읽어도 뜻이 통해야 합니다.
- 비유 표현을 쓰지 않습니다. 뜻 그대로의 말로 씁니다.
- 팀에서 만들어 붙인 말은 쓰지 않습니다. 써야 하면 무엇인지 풀어 씁니다. BOAZ 도메인 용어(기수, 트랙, BASE·ADV·스터디, HOST 계정 등)와 WBS 티켓 ID는 그대로 씁니다.
- 업계 표준 기술 용어는 그대로 씁니다(API, 스키마, 토큰, PR 등). 과하게 풀어 써서 산출물 이름이 사라지게 하지 않습니다.
- 작성자만 뜻을 아는 식별자를 쓰지 않습니다: 커밋 해시, 워크플로 실행 번호, 개인 GitHub 계정명. 팀원이 찾아갈 수 있는 대상(저장소·브랜치 이름, 파일 경로, PR·이슈 번호와 링크)은 써도 됩니다. 단, CI 장애·검증 기록처럼 추적이 목적인 기록에는 커밋 해시와 워크플로 실행 URL을 적을 수 있습니다.
- 담당은 실명 대신 역할로 씁니다. 예: 프론트엔드 담당, 운영진
- 날짜는 `2026-09-30` 형식의 절대 날짜로 씁니다. "다음 주", "금일" 같은 상대 표현을 쓰지 않습니다.
- 영어 설정 이름은 무엇을 하는 설정인지 한국어로 풀고, 필요하면 괄호에 원래 이름을 적습니다. 예: 관리자에게도 규칙 적용(enforce admins)
- PR·이슈 본문은 저장소 템플릿(`.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/`)의 섹션 이름과 순서를 그대로 지킵니다. 템플릿이 내용이 없으면 삭제하라고 안내한 섹션만 지울 수 있습니다. 템플릿에 없는 섹션을 만들지 않고, 문서 작업 중에 템플릿 파일 자체를 고치지 않습니다.
- 연결된 Notion 티켓이 있으면 템플릿의 첫 섹션(개요·목적 등) 안에 링크를 적습니다.
- 고치지 않는 것: 회의 발언 기록 원문, 외부 자료 인용, 코드 블록, 다른 문서가 링크하는 파일·폴더 이름

## 협업 규칙

브랜치·이슈·PR·리뷰는 engineering-playbook을 따른다.

- 공통: conventions/issue-pr.md, conventions/git.md, conventions/code-review.md
- 이 저장소의 차이: conventions/repos.md의 frontend_admin 행
- 이슈 생성: engineering-playbook 저장소의 tools/new-issue.sh(playbook을 클론해 실행, 필수 6값), PR은 Closes 1개
- AI 도구 사용: conventions/ai-usage.md
  이 저장소 고유 규칙(여기에만 둠):
- 커밋: `type: 설명 (#이슈번호)`(type은 feat fix docs style refactor test chore ci build perf revert), 훅 없음
- PR 저장소별 확인: lint·format·check-types·build 4종 통과, UI 변경 시 전후 화면

## GitHub 이슈 생성 규칙 (BOAZ-website 공통)

사람과 AI 도구가 이 저장소에 이슈를 만들 때 따르는 규칙. 기준 문서는 engineering-playbook `conventions/issue-pr.md` "분류 방식"과 "분류 기준"이다.

- 이슈는 `gh issue create`가 아니라 engineering-playbook의 `tools/new-issue.sh`로 만든다. 필수 값 6개(Assignee, 작업 종류 라벨, Type, Priority, 보드 편입, Project)를 한 번에 지정하고, 하나라도 빠지면 이슈를 만들지 않는다. 로컬 클론 기준 경로는 `../engineering-playbook/tools/new-issue.sh`이고 `gh auth refresh -s project` 권한이 필요하다.
  ```bash
  bash ../engineering-playbook/tools/new-issue.sh -R <저장소> -t "[Type] 내용" -P <Urgent|High|Medium|Low> -j "<Project 값>" -b body.md [-p 상위이슈]
  ```
- 이유: 이슈 검사 워크플로(repo-rule-keeper)의 토큰은 조직 보드 필드를 쓸 수 없어 누락 알림만 남긴다. 값은 이슈를 만들 때 넣어야 한다.
- 작업 종류 라벨과 Type: 제목 접두어로 정해진다. `[Feat]`는 Feature, `[Fix]`·`[Hotfix]`는 Bug, 나머지(`[Docs]`·`[Refactor]`·`[Style]`·`[Test]`·`[Chore]`)는 Task.
- Priority: 아래 기준으로 정하고, 애매하면 PM에게 묻는다.
  - `Urgent`(긴급): 장애나 모집·운영이 막힌 경우만
  - `High`(높음): 이번 스프린트 목표. 중요성과 시급성이 둘 다 높음
  - `Medium`(중간): 다음 스프린트 대상. 중요성과 시급성 중 하나만 높거나 둘 다 중간
  - `Low`(낮음): 여유가 있을 때. 둘 다 낮음
- Project(보드 "BOAZ-website project"의 필드): 이 저장소 기본값은 관리자 페이지 개발. 배포·CI/CD·운영 작업은 SRE & 장애 대응이고, 판정 순서는 기준 문서의 판정 표를 따른다.
- 보드 편입: 스크립트가 함께 처리한다. 이미 만든 이슈에 값이 비어 있으면 `-r <이슈 번호>`로 남은 값만 채운다.
- 작업이 PR 여러 개로 나뉘면 `-p <상위 이슈 번호>`로 하위 이슈를 만들고, PR마다 이슈 하나를 `Closes`로 닫는다.
