# 시스템 계정 기능명세서

| 항목 | 내용 |
| --- | --- |
| 범위 | 관리자 콘솔 `시스템·계정` 전체 (계정 및 권한 / 보안) |
| 주 사용자 | 서비스운영팀장(MASTER) |
| 근거 자료 | 시스템 계정 탭 화면 정의서, **Admin 권한 체계 재설계 설계 문서(2026-09-11 개정)** 및 컴팩트판 |
| 상태 | **v1.5** — §4.6 반기 관리(SYS-SEM)와 임시 API 계약 초안 추가(2026-11-05). v1.4에서 §3.4 기능별 권한 매트릭스로 대표진·차기대표진(SUPER) 기본 세트 확정(SYS-A-5 해결). v1.3에서 SYS-ACC와 SYS-PERM을 사이드바 `권한 관리` 한 화면으로 합치고, 권한 편집을 작은 창(팝업)으로 바꾼 구성 반영(2026-10-22 결정, SYS-B-1 수정). v1.2에서 4.2 진입 방식·편집 방식과 역할별 기본 권한 조회 반영. v1.1에서 권한 재설계 문서 기준으로 4.2 · 3장 · 6장 정리. 화면 레이아웃은 PoC |
| 미결 항목 | 매트릭스 행 확인 1건(`SYS-A-6` 콘텐츠 조회·본인 계정 조회 행) · 백엔드 협의 2건(`SYS-A-2` 감사 로그, `SYS-A-7` 기본 세트 조회 API) · 기획·디자인 정리 3건 (6장) |

> **이 문서는 당위 문서다. 역할·팀별 기본 권한의 원본은 백엔드 `DefaultPermissions`(backend 저장소 `dev`)이고, §3.3·§3.4의 표와 `src/entities/admin-account/model/permissions.ts`는 화면 개발에 쓰는 사본이다.** 기본 권한을 바꿀 때는 백엔드를 먼저 고친 뒤 이 문서와 코드를 함께 고친다. 백엔드와 다른 항목은 §3.4 "백엔드와 다른 항목"에 적는다. [`spec/02-role-model.md`](02-role-model.md) §2의 Permission 10종을 **52개 카탈로그로 대체한다.** 역할 4종(`MASTER` · `SUPER` · `TEAM` · `HOST`) 정의는 그대로 유효하며, `TeamName`에 `그룹리더`가 추가된다.
> 현재 화면에 무엇이 구현되어 있는지는 [`screens/05-system.md`](../screens/05-system.md), 개발 순서와 규모는 [`01-wbs.md`](../01-wbs.md)의 Epic 4를 본다.
> 본 문서의 화면 ID(`SYS-*`)와 기능 ID(`ACC-01` 등)는 WBS의 티켓 키·하위 항목과 1:1로 대응한다.

---

## 1. 문서 목적

- 운영진 계정과 권한 범위를 관리하고, 시스템 내 주요 관리 행위를 확인하는 영역의 **현재 PoC 구성을 정리**한다.
- 백엔드 협의가 선행되어야 확정되는 항목(권한 저장 방식, 감사 로그 범위)을 명확히 분리한다.

> **다른 탭보다 확정도가 낮다.** 화면뿐 아니라 **메뉴 명칭, 탭 구분, 기능의 통합·분리 여부까지 기획 과정에서 변경될 수 있다.**
> 계정 정보, 권한 단위, 변경 가능 항목, 감사 로그 제공 범위는 **실제 API가 제공하는 필드와 동작, 그리고 백엔드 협의 결과**에 맞춰 확정한다.
> 본 문서 4장은 **현재 상태 기록**이며, 구현 지시서가 아니다.

---

## 2. 기능 구조 (IA)

| 그룹 | 화면 | 화면 ID | 접근 |
| --- | --- | --- | --- |
| 계정 및 권한 | 권한 관리 — 운영진 계정 표 | SYS-ACC | `ADMIN_ACCOUNT_READ` 보유자 (기본 세트에서는 MASTER) |
| 계정 및 권한 | 권한 관리 — 권한 편집 창 · 권한 매트릭스(역할별 기본 권한 조회) | SYS-PERM | 편집은 `ADMIN_PERMISSION_WRITE` 보유자, 없으면 조회만 |
| 보안 | 보안 감사 로그 | SYS-LOG | `AUDIT_LOG_READ` 보유자 (**권한 재설계 범위 밖 · 별도 착수**) |
| 회원 | 회원(User) 관리 | SYS-MEM | MASTER · SUPER (**신규 · PoC 없음**) |
| 출결 기준 | 반기 관리 | SYS-SEM | `ATTENDANCE_ROSTER_READ` 보유자, 명단 추가·수정·취소는 `ATTENDANCE_ROSTER_WRITE`, 반기 확정·수정·활성화·휴강·종료·삭제는 `SEASON_CONFIG_WRITE`(ATT-03). 권한이 없으면 그 버튼을 숨긴다 (**임시 API는 권한을 검사하지 않음**) |

> 화면 상단에 현재 로그인 사용자와 보유 권한 배지가 표시된다.
>
> **사이드바 메뉴(2026-10-22 결정)**: `시스템·계정` 아래 `동아리원 관리` · `권한 관리` 두 개다. SYS-ACC와 SYS-PERM은 따로 메뉴를 두지 않고 `권한 관리` 한 화면 안에 있다.
> `권한 관리`는 분할 화면이며, 왼쪽 목록은 `권한` 묶음(`권한 매트릭스`)과 `계정` 묶음(`운영진 계정` · `그룹 리더 계정`)으로 나뉜다. 처음에는 `운영진 계정`이 열려 있다.

---

## 3. 공통 사항 — 권한 체계 (권한 재설계 문서 기준)

### 3.1 유효 권한 계산

```
유효 권한 = 기본 세트(role, teamName)     ← 코드 (DefaultPermissions.java)
          − REVOKE + GRANT               ← DB  계정별 오버라이드
          + 리더십 파생                    ← DB  담당 그룹(admin_group_leader)에서 매 요청 계산
```

- **기본 세트는 코드다.** 역할별로 어떤 기능이 되는지의 표(매트릭스)는 `DefaultPermissions.java` 한 파일에 있고, 바꾸려면 배포한다. **화면에서 수정하지 않는다.**
- **계정별 예외는 오버라이드**다. 기본 세트 대비 더한 것(GRANT)·뺀 것(REVOKE)만 저장한다. 이것이 SYS-PERM 화면이 다루는 대상이다.
- **role·teamName이 바뀌면 그 계정의 오버라이드는 전부 삭제**된다. 오버라이드는 절대 목록이 아니라 "그 기본 세트 대비 차이"라서 base가 바뀌면 의미를 잃는다.
- 권한은 JWT에 싣지 않고 매 요청 DB에서 계산한다. 회수가 즉시 반영된다.

### 3.2 기본 세트 키 7개

| 키 (role, teamName) | 매트릭스 열 | 성격 |
| --- | --- | --- |
| `(MASTER, 서비스운영팀)` | 서운팀장 | 계정·권한 관리 포함 전 기능. **다른 부문 서류 평가·최종 합불 CUD 2행만 X** (의도, 본인 부문 서류 평가는 2026-11-06부터, 최종 합불 조회는 2026-11-23부터 O) |
| `(SUPER, 대표진)` | 대표진 | 계정 목록·리크루팅·사전알림 조회, 출결은 조회만, 점수 규칙 쓰기, 본인 부문 평가, 최종 합불. 차기대표진과 `다른 부문 서류 평가` 1행만 다름 (§3.4) |
| `(SUPER, 차기대표진)` | 차기대표진 | ↑ + 다른 부문 평가 (§3.4) |
| `(TEAM, 서비스운영팀)` | 서비스운영팀 | 계정 조회·감사로그·콘텐츠·리크루팅. 출결 전부 X |
| `(TEAM, 운영지원팀)` | 운영지원팀 | 출결 전반·점수 규칙·HOST 계정 발급 |
| `(TEAM, 기획팀·대외협력팀·디자인팀·자료연구팀)` | 기타 운영진 | 네 팀이 같은 세트. 본인 계정 조회·수정 + 활동 기수 목록 조회 + 본인 부문 서류 평가 + 최종 합불 조회 |
| `(HOST, 그룹리더)` | 스터디장 + ADV팀장 | 본인 계정 수정 하나. 출결 입력 권한은 **리더십 파생**으로 붙음 |

- `Role`은 `MASTER / SUPER / TEAM / HOST` 4종, `TeamName`에 `그룹리더`가 추가된다. `TeamName`은 팀명이 아니라 **운영진의 자리**다.
- 겸임(운영진 × 그룹 리더십)이 가능하다. 유효 권한은 합집합이며, 화면 표시는 리더십 행 기준으로 ADV·스터디를 둘 다 보여준다.
- `HOST` 계정 발급은 **출결 관리 탭 소관**이다. 이 탭은 운영진 계정만 다룬다.
    - 화면 정의서가 가리키던 `SET-HOST`는 출결 v2.0에서 **`ATT-GROUP` 스터디·팀 관리에 흡수**됐다 → [`spec/05-attendance.md`](05-attendance.md) §4.10

