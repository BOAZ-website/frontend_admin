# BOAZ Admin Frontend 협업 컨벤션

```text
이슈 생성 → 브랜치 생성 → 작업 → 로컬 검사 4종 → PR(dev) → 리뷰 → 병합 → 브랜치 삭제
```

## 이름 규칙

| 대상      | 형식                       | 예시                                                 |
| --------- | -------------------------- | ---------------------------------------------------- |
| 이슈 제목 | `[Type] [작업 이름] 할 일` | `[Feat] [출결 점수 집계] 최종 집계 엑셀 내보내기`    |
| 브랜치    | `type/#이슈번호-영문-설명` | `feat/#12-attendance-export`                         |
| 커밋      | `type: 설명 (#이슈번호)`   | `feat: 출결 현황 표에 엑셀 내보내기 버튼 추가 (#12)` |
| PR 제목   | `[Type] [작업 이름] 한 일` | `[Feat] [출결 점수 집계] 최종 집계 엑셀 내보내기`    |

- 브랜치·커밋의 type은 아래 표의 값만, 소문자로 씁니다. 이슈·PR 제목의 `[Type]`은 engineering-playbook `conventions/issue-pr.md` "제목"의 9종(`[Feat]` `[Fix]` `[Hotfix]` `[Docs]` `[Refactor]` `[Style]` `[Test]` `[Release]` `[Chore]`)이며 `ci`·`build`·`revert`는 `[Chore]`, `perf`는 `[Refactor]`로 씁니다. 이슈·브랜치·PR은 같은 종류를 씁니다. 커밋은 커밋마다 그 변경에 맞는 type을 씁니다.
- **작업 이름**은 그 일이 속한 단위를 한국어로 씁니다. 이슈 제목과 PR 제목에 같은 작업 이름을 씁니다.
  - WBS 티켓이면 `docs/03-wbs-fe.md`의 티켓 제목에서 한국어 이름을 그대로 씁니다. 예: `SYS-ACC` → `운영진 계정 관리`, `ATT-SUM` → `출결 점수 집계`. `SYS-ACC` 같은 티켓 ID는 제목에 쓰지 않고 이슈 본문 첫 섹션에 적습니다.
  - WBS 티켓이 아니면 바뀌는 영역을 한국어로 씁니다. 예: `[docs][협업 규칙] 작업 브랜치를 dev에서 만드는 규칙 보강`, `[fix][로그인] 새로고침하면 로그아웃되는 문제`
- **할 일·한 일**은 무엇을 하는지 구체적으로 씁니다. "기능 구현", "수정", "UI 개선"처럼 무엇인지 알 수 없는 말만 쓰지 않습니다.
- 브랜치·커밋·PR에는 반드시 이슈 번호를 넣습니다. 커밋 형식은 `npm ci` 때 설치되는 lefthook `commit-msg` 훅이 검사합니다.
- 브랜치 설명은 영어 소문자와 하이픈(`-`)만 씁니다. 이슈·커밋·PR 설명은 한국어로 씁니다.
- 긴급 수정 브랜치는 `hotfix/#이슈번호-영문-설명` 형식입니다. 예: `hotfix/#21-login-session-expired`. 긴급 수정의 이슈·PR 제목은 `[Hotfix]`를 쓰고, 위 표에 `hotfix`가 없으므로 커밋 type만 `fix`를 씁니다.

## type

| type       | 사용하는 경우                            |
| ---------- | ---------------------------------------- |
| `feat`     | 새 기능, 새 화면, 화면 디자인 추가       |
| `fix`      | 버그 수정, 기존 화면 디자인 수정         |
| `refactor` | 동작 변화 없는 코드 구조 개선            |
| `docs`     | 문서 작성·수정                           |
| `chore`    | 설정, 템플릿, 의존성 등 기타 작업        |
| `style`    | 코드 포맷 변경 (화면 디자인 변경이 아님) |
| `test`     | 테스트 추가·수정                         |
| `ci`       | GitHub Actions 등 CI 설정                |
| `build`    | 빌드 설정, 패키지 구성                   |
| `perf`     | 성능 개선                                |
| `revert`   | 이전 커밋 되돌리기                       |

## 브랜치

