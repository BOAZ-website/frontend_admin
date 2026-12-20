# 관리자 페이지 FE WBS — 프론트엔드 실행 계획

| 기준 커밋 | 최종 갱신 | 운영 주체 | 표기 규칙 |
| --- | --- | --- | --- |
| `a590150` | 2026-10-15 | 프론트엔드 | [`01-wbs.md`](01-wbs.md) |

> [`01-wbs.md`](01-wbs.md)(FE·BE 통합 WBS)에서 FE 몫만 뽑아 GitHub 이슈·노션 티켓 단위로 옮긴 문서다. 기능 ID의 정의는 [`spec/`](spec/README.md) 기능명세서에 있다.

---

## 이 문서의 규칙

- [`01-wbs.md`](01-wbs.md)에서 **FE 담당 기능 ID만** 뽑아 정리한 문서다. 담당이 `FE`이거나 `FE + BE`인 기능 ID의 FE 몫만 다룬다. BE 전용 기능 ID는 각 티켓의 "제외(BE 몫)"에 이름만 남긴다.
- **티켓 1개 = GitHub 이슈 1개 = 노션 티켓 1개.** 티켓 키는 통합 WBS와 같은 키를 쓴다(예: `REC-POST`). BE 저장소 이슈도 같은 키를 쓰면 한 티켓의 FE·BE 진행을 함께 볼 수 있다.
- GitHub 이슈 제목: `[Feat] <티켓 키> <티켓 이름>` (예: `[Feat] REC-POST 모집 공고 관리`). 이슈 본문 첫 섹션에 노션 티켓 링크를 적는다.
- 커밋·PR은 이슈 하나만 참조한다. 여러 티켓을 한 PR에 섞지 않는다.
- 각 티켓은 Why(왜 하는가) / What(무엇을 만드는가) / Acceptance(완료 조건) 순서로 쓴다.
- 디자인 확정 티켓(`*-DSN`, 담당 디자인 + PM)과 BE·인프라 전용 티켓(`SYS-AUTH`, `ATT-CORE`, `ATT-API`)은 이 문서에서 제외한다. FE 티켓의 선행 칸에만 등장한다.

### 현재 상태 표기 (2026-10-15 코드 기준)

| 표기 | 뜻 |
| --- | --- |
| 없음 | 화면이나 기반 코드가 없음 |
| 목업 | 화면은 있으나 데이터가 코드에 직접 들어 있음 (`INITIAL_*` 상수 등) |
| 임시 API | `src/shared/api/mock/`의 가짜 API와 브라우저 안 임시 DB(sql.js)로 동작. 실제 서버 연결 없음 |
| 일부 | 기반 코드 일부만 있음 |
| 완료 | 화면 티켓: What의 핵심 기능마다 화면이 있음. 괄호는 데이터 단계(목업·임시 API). 실제 API 연동은 별도. 플랫폼 기반(PLT) 티켓: Acceptance를 모두 충족함 |

실제 백엔드 API에 연결된 화면은 2026-10-15 기준 0개다.

2026-12-12 진행 현황표 기준 FE 티켓 43개 중 완료 14개(리크루팅 4, 서류 평가 2, 출결 2, 시스템 3, 콘텐츠 3), 진행 중 19개(임시 API 11, 일부 7, 목업 1), 시작 전 10개. 판정은 What의 핵심 기능 화면 유무이고, 근거는 노션 FE 티켓 문서에 있다. "남은 FE 작업" 칸은 실제 API 연동을 빼고 남은 화면 작업만 적는다.

---

## 티켓 총괄

| Epic | FE 티켓 | 개수 | 마일스톤 |
| --- | --- | --- | --- |
| Epic 0 플랫폼 기반 | PLT-DEPLOY · ROUTER · STATE · SESSION · CLIENT · QUERY · STATUS-UI · ERRMSG · FORM · CONFIRM · PILOT · TEST · MONITOR | 13 | M0 (2026-11-02) |
| Epic 1 리크루팅 | REC-POST · REC-QST · REC-PRV · REC-CSV · REC-ALM | 5 | M1 · M3a |
| Epic 2 서류 평가 | EVL-DASH · EVL-ALL · EVL-PROM · EVL-DEL | 4 | M2 · M3a |
| Epic 3 출결 | ATT-ROSTER · ATT-GROUP · SET-RULE · ATT-LDR · ATT-ADV · ATT-STD · ATT-BASE · ATT-EVT · ATT-VIEW · ATT-SUM · ATT-TL | 11 | M4 · M5 |
| Epic 4 시스템·계정 | SYS-GATE · SYS-ACC · SYS-PERM · SYS-MEM · SYS-SEM · SYS-LOG | 6 | M2 · M4 · M6 · M7 이후 |
| Epic 5 콘텐츠 | CNT-FAQ · CNT-ARC · CNT-REV · CNT-CUR | 4 | M0 · M7 |
| **합계** | | **43** | |

### 진행 현황표

GitHub 이슈와 노션 링크는 생성 시 채운다.