### 3.3 Permission 카탈로그 (52개)

| 묶음 | permission |
| --- | --- |
| 계정·시스템 | `ADMIN_ACCOUNT_READ` `ADMIN_ACCOUNT_SELF_READ` `ADMIN_ACCOUNT_SELF_WRITE` `ADMIN_ACCOUNT_WRITE` `ADMIN_ACCOUNT_CREATE_DELETE` `ADMIN_PERMISSION_WRITE` `AUDIT_LOG_READ` `ADMIN_PERMISSION_READ` `PERMISSION_MANAGE_WRITE` |
| 콘텐츠 | `CONTENT_READ` `CONTENT_WRITE` |
| 리크루팅 | `RECRUITMENT_NOTICE_READ/WRITE` `APPLICANT_CSV_READ` `APPLICATION_DELETE_ALL` `PRE_NOTIFICATION_READ/DELETE` `MEMBER_PROMOTION_WRITE` |
| 평가·합불 | `EVALUATION_OWN_TRACK_WRITE` `EVALUATION_ALL_TRACK_WRITE` `FINAL_DECISION_READ/WRITE` |
| 출결 관리 | `ATTENDANCE_{BASE,ADV,STUDY,EVENT,SCORE}_{READ,WRITE}` |
| 출결 입력탭 | `ATTENDANCE_{ADV,STUDY}_ENTRY_{READ,WRITE}` · `ATTENDANCE_{ADV,STUDY}_ENTRY_OWN_GROUP_{READ,WRITE}` |
| 기타 | `HOST_ACCOUNT_READ/WRITE` `SCORE_RULE_READ/WRITE` `ATTENDANCE_ROSTER_READ/WRITE` `SEASON_CONFIG_WRITE` |
| 동아리원 | `MEMBER_ALL_READ/WRITE`(전체 기수 목록) `MEMBER_ACTIVE_READ/WRITE`(활동 기수 목록) |

- 이름 규칙 `<대상>_<동작>`, 동작은 `READ` / `WRITE` 둘뿐.
- 서비스운영팀장(MASTER) 계정은 계정별 권한 수정 대상이 아니다(400 `PERMISSION_CUSTOM_NOT_ALLOWED`). 서비스운영팀장 계정은 화면과 API로 만들 수 없다(역할은 팀에서 정하고, `role`을 보내면 400 `INVALID_INPUT_VALUE`). 서비스운영팀장 계정의 팀·팀장 여부는 화면과 API로 바꿀 수 없고(403), 이관은 DB에서 직접 한다. 서비스운영팀장 계정 삭제는 MASTER가 둘 이상이면 하나를 지울 수 있고, 마지막 MASTER는 400 `LAST_MASTER`로 지울 수 없다. 임시 API는 개발용 시험 계정을 MASTER 수에 넣지 않는다. 역할·팀 조합이 정해진 조합이 아니면 400 `INVALID_ROLE_TEAM_COMBINATION`이다(2026-11-05 백엔드 협의). 운영진 팀·팀장·로그인 계정은 권한 관리 탭(계정 발급·이동 창)에서 정하고, 동아리원 정보 수정 창에서는 바꾸지 않는다. 팀마다 팀장은 0~1명이며 대표진·차기대표진은 팀장을 두지 않는다(400 `TEAM_HAS_NO_LEAD`).
- `_OWN_GROUP_` 4개는 기본 세트에 없고 **담당 그룹에서 계산**된다. 계정별 권한 화면에서 체크로 켜고 끌 수 없다.
- PoC 화면의 `ACCOUNT_MANAGE` · `CONTENT_MANAGE` 등 10개 묶음 이름은 **폐기**. 실제 키는 위 52개다. `ATTENDANCE_ROSTER_READ/WRITE`(반기 조회, 반기 명단 CUD)는 2026-11-05 권한 매트릭스 최신화로 더했다. `ADMIN_ACCOUNT_SELF_READ` · `MEMBER_{ALL,ACTIVE}_{READ,WRITE}` · `ADMIN_PERMISSION_READ` · `PERMISSION_MANAGE_WRITE`는 2026-11-06 권한 매트릭스 최신화로 더했다. `PERMISSION_MANAGE_WRITE`는 백엔드에 같은 권한이 없어 프론트엔드가 붙인 초안 이름이다. `SEASON_CONFIG_WRITE`(반기 설정 CUD)는 2026-12-20 백엔드 명세 ATT-03에 맞춰 더했다.

### 3.4 기능별 권한 매트릭스

기능 단위로 본 기본 세트다. 열은 §3.2의 기본 세트 키이며, `(HOST, 그룹리더)`는 담당 그룹에 따라 스터디장과 ADV 팀장으로 나눠 적는다. `O`는 허용, `X`는 불가다. 계정별 예외는 이 표를 고치지 않고 SYS-PERM(§4.2)의 오버라이드로 처리한다.

| 기능 | 서운팀장 (MASTER) | 대표진(SUPER) | 차기대표진(SUPER) | 서비스운영팀 (TEAM) | 운영지원팀 (TEAM) | 기타 운영진 (TEAM) | 스터디장(HOST) | ADV 팀장 (HOST) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 운영진 계정 목록 조회 (R) | O | O | O | O | X | X | X | X |
| 본인 계정 정보 조회 (R) `ADMIN_ACCOUNT_SELF_READ` | O | O | O | O | O | O | X | X |
| 본인 계정 정보 수정 / 비밀번호 변경 (U) | O | O | O | O | O | O | O | O |
| 타 계정 정보 수정 / 비밀번호 변경 (U) | O | X | X | X | X | X | X | X |
| 운영진 계정 생성 / 삭제 (CD) | O | X | X | X | X | X | X | X |
| 운영진 계정 권한 부여(커스텀) | O | X | X | X | X | X | X | X |
| 보안 감사 로그 조회 | O | X | X | O | X | X | X | X |
| 콘텐츠(아카이빙, FAQ, 수료자 후기, 커리큘럼) CUD | O | X | X | O | X | X | X | X |
| 리크루팅 공고 / 문항 관리 CUD | O | X | X | O | X | X | X | X |
| 리크루팅 공고 / 문항 관리 조회 (R) | O | O | O | O | X | X | X | X |
| 지원자 CSV 추출 (R) | O | X | X | O | X | X | X | X |
| 지원서 전체 삭제 | O | X | X | O | X | X | X | X |
| 사전알림명단 조회 (R) | O | O | O | O | X | X | X | X |
| 사전알림명단 전체 삭제 (D) | O | X | X | O | X | X | X | X |
| 합격자 정회원 승격 (U) | O | X | X | O | X | X | X | X |
| BASE Term 출결 관리 CUD | O | X | X | X | O | X | X | X |
| BASE Term 출결 관리 조회 (R) | O | O | O | X | O | X | X | X |
| ADV Term 출결 관리 CUD | O | X | X | X | O | X | X | X |
| ADV Term 출결 관리 조회 (R) | O | O | O | X | O | X | X | X |
| 스터디 출결 관리 CUD | O | X | X | X | O | X | X | X |
| 스터디 출결 관리 조회 (R) | O | O | O | X | O | X | X | X |
| 출결 그룹 관리 CUD | O | X | X | X | O | X | X | X |
| 행사 출결 관리 CUD | O | X | X | X | O | X | X | X |
| 행사 출결 관리 조회 (R) | O | O | O | X | O | X | X | X |
| 출석 점수 집계 CUD | O | X | X | X | O | X | X | X |
| 출석 점수 집계 조회 | O | O | O | X | O | X | X | X |
| ADV 출결 입력탭 조회 (R) | O | O | O | X | O | X | X | O |
| ADV 출결 입력탭 C | O | X | X | X | O | X | X | O |
| ADV 출결 입력탭 U (주차 안지난 경우) | O | X | X | X | O | X | X | O |
| ADV 출결 입력탭 U (주차 지난 경우) | O | X | X | X | O | X | X | X |
| ADV 출결 입력탭 D | O | X | X | X | O | X | X | X |
| 스터디 출결 입력탭 조회 (R) | O | O | O | X | O | X | O | X |
| 스터디 출결 입력탭 C | O | X | X | X | O | X | O | X |
| 스터디 출결 입력탭 U (주차 안지난 경우) | O | X | X | X | O | X | O | X |
| 스터디 출결 입력탭 U (주차 지난 경우) | O | X | X | X | O | X | X | X |
| 스터디 출결 입력탭 D | O | X | X | X | O | X | X | X |
| HOST 계정 발급 (CUD) | O | X | X | X | O | X | X | X |
| HOST 계정 발급 조회 | O | O | O | X | O | X | X | X |
| 점수 규칙 CUD | O | O | O | X | O | X | X | X |
| 점수 규칙 조회 (R) | O | O | O | X | O | X | X | X |
| 반기 명단 CUD `ATTENDANCE_ROSTER_WRITE` | O | X | X | X | O | X | X | X |
| 반기 조회 (R) `ATTENDANCE_ROSTER_READ` | O | O | O | O | O | X | X | X |
| 반기 설정 CUD(확정, 수정, 활성화, 휴강, 종료, 삭제) `SEASON_CONFIG_WRITE` | O | X | X | X | O | X | X | X |
| 본인 부문 서류 평가 CRUD | O | O | O | O | O | O | X | X |
| 다른 부문 서류 평가 CRUD | X | X | O | X | X | X | X | X |
| 최종 합불 CUD | X | O | O | X | X | X | X | X |
| 최종 합불 조회 (R) | O | O | O | O | O | O | X | X |
| 전체 기수 목록 조회 (R) `MEMBER_ALL_READ` | O | O | O | O | O | X | X | X |
| 전체 기수 목록 CUD `MEMBER_ALL_WRITE` | O | O | O | O | O | X | X | X |
| 활동 기수 목록 조회 (R) `MEMBER_ACTIVE_READ` | O | O | O | O | O | O | X | X |
| 활동 기수 목록 CUD `MEMBER_ACTIVE_WRITE` | O | X | X | O | O | X | X | X |
| 권한 관리 조회 (R) `ADMIN_PERMISSION_READ` | O | O | O | O | O | X | X | X |
| 권한 관리 CUD `PERMISSION_MANAGE_WRITE` | O | X | X | O | X | X | X | X |