- `main`과 `dev`에 직접 커밋하지 않습니다.
- 작업 브랜치는 최신 `dev`에서 만듭니다. 긴급 수정만 `main`에서 만듭니다.
- 긴급 수정은 `main`에 병합한 뒤 최신 `dev`에서 만든 `hotfix/back-merge-main-into-dev` 브랜치로 `dev`에도 PR을 올립니다(engineering-playbook `conventions/git.md` "작업 브랜치·hotfix 역머지·충돌 해결").

아래 명령은 bash(Git Bash, macOS 터미널)와 PowerShell 7 이상용입니다. Windows에 기본으로 깔린 Windows PowerShell 5.1은 `&&`를 지원하지 않으므로 그 아래 `powershell` 블록을 씁니다(engineering-playbook `conventions/git.md`).

```sh
# 받을 브랜치를 명시해 fetch 설정과 관계없이 origin/dev를 갱신하고, 받기에 실패하면 멈춥니다(engineering-playbook conventions/git.md)
git fetch origin +refs/heads/dev:refs/remotes/origin/dev && git switch --no-track -c 'feat/#12-attendance-export' origin/dev
# 처음 푸시할 때 원격 브랜치를 만들고 연결합니다
git push -u origin 'feat/#12-attendance-export'
```

```powershell
# Windows PowerShell 5.1: 받기에 실패하면 브랜치를 만들지 않습니다
git fetch origin +refs/heads/dev:refs/remotes/origin/dev; if ($LASTEXITCODE -eq 0) { git switch --no-track -c 'feat/#12-attendance-export' origin/dev }
git push -u origin 'feat/#12-attendance-export'
```

브랜치는 `main` ← `dev` ← 작업 브랜치 한 층으로만 둡니다. 긴급 수정만 예외로 `main` ← `hotfix/*` 한 층입니다.

- 다른 작업 브랜치 위에 작업 브랜치를 만들지 않는 것이 기본입니다. 앞 PR 위에 쌓는 작업은 engineering-playbook `conventions/git.md` "작업 브랜치·hotfix 역머지·충돌 해결"의 예외 조건을 지킬 때만 합니다.
- PR 하나에는 이슈 하나의 변경만 담습니다. 다른 이슈의 커밋이 PR에 섞이지 않게 합니다.
- PR에 충돌이 표시되거나 `dev`의 새 변경이 작업에 필요할 때만, 최신 `dev`를 내 작업 브랜치에 병합하고 충돌을 푼 뒤 이어서 작업합니다. rebase와 강제 푸시는 하지 않습니다.
- 리뷰를 반영할 때는 그 PR 브랜치에 커밋을 더합니다. 그 변경을 다른 작업 브랜치에 병합하지 않습니다.
- 병합이 끝난 작업 브랜치는 지웁니다.

```sh
git switch 'feat/#12-attendance-export'
# 개인 pull·merge 설정과 관계없이 받은 뒤 병합만 하고, 받기에 실패하면 멈춥니다(engineering-playbook conventions/git.md)
git fetch origin +refs/heads/dev:refs/remotes/origin/dev && git merge --ff origin/dev
# 충돌이 나면 파일을 고친 뒤: git add <파일> && git commit
git push
```

```powershell
# Windows PowerShell 5.1: 받기에 실패하면 병합하지 않습니다
git switch 'feat/#12-attendance-export'
git fetch origin +refs/heads/dev:refs/remotes/origin/dev; if ($LASTEXITCODE -eq 0) { git merge --ff origin/dev }
git push
```

## 이슈와 PR

- 이슈와 PR은 템플릿(`.github/ISSUE_TEMPLATE/task.yml`, `.github/PULL_REQUEST_TEMPLATE.md`)의 섹션 이름과 순서를 그대로 지킵니다.
- 이슈는 작업 단위로만 만듭니다.
  - WBS 티켓 하나에 이슈 하나를 만드는 것이 기본입니다. 그 티켓 이슈가 이미 있으면 새로 만들지 않고 그 이슈에 이어서 작업합니다.
  - 티켓이 커서 나눠야 하면 운영진과 정한 뒤 나눕니다. 같은 작업 이름으로 이슈를 나누고 제목의 할 일로 구분하며, `docs/03-wbs-fe.md` 진행 현황표의 GitHub 이슈 칸에는 나눈 이슈 번호를 모두 적습니다. 예: `[feat][운영진 계정 관리] 운영진 지정 실제 API 연결`, `[feat][운영진 계정 관리] 계정 발급 실제 API 연결`
  - WBS 티켓이 아닌 일은 따로 리뷰받아야 할 만큼의 작업(버그 수정, 문서·설정 정비)일 때만 이슈를 만듭니다.
  - 다음은 이슈를 만들지 않습니다: PR 리뷰 반영(그 PR에서 고칩니다), 문구·오타 몇 줄 수정(관련 PR에 함께 넣습니다), 같은 티켓 안의 작은 하위 작업(티켓 이슈의 완료 조건 체크리스트로 관리합니다).
  - 문구·오타 수정을 함께 넣을 관련 PR이 없으면 이슈를 만듭니다. 브랜치·커밋·PR에 이슈 번호가 있어야 하기 때문입니다.