| 티켓 | 현재 상태 | 마일스톤 | GitHub 이슈 | 노션 | 남은 FE 작업 |
| --- | --- | --- | --- | --- | --- |
| PLT-DEPLOY | 없음 | M0 | #28 |  | 티켓 전체(본문 What·Acceptance 참고) |
| PLT-ROUTER | 없음 | M0 |  |  | 티켓 전체(본문 What·Acceptance 참고) |
| PLT-STATE | 없음 | M0 |  |  | 티켓 전체(본문 What·Acceptance 참고) |
| PLT-SESSION | 임시 API | M0 | #57 |  | 실제 로그인, 토큰 보관·재발급, `/me` 권한 목록 컨텍스트. 지금은 임시 API 세션(새로고침 뒤 저장한 아이디로 되살림) |
| PLT-CLIENT | 일부 | M0 |  |  | 인증 헤더, 401 응답 시 토큰 재발급 후 재시도, 응답 봉투(status·data) 해제. 오류 본문을 `code` 키로 읽고 있어 백엔드 `error_code`와 맞춰야 함. 회원 ID(`member_id`)를 임시 DB처럼 문자열로 보내고 있어, 백엔드(ADMIN-02 등은 숫자만 받음)에 맞춰 숫자로 바꿔야 함. |
| PLT-QUERY | 없음 | M0 |  |  | 티켓 전체(본문 What·Acceptance 참고) |
| PLT-STATUS-UI | 일부 | M0 |  |  | 로딩·빈 상태 공용 컴포넌트, 지정 화면 적용 |
| PLT-ERRMSG | 일부 | M0 |  |  | 에러 코드별 한글 메시지 표, 등록되지 않은 코드 처리 |
| PLT-FORM | 일부 | M0 |  |  | 공통 검증, 페이징, 명단 CSV 검증(행 번호 오류 표시·전체 취소. 전화번호 형식 오류 행의 건너뛰기와 행 번호 표시는 #201에서 완료), 지정 화면 공통 적용 |
| PLT-CONFIRM | 없음 | M0 |  |  | 티켓 전체(본문 What·Acceptance 참고). 선행: BOAZ-website/design-system#91(COMPONENT-25 Modal) |
| PLT-PILOT | 없음 | M0 |  |  | 티켓 전체(본문 What·Acceptance 참고) |
| PLT-TEST | 일부 | M0 |  |  | `package.json`에 테스트 실행 스크립트 추가, PR CI에 테스트 단계 추가. 기존 테스트 실패는 #54에서 정리함(실패 0개). |
| PLT-MONITOR | 없음 | M0 |  |  | 티켓 전체(본문 What·Acceptance 참고) |
| REC-POST | 완료 (임시 API) | M1 | #90, #182, #194 | 등록 | 삭제 확인을 공용 확인 모달로 교체(PLT-CONFIRM, 선행 BOAZ-website/design-system#91), 전형 단계 가변 여부(REC-API-2) |
| REC-QST | 완료 (임시 API) | M1 | #90, #194, #215 | 등록 | 표 형식 문항 정의 UI 확정(QST-06, REC-API-4는 백엔드 `TABLE` 유형 지원으로 해소), 순서 일괄 변경(QST-05, 선행 BOAZ-website/backend#270), 삭제 확인을 공용 확인 모달로 교체(PLT-CONFIRM) |
| REC-PRV | 완료 (목업) | M1 |  | 등록 | 미리보기에 임시 저장·최종 제출 버튼이 보이는 문제(명세는 제출 버튼 없음), 글자 수 표시(현재 0 고정) |
| REC-CSV | 완료 (목업) | M3a | #194 | 등록 | `term`·`decision` 선택과 요청·성공 안내(현재 고정 2행 목업), 파일 받기는 BOAZ-website/backend#291 뒤(그 전에는 S3 콘솔) |
| REC-ALM | 일부 (임시 API) | M1 | #90, #194 | 등록 | 개별 삭제·관심 분야 필터·이름·연락처 표시·양식 서버 저장(ALM-03)은 백엔드 API·데이터가 없어 보류(관리자 API는 전체 조회·전체 삭제, 값은 이메일·신청 일시뿐). 양식은 localStorage 유지 |
| EVL-DASH | 목업 | M2 | #69 | 등록 | 기수 단위 판정 확정과 잔여 명단(DASH-06, 백엔드 API 없음), 일반 운영진의 본인 트랙 지원자만 조회, 평가자("내 평가")를 로그인 계정과 연결(현재 목 평가자 id 1 고정) |
| EVL-ALL | 완료 (목업) | M2 |  | 등록 | 작성 중 지원서의 평가 버튼 숨김, 작성 중 인원 집계(현재 제출 완료만 셈) |
| EVL-PROM | 완료 (목업) | M3a |  | 등록 | 실패 명단 표시(현재 실패 목록이 항상 비어 있음), "되돌릴 수 없음" 안내 문구 |
| EVL-DEL | 없음 | M3a |  |  | 티켓 전체(본문 What·Acceptance 참고) |
| ATT-ROSTER | 임시 API | M4 | (#30 닫힘) · #83 | 등록 | 개별·CSV 등록(ROS-02), 그룹 속성(멘멘·스터디·팀·병행·비고, ROS-03), 행사 참여 상태·임의 컬럼·변경 이력(ROS-04~06), 그룹 필터 |
| ATT-GROUP | 임시 API | M4 | (#18 닫힘) · #52 | 등록 | 스터디 총 횟수 입력(GRP-02 필수값)과 정정(GRP-07). HOST 계정은 회원에 묶어 계정이 없는 장에게만 발급하고, 팀장 변경·팀 삭제·반기 전환 때 서버가 정리한다(#52, 회수 전용 화면은 두지 않음). |
| SET-RULE | 임시 API | M4 · M5 | (#18 닫힘) | 등록 | 규칙 변경 이력. 행사 점수 예외(RULE-04)는 협의 대기. 점수 규칙 활성화·삭제는 API 함수만 있고 화면 호출 없음. Term 설정(RULE-01)과 무효 주차 지정(RULE-02)은 SYS-SEM으로 옮김(2026-11-03). |
| ATT-LDR | 임시 API | M4 | (#18 닫힘) · #53 | 등록 | 반려 사유 표시와 재제출(LDR-05), `확인 대기` 상태. 담당 그룹 판정(본인이 팀장인 진행 중 그룹, 마감 주차, ADV 팀장 입력 시작 주차)은 임시 API가 한다(#53). ADV 팀장 입력 시작 주차는 반기마다 4주차로 들어가고, 고치는 화면은 아직 없다. |
| ATT-ADV | 임시 API | M4 | (#18 닫힘) | 등록 | 인증 확인·반려와 사유 입력(ADV-02, 코드에서 "반려" 0건) |
| ATT-STD | 임시 API | M4 | (#18 닫힘), #174, #177, #178, #242 | 등록 | 인증 확인·반려(STD-03), 총 회차 기반 그리드와 "주차"를 "회차"로 바꾸는 표기(#178), 스터디 생성·팀 설정 창을 그룹 API(ATT-25~32)로 옮기고 27-1 스터디·ADV 개발용 데이터를 넣음(#177). 그룹 목록의 ATT-24 한 번 조회는 #178. 출석률·판정(STD-05)은 점수 현황 표 3개로 임시 API에 반영함(#174) |
| ATT-BASE | 완료 (임시 API) | M5 | (#18 닫힘) | 등록 | 무효 주차 입력 차단(SET-RULE과 연동), 방학 주차 구분 기준 확인(코드 8주, 명세 7주) |
| ATT-EVT | 완료 (임시 API) | M5 | (#18 닫힘) | 등록 | 삭제 확인 문구에 참가자 수 표시, 선발 취소 대상 표시 |
| ATT-VIEW | 없음 | M5 |  |  | 티켓 전체(본문 What·Acceptance 참고) |
| ATT-SUM | 임시 API | M5 | (#18 닫힘), #243, #266 | 등록 | 최종 집계 내보내기 3종(현재 CSV 버튼 비활성, "활동 점수가 아직 연결되지 않아 저장할 수 없습니다"), 개인 상세 진입(SUM-05, ATT-TL 선행), 집계 단위(Term 전체·방학·학기) 맞춤 |
| ATT-TL | 없음 | M5 |  |  | 티켓 전체(본문 What·Acceptance 참고) |
| SYS-GATE | 일부 | M2 |  | 등록 | `/me` 권한 목록 기반 판정, 경로 가드, 403 화면, 버튼 단위 제한, 시안용 빠른 로그인·역할 전환 제거. HOST 메뉴 제한이 사이드바에만 있어 주소 해시로 다른 화면 진입 가능. |
| SYS-ACC | 완료 (임시 API) | M6 | #46 · #92 · #170 | 등록 | 실제 API 연동. 계정 목록·상세·발급·팀 변경·삭제를 ADMIN-01~05 명세 모양으로 맞춤(#170) |
| SYS-PERM | 완료 (임시 API) | M6 | #47 | 등록 | 실제 API 연동, 동시 수정 시 덮어쓰기 방지(기대 버전 비교)를 백엔드와 협의 |
| SYS-MEM | 임시 API | M6 | (#30 닫힘) | 등록 | 승격 일시·처리자·출신 지원서 기수(MEM-02). MEM-03은 ATT-TL(M5) 뒤. 동아리원 API 권한 확인(#59). 탈퇴 명단의 쪽 나눔을 서버에서 할지 백엔드 협의 |
| SYS-SEM | 임시 API | M4 | #78 · #181 · #212 · #180 | | `ATTENDANCE_ROSTER_READ`로 화면 가리기(SYS-GATE 뒤, 쓰기 버튼은 `SEASON_CONFIG_WRITE`·`ATTENDANCE_ROSTER_WRITE`로 숨김), 무효 주차 변경 이력 표시(RULE-02), 실제 API 연동(계약 초안은 `spec/06-system.md` §4.6, SYS-API-4) |
| SYS-LOG | 완료 (임시 API) | M7 이후 | #48 | 등록 | 실제 저장·보관 기간(SYS-A-2, BE 몫), 콘텐츠 API 연결 뒤 파일 주소 기록 |
| CNT-FAQ | 완료 (임시 API) | M0 | #159 | 등록 | 실제 API 연동. 편집 저장을 요청 한 번으로 받는 일괄 저장 API(`PUT /api/v1/admin/faqs`)를 백엔드와 협의. 실데이터 완주는 PLT-PILOT(M0)에서 진행 예정(미착수) |
| CNT-ARC | 완료 (임시 API) | M7 | #149 | 등록 | 실제 API 연동(요청·응답은 백엔드 아카이빙 API 형식에 맞춤, 인증 머리글은 PLT-CLIENT). 삭제 확인을 브라우저 기본 창 대신 확인 모달로 교체(PLT-CONFIRM) |
| CNT-REV | 완료 (임시 API) | M7 | #163, #164 | 등록 | 실제 API 연동(요청·응답은 백엔드 수료자 후기 API 형식에 맞춤, 인증 머리글은 PLT-CLIENT). 중복 경고·삭제 확인을 브라우저 기본 창 대신 확인 모달로 교체(PLT-CONFIRM). 이름 가리기(성만 보이기)를 서버·공식 사이트 중 어디서 할지, 이름·내용 글자 수(`@Size`)를 백엔드와 협의(지금 공개 조회 API는 저장한 이름을 그대로 응답) |
| CNT-CUR | 임시 API | M7 | #151 | 등록 | 단계 순서 변경(CUR-05), 저장 전 즉시 반영 안내(Acceptance), 실제 API 연동(요청·응답은 백엔드 커리큘럼 API 형식에 맞춤). 방학세션 주차 수는 백엔드에 저장 칸이 없어 공식 사이트가 7주차로 고정해 나눔 |

### 기존 이슈 정리

| 기존 이슈 | 실제 범위 | 처리 |
| --- | --- | --- |
| #18 출결 관리 탭 UI 구현 (닫힘, PR #29) | 출결 티켓 9개 + PLT-CLIENT 일부 + 임시 DB | 다시 열지 않는다. 해당 출결 티켓 이슈를 새로 만들고, 임시 API 단계 체크를 완료로 표시한 뒤 본문에 #18을 참고로 적는다 |
| #30 동아리원 관리 탭 기능 구현 (닫힘, PR #34) | ATT-ROSTER의 ROS-01·ROS-03, SYS-MEM의 MEM-01 | 위와 같은 방식 |
| #38 시스템&계정 화면 기능 개발 (닫힘) | SYS-ACC · SYS-PERM · SYS-LOG | #46 · #47 · #48로 나누고 닫았다 |
| #28 관리자 콘솔 운영 배포 워크플로우 구성 (열림) | PLT-DEPLOY | 제목에 `PLT-DEPLOY`를 붙인다 |
| PR #26 · #27 (이슈 없음) | CNT-CUR · CNT-FAQ 목업 개선 | 조치 없음. 이후 작업은 해당 티켓 이슈로 진행 |

---

# Epic 0 · 플랫폼 기반

모든 화면이 목업에서 실제 API로 넘어가려면 먼저 있어야 하는 공통 기반이다. 화면이 아니므로 기능 ID 대신 티켓 단위로 완료를 판정한다. 마일스톤 M0(2026-11-02 확정): 로그인·새로고침 복원 통과 + 화면 하나(FAQ)가 배포 환경에서 실데이터로 왕복.

### PLT-DEPLOY 프론트 CD 파이프라인

- 규모 `한 주` · 담당 FE + 인프라 · 현재 상태: 없음 (`.github/workflows/`에 검사용 워크플로만 있음) · 기존 이슈 #28
- **Why:** 2026-12 관리자 페이지 오픈 전에 운영 도메인에 빌드를 올릴 방법이 없다.
- **What:** `dev` → `main` 머지 시 빌드 → S3 업로드 → CloudFront 캐시 무효화 워크플로. 이전 커밋 재배포로 롤백.
- **제외:** AWS 배포 역할 권한 추가, CloudFront 보안 헤더·SPA 설정 (product-infra에서 진행, 이 티켓의 선행)
- **Acceptance:**
  - [ ] `main` 머지 시 배포 워크플로가 성공하고 관리자 도메인에 새 빌드가 보인다
  - [ ] `index.html` 응답이 캐시되지 않는다(no-cache)
  - [ ] 수동 실행으로 이전 커밋을 다시 배포할 수 있다
  - [ ] `production` 환경 승인 없이는 배포가 진행되지 않는다

### PLT-ROUTER 라우터 도입 + 무상태 화면 이관

- 규모 `한 주` · 담당 FE · 현재 상태: 없음 (`src/app/App.tsx`의 `ActivePage` 상태 + 주소 해시로 화면 전환)
- **Why:** 주소로 화면에 직접 들어갈 수 없고, 권한 가드(SYS-GATE)와 403 화면을 붙일 자리가 없다.
- **What:** 라우터 라이브러리를 도입하고 상태를 들고 있지 않은 화면부터 경로 기반으로 옮긴다.
- **Acceptance:**
  - [ ] 각 화면이 고유 경로를 갖고, 주소를 직접 입력해 진입할 수 있다
  - [ ] 새로고침 시 같은 화면이 유지된다
  - [ ] 사이드바·breadcrumb이 경로 기준으로 동작한다

### PLT-STATE 출결 공유 상태 해체

- 규모 `2~3주` · 담당 FE · 현재 상태: 없음 (출결 상태가 `App.tsx`의 `useState`에 모여 있음)
- **Why:** 출결 화면 전체가 `App.tsx` 한 곳의 상태에 묶여 있어 화면별 분리 작업과 서버 상태 전환(PLT-QUERY)을 할 수 없다.
- **What:** `App.tsx`의 출결·스터디팀·HOST·점수 규칙 상태를 화면 또는 서버 상태로 옮기고, 어긋난 이벤트 이름 한 쌍(`storage` / `boaz_score_rules_changed`) 같은 죽은 코드를 정리한다.
- **선행:** PLT-ROUTER
- **Acceptance:**
  - [ ] `App.tsx`에 출결 관련 `useState`가 남아 있지 않다
  - [ ] 출결 화면들이 서로의 상태 없이 단독으로 렌더된다

### PLT-SESSION 로그인·토큰·인증 컨텍스트

- 규모 `한 주` · 담당 FE + BE (FE 몫만) · 현재 상태: 목업 (`src/widgets/login-modal/ui/LoginScreen.tsx`·`LoginForm.tsx` 하드코딩 로그인)
- **Why:** 모든 실제 API 호출과 권한 판정(SYS-GATE)은 로그인 토큰과 `/me` 응답을 전제로 한다.
- **What:** 관리자 로그인 API 연동, 액세스 토큰 보관·재발급, `/me` 응답(유효 permission 목록 포함)을 담는 인증 컨텍스트.
- **제외(BE 몫):** `/me` 응답 확장 (SYS-AUTH 5단계)
- **Acceptance:**
  - [ ] 실제 계정으로 로그인하고 새로고침 후에도 로그인이 유지된다
  - [ ] 토큰 만료 시 재발급되거나 로그인 화면으로 이동한다
  - [ ] 화면에서 현재 사용자의 permission 목록을 읽을 수 있다

### PLT-CLIENT API 클라이언트

- 규모 `2~3주` · 담당 FE + BE (FE 몫만) · 현재 상태: 일부 (`src/shared/api/client.ts`: 타임아웃·에러 클래스·임시 API 분기 있음, 인증 헤더·토큰 재발급 없음)
- **Why:** 화면마다 호출 방식이 달라지지 않도록 응답 봉투(`{ status, data }`) 해제, 인증, 에러 처리를 한 곳에서 해야 한다.
- **What:** 기존 `client.ts`에 인증 헤더, 401 시 토큰 재발급 후 재시도, 응답 봉투 해제, snake_case 응답 타입을 더한다. 환경 변수로 임시 API / 실제 API를 전환한다.
- **선행:** PLT-SESSION
- **Acceptance:**
  - [ ] 호출부가 `data` 안쪽 타입만 받는다
  - [ ] 401 응답 시 재발급 후 원래 요청이 한 번 재시도된다
  - [ ] `VITE_API_BASE_URL` 유무로 임시 API와 실제 API가 전환된다

### PLT-QUERY 서버 상태 관리 도입

- 규모 `한 주` · 담당 FE · 현재 상태: 없음 (자체 훅 `useCurrentTeams`, `useWithdrawnMembers` 등만 있음)
- **Why:** 출결 명단(ATT-ROSTER)을 고치면 다른 출결 화면에 바로 반영되어야 하는데, 지금은 화면 간 데이터 갱신 수단이 없다.
- **What:** 서버 상태 라이브러리(예: TanStack Query)를 도입하고 캐시 무효화 규칙을 정한다. 기존 자체 훅을 옮긴다.
- **선행:** PLT-CLIENT
- **Acceptance:**
  - [ ] 명단 수정 후 다른 출결 화면을 열면 수정된 명단이 보인다
  - [ ] 재시도 정책(400·403·404·409는 재시도 안 함)이 한 곳에 정의되어 있다

### PLT-STATUS-UI 로딩·에러·빈 상태 공용 컴포넌트

- 규모 `한 주` · 담당 FE · 현재 상태: 일부 (읽기 실패 안내는 `src/shared/ui/status/`에 있음)
- **Why:** 실제 API로 바꾸면 모든 화면에 로딩·실패·데이터 없음 상태가 생긴다.
- **What:** 로딩·에러·빈 상태 공용 컴포넌트. 호출 지점: 출결 `ADV-05` 미진행 주차, `STD-01` 미제출 스터디, `LDR-04` 미제출 상태, 서류 평가 `ALL-02` `DRAFT` 판정 공란.
- **Acceptance:**
  - [ ] 세 상태 컴포넌트가 `src/shared/ui`에 있다
  - [ ] 위 호출 지점에서 공용 컴포넌트를 쓴다

### PLT-ERRMSG 에러 코드 → 한글 메시지 매핑

- 규모 `한 주` · 담당 FE + BE (FE 몫만) · 현재 상태: 일부 (`src/shared/lib/alertApiError.ts`, 코드별 매핑 표 없음)
- **Why:** 서버가 거부한 이유(계정 삭제 차단, 주차 경과, `DRAFT` 평가 차단 등)를 운영진이 읽을 수 있어야 한다.
- **What:** 백엔드 `ErrorCode` 목록 기준의 한글 메시지 표와 표시 함수.
- **제외(BE 몫):** 새 에러 코드 추가
- **Acceptance:**
  - [ ] 백엔드 `ErrorCode`의 관리자 관련 코드가 모두 한글 문구로 매핑된다
  - [ ] 매핑에 없는 코드는 공통 문구와 코드를 함께 보여 준다

### PLT-FORM 폼·검증·페이징·업로드 공통

- 규모 `한 주` · 담당 FE · 현재 상태: 일부 (폼 검증 공통 완료: `src/shared/lib/inputFormat.ts`와 `FieldError`, #94. 행사 명단 CSV의 전화번호 형식 오류 행 건너뛰기와 행 번호·이유 표시 완료: #201. 남은 일: 페이지네이션, 업로드, 그 밖의 CSV 가져오기 검증(헤더·필수 열·중복·전부 취소). `src/shared/lib/file.ts`)
- **Why:** 명단 CSV 가져오기, 인증 사진 업로드, 썸네일 업로드가 같은 검증·업로드 로직을 필요로 한다.
- **What:** 폼 검증, 페이지네이션, 파일 업로드, CSV 가져오기 검증(헤더 불일치·필수 열·중복·전부 성공 아니면 전부 취소·행 번호 리포트) 공통 모듈. 호출 지점: `ROS-02`, `LDR-03`, `ARC-02`.
- **Acceptance:**
  - [ ] 잘못된 CSV를 넣으면 행 번호와 사유가 표시되고 아무 행도 저장되지 않는다
  - [ ] 업로드 공통 함수를 세 호출 지점에서 쓴다

### PLT-CONFIRM 파괴적 액션 확인 모달 공용

- 규모 `하루이틀` · 담당 FE · 현재 상태: 없음 (`src/pages`에 브라우저 `confirm()`·`prompt()` 34건)
- **Why:** 삭제·승격처럼 되돌릴 수 없는 동작을 브라우저 기본 창으로 확인하고 있다.
- **선행:** BOAZ-website/design-system#91(COMPONENT-25 Modal)
- **What:** 공용 확인 모달. 호출 지점: `EVT-07`, `ROS-04`, `PROM-03`, `DEL-03`, `ACC-06`, `POST-04`, `QST-04`, `ALM-02`, `ARC-04`, `REV-04`.
- **Acceptance:**
  - [ ] `src/`에 브라우저 `confirm()`·`prompt()` 호출이 0건이다
  - [ ] 모달에 대상·건수·되돌릴 수 없음 문구를 넣을 수 있다

### PLT-PILOT 파일럿 1화면 완주 — FAQ

- 규모 `한 주` · 담당 FE · 현재 상태: 없음 (`src/pages/content-faq/ui/FaqSection.tsx` 목업)
- **Why:** Epic 0 기반이 실제로 동작하는지 한 화면으로 끝까지 확인한다. M0 완료 정의다.
- **What:** CNT-FAQ의 FAQ-01~FAQ-05를 배포 환경에서 실제 API로 완주한다. CNT-FAQ 티켓과 같은 작업이며, 이 티켓은 M0 통과 여부를 판정한다.
- **선행:** PLT-DEPLOY · PLT-SESSION · PLT-CLIENT · PLT-QUERY
- **Acceptance:**
  - [ ] 배포 환경에서 로그인 → FAQ 조회·등록·수정·삭제가 실제 데이터로 왕복한다
  - [ ] 새로고침 후 로그인과 화면이 유지된다

### PLT-TEST 테스트 도구 도입

- 규모 `한 주` · 담당 FE · 현재 상태: 일부 (`tests/`에 node:test 파일 26개, 실행 스크립트·CI 없음)
- **Why:** 테스트 파일이 있어도 실행되지 않아 회귀를 막지 못한다.
- **What:** `npm test` 스크립트와 CI 단계 추가. 기존 테스트를 그 위에서 돌린다.
- **Acceptance:**
  - [ ] `npm test`로 전체 테스트가 실행된다
  - [ ] PR CI에서 테스트가 돌고 실패 시 머지가 막힌다

### PLT-MONITOR 오류 수집·모니터링

- 규모 `하루이틀` · 담당 FE · 현재 상태: 없음
- **Why:** 운영 중 화면 오류를 운영진 제보 없이 알 수 있어야 한다.
- **What:** 브라우저 오류 수집 도구 연동.
- **Acceptance:**
  - [ ] 운영 빌드에서 발생한 오류가 수집 도구에 기록된다
  - [ ] 개발 환경 오류는 수집되지 않는다

---

# Epic 1 · 리크루팅 관리

공고·문항·지원자·사전 알림 API가 대부분 구현되어 있어 연동이 중심이다. 다만 CSV 파일 받기(BOAZ-website/backend#291)와 문항 순서 일괄 변경(BOAZ-website/backend#270)은 백엔드 작업을 기다린다. 화면 재구현은 **REC-DSN(디자인 확정) 이후** 시작한다. 마일스톤 M1(2026-11 말): 공고 등록 → 문항 등록까지 실데이터 통과.

### REC-POST 모집 공고 관리

- 규모 `2~3주` · 현재 상태: 목업 (`src/pages/recruiting-manage/ui/RecruitmentManagePage.tsx`의 `INITIAL_POSTS`)
- **선행:** REC-DSN · PLT-CLIENT · PLT-CONFIRM. REC-API-1(공고 상태는 접수 기간으로 계산하는 값)과 REC-API-2(전형 단계는 가변 배열, POST-06에 백엔드 작업 불필요)는 해소
- **Why:** 2026-12-01 리크루팅 시즌 전에 공고를 실데이터로 등록해야 지원서 접수가 열린다.
- **What:** FE 기능 ID
  - POST-01 공고 목록 — 기수 배지 · 상태 · 등록일 (활성화·현황 지표는 2026-11-17에 화면에서 뺌)
  - POST-02 공고 등록 — 기수 · 접수 기간 · 홍보 책자 PDF, 기수 중복·기간 겹침 차단
  - POST-03 공고 수정 — 기간 겹침 차단(자기 자신 제외)
  - POST-04 공고 삭제 — 지원서 또는 문항이 있으면 차단(`RECRUITMENT_HAS_REFERENCES`), 확인 모달
  - POST-05 홍보 책자 PDF 확인
  - POST-06 전형 일정 편집 (FE 몫, BE와 함께)
- **Acceptance:**
  - [ ] 공고 등록·수정·삭제가 실제 API로 반영되고 공개 사이트에서 확인된다
  - [ ] 같은 기수 공고를 다시 등록하면 사유와 함께 막힌다
  - [ ] 접수 기간이 다른 공고와 겹치는 공고를 등록·수정하면 `RECRUITMENT_PERIOD_OVERLAP` 사유와 함께 막힌다(경계가 맞닿아도 거부)
  - [ ] 지원서 또는 문항이 있는 공고는 삭제가 막힌다

### REC-QST 지원서 문항 설정

- 규모 `2~3주` · 현재 상태: 목업 (같은 파일의 `INITIAL_QUESTIONS`)
- **선행:** REC-DSN · PLT-CLIENT · PLT-CONFIRM · QST-05는 BOAZ-website/backend#270(문항 순서 일괄 변경). REC-API-4(표 형식 문항 저장 스키마)는 백엔드의 `TABLE` 유형·`metadata` 지원으로 해소. 문항 유형은 `TEXT`·`TABLE` 두 가지
- **Why:** 공고가 있어도 트랙별 문항이 없으면 지원서를 받을 수 없다.
- **What:** FE 기능 ID
  - QST-01 트랙 탭 5종 문항 목록 + 탭별 문항 수
  - QST-02 문항 추가 — 라벨 중복 검증
  - QST-03 문항 수정
  - QST-04 문항 삭제 — 답변 있으면 차단, 확인 모달
  - QST-05 순서 변경
  - QST-06 표 형식 문항 정의 UI (FE 몫, BE와 함께)
- **Acceptance:**
  - [ ] 트랙별 문항 추가·수정·삭제·순서 변경이 실제 API로 반영된다
  - [ ] 공개 사이트 지원서 화면에 같은 순서로 문항이 나온다
  - [ ] 답변이 있는 문항은 삭제가 막힌다

### REC-PRV 지원자 화면 미리보기

- 규모 `하루이틀` · 현재 상태: 목업 (같은 파일의 미리보기 탭)
- **선행:** REC-DSN. ⏳ REC-A-1(존치 여부) 서비스운영팀 의논 중 — 불필요로 결정되면 화면을 지우고 이슈를 닫는다
- **Why:** 문항을 고친 뒤 지원자에게 어떻게 보이는지 공개 사이트에 가지 않고 확인한다.
- **What:** PRV-01 트랙별 미리보기 전환 · PRV-02 공고 정보·인적 사항·문항·글자수 실시간 렌더. 제출 버튼 없음.
- **Acceptance:**
  - [ ] REC-QST에서 저장한 문항이 미리보기에 그대로 보인다
  - [ ] 세 트랙 전환이 된다

### REC-CSV 지원서 CSV 추출

- 규모 `한 주` · 현재 상태: 목업 (같은 파일의 CSV 탭)
- **선행:** REC-DSN · PLT-CLIENT · BOAZ-website/backend#291(CSV 파일 받기)
- **Why:** 평가 종료 후 승격·삭제 전에 지원서를 백업할 유일한 수단이다(M3a).
- **What:** CSV-01 `POST /api/v1/admin/recruitment/applications/download`에 `term`(필수)·`decision`(`ALL`·`PASS`·`FAIL`)을 보내 부문별 CSV 생성을 요청(백엔드가 S3에 올리고 `data` 없이 응답, 즉시 다운로드 아님). #291(부문별 presigned URL 목록 반환, 12월 개발·1월 릴리스 예정, 기획 결정 2026-12-10)이 나오면 받기 링크를 붙이고, 그 전에는 S3 콘솔에서 받음 · CSV-02 대상 기수·추출 범위 표시
- **Acceptance:**
  - [ ] 기수와 추출 범위를 골라 요청하면 성공 안내가 보이고 실패 사유는 알림창으로 보인다
  - [ ] #291 이후: 부문별 받기 링크로 CSV가 내려받아진다

### REC-ALM 사전 알림 명단

- 규모 `한 주` · 현재 상태: 목업 (같은 파일의 `INITIAL_LEADS`, 양식은 localStorage)
- **선행:** REC-DSN · PLT-CLIENT · PLT-CONFIRM
- **Why:** 사전 알림 신청자에게 모집 시작을 알리는 메시지를 운영진이 복사해 직접 보낸다(시스템 발송 없음, 수동 복사 확정).
- **What:** FE 기능 ID
  - ALM-01 신청자 명단 조회 — 이메일·신청 일시, 이메일 검색 (관심 분야 필터는 데이터가 없어 보류)
  - ALM-02 신청자 삭제 — 전체 삭제, 확인 모달 (개별 삭제는 관리자 API가 없어 보류)
  - ALM-03 메시지 양식 편집 — 서버 저장 API가 없어 localStorage 유지 (보류)
  - ALM-04 카카오톡 / 문자 미리보기
  - ALM-05 메시지 복사 — 개별 · 전체
  - PoC 제거 — 신청자 직접 등록 · 발송 상태 토글 · 맞춤 알림 열
- **Acceptance:**
  - [ ] 실제 신청자 명단(이메일·신청 일시)이 보이고 검색 결과만 복사된다
  - [ ] PoC 전용 기능이 화면에서 사라진다

---

# Epic 2 · 서류 평가

지원자·평가·승격 API가 이미 구현되어 있다. 평가 입력 화면은 PoC에 없어 **EVL-DSN에서 새로 설계**한다. 마일스톤 M2(2026-12 중순): 일반 운영진 계정으로 본인 트랙 지원자만 보이고 최종 평가 버튼이 비활성. M3a(2026-12 중순): CSV 추출 → 승격 → 삭제를 목업 데이터로 왕복.

### EVL-DASH 서류 평가 대시보드

- 규모 `2~3주` · 현재 상태: 목업 (`src/pages/recruiting-evaluation/ui/EvaluationManagePage.tsx`의 `INITIAL_DATA`)
- **선행:** EVL-DSN · PLT-SESSION · SYS-GATE. 확인 필요: EVL-API-1·2·4·5·7
- **Why:** 운영진이 제출 완료 지원서를 심사하고 최종 판정을 확정해야 승격(EVL-PROM)으로 넘어갈 수 있다.
- **What:** FE 기능 ID
  - DASH-01 제출 완료 지원자 조회 — 트랙·판정 필터, 검색
  - DASH-02 지원서 상세 + 개인 평가 저장, `DRAFT` 평가 차단 (FE 몫)
  - DASH-03 평가 진행 현황 6지표 · 판정 집계
  - DASH-04 최종 판정 입력 — `FINAL_DECISION_WRITE` 보유자만 활성 (FE 몫)
  - DASH-06 기수 단위 판정 확정 — `HOLD`·`PENDING` 남으면 차단 + 잔여 명단 (FE 몫)
- **제외(BE 몫):** DASH-05 평가 이력 보존
- **Acceptance:**
  - [ ] 일반 운영진 계정은 본인 트랙 지원자만 보이고 최종 판정 버튼이 비활성이다
  - [ ] 개인 평가 저장 후 집계 지표가 바뀐다
  - [ ] `HOLD`·`PENDING`이 남아 있으면 확정이 막히고 남은 명단이 보인다

### EVL-ALL 전체 지원자 현황

- 규모 `하루이틀` · 현재 상태: 목업 (같은 파일의 applicants 탭)
- **선행:** EVL-DSN · EVL-DASH(목록 컴포넌트 재사용)
- **Why:** 제출 전(`DRAFT`) 지원자까지 포함해 지원 규모를 본다.
- **What:** ALL-01 `DRAFT` 포함 전체 조회 · ALL-02 `DRAFT` 배지·판정 공란 · ALL-03 지원 규모·제출 진행 상태
- **Acceptance:**
  - [ ] `DRAFT` 지원자가 배지와 함께 보이고 평가 버튼이 없다
  - [ ] 제출 완료 / 작성 중 인원이 집계된다

### EVL-PROM 최종 합불 및 정회원 승격

- 규모 `한 주` · 현재 상태: 목업 (같은 파일의 promotions 탭)
- **선행:** EVL-DSN · EVL-DASH(DASH-06 확정) · PLT-CONFIRM. 확인 필요: EVL-API-3
- **Why:** 합격자를 정회원(`MEMBER`)으로 바꿔야 출결 명단과 회원 관리로 이어진다. 취소 기능이 없으므로 확인 단계가 중요하다.
- **What:** PROM-01 결과 지표 · PROM-02 대상 선택 · PROM-03 일괄 승격 실행 — 확인 모달(인원·명단·되돌릴 수 없음), 부분 실패 명단 표시 (FE 몫) · PROM-04 승격 현황
- **제외(BE 몫):** PROM-05 실행 최소 기록
- **Acceptance:**
  - [ ] 확인 모달에 인원·명단·되돌릴 수 없음 문구가 보인다
  - [ ] 승격 후 대상의 상태가 `MEMBER`로 바뀐다
  - [ ] 일부 실패 시 실패 명단이 표시된다

### EVL-DEL 지원서 전체 삭제

- 규모 `한 주` · 현재 상태: 없음
- **선행:** EVL-DSN · EVL-PROM · PLT-CONFIRM. 확인 필요: EVL-API-6. ⏳ EVL-B-6(CSV → 승격 → 삭제 순서를 화면에서 강제할지)
- **Why:** 리크루팅 종료 시 지원서를 보관 기간 없이 삭제한다(확정).
- **What:** DEL-01 삭제 가능 조건 표시 · DEL-02 삭제 대상 요약 (FE 몫) · DEL-03 2단 확인 후 실행 (FE 몫) · DEL-04 결과 표시 (FE 몫)
- **제외(BE 몫):** DEL-05 실행 최소 기록
- **Acceptance:**
  - [ ] 모집 진행 중이거나 승격 전이면 버튼이 비활성이고 사유가 보인다
  - [ ] 2단 확인 모달에 기수·건수·CSV 추출 여부가 보인다
  - [ ] 삭제 후 삭제·실패 건수가 표시된다

---

# Epic 3 · 출결 관리

이 프로젝트에서 백엔드가 새로 만들어지는 유일한 영역이다. FE 화면은 대부분 **임시 API 단계까지 와 있고(#18, #30)**, BE(ATT-CORE · ATT-API)가 준비되면 실제 API로 바꾼다. 그래서 출결 티켓의 완료 조건은 "임시 API 단계"와 "실제 API 연동"을 나눠 체크한다.

마일스톤 M4(2027-01-04 전): 명단 등록 · 그룹 편성 + 리더 매주 입력·컨펌. M5(2027-01 중순): 운영지원팀 직접 기록 + 종합 조회 + 집계·export.

권장 순서: `ATT-ROSTER`(ROS-01·02) → `ATT-GROUP` → `ATT-ROSTER`(ROS-03) → `SYS-SEM`(반기·주차·무효 주차) → `ATT-LDR` · `ATT-ADV` · `ATT-STD` → M5 티켓

### ATT-ROSTER 명단 관리 (SOT)

- 규모 `2~3주` · 현재 상태: 임시 API (`src/pages/member-management/ui/MemberManagementPage.tsx`) · 기존 이슈 #30(닫힘)
- **선행:** ATT-CORE · API-01(BE) · PLT-FORM · PLT-QUERY
- **Why:** 모든 출결 화면의 명단이 여기서 나온다. Epic 3 전체의 선행이다.
- **What:** FE 기능 ID (모두 FE + BE의 FE 몫)
  - ROS-01 명단 조회 — 기수·부문·그룹 필터, 이름 검색
  - ROS-02 회원 등록 — 개별 + CSV 일괄
  - ROS-03 속성 편집 — 멘멘·일반 스터디·팀·병행·비고 (GRP-02·03 이후)
  - ROS-04 행사별 참여 상태 — 기록 있는 인원 불참 전환 시 확인 모달
  - ROS-05 임의 컬럼 추가
  - ROS-06 변경 이력 조회
- **Acceptance:**
  - [ ] 임시 API 단계: 6개 기능이 임시 API로 동작한다 (ROS-02 개별 등록은 다시 넣어야 함)
  - [ ] 실제 API로 명단을 등록·수정하고 다른 출결 화면에 바로 반영된다
  - [ ] CSV 일괄 등록에서 오류 행이 있으면 아무 행도 저장되지 않는다

### ATT-GROUP 스터디·팀 관리

- 규모 `2~3주` · 현재 상태: 임시 API (`src/pages/attendance-hosts/ui/HostsPage.tsx`) · 기존 이슈 #18(닫힘)
- **선행:** ATT-ROSTER(ROS-02) · API-08(BE) · SYS-AUTH
- **Why:** ADV 팀·스터디와 그 장이 정해져야 리더 입력(ATT-LDR)과 그룹별 출결이 가능하다.
- **What:** FE 기능 ID (모두 FE 몫)
  - GRP-01 그룹 목록 — 스터디 / ADV 팀 구분
  - GRP-02 스터디 등록 — 총 횟수 필수
  - GRP-03 ADV 팀 등록
  - GRP-04 장 지정 — 그룹당 1인
  - GRP-05 HOST 계정 발급 — 계정이 없는 장에게만. 기존 계정 CRUD(ACC-03) 경로 호출
  - GRP-06 계정 회수 — 팀장 변경·그룹 삭제·반기 종료 때 서버가 정리(전용 화면 없음)
  - GRP-07 총 횟수 정정 — 운영지원팀만
- **Acceptance:**
  - [ ] 임시 API 단계: 7개 기능이 임시 API로 동작한다
  - [ ] 실제 API로 그룹 등록·장 지정 후 명단 화면에 장 표시가 반영된다
  - [ ] 발급한 HOST 계정으로 로그인하면 출결 메뉴만 보인다

### SET-RULE Term 설정 · 점수 규칙

- 규모 `2~3주` · 현재 상태: 임시 API (`src/pages/attendance-rules/ui/RulesPage.tsx`) · 기존 이슈 #18(닫힘)
- **선행:** API-09(BE). ⏳ RULE-04는 ATT-B-1(점수 규칙 Term 보관 + 행사 오버라이드, 백엔드 검토 중) 회신 전 착수 불가
- **Why:** 점수값(RULE-03)이 있어야 집계가 나온다(M5). 주차 구조(RULE-01·02)는 2026-11-03에 SYS-SEM으로 옮겼다.
- **What:** FE 기능 ID
  - ~~RULE-01 Term 설정 — 방학·학기 기간, 주차별 날짜 (M4)~~ → SYS-SEM
  - ~~RULE-02 무효 주차 지정 — 변경 이력 표시 (M4)~~ → SYS-SEM
  - RULE-03 상태별 점수값 설정 — 종료된 Term 수정 차단 표시 (M5)
  - RULE-04 ⏳ 행사 단위 점수 오버라이드 (M5)
- **제외(BE 몫):** RULE-05 Term별 규칙 보관
- **Acceptance:**
  - [ ] 임시 API 단계: RULE-03이 임시 API로 동작한다
  - [ ] (M5) 점수값 변경이 집계 화면에 반영된다

> 이 티켓은 M4와 M5에 걸친다. 이슈는 하나로 두고 완료 조건 체크로 마일스톤을 구분한다.

### ATT-LDR 리더 전용 출결 입력

- 규모 `2~3주` · 현재 상태: 임시 API (`src/pages/attendance-input/ui/InputPage.tsx`) · 기존 이슈 #18(닫힘)
- **선행:** ATT-GROUP · SYS-SEM(주차·무효 주차) · API-03·05(BE) · SYS-AUTH · PLT-FORM(업로드)
- **Why:** 스터디장·ADV 팀장이 매주 출결을 입력하고 인증 사진을 낸다. 2027-01-04 출결 시작일의 핵심 동작이다.
- **What:** FE 기능 ID
  - LDR-01 담당 그룹 목록 — 겸임 시 ADV·스터디 모두
  - LDR-02 출결 입력 — 주차/회차 → 명단 → 상태 + 비고
  - LDR-03 인증 사진 제출 → `확인 대기`
  - LDR-04 제출 상태 표시
  - LDR-05 반려 사유 확인·재제출
- **Acceptance:**
  - [ ] 임시 API 단계: 5개 기능이 임시 API로 동작한다
  - [ ] HOST 계정으로 로그인하면 담당 그룹 목록이 첫 화면이다
  - [ ] 실제 API로 입력·사진 제출 후 상태가 `확인 대기`로 바뀐다
  - [ ] 지난 주차는 수정할 수 없고 삭제 버튼이 없다

### ATT-ADV ADV 세션 출결

- 규모 `2~3주` · 현재 상태: 임시 API (`src/pages/attendance-internal-category/ui/InternalCategoryAttendancePage.tsx`, BASE·STD와 한 파일 공유) · 기존 이슈 #18(닫힘)
- **선행:** ATT-GROUP · API-05(BE) · PLT-STATUS-UI
- **Why:** 운영지원팀이 ADV 팀장이 낸 인증을 확인·반려하고 기록을 바로잡는다.
- **What:** FE 기능 ID: ADV-01 부문·팀별 주차 그리드 · ADV-02 인증 확인/반려 + 사유 · ADV-03 직접 정정(비대면 → 결석 전환 포함) · ADV-04 팀 헤더 비대면 횟수 · ADV-05 미진행 주차 빈 상태
- **Acceptance:**
  - [ ] 임시 API 단계: 5개 기능이 임시 API로 동작한다
  - [ ] 실제 API로 확인 시 출결 기록에 반영되고, 반려 사유가 리더 화면에 보인다
  - [ ] 팀 헤더의 비대면 횟수가 정정 결과와 맞는다

### ATT-STD 스터디 출결

- 규모 `2~3주` · 현재 상태: 임시 API (ATT-ADV와 같은 파일) · 기존 이슈 #18(닫힘)
- **선행:** ATT-GROUP · API-05(BE)
- **Why:** 운영지원팀이 스터디장 제출을 확인하고 스터디별 출석률·판정을 본다.
- **What:** FE 기능 ID: STD-01 스터디 목록·제출 상태 · STD-02 회차 그리드 · STD-03 인증 확인/반려 · STD-04 직접 정정 · STD-05 출석률·판정
- **Acceptance:**
  - [ ] 임시 API 단계: 5개 기능이 임시 API로 동작한다
  - [ ] 실제 API로 회차 그리드가 총 횟수만큼 보이고 확인 결과가 반영된다
  - [ ] 출석률·판정이 서버 계산값과 같다

### ATT-BASE BASE 세션 출결

- 규모 `한 주` · 현재 상태: 임시 API (ATT-ADV와 같은 파일) · 기존 이슈 #18(닫힘)
- **선행:** ATT-ROSTER · SET-RULE
- **Why:** 운영지원팀이 BASE 세션 출결을 직접 기록한다(M5).
- **What:** FE 기능 ID: BASE-01 주차 그리드(방학 7주 / 학기 15주) · BASE-02 상태 선택 + 비고 입력
- **제외(BE 몫):** BASE-03 병행 인원 자동 포함, BASE-04 무효 주차 제외 (FE는 서버 결과를 표시만 함)
- **Acceptance:**
  - [ ] 임시 API 단계: 2개 기능이 임시 API로 동작한다
  - [ ] 실제 API로 기록이 저장되고, 병행 인원은 "병행" 표시와 함께 나온다
  - [ ] 무효 주차 열은 입력할 수 없다

### ATT-EVT 행사 출결

- 규모 `2~3주` · 현재 상태: 임시 API (`src/pages/attendance-events/ui/EventAttendanceManagePage.tsx`) · 기존 이슈 #18(닫힘)
- **선행:** ATT-ROSTER(참여 상태) · API-04(BE) · PLT-CONFIRM
- **Why:** 행사별 출결을 유형(일반형 / 신입 특칙형 / 1·2차 체크형)에 맞게 기록한다.
- **What:** FE 기능 ID: EVT-01 행사 목록·CSV 추출 · EVT-02 행사 등록 · EVT-03 유형별 기록 · EVT-04 출결 요약 · EVT-05 참가자 필터 · EVT-06 현장 참가자 추가 · EVT-07 삭제 확인 모달(참가자 N명 명시)
- **Acceptance:**
  - [ ] 임시 API 단계: 7개 기능이 임시 API로 동작한다
  - [ ] 실제 API로 행사 대상이 `(필참 ∪ 참여) ∩ 선택 기수·부문`으로 채워진다
  - [ ] 신입 특칙형에서 결석은 "선발 취소 대상" 표시가 붙는다

### ATT-VIEW 명단 출결 (종합 뷰)

- 규모 `한 주` · 현재 상태: 없음
- **선행:** ATT-ROSTER · API-10(BE, 이 티켓의 BE 몫) · ROS-05
- **Why:** 운영지원팀이 전 인원 × 활동별 출결을 한 화면에서 본다. 읽기 전용.
- **What:** FE 기능 ID: VIEW-01 전 인원 × 활동별 종합 조회 · VIEW-02 기수·부문·활동·그룹 필터 · VIEW-03 임의 컬럼 표시
- **제외(BE 몫):** API-10 종합 조회 API (권한별 열 단위 적용)
- **Acceptance:**
  - [ ] 실제 API로 전 인원 출결이 보이고 수정 버튼이 없다
  - [ ] 권한이 없는 활동 열은 보이지 않는다

### ATT-SUM 출결 점수 집계

- 규모 `2~3주` · 현재 상태: 임시 API (`src/pages/attendance-scores/ui/ScoresPage.tsx`) · 기존 이슈 #18(닫힘)
- **선행:** SET-RULE · API-02·07(BE) · ATT-TL(SUM-05)
- **Why:** 중간 점수는 화면으로 보고, 최종 집계 3종은 파일로 내보낸다.
- **What:** FE 기능 ID: SUM-01 회원 × 활동별 결과·점수 소계 · SUM-02 집계 단위(Term 전체 / 방학 / 학기) · SUM-03 필터 · SUM-04 최종 집계 export 3종 · SUM-05 개인 상세(ATT-TL) 진입
- **Acceptance:**
  - [ ] 임시 API 단계: SUM-01~04가 임시 API로 동작한다
  - [ ] 실제 API로 점수가 서버 계산값과 같고, 무단지각 환산분이 반영된다
  - [ ] export 3종(세션 / 행사 / 스터디) 파일이 내려받아진다

### ATT-TL 개인 상세 타임라인

- 규모 `한 주` · 현재 상태: 없음
- **선행:** API-06(BE) · SET-RULE
- **Why:** 개인 점수에 이의가 있을 때 기록·수정 이력·환산 근거를 한 화면에서 확인한다.
- **What:** FE 기능 ID: TL-01 세션별 출결 이력(기록자·수정 이력) · TL-02 활동별 점수 이력 · TL-03 무단지각 원본·환산 대조 · TL-04 적용 Term 규칙 표시
- **Acceptance:**
  - [ ] 집계 화면과 회원 관리에서 개인 상세로 들어올 수 있다
  - [ ] 실제 API로 이력과 환산 결과가 보인다

---

# Epic 4 · 시스템·계정

권한 재설계(SYS-AUTH, BE 전담)를 전제로 계정·권한 화면을 만든다. 화면 재구현은 **SYS-DSN 이후** 시작한다(SYS-GATE 제외). 마일스톤 M2: SYS-GATE. M6(2027-01 말): 권한 전 구간. SYS-LOG 본체는 M7 이후 별도 착수.

### SYS-GATE permission 기반 게이팅

- 규모 `한 주` · 담당 FE · 현재 상태: 없음 (역할은 로그인 후 진입 화면에만 쓰이고, 사이드바는 모든 메뉴를 보여 줌)
- **선행:** PLT-SESSION(`/me` permission 목록) · PLT-ROUTER · SYS-AUTH 0~3단계(BE)
- **Why:** 운영진마다 볼 수 있는 메뉴와 누를 수 있는 버튼이 달라야 한다. M2 완료 정의에 포함된다.
- **What:** `/me` permission 목록만으로 판정(하드코딩 없음). 사이드바 미노출, 경로 가드 + 403 화면, 화면 내 버튼 게이팅, HOST는 출결 경로만. PoC 제거: 역할 전환 토글 · 빠른 로그인 · 하드코딩 비밀번호.
- **Acceptance:**
  - [ ] 권한 없는 메뉴가 사이드바에 보이지 않는다
  - [ ] 권한 없는 경로에 주소로 들어가면 403 화면이 보인다
  - [ ] HOST 계정은 출결 경로만 들어갈 수 있다
  - [ ] PoC 로그인 기능이 사라진다

### SYS-ACC 운영진 계정 관리

- 규모 `한 주` · 현재 상태: 완료 (임시 API) (`src/pages/system-accounts/ui/SystemAccountsPage.tsx`의 `운영진 계정` 표, `src/shared/api/mock/routes/adminAccountRoutes.ts`) · GitHub 이슈 #46 (#38에서 분할). 별도 메뉴 없이 사이드바 `권한 관리` 화면 안에 있다(2026-10-22 결정)
- **선행:** SYS-DSN · SYS-AUTH · PLT-CONFIRM · PLT-ERRMSG. 확인 필요: SYS-API-1
- **Why:** 운영진 계정 발급·수정·삭제를 DB 직접 수정 없이 화면에서 한다.
- **What:** FE 기능 ID: ACC-01 계정 조회·지표·필터 · ACC-02 역할·권한 확인 · ACC-03 계정 발급 · ACC-04 계정 수정 — 오버라이드 삭제 경고, 본인 변경 차단 · ACC-05 비밀번호 변경 · ACC-06 계정 삭제 — 마지막 보유자 차단, 확인 모달
- **제외(BE 몫):** `updateAccount` 강등 경로의 락아웃 검사
- **Acceptance:**
  - [ ] 실제 API로 계정 발급·수정·삭제·비밀번호 변경이 된다
  - [ ] 마지막 계정 관리 권한 보유자 삭제가 사유와 함께 막힌다
  - [ ] 역할·부서 변경 시 권한 예외 삭제 경고가 뜬다

### SYS-PERM 계정별 권한 관리

- 규모 `한 주` · 현재 상태: 완료 (임시 API) (`권한 관리` 화면의 표에서 여는 권한 편집 창 `AccountPermissionDialog.tsx`·`AccountPermissionEditor.tsx`, `PUT /api/v1/admin/accounts/:accountId/permissions`) · GitHub 이슈 #47 (#38에서 분할)
- **선행:** SYS-DSN · SYS-AUTH 5단계(권한 커스텀 API)
- **Why:** 역할 기본 권한과 다른 권한이 필요한 운영진을 계정 단위로 조정한다.
- **화면 구성(2026-10-22 결정, `spec/06-system.md` SYS-B-1):** SYS-ACC와 함께 사이드바 `권한 관리` 한 화면에 둔다. 계정별 권한은 운영진 계정 표의 이름·`권한` 버튼(또는 그룹 리더 계정 표의 이름)으로 여는 창이고, 역할별 기본 권한은 왼쪽 목록의 `권한 매트릭스`다.
- **What:** FE 기능 ID: PERM-01 서버 permission 목록으로 41개를 두 목록(가진 권한 / 추가할 수 있는 권한)·7묶음으로 렌더 · PERM-02 기본 세트가 시작값·변경 항목 표시 · PERM-03 담당 그룹 권한 읽기 전용 · PERM-04 최종 집합 저장 · PERM-05 `ADMIN_ACCOUNT_WRITE`·`ADMIN_PERMISSION_WRITE`의 자기 회수·마지막 보유자 회수 거부 사유 표시 · PERM-06 역할별 기본 권한 조회 전용(`권한 매트릭스`)
- **Acceptance:**
  - [ ] 권한 목록이 코드 하드코딩이 아니라 서버 응답에서 만들어진다
  - [ ] 저장 후 해당 계정 재로그인 시 메뉴가 바뀐다
  - [ ] 거부된 변경은 사유가 표시된다

### SYS-MEM 회원(User) 관리

- 규모 `한 주` · 현재 상태: 임시 API (`MemberManagementPage.tsx`를 시스템 메뉴에서 공유) · 기존 이슈 #30(닫힘)
- **선행:** SYS-DSN · EVL-PROM(승격 정보). MEM-03만 ATT-TL(M5)에 걸림. 확인 필요: SYS-API-3
- **Why:** 승격된 정회원 목록과 승격 정보를 확인한다. 출결 명단(ATT-ROSTER)과는 다른 화면이다.
- **What:** FE 기능 ID: MEM-01 회원 목록·필터 · MEM-02 승격 결과(일시·처리자·출신 기수) · MEM-03 회원 상세 → ATT-TL 연결
- **Acceptance:**
  - [ ] 실제 API로 정회원 목록과 승격 정보가 보인다
  - [ ] ATT-ROSTER 화면과 데이터 출처·메뉴가 분리되어 있다
  - [ ] (M5 이후) 회원 상세에서 개인 출결 타임라인으로 이동한다

> 현재 동아리원 관리 화면(#30)이 출결 명단과 회원 관리를 한 화면으로 쓰고 있다. ATT-ROSTER와 SYS-MEM으로 나눌지 SYS-DSN에서 정한다.

> **탈퇴 명단의 쪽 나눔(2026-12-20 정리).** 활동기수·수료기수 목록과 부문 명단은 MEM-01(`GET /api/v1/admin/members`)을 받아 화면이 기수별로 나눈다.
> 탈퇴 명단은 MEM-06(`GET /api/v1/admin/members/withdrawn`)이 서버에서 7명씩 나눠 준다. 옛 `/api/v1/club-members` 경로는 #171에서 지웠다.

### SYS-SEM 반기 관리

- 규모 `2주` · 현재 상태: 임시 API (`src/pages/system-semesters/`의 반기 관리 화면에서 준비 반기 저장 → 명단 확인·예외 수정 → 활성화(이전 반기 종료)까지 동작. 출결 화면의 "새 반기 시작" 버튼은 지움, 2026-11-05) · GitHub 이슈 #78
- **추가 이유(2026-11-03):** 백엔드와의 시스템 계정·출결 인터페이스 협의 회의에서, 흩어져 있던 반기 설정(출결 화면의 "새 반기 시작", BASE·ADV·스터디 생성 창의 주차 날짜 입력)을 시스템 계정 탭의 반기 관리 화면 하나로 모으기로 했다. 기존 WBS에 해당 티켓이 없어 추가하고, SET-RULE의 RULE-01·02를 이 티켓으로 옮겼다.
- **선행:** API-09(BE) · SYS-GATE(`ATTENDANCE_ROSTER_READ`·`ATTENDANCE_ROSTER_WRITE` 판정)
- **Why:** 반기·주차·명단이 정해져야 출결 입력(ATT-LDR·ATT-ADV·ATT-STD)과 집계가 그 반기 기준으로 동작한다(M4).
- **What:**
  - 기본: 반기 이름(예: 26-2), 상태(준비·진행·종료)와 활성화·종료 버튼
  - 기수 지정: 이번 반기의 BASE 기수·ADV 기수
  - RULE-01 기간과 주차: 방학·학기 시작일·종료일, BASE·ADV·방학 스터디·학기 스터디별 1주차 시작일 입력 → 이후 주차 날짜 자동 계산
  - RULE-02 무효 주차(휴강 등) 지정 — 변경 이력 표시
  - 명단: 입력한 정보를 보낸 뒤 자동 생성된 반기 명단 미리보기(기수·구분별 인원), 예외 수정, 확인 후 반기 확정
- **제외:** 출결 탭에 남기는 것(BASE 계획일, ADV 팀·스터디와 그 계획일, 행사), 실제 API 연동
- **Acceptance:**
  - [x] 임시 API 단계: 반기 생성부터 명단 확인·확정까지 반기 관리 화면에서 동작한다
  - [ ] `ATTENDANCE_ROSTER_READ`가 없는 계정에는 화면이 보이지 않고, `ATTENDANCE_ROSTER_WRITE`가 없는 계정은 저장·확정할 수 없다
  - [ ] (M4) 실제 API로 반기·주차·무효 주차를 저장하고 리더 입력 화면에 반영된다

### SYS-LOG 보안 감사 로그

- 규모 `한 주` · 현재 상태: 완료 (임시 API) (`src/pages/system-audit/`의 감사 로그 화면, `src/shared/api/mock/routes/auditLogRoutes.ts`. 예전 목업 화면은 지우고 새로 만들었다) · GitHub 이슈 #48 (#38에서 분할)
- **선행:** SYS-DSN · SYS-API-2(저장·조회 API, BE 별도 착수). 권한 구현 완료 후 착수
- **Why:** 출결 수정·콘텐츠 삭제·승격·권한 변경 같은 관리 행위를 누가 언제 했는지 확인한다.
- **What:** LOG-01 이력 조회(일시·수행자·액션·대상·상세·IP) (FE 몫) · LOG-02 검색·필터
- **제외(BE 몫):** 기록 대상 정의, 저장·보관, **실패한 요청의 기록**
- **기록 범위(임시 API, 2026-10-25 정리):** 임시 API는 **성공한 쓰기만 기록한다.** 로그인 성공·실패, 로그아웃, 400·401·403·409로 거절된 쓰기는 기록하지 않는다(`src/shared/api/mock/audit.ts`의 `IGNORED_WRITES`, 시험 `실패한 쓰기는 기록되지 않는다`).
  거절된 권한 상승 시도와 로그인 실패는 보안 감사에 필요한 기록이므로, 실제 백엔드에서 남길지와 남길 항목(요청자·아이디·IP·실패 사유)을 정한다. 화면은 백엔드가 그 기록을 주면 같은 표에 보여 줄 수 있게 액션 이름만 더하면 된다.
- **수행자 조건:** `actorId`(운영진 계정 id)와 `actorUserId`(회원 id)를 받는다. HOST 계정이 한 쓰기는 운영진 계정이 없으므로 `actorUserId`로만 찾는다. 수행자 선택지(`GET /api/v1/admin/audit-logs/actors`)에도 HOST 수행자가 나온다.
- **Acceptance:**
  - [ ] 실제 API로 승격·지원서 삭제 기록(PROM-05·DEL-05)이 조회된다
  - [ ] 수행자·액션 유형·기간으로 걸러진다

---

# Epic 5 · 콘텐츠 관리

조회·등록·수정·삭제 API가 모두 구현되어 있다. FAQ는 PLT-PILOT에서 M0에 완주하고, 나머지 3종은 같은 방식으로 **CNT-DSN 이후** M7(2027-02)에 진행한다.

### CNT-FAQ 자주 묻는 질문

- 규모 `한 주` · 현재 상태: 목업 (`src/pages/content-faq/ui/FaqSection.tsx`의 `INITIAL_FAQ_DATA`)
- **선행:** PLT-PILOT과 함께 진행 (CNT-DSN을 기다리지 않음)
- **Why:** 공개 사이트 FAQ를 운영진이 직접 고친다. Epic 0 기반 검증용 첫 화면이다.
- **What:** FE 기능 ID: FAQ-01 카테고리 탭·검색·정렬 · FAQ-02 등록 · FAQ-03 수정 · FAQ-04 삭제 · FAQ-05 노출 토글 · 순서 변경(드래그, FE 몫)
- **Acceptance:**
  - [ ] 실제 API로 등록·수정·삭제·노출 변경이 공개 사이트에 반영된다
  - [ ] 순서 변경 후 공개 사이트 순서가 같다

### CNT-ARC 아카이빙

- 규모 `2~3주` · 담당 FE · 현재 상태: 임시 API (`src/pages/content-archive/ui/ArchivingSection.tsx`)
- **선행:** CNT-DSN · PLT-FORM(썸네일 업로드) · PLT-CONFIRM
- **Why:** 프로젝트·기술블로그·활동사진을 공개 사이트에 올린다.
- **What:** ARC-01 3탭 목록·필터·검색·페이지네이션 · ARC-02 업로드(편집 필드 7종, 썸네일) · ARC-03 수정 · ARC-04 삭제
- **Acceptance:**
  - [ ] 실제 API로 업로드한 항목이 썸네일과 함께 공개 사이트에 보인다
  - [ ] 삭제 시 확인 모달을 거친다

### CNT-REV 수료자 후기

- 규모 `한 주` · 담당 FE · 현재 상태: 목업 (`src/pages/content-reviews/ui/ReviewsSection.tsx`)
- **선행:** CNT-DSN · PLT-CONFIRM
- **Why:** 수료자 후기를 공개 사이트에 올리고 관리한다.
- **What:** REV-01 카드 목록·필터·검색 · REV-02 등록(이름·기수 중복 경고) · REV-03 수정 · REV-04 삭제(원문 표시 후 확인)
- **Acceptance:**
  - [ ] 실제 API로 등록·수정·삭제가 공개 사이트에 반영된다
  - [ ] 같은 이름·기수 등록 시 경고가 뜬다

### CNT-CUR 커리큘럼

- 규모 `한 주` · 담당 FE · 현재 상태: 목업 (`src/pages/content-curriculum/ui/CurriculumSection.tsx`)
- **선행:** CNT-DSN
- **Why:** 부문별 커리큘럼 단계를 공개 사이트에 반영한다.
- **What:** CUR-01 부문 탭·단계 카드 · CUR-02 단계 추가 · CUR-03 수정 · CUR-04 삭제 · CUR-05 순서 변경 · CUR-06 트랙 전체 일괄 저장 + 즉시 반영 안내
- **Acceptance:**
  - [ ] 일괄 저장 후 공개 사이트에 같은 단계·순서가 보인다
  - [ ] 저장 전 저장 범위와 즉시 반영 안내가 보인다

---

# 마일스톤 (FE 기준)

| M | 기한(목표) | FE 티켓 |
| --- | --- | --- |
| M0 | 2026-11-02 (확정) | PLT-* 13개 · CNT-FAQ |
| M1 | 2026-11 말 | REC-POST · REC-QST · REC-PRV · REC-ALM |
| M2 | 2026-12 중순 | EVL-DASH · EVL-ALL · SYS-GATE |
| M3a | 2026-12 중순 | REC-CSV · EVL-PROM · EVL-DEL |
| M4 | 2027-01-04 전 | ATT-ROSTER · ATT-GROUP · SYS-SEM · ATT-LDR · ATT-ADV · ATT-STD |
| M5 | 2027-01 중순 | ATT-BASE · ATT-EVT · ATT-VIEW · ATT-SUM · ATT-TL · SET-RULE(RULE-03·04) |
| M6 | 2027-01 말 | SYS-ACC · SYS-PERM · SYS-MEM |
| M7 | 2027-02 | CNT-ARC · CNT-REV · CNT-CUR. SYS-LOG는 이후 별도 착수 |

M0 외의 기한은 통합 WBS의 목표값(초안)이며 PM 확인이 필요하다.

---

# 통합 WBS에서 먼저 정리할 점

이슈를 만들기 전에 `01-wbs.md`의 담당 표기를 맞춰야 하는 티켓이다. 이 문서는 기능 ID 행의 담당을 기준으로 썼다.

| 티켓 | 어긋난 점 |
| --- | --- |
| REC-POST · REC-QST | 티켓 담당은 FE인데 POST-06 · QST-06이 FE + BE |
| REC-ALM | 티켓 담당은 FE + BE인데 BE가 필요한 행은 ALM-03 하나 |
| CNT-FAQ | 티켓 담당은 FE + BE인데 FE + BE 행은 순서 변경 하나 |