- 스터디장·ADV 팀장 열의 출결 입력 권한은 기본 세트가 아니라 담당 그룹에서 계산되는 리더십 파생 권한이다(§3.1).
- 코드는 이 표를 §3.3의 permission 52개 단위로 옮긴다. 열은 §3.2의 기본 세트 키 7개이며, 스터디장·ADV 팀장 열은 그룹리더 하나로 합치고 출결 입력 칸은 담당 그룹에서 계산한다. 원본은 백엔드 `DefaultPermissions.java`이고, 이 표와 프로토타입의 `src/entities/admin-account/model/permissions.ts`는 사본이다.
- 기타 운영진 열은 기획팀·대외협력팀·디자인팀·자료연구팀에만 적용된다. 표에 없는 팀(새로 생긴 팀 포함)은 기본 권한이 없으며, 다른 팀의 권한을 대신 주지 않는다. 그 팀의 권한을 정하면 기본 세트 규칙에 더한다.
- **권한 재설계 문서와 행 구성이 한 군데 다르다(`SYS-A-6`).** 재설계 문서의 43행에는 `콘텐츠 조회` 행이 있고(`CONTENT_READ`) `본인 계정 정보 조회` 행은 없다("내 정보 보기"는 permission 없이 `/me`). 이 표는 반대다. 확인 전까지 프로토타입은 `CONTENT_READ`를 `CONTENT_WRITE`와 같은 값으로 두고, `/me`는 로그인한 계정 모두에게 연다.

#### 백엔드와 다른 항목 *(2026-12-27 확인)*

백엔드 `dev`의 `Permission`, `DefaultPermissions`와 비교했다. 아래 항목을 뺀 나머지는 권한 이름과 기본값이 같다.

| 이 저장소 | 백엔드 | 처리 |
| --- | --- | --- |
| `PERMISSION_MANAGE_WRITE` | 없음 | 아직 화면에서 쓰지 않는다. 쓰는 기준을 백엔드와 정한다(§3.5.3) |
| `CONTENT_READ` | 없음 | `SYS-A-6`에서 정한다 |
| `ATTENDANCE_ROSTER_READ` | 없음. 명단 조회는 `ATTENDANCE_ROSTER_WRITE`나 출결 조회 권한 중 하나로 허용. 그래서 출결 조회 권한이 없는 서비스운영팀은 백엔드에서 명단을 조회할 수 없음 | 실제 API를 연동할 때 백엔드 방식에 맞춘다 |

- `ATTENDANCE_ROSTER_WRITE`의 기본값은 백엔드에 맞춰 서비스운영팀장과 운영지원팀만 `O`로 고쳤다(2026-12-27 결정). 이전 값은 2026-11-05 매트릭스를 따른 것이었다.

---

### 3.5 계정 권한: 화면·API·백엔드 대조 *(2026-11-23 확인)*

계정 관련 권한(운영진 계정, HOST 계정, 권한 관리)이 어느 화면에서 무엇을 막고, 어느 API를 쓰며, 백엔드가 같은 기준으로 검사하는지 한곳에 모은다. 권한의 기본 보유는 백엔드 `DefaultPermissions`가 기준이며, 아래 표의 값은 3.4절 매트릭스와 `src/entities/admin-account/model/permissions.ts`의 `base`에서 옮겼다. 백엔드는 `backend` 저장소 `dev` 브랜치(`AdminController`의 `@PreAuthorize`, `DefaultPermissions`)를 2026-11-23에 확인했다.

원칙

- 권한은 등급(MASTER 등)이 아니라 아래 권한 이름으로 판단한다. 계정마다 권한을 바꿀 수 있어서다(3.1절)
- 화면은 권한이 없으면 버튼을 흐리게 두고 이유를 보인다(`docs/04-code-style.md` R11-2). 최종 판정은 서버(지금은 임시 API)가 한다(R11-1)
- 예외(권한과 상관없는 고정 규칙): 서비스운영팀장(MASTER) 계정의 비밀번호·아이디는 본인만 바꾼다. 본인 계정도 삭제 권한(`ADMIN_ACCOUNT_CREATE_DELETE`)이 있으면 지울 수 있고, 마지막 MASTER는 지울 수 없다(400 `LAST_MASTER`). 임시 API는 개발용 시험 계정을 MASTER 수에 넣지 않는다

#### 3.5.1 권한별 대조

기본 보유 열의 순서: 서비스운영팀장 · 대표진 · 차기대표진 · 서비스운영팀 · 운영지원팀 · 기타 운영진 · 그룹리더(HOST).

| 권한 | 이름 | 기본 보유 | 화면에서 막는 것 | 임시 API가 검사하는 경로 | 백엔드 |
| --- | --- | --- | --- | --- | --- |
| `ADMIN_ACCOUNT_READ` | 운영진 계정 목록 조회 | O O O O X X X | 권한 관리 화면의 운영진 표. 없으면 내 계정 카드만 보임(`useAdminConsole.ts`) | `GET /api/v1/admin/accounts`, `GET /api/v1/admin/account-holders` | `GET /accounts`에 같은 권한. 기본값 같음. `account-holders`는 없음 |
| `ADMIN_ACCOUNT_SELF_READ` | 본인 계정 정보 조회 | O O O O O O X | 내 계정 창의 이름·아이디·소속 영역은 이 권한이 있을 때만 보인다. 이름 아래 직함(서비스운영팀장, 기획팀 팀장, 그룹 리더)은 로그인 세션의 등급·팀으로 만들어 누구에게나 보임(`roleTitle.ts`) | `GET /api/v1/admin/accounts/me`(로그인한 계정이면 HOST 세션도 본인 정보를 받는다. `actorOf`만 확인) | `GET /accounts/me`는 권한 검사 없이 모든 계정이 조회(ADMIN-07). `GET /accounts/{id}`에서 본인 조회에 씀. 기본값 같음 |
| `ADMIN_ACCOUNT_SELF_WRITE` | 본인 계정 정보 수정 / 비밀번호 변경 | O O O O O O O | 내 계정 창의 비밀번호 칸 | `PATCH /api/v1/admin/accounts/:id/password`(본인), `PATCH /api/v1/admin/accounts/:id`(본인) | 두 경로에 같은 권한(ADMIN-06·04). 기본값 같음 |
| `ADMIN_ACCOUNT_WRITE` | 타 계정 정보 수정 / 비밀번호 변경 | O X X X X X X | 권한 관리 표의 비밀번호 재설정, HOST 계정 화면의 운영진 계정 재설정. 권한 저장에서 마지막 보유자와 본인에게서는 회수할 수 없음 | 같은 두 경로(다른 계정) | 같음. 기본값 같음 |
| `ADMIN_ACCOUNT_CREATE_DELETE` | 운영진 계정 생성 / 삭제 | O X X X X X X | 권한 관리 "+ 계정" 버튼, 삭제 버튼 | `POST /api/v1/admin/accounts`, `DELETE /api/v1/admin/accounts/:id`, `GET /api/v1/admin/members/options` | `POST /accounts`(ADMIN-02), `DELETE /accounts/{id}`(ADMIN-05), `GET /members/options`(MEM-05)에 같은 권한 |
| `ADMIN_PERMISSION_WRITE` | 운영진 계정 권한 부여(커스텀) | O X X X X X X | 권한 창의 저장. 권한 저장에서 마지막 보유자와 본인에게서는 회수할 수 없음 | `PUT /api/v1/admin/accounts/:id/permissions` | 권한 이름과 기본값은 있음. 권한 저장 API는 없음 |
| `ADMIN_PERMISSION_READ` | 권한 관리 조회 | O O O O O X X | 아직 판단에 쓰지 않음(카탈로그에만 있음) | 없음 | 권한 이름과 기본값은 있음 |
| `PERMISSION_MANAGE_WRITE` | 권한 관리 CUD | O X X O X X X | 아직 판단에 쓰지 않음(카탈로그에만 있음) | 없음 | 없음 |
| `HOST_ACCOUNT_READ` | HOST 계정 발급 조회 | O O O X O X X | 그룹 계정 관리 화면 | `GET /api/v1/admin/host-accounts/groups`(ADMIN-13) | ADMIN-13에 같은 권한 |
| `HOST_ACCOUNT_WRITE` | HOST 계정 발급 CUD | O X X X O X X | 그룹 계정 관리 화면의 HOST 계정 비밀번호 재설정(`passwordResetBlock.ts`). 발급 버튼은 아직 막지 않음(SYS-GATE) | `POST /api/v1/admin/attendance/groups/:groupId/leader/account`(ATT-81), `PATCH /api/v1/admin/accounts/:id/password`(HOST 계정 대상) | 권한 이름과 기본값은 있음. 발급 API(ATT-81)는 없음. 비밀번호 변경(ADMIN-06)은 이 권한을 받지 않음 |