- 일반 PR은 `dev`를 대상으로 만듭니다. `main` 대상 PR은 릴리즈(`dev` → `main`)와 긴급 수정만 만듭니다.
- PR 하나 = 이슈 하나. PR 본문에 `Closes #번호` 1개로 연결합니다. 작업이 PR 여러 개로 나뉘면 하위 이슈로 나누고 PR마다 하위 이슈 하나를 닫습니다. `Refs`는 쓰지 않습니다(engineering-playbook `conventions/issue-pr.md` "PR 제목과 이슈 연결").
- 기본 브랜치가 `dev`이므로, `Closes #번호`로 연결한 PR이 `dev`에 병합되면 이슈가 자동으로 닫힙니다. `dev`가 아닌 브랜치로 병합한 PR은 이슈가 닫히지 않으니 직접 닫습니다.

## 공용 dev 서버에 연결하기

> 공용 dev 서버는 아직 열리지 않았습니다(BOAZ-website/product-infra#349). 열리기 전에 아래처럼 설정하면 모든 요청이 실패하므로 임시 API로 개발합니다.

`.env.local`에 `DEV_API_PROXY_TARGET=https://dev.bigdataboaz.com`을 넣고 `npm run dev`를 실행합니다. 개발 서버가 `/api` 요청을 dev 서버로 넘기므로 새로고침해도 로그인이 유지되고, 임시 API는 꺼집니다. 운영 서버 주소를 넣으면 개발 서버가 시작되지 않습니다. 임시 API로 돌아가려면 `DEV_API_PROXY_TARGET`과 `VITE_API_BASE_URL`을 모두 비웁니다. `VITE_API_BASE_URL`이 남아 있으면 그 주소로 직접 요청합니다.

로그인에는 임시 API 계정이 아니라 dev 서버에 만들어 둔 관리자 계정을 씁니다.

Safari는 `http://localhost`에서 Secure 쿠키를 저장하지 않을 수 있어 Chrome을 권합니다(Safari 동작은 확인하지 않았습니다).

## 개발 모드에서 반기 넘겨 보기

`npm run dev`로 띄우고 `VITE_API_BASE_URL`과 `DEV_API_PROXY_TARGET`을 모두 비워 두면 임시 API가 응답합니다. 이때 화면 오른쪽 아래에 개발용 시나리오 버튼이 나옵니다. 누르면 패널이 열리고 X나 Esc로 닫습니다. 버튼이나 패널 머리줄을 누른 채 끌면 놓은 곳에서 가까운 화면 모서리로 옮겨집니다(키보드는 패널의 옮기기 버튼). 열림 상태와 위치는 새로고침해도 남습니다.

- 시나리오를 고르면 업무상 오늘과 임시 DB를 그 시점 모양으로 바꿔 새로고침합니다. 시나리오 목록은 `src/shared/db/devScenarios.ts`에 있습니다.
- 임시 DB의 SQL은 `db/`에 영역별로 나뉘어 있습니다(반기 season, 회원 member, 점수 규칙 score-rule, 출결 그룹 group, 운영진 계정 admin, 옛 출결 attendance, 백엔드 ERD 출결과 스터디 study, 그 표에 담은 ADV 출결 adv-attendance, 모집과 서류 평가 recruiting, 콘텐츠 content, 감사 로그 audit-log, 행사 event). 영역마다 스키마 `<영역>-schema.sql`, 시드 `<영역>-seed.sql`, 개발용 시드 `<영역>-seed-dev.sql`이 있고(없는 영역도 있음), 읽는 순서는 `src/shared/db/sqlFiles.ts`가 정합니다.
- 회원 정보는 백엔드 ERD처럼 표 두 개로 나뉩니다. `member`는 동아리원 명단이고 API의 `member_id`가 이 표의 id입니다. `users`는 소셜 로그인 계정이고, 28기부터 승격한 회원만 `member.source_user_id`로 이어집니다. `member_history`는 팀에 넣을 때의 기수와 부문을 남기는 임시 DB 전용 표입니다.
- 임시 DB는 시나리오마다 따로 브라우저(IndexedDB)에 저장됩니다. 다른 시나리오를 보고 돌아와도 그 시나리오에서 바꾼 데이터가 남습니다. `db/` 아래 SQL 파일이 바뀌면 저장본을 버리고 시드로 다시 시작합니다.
- "지금 시나리오를 처음 상태로"는 지금 시나리오의 저장본만 지웁니다.
- 탭의 시나리오와 업무상 오늘은 탭을 연(새로고침한) 때의 값입니다. 다른 탭에서 시나리오를 바꿔도 이 탭의 날짜, 저장, 초기화는 그대로이고, 새로 연 탭은 마지막으로 고른 시나리오로 시작합니다.
- 저장이나 저장본 읽기에 실패하면 패널(접혀 있으면 버튼)에 표시됩니다. 읽기에 실패해 시드로 시작한 탭은 저장하지 않으며, 새로고침해 다시 읽거나 "처음 상태로"로 저장본을 지워야 다시 저장합니다.
- 탭이 서비스 워커에 연결되지 않으면(강력 새로고침 등) 시작할 때 알려 줍니다. 일반 새로고침을 하면 연결됩니다.
- 29기 모집 공고의 접수 기간과 일정은 업무상 오늘에 맞춰 옮깁니다. 26-2 반기 시나리오에서는 아직 접수 전이고(28기 공고와 겹치지 않게), 실제 오늘과 새 반기 시작에서는 접수 중(시작이 10일 전)입니다.
- 날짜가 있는 시나리오는 그 날짜 뒤의 시드 감사 로그와 스터디 회차, 출결, 제출을 지우고, 그 뒤 행사는 예정으로 둡니다. BASE와 ADV 출결은 날짜와 관계없이 시드 그대로입니다.
- 패널의 "경우 바로가기"는 지금 시나리오에서 보이는 경우(검토 대기 제출, 13회차 진행 중, 병행 감점 등)를 모은 목록입니다. 누르면 새로고침해 그 화면을 엽니다. BASE·ADV·스터디 출결 관리는 반기, 방학·학기, 그룹, 회차까지(ADV는 그 반기의 ADV 기수로), 점수 집계는 반기, 탭, 활동까지 맞춥니다. 행사 출결은 화면까지만 열리므로 항목에 적힌 반기와 행사를 직접 고릅니다. 목록은 `src/shared/db/devCases.ts`에 있고, 시드의 그룹이나 회원을 바꾸면 함께 고칩니다(`tests/devCases.test.ts`가 검사).
- 날짜가 없는 시나리오(실제 오늘, 정정 제출 승인 대기, 모집 마감일, 모집 마감 다음 날)는 실제 날짜가 바뀌면 새로 만들어집니다. 그 시나리오에서 바꾼 데이터는 그날까지만 남습니다. 자정을 넘겨 열어 둔 탭은 연 날짜를 업무상 오늘로 계속 쓰고, 새로고침하면 새 날짜의 처음 상태가 됩니다.
- 시나리오 처리(새 반기 시작의 26-2 종료, 27-1 시작)는 감사 로그에 남지 않습니다. 감사 로그로 반기 전환을 확인하려면 "반기 종료 직후"에서 화면으로 직접 처리합니다.

| 시나리오            | 업무상 오늘 | 임시 DB                                     | 쓰는 경우                                         |
| ------------------- | ----------- | ------------------------------------------- | ------------------------------------------------- |
| 실제 오늘           | 실제 오늘   | 시드 그대로, 29기 모집 중                   | 처음 상태 확인                                    |
| 정정 제출 승인 대기 | 실제 오늘   | 분석 부문 A조 방학 2회차를 검토 대기로 바꿈 | 정정 사유를 받는 승인                             |
| 방학 스터디 종료일  | 2026-08-23  | 시드 그대로                                 | 방학 회차가 모두 승인된 상태, 학기 스터디 시작 전 |
| 학기 스터디 시작일  | 2026-09-07  | 시드 그대로                                 | 학기 그룹 설정, 첫 회차 입력                      |
| 휴동 주             | 2026-09-30  | 시드 그대로                                 | 쉬는 주 표시와 그 주 출결 화면                    |
| 반기 진행 중        | 2026-11-02  | 시드 그대로                                 | 진행 반기의 출결 입력, 13회차 스터디 진행 중      |
| 반기 마지막 주      | 2026-12-10  | 시드 그대로                                 | 아직 반기를 끝낼 수 없는 상태                     |
| 반기 종료 직후      | 2026-12-14  | 시드 그대로                                 | 반기 종료와 다음 반기 확정                        |
| 새 반기 시작        | 2027-01-04  | 26-2 종료, 27-1(28기 BASE, 27기 ADV) 진행   | 기수가 바뀐 명단, 그룹, 첫 출결, 방학 스터디 시작 |
| 모집 마감일         | 실제 오늘   | 29기 접수가 오늘 23:59:59 마감              | 마감 당일 공고 상태                               |
| 모집 마감 다음 날   | 실제 오늘   | 29기 접수가 어제 끝남                       | 공고 상태, 서류 평가                              |

시드의 반기: 24-2·25-1·25-2·26-1 종료, 26-2(27기 BASE·26기 ADV) 진행, 27-1(28기 BASE·27기 ADV) 준비. 출결 화면에서 반기를 바꾸면 반기마다 다른 예시가 보입니다. 25-2는 대체로 잘 끝난 반기, 26-1은 미이수와 감점이 많은 반기, 26-2는 처리 상태를 종류별로 모은 반기입니다. 24-2와 25-1은 점수 규칙의 적용 반기를 보이려고 넣은 것이라 명단이 비어 있습니다. 운영진은 대표진 3명, 차기대표진 3명, 서비스운영팀장, 서비스운영팀·운영지원팀·기획팀·대외협력팀·디자인팀·자료연구팀 팀원으로 실제 조직과 같은 구성이고, 이름은 모두 예시입니다.

반기를 넘겨 시험하는 순서:

1. 시나리오를 "반기 종료 직후"로 고릅니다.
2. 반기 관리에서 26-2를 끝내고 27-1을 시작합니다.
3. 바로 다음 반기 화면을 보려면 "새 반기 시작"을 고릅니다(같은 처리를 미리 해 둔 시나리오).
4. 27-1 명단 등록 → 그룹 만들기 → 스터디장 계정으로 출결 입력 → 운영진 승인 → 점수 확인 순서로 진행합니다.
5. 26-2가 조회만 되는지, 27-1 명단·점수에 26-2 데이터가 섞이지 않는지 확인합니다.

같은 흐름을 `tests/semesterFlow.test.ts`가 임시 API로 검사합니다.

## PR 전 로컬 검사

아래 4개 명령을 모두 통과해야 PR을 만듭니다. 하나라도 실패하면 병합하지 않습니다.

```sh
npm run lint
npm run format:check
npm run check-types
npm run build
```

## 템플릿 바로가기

| 템플릿 | 작성하기                                                                                      | 원본                                                         |
| ------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 이슈   | [새 이슈 만들기](https://github.com/BOAZ-website/frontend_admin/issues/new?template=task.yml) | [task.yml](.github/ISSUE_TEMPLATE/task.yml)                  |
| PR     | [dev 대상 PR 만들기](https://github.com/BOAZ-website/frontend_admin/compare/dev...)           | [PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md) |

PR 템플릿은 PR을 만들 때 본문에 자동으로 채워집니다. "dev 대상 PR 만들기"에서 비교할 작업 브랜치를 고르면 됩니다.

## 라이선스

Copyright 2026 BOAZ contributors

이 저장소의 코드는 [Apache-2.0](./LICENSE)으로 배포합니다. BOAZ 이름·로고·캐릭터·사진은 이 라이선스에 포함되지 않으며, 대상 경로는 [TRADEMARKS.md](./TRADEMARKS.md)에 있습니다.