#### 3.5.2 비밀번호를 바꾸는 곳

API는 하나다: `PATCH /api/v1/admin/accounts/{id}/password`(ADMIN-06). 경로의 `{id}`가 내 계정이면 본인 변경, 다른 계정이면 재설정이다.

| 바꾸는 것 | 화면 | 필요한 권한 | 기본 보유 | 요청 본문 |
| --- | --- | --- | --- | --- |
| 본인 비밀번호 | 화면 위 프로필의 "내 계정" 창에서만. 현재 비밀번호를 먼저 입력한다. 바꾸면 다시 로그인한다 | `ADMIN_ACCOUNT_SELF_WRITE` 또는 `ADMIN_ACCOUNT_WRITE` | 전원(HOST 포함) | `{ current_password, new_password }`. 현재 비밀번호가 없으면 400 `INVALID_INPUT_VALUE`, 틀리면 400 `INVALID_CURRENT_PASSWORD`(backend-docs ADMIN-06. 401은 인증 실패에만 씀) |
| 다른 운영진 계정 | 권한 관리 화면 관리 칸의 비밀번호 재설정 | `ADMIN_ACCOUNT_WRITE` | 서비스운영팀장 | `{ new_password }` |
| HOST 계정 | 그룹 계정 관리 화면의 비밀번호 재설정 | `HOST_ACCOUNT_WRITE` 또는 `ADMIN_ACCOUNT_WRITE` | 서비스운영팀장, 운영지원팀 | `{ new_password }` |

- 권한 관리 화면에서는 본인 비밀번호를 바꾸지 않는다. 본인 줄의 버튼은 "본인 비밀번호는 화면 위 내 계정에서 바꿔 주세요"로 막는다(#92)
- 서비스운영팀장(MASTER) 계정은 다른 사람이 재설정할 수 없다(임시 API 400 `CANNOT_MODIFY_MASTER_CREDENTIALS`)

#### 3.5.3 백엔드에 없는 것 (백엔드에 요청 필요)

| 없는 것 | 영향 | 이번 결정 |
| --- | --- | --- |
| ADMIN-06이 `HOST_ACCOUNT_WRITE`로 HOST 계정 비밀번호를 재설정하는 규칙 | 실제 백엔드에 연결하면 운영지원팀의 HOST 계정 재설정이 403이 됨 | 권한 표(운영지원팀 가능)대로 두고 백엔드에 추가 요청 |
| 현재 비밀번호가 틀렸을 때 400 `INVALID_CURRENT_PASSWORD` | 백엔드 dev는 아직 401(`ErrorCode.INVALID_CURRENT_PASSWORD`, 2026-12-01 확인). 실제 API에 연결하면 화면이 토큰 갱신을 시도해 오류 안내 대신 로그아웃될 수 있음 | 명세(400)대로 두고 백엔드에 맞춤 요청. 2026-12-01 기준 backend 이슈 없음(BOAZ-website/backend#232의 ADMIN-06 항목은 HOST 재설정만 다룸) |
| HOST 계정 발급 API(ATT-81) | 그룹 계정 관리 화면의 발급은 임시 API로만 동작 | 백엔드 HOST 계정 작업 때 |
| 권한 관리 API(권한 카탈로그 `GET /api/v1/admin/permissions`, 계정별 권한 저장 `PUT /api/v1/admin/accounts/{id}/permissions`, 계정 보유자 목록 `GET /api/v1/admin/account-holders`) | 권한 창은 임시 API로만 동작 | SYS-PERM 실제 API 연동 때 |
| `PERMISSION_MANAGE_WRITE` 권한 | 권한 표의 "권한 관리 CUD" 행을 서버가 검사하지 않음 | 프론트도 아직 판단에 쓰지 않음. 쓰는 기준을 백엔드와 정함 |
| ADMIN-07(`/accounts/me`) 응답의 등급(`role`)·아이디(`username`) | 내 계정 창이 보여 주는 값이 응답에 없음 | 백엔드에 추가 요청 |
| HOST의 본인 계정 조회 제한 | 권한 표는 HOST의 본인 계정 정보 조회를 X로 두지만 ADMIN-07은 권한 없이 누구나 조회 | 화면에서만 숨김. 백엔드와 맞출지 확인 |

## 4. 화면별 기능 명세

### 4.1 운영진 계정 관리 `SYS-ACC`

**화면 목적**: 관리자 시스템을 사용하는 운영진 계정과 계정별 역할·권한 상태를 확인하고 관리한다. **서비스운영팀장(MASTER) 전용** 화면이다.

**위치(2026-10-22 결정)**: 별도 메뉴가 아니라 `권한 관리` 화면 왼쪽 목록의 `운영진 계정`이다. 모든 팀을 한 표로 보여 주고 팀 필터로 좁힌다.
표의 열은 팀 / 구분(팀장·팀원·대표진 등) / 이름 / 기수 / 부문 / 아이디 / 관리(비밀번호 재설정·권한·삭제)다. 아래의 상단 요약 지표·목록 컬럼·필터는 v1.2 기준 정의로, 현재 화면에는 요약 지표와 검색이 없다.

**기능 목록**

| ID | 기능 | 설명 |
| --- | --- | --- |
| ACC-01 | 운영진 계정 조회 | 계정 목록과 기본 정보 확인 |
| ACC-02 | 역할·권한 확인 | 계정에 부여된 역할과 접근 권한 확인 |
| ACC-03 | 계정 발급 | `새 운영진 계정 발급`으로 신규 계정 생성 |
| ACC-04 | 계정 수정 | 계정 정보·역할 변경 |
| ACC-05 | 비밀번호 변경 | 다른 운영진 계정의 비밀번호 재설정. 본인 비밀번호는 이 화면이 아니라 화면 위 프로필의 "내 계정" 창에서 바꾼다(3.5절 "비밀번호를 바꾸는 곳") |
| ACC-06 | 계정 삭제 | 사용하지 않는 계정 삭제. 백엔드는 계정에 삭제 표시만 하고 그 계정이 남긴 서류 평가를 보존함. 임시 API는 계정 행을 지워 평가도 함께 지워짐(임시 API만의 차이) |

**상단 요약 지표**

전체 활성 운영진 / `MASTER` 인원 / `SUPER` 인원 / `TEAM` 인원

**목록 컬럼**

아이디(`username`) / 성명 / 역할(`role`) / 소속 부서(`team_name`) / 트랙(`track`) / 기수 / 생성 일시 / 관리 액션(비밀번호 변경·수정·삭제)

**필터**: 역할 / 부서 / 트랙 + 아이디·성명 검색

**적용 규칙 (권한 재설계 문서 확정)**

| 규칙 | 내용 |
| --- | --- |
| 계정 권한 3분리 | `ADMIN_ACCOUNT_SELF_WRITE`(본인 정보·비밀번호, 전원) / `ADMIN_ACCOUNT_WRITE`(타인 수정, MASTER) / `ADMIN_ACCOUNT_CREATE_DELETE`(생성·삭제, MASTER) |
| 목록 조회 | `ADMIN_ACCOUNT_READ` 보유자만. 본인 정보는 `/me`로 별도 |
| role·teamName 변경 | 해당 계정의 **오버라이드 전부 삭제** → 변경 전 경고 모달에 명시 |
| 본인 role·teamName 변경 | **금지** (락아웃 방지) |
| 락아웃 방지 | `ADMIN_ACCOUNT_WRITE`·`ADMIN_PERMISSION_WRITE` 각각에 대해, 권한 저장(PUT)에서 유효 보유자가 1명이면 회수를 차단하고, 자기 자신의 회수는 카운트와 무관하게 차단. 이 차단은 권한 저장에만 해당하며 계정 삭제·팀 변경에는 적용하지 않는다(계정 삭제는 마지막 MASTER만 400 `LAST_MASTER`). `ADMIN_PERMISSION_WRITE`를 넣은 이유: 마지막 보유자가 자기 권한을 빼면 빼앗긴 권한을 다시 줄 사람이 없어진다(2026-10-25 추가, 백엔드와 같은 규칙으로 맞출지 확인 필요) |
| 겸임자 표시 | 소속은 리더십 행 기준으로 ADV·스터디 둘 다 표시 |
| 조합 검증 | `(SUPER, 그룹리더)` 같은 무의미 조합은 권한 0으로 닫힘 → 생성·수정 시 유효 조합 검증 |

**비밀번호를 바꾸는 곳과 권한**: 3.5절 "계정 권한: 화면·API·백엔드 대조"를 본다.

> 계정 발급 시 초기 비밀번호를 담당자에게 어떻게 전달하는지 정의가 필요하다. (→ 6장)

---

### 4.2 계정별 권한 관리 `SYS-PERM`

**화면 목적**: 계정 하나를 골라 **기본 세트 대비 예외(오버라이드)** 를 조정한다. 예외를 조정하기 전에 역할별 기본 세트를 확인할 수 있도록 기본 세트 표를 **조회 전용**으로 함께 보여 준다. 기본 세트는 코드라 이 표에서 수정하지 않는다 (SYS-A-1).

**진입** (2026-10-22 결정으로 v1.2의 분할 화면·오른쪽 패널 탭 구성에서 바뀜)

- 계정별 권한(PERM-01~05)은 **권한 편집 창(팝업)** 이다. 별도 메뉴가 없다.
  - `권한 관리` → `운영진 계정` 표에서 이름 또는 `권한` 버튼을 누르면 열린다
  - `권한 관리` → `그룹 리더 계정` 표에서 이름을 누르면 열린다. HOST 계정만 있는 사람은 운영 권한 없이 안내만 보이는 조회 전용 창이다
  - 창을 연 사람은 주소 `#system-accounts/<회원 id>`에 남는다. 새로고침하거나 감사 로그의 이름에서 들어와도 창이 열린 채 시작한다
  - 창 위쪽에 기본 정보(기수·부문·소속 운영진·ADV 권한·스터디 권한), 아래쪽에 운영 권한 편집기가 있다
- 역할별 기본 권한(PERM-06)은 `권한 관리` 왼쪽 목록 맨 위의 `권한 매트릭스`다

**기능 목록**

| ID | 기능 | 설명 |
| --- | --- | --- |
| PERM-01 | 권한 목록 렌더 | `Permission.values()` API로 52개를 두 목록으로 렌더: 왼쪽은 그 계정이 가진 권한, 오른쪽은 추가할 수 있는 권한. 버튼으로 두 목록 사이를 옮긴다. **프론트 하드코딩 없음.** 3.3절 8묶음으로 그룹핑 |
| PERM-02 | 기본 세트 표시 | 해당 계정 `(role, teamName)` 기본 세트가 왼쪽 목록의 시작값. 오버라이드로 바뀐 항목만 **표시** — 기본에 없는데 더한 권한은 왼쪽에 `추가`, 기본인데 뺀 권한은 오른쪽에 `기본에서 제외`. 표시된 것이 곧 커스텀 내역 |
| PERM-03 | 리더십 파생 표시 | `_OWN_GROUP_` 4개는 담당 그룹에서 계산되므로 **읽기 전용**, 체크 불가. 담당 그룹 목록 함께 표시 |
| PERM-04 | 저장 | 체크된 **최종 집합**을 PUT. GRANT/REVOKE 계산은 서버. 저장 시 해당 계정 오버라이드 전삭제 후 재삽입 |
| PERM-05 | 오류 처리 | 자기 자신의 `ADMIN_ACCOUNT_WRITE`·`ADMIN_PERMISSION_WRITE` 회수 거부 · 마지막 보유자 회수 거부 → 사유 표시 |
| PERM-06 | 역할별 기본 권한 조회 | 권한 52개 × 기본 세트 7개 표. 기본 세트에 포함된 칸만 표시하고, 리더십 파생 권한은 그룹리더 열에 `자동`으로 표시. **조회 전용**, 계정별 예외는 보여 주지 않음 |

**접근**: `ADMIN_PERMISSION_WRITE` 보유자 (기본 세트에서는 `(MASTER, 서비스운영팀)`)

> 프론트가 GRANT/REVOKE를 계산하면 안 된다. 서버가 매번 현재 기본 세트와 diff해야, 나중에 기본 세트가 바뀌어도 저장된 오버라이드가 "의도한 차이"로 남는다.

---

### 4.3 보안 감사 로그 `SYS-LOG`

**화면 목적**: 관리자 시스템에서 발생한 주요 계정·권한 관련 행위와 변경 이력을 확인한다.

**기능 목록**

| ID | 기능 | 설명 |
| --- | --- | --- |
| LOG-01 | 관리 행위 이력 확인 | 계정·권한 관련 주요 변경 기록 확인 |
| LOG-02 | 이력 추적 | 누가 언제 어떤 관리 작업을 수행했는지 확인 |

**목록 컬럼**

발생 일시 / 수행자(Actor) / 액션 유형 / 대상(Target) / 상세 내용 / IP 주소

**액션 유형 (화면 기준)**

`ACCOUNT_CREATE` (계정 발급) / `PASSWORD_RESET` (비밀번호 재설정) / `PERMISSION_GRANT` (권한 부여)

> **구현한다(확정).** 다만 권한 재설계(v3) 범위 밖이라 **별도 착수** 항목이다 — 감사 로그 구현체가 현재 코드에 없고, 권한 구현이 끝난 뒤 붙인다. 기록 대상은 되돌릴 수 없는 작업(출결 수정 · 콘텐츠 삭제 · 합불 확정 · 승격 · 계정 생성 · 권한 변경 · 지원서 삭제)을 기본안으로 하고, 저장 항목·보관 기간은 착수 시 백엔드와 확정한다. (→ 6장)
> 감사 로그가 없는 동안은 권한 변경 이력이 DB의 오버라이드 행(`granted_by` · `created_at`)으로만 남는다.
> **비가역 작업은 그 공백을 먼저 메운다.** [`04-evaluation.md`](04-evaluation.md) §4.5가 공용 감사 테이블을 정의하고 `PROM-05`·`DEL-05`가 거기에 INSERT한다. `SYS-LOG`는 새 테이블을 만드는 것이 아니라 **그 테이블을 조회 대상으로 삼는다.** 통합도 백필도 필요 없다.

---

### 4.4 ~~평가자 계정 일괄 생성·회수~~ *(폐기)*

**폐기 사유**: 서류 평가는 **운영진만 수행**하며 외부 평가자를 쓰지 않는다. 권한 설계상 서비스운영팀·운영지원팀·기타 운영진 기본 세트에 `EVALUATION_OWN_TRACK_WRITE`가 포함되어, **모든 운영진이 별도 발급 없이 본인 부문 평가 권한을 갖는다.** 전 부문 평가가 필요한 경우는 대표진·차기대표진 기본 세트에 이미 포함된다.

⇒ 평가자용 계정을 따로 만들 필요가 없으므로 이 화면을 두지 않는다. 예외적으로 특정 계정에 평가 권한을 더하거나 뺄 일이 생기면 **4.2절 계정별 권한 관리(SYS-PERM)** 로 처리한다.

---

### 4.5 회원(User) 관리 `SYS-MEM` *(신규 — PoC 화면 없음)*

**화면 목적**: 정회원 승격(서류 평가 EVL-PROM) 결과를 포함해 **현재 회원 명단을 조회**한다. 조회 전용이며, 승격 실행 버튼은 없다.

| ID | 기능 | 설명 |
| --- | --- | --- |
| MEM-01 | 회원 목록 조회 | 기수 · 부문 · 회원 유형(`MEMBER` 등) 필터, 이름 검색 |
| MEM-02 | 승격 결과 확인 | 승격 일시 · 승격 처리자 · 출신 지원서 기수 표시 |
| MEM-03 | 회원 상세 | 기본 정보 · 계정 상태. 출결 개인 타임라인(출결 관리 ATT-TL)으로 연결 |

활동 상태는 활동(`ACTIVE`)·수료(`COMPLETED`)·미수료(`NOT_COMPLETED`)·탈동(`WITHDRAWN`) 네 가지다. 활동 중인 회원의 이름·기수·부문은 고칠 수 없다(400 `ACTIVE_MEMBER_IDENTITY_LOCKED`). 탈동은 정보 수정에서 활동 상태를 탈동으로 바꿔 처리하고(운영진·HOST 계정·현재 반기 팀장이면 409), 휴지통 버튼(DELETE)은 잘못 등록한 회원을 지운다. 지운 회원은 행을 남기고 목록에서만 뺀다(soft delete). 팀원·팀장으로 활동한 기록이 있으면 409 `MEMBER_HAS_ENROLLMENTS`다. 반기 명단에만 있으면(추가할 때 현재 반기 명단에 자동으로 들어간다) 그 명단 행과 함께 지운다(2026-11-08). 미수료는 수료기수 목록이 아니라 탈동 목록("탈동·미수료")에 함께 보인다(2026-11-05 백엔드 협의).

> **왜 별도 화면이 필요한가.** 승격 화면(`EVL-PROM`)도 명단을 보여주지만, 그 화면의 조회 대상은 지원서다. 리크루팅이 끝나면 [`04-evaluation.md`](04-evaluation.md) §4.4가 지원서를 전부 삭제하므로 `EVL-PROM`은 조회 대상을 잃는다. **승격 이후 시점에 회원을 확인하는 경로가 따로 있어야 한다.**
> 실행과 조회는 시점도 주체도 다르다는 점에서 [`ia/01-ia-strategy.md`](../ia/01-ia-strategy.md) 규칙 2에도 부합한다.
> 원본 화면 정의서에 없어 **본 명세서에서 신규로 정의**한다.

### 4.6 반기 관리 `SYS-SEM` *(2026-11-05 추가 — 임시 API 단계)*

**화면 목적**: 반기 하나의 이름·기수·기간·주차·명단을 한 화면에서 정한다. 상태는 진행 예정·진행·종료 세 가지다. 반기는 "새 반기 시작"으로만 만든다. "새 반기 시작"을 누르면 목록에 "진행 예정" 묶음이 생기고, 입력한 뒤 "적용"을 눌러 명단을 고르면 진행 예정 반기로 등록된다(진행 반기는 그대로). 진행 예정 반기를 열어 "활성화"를 누르면 진행 반기의 종료 점검 → 종료 → 활성화를 차례로 하고, "진행 예정" 묶음은 사라진다. 종료 버튼은 따로 없다. 화면에 들어오면 진행 반기가 열려 있다(2026-11-07 결정: 2026-11-06에 없앤 준비·활성화 단계를 다시 둠. 2026-11-13: 활성화가 진행 반기를 자동으로 종료하지 않는 백엔드 ATT-05·10·11 반영).

| ID | 기능 | 입력 방식 | 설명 |
| --- | --- | --- | --- |
| SEM-01 | 기본 | 직접 입력 · 버튼 | 반기 이름(예: `26-2`)과 상반기(H1)·하반기(H2) 드롭다운(반기 이름의 N과 맞아야 함, 2026-11-20 추가). 상태(진행 예정·진행·종료). 목록의 삭제 버튼은 진행 예정 반기에만 있다 |
| SEM-02 | 기수 지정 | 직접 선택 | 이번 반기의 BASE 기수와 ADV 기수(예: 28기 BASE, 27기 ADV). 반기 번호는 BASE 기수와 같다. 저장한 뒤에는 바꿀 수 없다. |
| SEM-03 | 기간 | 직접 입력 | 방학·학기 각각의 시작일·종료일. 방학 종료일은 학기 시작일보다 앞이어야 한다. 방학은 7주 이상, 학기는 10주 이상이어야 한다(2026-11-08 결정, 서버 400 `INVALID_DATE_RANGE`) |
| SEM-04 | 1주차 시작일 | 직접 입력 + 확인 | BASE · ADV · 방학 스터디 · 학기 스터디별 1주차 시작일. BASE·ADV는 각자의 시작일부터 방학·학기를 이어 1~16주차, 스터디는 1~8주차 날짜를 7일씩 더해 자동으로 보여 준다(2026-11-08 결정). 방학·학기 사이 쉬는 주는 휴강 주차로 뺀다 |
| SEM-05 | 휴강 주차 | 드롭다운(여러 주 체크) | 방학·학기 드롭다운에서 공통 주차(방학·학기 기간을 월~일 주로 나눠 이어 센 번호)를 체크한다. 휴강은 모든 활동(BASE·ADV·스터디)에 적용된다(백엔드 ATT-09). 새 반기는 2주까지(ATT-82·03), 확정된 반기는 한도 없이 주차마다 영향 건수를 확인한 뒤 바로 저장한다(2026-11-13) |
| SEM-06 | 명단 | 자동 명단 + 수료 기수 추가 | 반기를 만들 때 서버가 이번 반기의 BASE·ADV 기수 활동 중 회원을 기수 단위로 명단에 넣는다(ATT-03). 스터디는 수료 기수 회원도 참여할 수 있어, BASE·ADV 기수가 아닌 동아리원(탈동 제외)을 기수·이름으로 걸러 체크해 수료 기수로 더한다(ATT-19, 줄 클릭, Shift 범위 선택, 보이는 사람 모두 고르기). 명단 표에는 기수·부문·이름·병행 여부(병행 부문, 없으면 `-`)·구분을 보이고, 고치는 동안 BASE·ADV 줄의 병행 부문을 바꿀 수 있다(ATT-21). 시작한 병행(병행 부문 출결 기록이 있거나 ADV 팀이 2곳 이상)은 바꾸거나 지우지 못하고 포기만 입력한다. 진행 반기 화면에서도 더하거나 빼고 저장할 수 있다(2026-11-20 변경) |
| SEM-07 | 적용 · 활성화 | 버튼 | 적용: 명단에 한 명 이상 있어야 누를 수 있고, 진행 예정 반기로 등록한다. 활성화: 진행 예정 반기 화면에 있다. 확인 창을 거친 뒤 진행 반기가 있으면 ① 종료 점검(막는 항목이 있으면 이유를 알리고 멈춤) ② 진행 반기 종료 ③ 활성화를 차례로 한다. 종료 뒤 활성화만 실패하면 진행 반기가 없는 채로 남고, 다시 누르면 활성화만 한다. 저장하지 않은 일정·명단이 있으면 누를 수 없다. |

**BASE·ADV 1주차 시작일(SEM-04)** (2026-12-31 결정, #569)

- 처음 고를 때는 BASE와 ADV를 같은 날로 함께 채우고, 그 뒤에는 따로 고친다.
- 두 날짜가 다르면 ADV 칸 아래에 안내만 보이고 저장은 막지 않는다.
- ADV 날짜가 비었거나 기간 밖이면 ADV 칸 아래에 오류를 보이고 저장을 막는다.

**상태 규칙**

| 상태 | 뜻 | 할 수 있는 것 |
| --- | --- | --- |
| 진행 예정 (`DRAFT`) | 새 반기 작성에서 적용한 반기. 한 번에 하나. 반기 관리에만 보이고 출결 화면에는 보이지 않는다 | 모든 설정 수정, 삭제, 활성화. 활성화하면 진행 반기가 된다 |
| 진행 (`ACTIVE`) | 출결 화면이 기준으로 쓰는 반기. 한 번에 하나 | 명단(병행 정보 추가, 스터디에 참여하는 수료 기수 추가)과 휴강 주차만 수정. 나머지 설정은 조회만. 종료 점검을 통과해야 종료된다 |
| 종료 (`ARCHIVED`) | 지난 반기 | 조회만 |

- 진행 예정 반기만 모든 설정을 고치고 지울 수 있다. 진행 반기는 명단(병행 정보 추가, 스터디에 참여하는 수료 기수 추가)과 휴강 주차만 고치고, 나머지 설정(반기 이름·상반기·하반기, 기수, 기간, 1주차 시작일, ADV 팀장 입력 시작 주차, 점수 규칙 버전)은 고칠 수 없다. 진행 예정이 아닌 반기를 고치면 서버가 409 `SEASON_NOT_DRAFT`로 막는다(2026-11-20 정리, 백엔드 ATT-04). 종료 반기는 서비스운영팀장(MASTER)을 포함해 모든 계정이 조회만 하고, 서버도 409 `SEMESTER_LOCKED`로 막는다(2026-11-13 변경. 이전에는 진행 반기도 조회만 했다).
- 반기 삭제는 행을 지우지 않는다(soft delete, `cohorts.deleted_at`). 지운 반기는 목록·조회·중복 검사에서 빠진다.
- 활성화는 진행 반기를 자동으로 종료하지 않는다. 진행 반기가 있으면 409 `ACTIVE_SEMESTER_EXISTS`이고, 종료 점검(백엔드 ATT-10) → 종료(ATT-11)를 먼저 한다. 화면은 활성화 버튼 하나로 세 API를 차례로 부른다(백엔드 ATT-05, 2026-11-13).
- 종료 점검은 진행 반기의 마지막 주차가 마감됐는지와 막는 항목(승인 대기·미해결 반려·필수 제출 누락)을 본다. 임시 API는 제출 승인 상태가 없어 마지막 주차가 끝났는지만 본다. 주차 마감은 날짜로만 판정한다(주차 종료일 다음 날부터 마감, 백엔드 ATT-08). 반기 관리 화면에는 주차 마감 버튼이 없다.
- 진행 반기를 종료하면 맡은 그룹 연결을 비우고, 시작 전·진행 중인 그룹을 맡지 않은 HOST 계정을 지운다(진행 예정 반기 팀장으로 미리 지정된 계정은 남는다). 팀·출결 기록은 남는다.
- 반기 관리는 반기 목록(백엔드 ATT-01, `GET .../seasons`)으로 진행 예정·진행·종료 반기를 모두 받는다. 출결 화면의 반기 선택은 출결 메타 API(`GET /api/v1/attendance/meta`)를 쓴다. 출결 기록이 없는 반기도 보인다.
- ADV 출결 관리의 주차는 반기 관리의 1주차 시작일·휴강과 따로 관리한다. 이 화면은 주차 API(`GET /api/v1/semesters/:semester/weeks`)의 값만 쓰고, 반기 일정을 저장해도 그 값은 바뀌지 않는다(2026-11-06 결정). 실제 주차 목록은 백엔드 API로 받는다. BASE 출결 관리는 출석부(ATT-37)가 주는 반기 관리의 주차와 날짜를 쓴다(#543).

**임시 API 계약 (백엔드 명세 ATT-01~12·18·19·21·22·82·83 기준, 2026-12-20)**

경로 앞의 `...`는 `/api/v1/admin/attendance`다. 성공 응답은 `{ status, data }`로 감싸고, 필드는 snake_case다. ADV 출결 관리는 아직 옛 주차 조회 API(`GET /api/v1/semesters/:semester/weeks`)를 쓴다. 명세 주차(ATT-08)로 옮기는 일은 #293에서 한다.

| 메서드 · 경로 | 요청 | 응답 | 오류 |
| --- | --- | --- | --- |
| `GET /api/v1/admin/attendance/seasons` (ATT-01) | — | `{ status, data: [{ id, name, year, half, status(DRAFT·ACTIVE·ARCHIVED), base_term, adv_term, start_date, end_date, is_editable }] }`. 진행 예정 → 진행 → 종료, 최근 반기부터 | — |
| `GET .../seasons/current` (ATT-06) | — | `{ season, state, period_type, current_week, next_week }`. `state`는 `NO_ACTIVE_SEASON` · `BEFORE_SEASON` · `IN_WEEK` · `BETWEEN_PERIODS` · `AFTER_SEASON`. 진행 반기가 없어도 200 | — |
| `GET .../seasons/:seasonId/term-options` (ATT-07) | — | `[{ term, count, season_roles, role_counts }]`. 기수 내림차순, 등록 취소한 줄은 세지 않음 | 404 `SEASON_NOT_FOUND` |
| `GET .../seasons/:seasonId` (ATT-02) | — | 반기 상세: 기본값, 활동별 1주차 시작일(`*_start_on`), `first_weeks`, `adv_leader_entry_from_week`, `score_rule_set`, `periods`, `void_weeks`, `roster_summary` | 404 `SEASON_NOT_FOUND` |
| `GET .../seasons/:seasonId/weeks` (ATT-08) | — | 공통 주차 `[{ week_id, week_no, period_type, period_week_no, start_date, end_date, is_void, is_current, is_closed, activity_week_nos, ... }]` | 404 |
| `POST .../seasons/preview` (ATT-82) | ATT-03 본문에서 `score_rule_set_id`를 뺀 것 | 저장하지 않은 주차·자동 명단(`roster_members`)·중복 여부(`conflicts`) | 400 `INVALID_INPUT_VALUE` · `SEASON_PERIOD_OVERLAP` · `SEASON_VOID_WEEK_LIMIT_EXCEEDED` |
| `POST .../seasons` (ATT-03) | `{ name, half, base_term, adv_term, score_rule_set_id, periods[2](월요일 시작·일요일 끝), base_start_on, adv_start_on, vacation_study_start_on, semester_study_start_on, void_week_nos }` | 201. DRAFT 반기. 응답에 `adv_leader_entry_from_week_no`와 `adv_leader_entry_from_week`를 담는다. 명단은 BASE·ADV 기수의 활동 중 회원으로 서버가 만든다. ADV 팀장 입력 시작 주차는 ADV 4주차 | 400 위와 같음, 409 `DUPLICATE_ACTIVITY_SEASON` · `DUPLICATE_BASE_TERM`, 404 `SCORE_RULE_SET_NOT_FOUND` |
| `PATCH .../seasons/:seasonId` (ATT-04) | 보낸 칸만 바꿈: `name`, `half`, `*_start_on`, `adv_leader_entry_from_week_id`(null이면 닫음), `score_rule_set_id`, `periods`, `base_weekdays`(BASE 부문별 활동 요일. 보내면 세 부문을 한 번씩 담아 통째로 바꿈). 기수는 받지 않음 | ATT-02 모양에서 `void_weeks`를 뺀 것. 기간을 바꾸면 같은 달력 주의 주차 id·휴강을 그대로 둔다 | 409 `SEASON_NOT_DRAFT` · `SEASON_ADV_ENTRY_WEEK_CHANGED` · `SEASON_WEEK_IN_USE`, 400 `INVALID_INPUT_VALUE` |
| `DELETE .../seasons/:seasonId` (ATT-83) | — | `{ status: 200, data: null }`. 기간·주차·명단·그룹을 함께 지운다 | 409 `SEASON_NOT_DELETABLE`(진행 예정이 아니거나 출결 기록이 있음) |
| `PATCH .../seasons/:seasonId/activate` (ATT-05) | 본문 없음 | `{ id, name, year, half, status: ACTIVE, is_editable: false }` | 409 `ACTIVE_SEASON_EXISTS`(`data`에 `active_season_id`, `active_season_name`) · `SEASON_NOT_DRAFT` |
| `GET .../seasons/:seasonId/archive-readiness` (ATT-10) | `period_id`(선택) | `{ season_id, season_status, season_block_reason, can_archive, last_week, period, blocker_counts, blocking_items, newbie_study_missing }`. `newbie_study_missing`은 방학 스터디에 하나도 속하지 않은 신입(종료를 막지 않는 경고, 학기 기간 점검이면 빈 배열). 임시 API는 막는 항목으로 마지막 주차가 끝났는지만 본다 | 404 |
| `PATCH .../seasons/:seasonId/archive` (ATT-11) | `{ confirm: true }` | `{ id, name, status: ARCHIVED, ... }`. 맡은 그룹이 없어진 HOST 계정을 지운다 | 409 `SEASON_NOT_FINISHED` · `SEASON_ARCHIVED` · `SEASON_NOT_ACTIVE` |
| `PATCH .../weeks/:weekId/void?dry_run=` (ATT-09) | `{ is_void }` | `{ week_id, is_void, changed, dry_run, impact }`. 명세는 반기 전체 2주까지이고, 임시 API는 운영 기준(중간·기말 2주씩)에 따라 4주까지 받는다 | 400 `SEASON_VOID_WEEK_LIMIT_EXCEEDED`, 409 `SEASON_ARCHIVED` · `SEASON_WEEK_IN_USE`(방학 스터디 기간 주차이고 그 주 이후에 멘멘 제출·기록이 있음, `dry_run`도 막음) |
| `GET .../score-rule-sets` (ATT-12, 협의 중) | — | `{ rule_sets: [{ id, name, ... }] }` | — |
| `GET .../seasons/:seasonId/enrollments` (ATT-18, 협의 중) | `term`, `season_role`, `track`, `keyword`, `include_cancelled` | `{ summary, total_count, enrollments: [{ enrollment_id, member_id, ..., parallel_track, version }] }` | 400 `INVALID_PARAMETER_TYPE` |
| `POST .../seasons/:seasonId/enrollments` (ATT-19, 협의 중) | `{ enrollments: [{ member_id, season_role, menmen_joined?, parallel_track?, note? }] }`. 여러 명을 한 번에 보내고, 한 명이라도 실패하면 아무도 넣지 않는다 | 201. `{ enrollments: [...] }`. 등록 취소한 회원이면 다시 살린다(`is_rejoined`) | 404 `MEMBER_NOT_FOUND`, 409 `MEMBER_WITHDRAWN` · `MEMBER_EXPELLED` · `DUPLICATE_ENROLLMENT`(이 넷은 `data.member_ids`에 걸린 회원), 409 `SEASON_ARCHIVED`, 400 `INVALID_INPUT_VALUE`(빈 배열, 같은 회원 중복) |
| `PATCH .../enrollments/:enrollmentId` (ATT-21, 협의 중) | `{ version, season_role?, parallel_track?, menmen_joined?, note? }` | 바꾼 명단 줄(`version` + 1) | 409 `OPTIMISTIC_LOCK_CONFLICT` · `ENROLLMENT_IN_USE` |
| `DELETE .../enrollments/:enrollmentId` (ATT-22, 협의 중) | `{ version }` | `{ status: 200, data: null }` | 409 `ENROLLMENT_IN_USE`(출결 기록·출결 제출 항목·그룹장 이력 있음) · `OPTIMISTIC_LOCK_CONFLICT`, 400 `INVALID_INPUT_VALUE`(`version` 없음) |

> 날짜는 모두 `YYYY-MM-DD`다. 쓰기 API는 감사 로그에 `SEMESTER_CREATE`(적용) · `SEMESTER_ARCHIVE`(종료) · `SEMESTER_ACTIVATE`(활성화) · `SEMESTER_SCHEDULE_SET` · `SEMESTER_MEMBERS_SET` · `SEMESTER_DELETE`로 남는다.
> 무효 주차의 변경 이력 표시(WBS SYS-SEM RULE-02)는 2026-11-05 기준 화면에 없다.

---

## 5. API 요구사항

권한 재설계 문서 5단계에서 아래가 제공된다.

| API | 내용 | 사용 화면 |
| --- | --- | --- |
| `GET /admin/accounts/me` | 유효 permission 목록 포함 → 프론트 게이팅 근거 | 전 화면 |
| `Permission.values()` 엔드포인트 | 52개 전체 목록 | SYS-PERM |
| 권한 커스텀 API | 최종 집합 PUT, 서버 diff | SYS-PERM |
| 기본 세트 조회 **(협의 필요, `SYS-A-7`)** | 기본 세트 7개의 권한 목록 (`DefaultPermissions` 기준). 백엔드와 합의하기 전까지 확정된 API가 아니다 | SYS-PERM (PERM-06) |
| `AdminAccountResponse` · `AdminMeResponse` 확장 | 리더십 행 기준 소속 표시 | SYS-ACC |

**확인 필요**

| ID | 확인 항목 | 사유 |
| --- | --- | --- |
| SYS-API-1 | 계정 CRUD API 제공 범위 | 생성·수정·삭제·비밀번호 재설정, 락아웃 카운트 검사가 `updateAccount` 강등 경로에도 있는지 (문서 7.1절 지적) |
| SYS-API-2 | 감사 로그 저장·조회 API | 별도 착수 시 |
| SYS-API-3 | 회원(User) 조회 API | 4.5절 — 기수·부문·유형 필터, 승격 메타 포함. **지원서 삭제(`EVL-DEL`) 후에도 승격 일시·처리자·출신 기수를 조회할 수 있는지** 확인 (승격 시점에 `User`로 복사해 두지 않으면 `MEM-02`가 빈 값이 된다) |
| SYS-API-4 | 반기 관리 API | 4.6절 임시 API 계약 초안을 백엔드와 확정. 새 반기 시작이 이전 진행 반기를 바로 종료하는 흐름(준비 단계 없음)과, 시작을 막는 조건(빈 명단·진행 중인 주차 외에 더 있는지)을 확인 |

---

## 6. Open Issues

### A. 운영팀 정책 확정 필요

| # | 항목 | 내용 | 결정 주체 | 차단 대상 |
| --- | --- | --- | --- | --- |
| SYS-A-6 | **매트릭스 행 확인** | §3.4 표에는 `본인 계정 정보 조회` 행이 있고 `콘텐츠 조회` 행이 없다. 권한 재설계 문서의 43행은 반대다(`콘텐츠 CUD / 조회` 2행, 본인 조회는 `/me`). `콘텐츠 조회`의 주체별 값이 정해져야 `CONTENT_READ` 기본 세트가 확정된다. 본인 계정 조회 행의 스터디장·ADV 팀장 `X`가 `/me` 차단을 뜻하는지도 함께 확인한다 | 서비스운영팀 | `DefaultPermissions`의 `CONTENT_READ` 열 |

### A2. 백엔드 협의 필요

| # | 항목 | 내용 | 결정 주체 | 차단 대상 |
| --- | --- | --- | --- | --- |
| SYS-A-2 | 감사 로그 **저장 항목·조회 조건·보관 기간** | 구현은 확정. 권한 재설계(v3) 범위 밖이라 **별도 착수**하며, 착수 시 세부 스펙 확정 | 백엔드 + 서비스운영팀 | 없음 (`SYS-LOG` 착수 시 확정) |
| SYS-A-7 | 기본 세트 조회 API **제공 여부와 요청·응답 형식** | PERM-06(역할별 기본 권한 조회 탭)을 프론트 하드코딩 없이 그리려면 기본 세트 7개의 권한 목록이 필요하다. 별도 엔드포인트로 줄지, `Permission.values()` 응답에 기본 세트 포함 여부를 함께 줄지 정한다. 권한 목록 응답 형식(영역·읽기/쓰기 구분·리더십 파생 여부) 협의와 함께 진행 | 백엔드 + 프론트 | PERM-06 실제 API 연동 |

### B. 기획·디자인 정리 필요

| # | 항목 | 대상 | 정리할 내용 |
| --- | --- | --- | --- |
| SYS-B-3 | 비밀번호 전달 방식 | 계정 | 계정 발급·재설정 시 초기 비밀번호 전달 경로 (HOST와 동일하게 안내문 템플릿 방식인지) |
| SYS-B-4 | 계정 삭제 확인 단계 | 계정 | 확인 절차 + 락아웃 차단 시 사유 표시 |
| SYS-B-5 | 작업 동선 검토 | 전체 | 운영진이 계정·권한을 관리할 때의 정보 구조와 동선 |

### 해결 완료

| 항목 | 결론 | 근거 |
| --- | --- | --- |
| SYS-C-1 외부 평가자 운용 여부 | **없음** — 평가는 운영진만 수행. SYS-EVAL 화면 폐기 (4.4절) | 서비스운영팀 확인 |
| SYS-A-1 권한 매트릭스 구현 여부 | **편집 화면으로 만들지 않고, 조회 전용으로 둠**(2026-10-18 결정). 위치는 `권한 관리` 왼쪽 목록의 `권한 매트릭스`(2026-10-22 결정, 이전에는 SYS-PERM 오른쪽 패널의 탭). 기본 세트는 코드라 화면에서 수정하지 않음. 예외 조정 전에 기본값을 확인하는 용도 (PERM-06) | 권한 재설계 문서 2.3 · 12절, PM |
| SYS-B-1 메뉴 명칭·탭 구분 | 사이드바 `시스템·계정`은 `동아리원 관리` · `권한 관리` 2개. SYS-ACC(운영진 계정 표)와 SYS-PERM(권한 편집 창·권한 매트릭스)을 `권한 관리` 한 화면에 두고, 계정별 권한은 표의 이름·`권한` 버튼으로 여는 창에서 고친다(2026-10-22 결정). 이전 결정(2026-10-18): `운영진 계정 관리` · `계정·권한 관리` 두 메뉴, 오른쪽 패널을 `계정별 권한` / `역할별 기본 권한(조회 전용)` 탭으로 나눔 | PM, frontend_admin PR #49 · PR #64 |
| SYS-A-3 권한 모델 v3 매핑 | **41개 키 직접 사용**, PoC 10묶음 폐기 | 문서 6절 카탈로그 |
| SYS-A-4 평가자 계정 방식 | 운영진은 기본 세트로 본인 부문 평가를 보유한다. **별도 발급은 하지 않는다** — `SYS-C-1`이 외부 평가자를 쓰지 않기로 확정했으므로 발급 대상 자체가 없다 | 문서 2.1절 · `SYS-C-1` |
| SYS-A-5 대표진·차기대표진 기본 세트 | **§3.4 매트릭스로 정한다.** 출결 관리·입력탭·점수 집계·HOST 계정은 조회만, 점수 규칙은 쓰기까지. 차기대표진은 대표진 + 다른 부문 평가 | 권한 매트릭스 개정판 · 권한 재설계 문서 6절 |
| SYS-B-2 HOST 계정 관리 위치 | HOST는 출결 탭(`ATT-GROUP`), 운영진은 이 탭 SYS-ACC | 문서 2.1 · 4.2절 |

---

## 7. 잔여 작업 (Backlog)

| 작업 | 대상 | 담당 | 선행 |
| --- | --- | --- | --- |
| 권한 재설계 0~5단계 구현 (기본 세트·오버라이드·게이트·`@PreAuthorize`·커스텀 API) | 백엔드 기반 | BE | — |
| 계정별 권한 관리 화면 (SYS-PERM) | 권한 | FE | 5단계 API |
| SYS-ACC 규칙 반영 (3분리 · 오버라이드 삭제 경고 · 락아웃) | 계정 | FE + BE | — |
| 회원(User) 관리 화면 신규 설계·구현 | 회원 | PM + FE + BE | EVL-PROM |
| 감사 로그 (별도 착수) | 보안 | PM + BE | SYS-A-2 |
| UI/UX 디자인 | 전체 | 디자인 | 위 항목 |
| 확정 기준 화면 재구현 | 전체 | FE | 디자인 |

> 공수 산정·일정 배분은 본 문서 범위 밖으로 두고, FE·BE 담당 PM 판단에 따른다.
