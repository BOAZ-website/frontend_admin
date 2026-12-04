# 디자인 시스템 정리 기준

## 이 문서의 목적

관리자 콘솔의 화면 조각(표, 버튼, 입력칸, 팝업 등) 가운데 무엇을 디자인 시스템 컴포넌트로 옮길지, 어디에 어떤 모양으로 둘지 정한다.

| 항목 | 내용 |
| --- | --- |
| 대상 독자 | 프론트엔드 담당, 화면을 고치는 AI 도구 |
| 적용 범위 | `src/shared/ui/`와, 그 조각을 가져다 쓰는 `src/pages/`·`src/widgets/` |
| 기준 날짜 | 2026-11-13. 아래 개수·경로는 이 날짜의 `feat/#78-semester-management` 작업본 기준 |
| 디자인 시스템 저장소 | [`BOAZ-website/design-system`](https://github.com/BOAZ-website/design-system). 저장소 사이 역할 나누기는 5절 |
| 다른 문서와의 관계 | 코드 작성 규칙은 [`04-code-style.md`](04-code-style.md)가 정본이다. 이 문서는 그중 "공통 화면 조각"을 어떻게 모을지만 정한다. 두 문서가 다르면 `04-code-style.md`를 따르고, 다른 점을 이 문서 부록 B에 적어 둔다 |

## 표기

| 표기 | 뜻 |
| --- | --- |
| **반드시** | 어기면 리뷰에서 수정을 요청함 |
| **금지** | 쓰지 않음. 어기면 리뷰에서 수정을 요청함 |
| **권장** | 이유가 있으면 달리 해도 됨. 달리 했으면 PR 본문에 이유를 적음 |
| 검사: 리뷰 | 도구가 막지 않음. 작성자가 확인하고 리뷰어가 다시 확인함 |

규칙 ID는 `D<절>-<순서>`로 쓴다(`04-code-style.md`의 `R` 규칙과 구분). 지운 번호는 다시 쓰지 않는다.

## 용어

| 말 | 뜻 |
| --- | --- |
| 디자인 시스템 컴포넌트 | 업무(출결·반기 등)를 모르고 모양만 정하는 공통 화면 조각. `src/shared/ui/<이름>/`에 둔다 |
| 컬럼 정의 | 표의 열 하나를 적은 객체. `id`·`header`·`cell` 등. 이름은 TanStack Table의 `ColumnDef` 관례를 따른다 |
| 기본 창 | 브라우저가 띄우는 확인·안내 창. `window.confirm`, `window.alert` |
| 정본 | 두 문서의 값이나 규칙이 다를 때 따르는 문서. 이 문서에서는 항상 문서(`04-code-style.md`, design-system의 ADOPT-05 등)를 가리키며, WBS 진행 현황표나 `theme.css` 같은 코드 파일을 뜻하지 않음 |

## 0. 적용 범위

| ID | 규칙 | 검사 |
| --- | --- | --- |
| D0-1 | 새로 만드는 화면 조각과, 이번 작업으로 고치는 부분에 적용함 | 리뷰 |
| D0-2 | **금지**: 이 문서를 지키려고 이번 작업과 관계없는 화면을 고치는 것. 옮길 곳은 2절 표에 적고 따로 작업함 | 리뷰 |

- 근거: `04-code-style.md` R0-1·R0-2와 같은 방식이다. 한 PR에 화면 기능 변경과 공통 조각 이전이 섞이면 리뷰가 어려워진다.
- 다시 볼 때: 2절 표가 모두 "완료"가 되면 D0-2를 지운다.

## 1. 위치와 폴더

```
src/shared/ui/
├── table/            표 (Table.tsx, DataTable.tsx)  ← 2026-11-13 처음 만든 폴더
├── <다음 조각>/        버튼, 팝업 바탕 등을 옮길 때 같은 모양으로 만든다
├── Tooltip.tsx       아직 폴더로 옮기지 않은 조각(2절 표)
└── systemStyles.ts   클래스 이름 묶음. 2절 표의 조각을 다 옮기면 지운다
```

| ID | 규칙 | 검사 |
| --- | --- | --- |
| D1-1 | **반드시** 디자인 시스템 컴포넌트는 `src/shared/ui/<이름>/` 폴더에 둠. 폴더 이름은 영어 소문자와 하이픈(`04-code-style.md` 4절) | 리뷰 |
| D1-2 | **금지**: 디자인 시스템 컴포넌트가 업무 데이터(회원, 반기, 출결 등)의 타입이나 화면 문구를 아는 것. 대신 화면이 값과 글자를 넘김 | 리뷰 |
| D1-3 | **금지**: 화면별 설정(표의 컬럼 배열, 선택지 목록)을 `src/shared/ui/`에 두는 것. 대신 그 화면 폴더(`src/pages/<화면>/`)에 둠 | 리뷰 |
| D1-4 | **반드시** 다른 조각과 겹치는 모양(테두리 색, 모서리, 글자 크기)은 `04-code-style.md` 12절 값을 씀 | 리뷰 |
| D1-5 | **권장** 컴포넌트 이름과 속성 이름은 널리 쓰는 라이브러리 관례를 따름(표는 TanStack Table). 나중에 라이브러리나 별도 디자인 시스템 패키지로 옮길 때 고칠 곳을 줄이기 위해서다 | 리뷰 |

- 근거: 폴더 하나에 한 조각을 모으면, 나중에 디자인 시스템 패키지로 뺄 때 폴더째 옮기고 import 경로만 고치면 된다. 화면별 설정이 공통 폴더에 섞이면 한 화면을 고칠 때 다른 화면이 깨진다.
- 다시 볼 때: 디자인 시스템을 별도 패키지(저장소)로 뺄 때 이 절의 경로를 그 패키지 경로로 바꾼다.

## 2. 옮길 대상

`src/shared/ui/`에 지금 있는 것과, 화면마다 클래스 이름으로 맞추고 있는 것이다. 개수는 그 조각을 가져다 쓰는 파일 수(2026-11-13).

| 조각 | 지금 위치 | 쓰는 파일 | 옮길 곳 | 상태 |
| --- | --- | --- | --- | --- |
| 표 | `table/Table.tsx`, `table/DataTable.tsx` | 2 (반기 관리) | 그대로 | 일부 완료. 남은 8개 파일은 3절 |
| 표 클래스 | `systemStyles.ts`의 `TABLE_BOX`·`TH_CLASS`·`TD_CLASS` | 8 | `table/`로 흡수 후 삭제 | 대기 |
| 버튼 | `CreateButton.tsx`, `systemStyles.ts`의 `MODAL_CONFIRM_BTN`·`MODAL_CANCEL_BTN`·`ICON_BTN`·`FIELD_TEXT_BTN` | 5 / 10 / 8 / 2 / 5 | `button/` | 대기 |
| 입력칸 | `systemStyles.ts`의 `FIELD_INPUT`, `DateTextInput.tsx`, `DatePickerField.tsx` | 8 / 2 / 1 | `field/` | 대기 |
| 드롭다운 | `SelectDropdown.tsx`, `FilterDropdown.tsx` | 6 / 4 | `dropdown/` | 대기 |
| 팝업 바탕 | `dialog/Dialog.tsx`·`dialog/dialogStyles.ts`(2026-11-23 추가), `modalStyles.ts`의 `MODAL_SURFACE`·`MODAL_PRIMARY_BTN`, `shared/lib/useDialogKeyboard.ts` | 1 / 10 / 1 / 9 | `dialog/` | 일부 완료. `Dialog` 추가, 내 계정 창과 로그인 창(로그인한 채 다시 여는 창)에 적용(#92). 나머지 팝업은 고칠 때 바꿈(04-code-style 기존 위반 목록). 확인·안내 창은 4절 |
| 여러 개 고르기(체크박스 그룹) | `CheckListPopover.tsx` (Radix Popover + Checkbox) | 1 (반기 관리 휴강) | `checklist/` | 정함: 여러 개 고르는 목록은 이 조각만 씀 |
| 말풍선 | `Tooltip.tsx` | 14 | `tooltip/` | 대기 |
| 분할 화면 | `SplitView.tsx` | 4 | `split-view/` | 대기 |
| 읽기 실패 안내 | `DataLoadFailedNotice.tsx`, `widgets/page-loading/` | 1 | `status/` | 대기 |
| 쓰는 곳 없음 | `Btn.tsx`, `SectionCard.tsx`, `CardHeader.tsx`, `Tag.tsx` | 0 | 지울지 결정 | 결정 필요 |

| ID | 규칙 | 검사 |
| --- | --- | --- |
| D2-1 | **반드시** 조각 하나를 옮기는 PR에서 그 조각을 쓰는 파일의 import를 모두 고침. 옛 위치에 다시 내보내는 파일을 남기지 않음(`04-code-style.md` R3-4) | `tsc`·리뷰 |
| D2-2 | **반드시** 옮긴 뒤 이 표의 "상태"를 "완료"로 고치고 변경 기록에 한 줄 남김 | 리뷰 |

- 근거: 위 표의 쓰는 파일 수는 `grep -rl "shared/ui/<이름>'" src`, 클래스는 `grep -rlw <이름> src`로 셌다.
- 다시 볼 때: 조각을 하나 옮길 때마다.

## 3. 표

```tsx
// 목록 표: 화면 폴더에 컬럼 배열을 두고 DataTable에 넘긴다(src/pages/system-semesters/ui/RosterSection.tsx)
const columns: DataTableColumn<RosterRow>[] = [
  { id: 'term', header: '기수', size: 48, accessorFn: ({ entry }) => entry.term },
  { id: 'name', header: '이름', size: 96, accessorFn: ({ entry }) => entry.name, meta: { isKey: true } },
  { id: 'groups', header: '참여 그룹', accessorFn: ({ entry }) => entry.groups.map((g) => g.name).join(', '), meta: { align: 'left', isWrapped: true } },
];
<DataTable columns={columns} data={rows} getRowId={({ entry }) => entry.userId} />

// 칸 합치기처럼 줄마다 모양이 다른 표: Table 조각을 직접 쓴다(src/pages/system-semesters/ui/SemesterSummaryTable.tsx)
<Table>
  <TableHead><Tr><Th>활동</Th><Th>휴강</Th></Tr></TableHead>
  <TableBody><Tr><Th scope="row">BASE</Th><Td rowSpan={2}>…</Td></Tr></TableBody>
</Table>
```

| ID | 규칙 | 검사 |
| --- | --- | --- |
| D3-1 | **반드시** "한 줄 = 데이터 한 건"인 목록 표는 `shared/ui/table/DataTable`에 컬럼 정의 배열을 넘겨 그림 | 리뷰 |
| D3-2 | **반드시** 칸을 합치거나 줄마다 모양이 다른 표는 `shared/ui/table/Table`의 `Table`·`TableHead`·`TableBody`·`Tr`·`Th`·`Td`로 그림 | 리뷰 |
| D3-3 | **반드시** 컬럼 정의는 TanStack Table `ColumnDef` 관례의 이름을 씀: `id`, `header`, `accessorKey`, `accessorFn`, `cell`, `size`. 정렬·줄바꿈·글자 색 같은 화면 설정은 `meta`에 둠 | `tsc` |
| D3-4 | **반드시** 컬럼 배열은 그 표를 쓰는 화면 폴더에 둠. 탭마다 열이 다르면 탭별 배열을 두거나 공통 배열을 걸러 씀 | 리뷰 |
| D3-5 | **금지**: 세로줄·테두리를 화면에서 직접 긋는 것. 대신 `Tr`이 정한 선을 씀. 선이 빠지면 `Table.tsx`를 고침 | 리뷰 |
| D3-6 | **금지**: 새 표에 `TABLE_BOX`·`TH_CLASS`·`TD_CLASS`를 쓰는 것. 대신 `Table` 조각을 씀 | 리뷰 |

옮길 표(2026-11-13, `TABLE_BOX` 등을 쓰는 파일):

| 화면 | 파일 |
| --- | --- |
| 반기 관리 | `src/pages/system-semesters/ui/RosterSection.tsx`의 동아리원 고르기 표 |
| 동아리원 명단 | `src/pages/member-management/ui/MemberManagementPage.tsx` |
| 계정·권한 | `src/pages/system-accounts/ui/`의 `MyAccountCard.tsx`, `AccountPermissionEditor.tsx`, `GroupLeaderTable.tsx`, `OperatorRosterTable.tsx`, `HolderProfileTable.tsx`, `PermissionMatrix.tsx` |
| 감사 로그 | `src/pages/system-audit/ui/AuditLogPage.tsx` |

출결·행사 화면(`src/pages/attendance-*`)의 표는 열 너비 끌기·수정 모드 같은 자체 기능이 많아 위 목록에 넣지 않았다. 옮길지는 따로 정한다.

- 근거: 세로줄을 줄 단위(`divide-x`)로 그으면 `rowSpan`으로 합친 칸 옆 줄에서 선이 빠진다(2026-11-13 반기 요약 표에서 실제로 생김). `Tr`은 "줄의 첫 칸을 뺀 모든 칸의 왼쪽 선"으로 그어 이 문제가 없다. 컬럼 이름을 TanStack 관례로 맞춘 이유는 정렬·필터가 필요해 그 라이브러리를 들일 때 컬럼 배열을 거의 그대로 옮기기 위해서다.
- 다시 볼 때: TanStack Table을 들이면 `DataTable` 안쪽을 그 라이브러리로 바꾸고, D3-3의 `meta` 항목을 그 라이브러리의 `meta` 타입 선언으로 옮긴다.

## 4. 확인·안내 팝업

> 2026-11-13 프론트엔드 담당이 정했다. 코드 규칙은 [`04-code-style.md`](04-code-style.md) R12-15~R12-17이 정본이고, 이 절은 옮길 목록만 관리한다. 팀 계획 문서(`PLT-CONFIRM`)와 충돌이 남아 있다(부록 B).

정한 방향: 확인·안내 창은 브라우저 기본 창으로 통일한다. 어떤 것은 기본 창, 어떤 것은 직접 만든 창이면 같은 종류의 물음이 화면마다 다르게 보여 쓰는 사람이 헷갈리기 때문이다.

| ID | 규칙 | 검사 |
| --- | --- | --- |
| D4-1 | **반드시** 확인·안내 창은 `04-code-style.md` R12-15·R12-16대로 브라우저 기본 창을 씀 | 리뷰 |
| D4-2 | **반드시** 창 안에서 고르거나 입력해야 하는 창만 `shared/ui/dialog/`의 컴포넌트로 만듦(`04-code-style.md` R12-17) | 리뷰 |

기본 창으로 바꿀 것과 남길 것(2026-11-13):

| 창 | 파일 | 처리 |
| --- | --- | --- |
| FAQ 삭제 확인 `ConfirmModal`(2곳) | `src/pages/content-faq/ui/FaqSection.tsx` | 기본 창으로 바꿈 |
| 정회원 승격 확인(체크 칸 2개) | `src/pages/recruiting-evaluation/ui/EvaluationManagePage.tsx` | 결정 필요: 체크 칸을 없애고 기본 창으로 바꿀지 |
| 새 반기 명단 확인 | `src/pages/system-semesters/ui/RosterConfirmDialog.tsx` | 남김(창 안에서 명단을 고침, D4-2) |

지금 기본 창을 쓰는 곳: `window.confirm` 38곳, `window.alert` 20곳, `alertApiError` 16곳(합쳐서 `src/` 27개 파일).

- 근거: 위 개수는 `grep -rhoE "window\.confirm|window\.alert|alertApiError\(" src`로 셌다.
- 다시 볼 때: 부록 B의 `PLT-CONFIRM` 충돌이 정리되면 그 줄을 지운다. 표의 창을 바꿀 때마다 "처리"를 "완료"로 고친다.

## 5. 디자인 시스템 저장소와 나누는 일

디자인 시스템은 [`BOAZ-website/design-system`](https://github.com/BOAZ-website/design-system) 저장소에서 진행한다. 저장소 구조는 그 저장소 이슈 [#97](https://github.com/BOAZ-website/design-system/issues/97)(공통 `core/`·홈페이지 `home/`·관리자 `admin/` 분리)에서 정한다. 관리자 콘솔도 `home/` 토큰을 쓰고, 관리자 전용 값은 이 저장소 `theme.css`에 두며, `admin/` 폴더는 채우지 않는다(engineering-playbook `products/design-system.md`, 결정 0010. `admin/` 범위는 관리자 콘솔 오픈 뒤 정함). 이 절은 그 구조에서 이 저장소(`frontend_admin`)가 무엇을 맡고, 어떤 순서로 코드를 정리하는지 적는다.

### 5-1. 무엇을 어디에 두나

| 내용 | 디자인 시스템 저장소 | 이 저장소 |
| --- | --- | --- |
| 글꼴, 접근성·문구 원칙 | `core/tokens/font.json`, `core/guidelines/` | 따름 |
| 색·글자 크기·모서리 토큰 | `home/tokens/` → 패키지의 `home/tailwind-theme.css` | 값이 안정될 때까지 `src/app/styles/theme.css`에서 조정(5-2절 1단계). 4단계 뒤에는 `home/tailwind-theme.css`를 import하고 `theme.css`에는 관리자 전용 값만 둠 |
| 관리자 컴포넌트 명세(모양·동작·접근성) | 관리자 콘솔 오픈 뒤 `admin/` 범위와 함께 정함(결정 0010) | 그 전까지는 이 문서 6절과 `04-code-style.md` 12절이 기준 |
| 관리자 컴포넌트 코드 | 두지 않음 | `src/shared/ui/<이름>/`(1절 D1-1). 앱의 Tailwind 설정과 묶여 있어 패키지로 빼지 않음 |
| 관리자 사용 규칙(Tailwind 클래스, 확인·안내 창) | 관리자 콘솔 오픈 뒤 `admin/` 범위와 함께 정함(결정 0010) | 코드 규칙은 [`04-code-style.md`](04-code-style.md)가 정본 |
| 화면별 설정(표 컬럼 배열 등) | 두지 않음 | 그 화면 폴더(D1-3) |

### 5-2. 정리 순서

`1 값 정리 → 2 조각 폴더화 → 3 명세 작성 → 4 값 이전 → 5 막기`

| 단계 | 할 일 | 이 저장소에서 하는 것 | 완료 확인 |
| --- | --- | --- | --- |
| 1. 값 정리 | 화면의 직접 색(Tailwind 기본 팔레트, hex)을 역할 이름(`bg-background`, `text-muted-foreground`, `bg-primary` 등)으로 바꿈. R12-19로 남겨 둔 표의 상태 색도 같은 색의 역할 변수로 옮김 | `theme.css`의 `:root` 값을 확정하고(`--primary`와 `--destructive`가 같은 `#ef4444`인 문제, `--radius` 0.75rem 계산값 6.5·8.5·10.5px를 ADOPT-05-05 결정 전까지 임시 기준으로 둠(#113, 6절 머리 표, `04-code-style.md` 12-1절)) 화면 클래스를 바꿈. 디자인 시스템 ADOPT-05·06 | 5단계에서 끌 Tailwind 기본 팔레트 전체(`slate`, `gray`, `red`, `rose`, `orange`, `amber`, `emerald`, `green`, `sky`, `blue` 등)의 색 클래스가 `src`에 0건 |
| 2. 조각 폴더화 | 2절 표의 조각을 `src/shared/ui/<이름>/`으로 옮김 | 조각 하나 = PR 하나. 표(`table/`)는 2026-11-13에 시작함 | 2절 표 상태가 모두 "완료" |
| 3. 명세 작성 | 옮긴 조각의 모양·동작을 명세로 적음. 둘 곳은 관리자 콘솔 오픈 뒤 `admin/` 범위와 함께 정함(결정 0010) | 명세와 코드가 다르면 이 저장소 코드를 명세에 맞춤 | 조각마다 명세가 있음 |
| 4. 값 이전 | `theme.css` 값 가운데 홈페이지와 같은 값을 `home/` 토큰으로 맞춤 | `@boaz/design-system/home/tailwind-theme.css`를 `src/app/styles/index.css`에서 import하고, `theme.css`에는 관리자 전용 값만 남김 | `theme.css`에 `home/` 토큰과 같은 값 0건 |
| 5. 막기 | 허용 목록 밖 Tailwind 색을 쓰지 못하게 함 | ESLint 규칙 또는 `@theme { --color-*: initial; }`(디자인 시스템 ADOPT-06-10) | 1단계 치환이 모두 끝난 뒤 차단(ADOPT-06-10). 새 기본 팔레트 클래스가 CI에서 막힘 |

| ID | 규칙 | 검사 |
| --- | --- | --- |
| D5-1 | **반드시** 1단계가 끝나기 전에는 `theme.css` 값을 `home/` 토큰으로 맞추거나 `home/tailwind-theme.css`를 import하지 않음. 값을 바꿀 때마다 디자인 시스템 릴리스가 필요해지기 때문이다 | 리뷰 |
| D5-2 | **반드시** 조각을 옮기는 PR과 화면 기능 PR을 나눔(D0-2) | 리뷰 |
| D5-3 | **반드시** 디자인 시스템 명세와 이 저장소 코드가 다르면 명세를 고칠지 코드를 고칠지 먼저 묻고, 정한 쪽으로 맞춤 | 리뷰 |

- 근거: 2026-11-13 기준 이 저장소에는 shadcn 컴포넌트 파일이 없고(`src/components/ui` 없음), shadcn 역할 이름은 `theme.css` 변수로만 있으며 화면에서 `bg-primary`를 쓰는 곳은 0곳이다. 그래서 역할 이름으로 화면을 바꾸는 1단계가 먼저 끝나야 값 이전(4단계)이 화면을 깨지 않는다.
- 예외: 부문별 "변경" 버튼 색(`src/entities/user/model/trackAccent.ts`)은 부문 캐릭터 그림에서 뽑은 색 코드(hex)를 직접 적는다. Tailwind 기본 색에 맞는 것이 없고, 글자 대비는 5.4~7.7:1로 기준(4.5:1)을 넘는다. 1단계에서 부문 색 역할 이름(토큰)을 만들면 그쪽으로 옮긴다.
- 다시 볼 때: #97 구조가 바뀌면 5-1절 표를 고친다. 4단계가 끝나면 D5-1을 지운다.

## 6. 디자인 기준 값

관리자 콘솔이 서류 평가 앱(`BOAZ-website/frontend_recruiting_admin`)과 같은 서비스처럼 보이도록, 레이아웃·글자·모서리·화면 조각의 모양은 서류 평가 앱 기준으로 맞춘다(#113). **색은 design-system 저장소 `docs/wbs/50-adopt.md`의 ADOPT-05를 정본으로 따르고**, 서류 평가 앱 색은 참고로만 적는다(2026-12-02 확정). 이 절의 값이 `04-code-style.md` 12절 규칙의 기준이다.

| 항목 | 내용 |
| --- | --- |
| 기준 | 모양: 서류 평가 앱 `main`(2026-12-01 기준, 2026-12-04에 스타일 파일이 그대로임을 다시 확인함). 색: ADOPT-05. 머지 전 브랜치(PR 등)의 값은 쓰지 않음. 서류 평가 앱 PR #39(포커스·글자 대비 보정, 2026-12-04 기준 머지 전)가 머지되면 이 절의 출처 줄과 포커스·대비 값을 다시 확인함(#115) |
| 임시 값 | 6-2절 글자 단계(ADOPT-06-07), 6-4절 모서리 실제 크기(ADOPT-05-05)와 그림자(ADOPT-06-06)는 design-system의 해당 결정 전에 관리자 콘솔에서 정한 임시 값임. 결정이 나면 그 값에 맞춤 (맞춤 이슈 [design-system#113](https://github.com/BOAZ-website/design-system/issues/113)) |
| 출처 표기 | 값마다 서류 평가 앱의 파일·줄을 적음(`App.tsx`는 `src/app/App.tsx`, `review-design.css`는 `src/app/styles/review-design.css`). 관리자 콘솔 파일을 출처로 적을 때는 "(관리자 콘솔)"을 붙이거나 "관리자 콘솔(2026-12-01)" 열에 적음. 두 저장소에 같은 이름의 파일(`review-design.css`, `index.css` 등)이 있으므로, 표시가 없는 출처는 모두 서류 평가 앱 파일임 |
| 적용 | 색 변수·화면 공통 영역(사이드바·상단바)·공통 조각은 #114, 서류 평가 탭은 #115, 출결·시스템 및 계정 화면은 #116. 출결·시스템 및 계정 화면은 표 스타일과 여닫는 동작이 깨지지 않도록 2026-12-01 기준 모양을 그대로 두고 #111의 글자 배율만 먼저 바꿈. 나머지를 어떻게 맞출지는 배율을 바꿔 본 뒤 #116에서 정함. #114는 #111(글자 배율)이 머지된 뒤 시작함 |
| 값의 출처 구분 | 색: ADOPT-05. hex 값은 6-3절 표에만 적고, 다른 절은 역할 변수 이름(`--ring`, `--muted` 등)으로 가리킴(서류 평가 앱 참고 값과 관리자 콘솔 현황 값은 예외). 서체·굵기: design-system에서 홈페이지와 같이 쓰는 공용 토큰(`core/tokens/font.json`, 굵기 300·400·600·700). 크기·간격·모서리·화면 조각 모양: 관리자 콘솔에서 서류 평가 앱을 보고 정한 값 |
| 이 절에 적는 것 | 값만 적음. 컴포넌트 구조, 접근성 속성, 간격 클래스 같은 구현 방법은 #114·#115·#116에서 정함 |

### 6-1. 레이아웃

글자 크기의 px 값(`text-sm` 14px 등)은 #111(PR #117, 2026-12-02 머지)의 글자 단계 값이다(6-2절).

| 항목 | 값 | 출처 | 관리자 콘솔(2026-12-01) |
| --- | --- | --- | --- |
| 전체 바탕 | `--background`(ADOPT-05-01). 서류 평가 앱 `#f8fafc`는 참고 | `App.tsx:446` | `#f8fafc`(`src/app/App.tsx:561`, `:578`, `src/app/styles/theme.css:5`) |
| 사이드바 폭·바탕 | `w-60`(210px), 바탕 `--background`, 오른쪽 테두리 `--border`. 서류 평가 앱의 옅은 그림자(`shadow-[0_0_15px_rgba(0,0,0,0.02)]`)는 R12-10(그림자는 떠 있는 것에만) 때문에 쓰지 않음. 서류 평가 앱도 기본 글자가 14px라 `w-60`이 210px로 같으므로 단계 클래스 `w-60`을 그대로 씀. 2026-12-01 기준 있는 끌어서 폭을 바꾸는 기능(저장 키 `boaz_sidebar_width`)을 남길지는 #114에서 정함 [확인 필요: 끌어서 조절 기능 유지 여부] | `App.tsx:453`, `App.tsx:454` | 기본 260px, 180~480px로 끌어서 조절, 흰 바탕(`src/widgets/sidebar/ui/Sidebar.tsx:55`(폭), `:147`(바탕)) |
| 사이드바 접기 동작 | 관리자 콘솔의 2026-12-01 기준 동작 유지: 사이드바를 접으면 표가 바로 전체 폭으로 넓어짐(모션 없음, R12-19). 서류 평가 앱은 0.2초 동안 폭이 줄어드는 모션이 있음(`App.tsx:453`) | - | - |
| 사이드바 브랜드 글자 | `text-sm`(14px) semibold `--foreground`. 서류 평가 앱은 15px이지만 글자 단계에 없어 14px로 둠 | `App.tsx:132` | `text-sm` semibold `slate-900` |
| 메뉴 그룹 제목 | 12px semibold `--muted-foreground` | `App.tsx:416` | 10.5px bold 대문자 `slate-400` |
| 메뉴 항목 | `text-sm`(14px), 모서리 `rounded-lg`, 평소 `font-normal`(400) `--muted-foreground`(서류 평가 앱의 medium 500은 공용 굵기 토큰에 없어 400으로 둠), 현재 메뉴는 semibold `--foreground`·`--muted` 바탕·왼쪽 3px `--sidebar-primary` 표시선, 마우스를 올리면 `--muted` 바탕·`--foreground` 글자. 서류 평가 앱의 반 단위 간격(`px-2.5 py-2`, `space-y-0.5`)은 R12-5에 따라 가장 가까운 정수 간격으로 바꿈 | `App.tsx:430`, `App.tsx:432`, `App.tsx:433` | `text-xs`, 현재 메뉴는 연한 파란 바탕 |
| 상단바 | 높이 `h-14`(기본 글자 14px에서 49px), 바탕 `--background`, 아래 테두리 `--border` | `App.tsx:506` | 같음 |
| 상단바 사용자 이름 | `text-lg`(18px) bold `--foreground`, 앞에 본인 부문 캐릭터 그림 | `App.tsx:528` | `text-sm`, 앞에 사람 아이콘 |
| 상단바 왼쪽 | 서류 평가 앱에는 화면 제목·경로가 없음 | `App.tsx:506` | 경로 표시(예: 출결 관리 > 출결 점수 집계). 그대로 둠 |
| 본문 여백 | `px-8 py-7` | `App.tsx:553` | 같음(`src/app/App.tsx`의 `main`) |

- 메뉴 구조: 서류 평가 앱은 2단계(그룹 → 화면)이고 관리자 콘솔은 3단계(섹션 → 그룹 → 화면)다. 3단계를 어떤 모양으로 보일지는 #114에서 정한다.

### 6-2. 글자

| 항목 | 값 | 출처 |
| --- | --- | --- |
| 서체 | Pretendard(관리자 콘솔과 같음, 공용 토큰) | `src/app/styles/theme.css:82`–`:89` |
| 기본 글자 | 14px(관리자 콘솔과 같음) | `src/app/styles/theme.css:4` |
| 크기 단계(서류 평가 앱) | 대표 단계 12·13·14·16·18·21·24px. 16px 기준 단위 `--u = 1rem × 16 / 14`. 그 밖에 11·15·17·20·26px처럼 직접 적은 값도 있음(`review-design.css`의 `font-size`) | `review-design.css:848` |
| 중간 단계(13px, 21px) | 서류 평가 화면에서만 쓰여 이름 붙은 단계로 두지 않음. #115에서 필요하면 그때 추가 | #111 결정 |
| 관리자 콘솔 적용 | Tailwind 글자 단계 12·14·16·18·20·24px(`text-xs`~`text-2xl`)와 R12-7. 서류 평가 앱의 21px 대신 `text-xl` 20px를 씀. ADOPT-06-07("`text-base` 이상으로 키우지 않음")과 다르며, #111(PR #117, 2026-12-02 머지)에서 정함. ADOPT-06-07 결정 전의 임시 값(6절 머리 표) | #111 |
| 굵기 | semibold(600)를 주로 쓰고, 제목만 bold(700). 공용 굵기 토큰(300·400·600·700) 안에서 씀. `theme.css`의 기본 제목(`h1`~`h4`) 굵기 medium(500)은 바꾸지 않고, 제목에는 굵기 클래스를 붙여 씀 | `src/` 전체 `font-*` 사용 횟수, `src/app/styles/theme.css:153`(관리자 콘솔) |

### 6-3. 색

색의 정본은 ADOPT-05다. "서류 평가 앱(참고)" 열은 비교용이고 채택하지 않는다. 서류 평가 앱 색으로 바꾸려면 팀 합의로 ADOPT-05를 먼저 고친다.

| 역할 | 값(ADOPT-05) | 출처 | 서류 평가 앱(참고, 채택 안 함) |
| --- | --- | --- | --- |
| 바탕·카드·팝업·입력칸 바탕 | `--background`·`--card`·`--popover`·`--input` `#FFFFFF` | ADOPT-05-01 | 전체 바탕 `#f8fafc`, 흰 카드 |
| 본문 글자 | `--foreground` `#1A1A1A`(흰 바탕 17.4:1) | ADOPT-05-01 | `#303236`(`review-design.css:3`). `#4b4d52`는 인라인 색을 덮어쓰는 규칙(`:10`) |
| 보조 글자 | `--muted-foreground` `#666666`(흰 바탕 5.74:1, `#F5F5F5` 위 5.27:1) | ADOPT-05-01 | `#85878c`, `#96989d` |
| 구분선·카드 테두리 | `--border` `#E6E6E6` | ADOPT-05-01 | `#e6e6e9`, `#ededee` |
| 글자 입력칸 테두리 | `#666666`(흰 바탕 5.74:1) | ADOPT-05-01 | `slate-200` |
| 비활성 | `#B3B3B3` 또는 투명도 | ADOPT-05-01 | - |
| 보조 면(표 머리글, 마우스 올림, 배지, 선택된 버튼 바탕) | `--muted`·`--secondary` `#F5F5F5` | ADOPT-05-03 | `#f5f5f6`, `#ededf0` |
| 강조색 | `--primary`·`--ring`·`--sidebar-primary`·`--sidebar-ring` `#6250C7`(흰 글자 6.01:1), 마우스 올림 `#493C95`, 강조색 위 글자 `#FFFFFF` | ADOPT-05-02 | 따로 없음(로고 쪽 `sky` 계열) |
| 판정: 합격 | 성공 `--success` 글자 `#047857`, 바탕 `#ECFDF5`(5.21:1) | ADOPT-05-03 | 글자 `#0f5132`, 바탕 `#def2e6` |
| 판정: 보류 | 경고 `--warning` 글자 `#B45309`, 바탕 `#FFFBEB`(4.84:1) | ADOPT-05-03 | 글자 `#7c4a03`, 바탕 `#fef3c7` |
| 판정: 불합격 | 위험 `--destructive` 글자 `#C92A2D`, 바탕 `#FFF3F3`(5.03:1) | ADOPT-05-03 | 글자 `#8a1c32`, 바탕 `#fce4e6` |
| 표 안 상태 글자 색, 열 머리 색 | 관리자 콘솔의 2026-12-01 기준 구현 유지. 대비 기준에 못 미치는 색만 올림(예: '미정' `slate-400` → `text-muted-foreground`, R12-19) | `src/pages/attendance-scores/ui/ScoresPage.tsx:161`(관리자 콘솔) | - |

- 보조 면(`--muted`)은 흰 바탕과 1.09:1이라, 키보드로 가리킨 목록 항목을 이 바탕만으로 나타내지 않는다(6-5절 목록 항목).
- 경고 글자(`#B45309`)는 보조 면(`--muted` `#F5F5F5`) 위에서 4.61:1로 여유가 작아, 보조 면 위에는 쓰지 않고 흰 바탕이나 자기 바탕(`#FFFBEB`) 위에만 쓴다.
- 밝은 회색: `#999999`와 그보다 밝은 회색(흰 바탕 2.85:1 이하)은 글자와 입력칸 테두리에 쓰지 않는다(ADOPT-05-01). 읽는 글자의 가장 밝은 색은 `--muted-foreground`다.
- 판정 색은 평가 양식의 판정 버튼(`.review-choices`)에 쓰는 의미 색이다. 서류 평가 앱 표 열 머리의 판정 색(`review-design.css:121`·`:124`·`:127`)은 가져오지 않는다(R12-19, 표는 관리자 콘솔 구현 유지). 상태는 색만으로 구분하지 않는다(ADOPT-05-04, 6-6절).
- 2026-12-02 기준 `theme.css`의 역할 변수 값은 ADOPT-05와 다르다(예: `--primary`와 `--destructive`가 같은 값, `--success`·`--warning` 없음). #114에서 ADOPT-05 값으로 정한다.

### 6-4. 모서리와 그림자

| 대상 | 값 | 출처 |
| --- | --- | --- |
| 입력칸·버튼 | `rounded-sm`(실제 6.5px, 임시: ADOPT-05-05 결정 전). 서류 평가 탭의 `rounded-sm` 버튼·입력칸은 관리자 콘솔 `review-design.css:58`–`:60`이 0.25rem(3.5px)으로 덮어써서 지금은 6.5px가 아니고, #115에서 이 덮어쓰기를 지움. 입력·버튼 `rounded-sm`, 카드·표 `rounded-md`, 팝업 `rounded-lg`는 ADOPT-05-05 기준과 같고, 실제 크기는 `--radius` 계산값(6.5·8.5·10.5px)으로 정함 | `src/shared/ui/systemStyles.ts` |
| 표·작은 카드 | `rounded-md`(실제 8.5px, 임시) | `src/` 전체에서 가장 많이 씀 |
| 큰 패널(답변, 평가 양식, 큰 목록 상자) | `rounded-lg`(실제 10.5px, 임시). 그 밖의 목록 상자는 `rounded-md`(`04-code-style.md` 12-1절), 테두리 `--border`, 그림자 없음. 서류 평가 앱 12px는 참고 | `review-design.css:184`, `:208`, `:235`, `:322` |
| 지원자 상세 팝업 | `rounded-lg`(실제 10.5px). 서류 평가 앱 16px는 참고 | `review-design.css:157` |
| 사이드바 메뉴 항목 | `rounded-lg`(실제 10.5px) | `App.tsx:430` |
| 현재 메뉴 표시선 | `rounded-full`(끝이 둥근 3px 막대) | `App.tsx:432` |
| 그림자 | 서류 평가 화면 안은 그림자를 끔. 드롭다운·상세 팝업에만 그림자 | `review-design.css:22`, `:68`(드롭다운), `:158`(상세 팝업) |

- 모서리 12px·16px: 쓰지 않는다. 큰 패널과 상세 팝업도 `rounded-lg`로 통일한다(2026-12-02 PM 확정). ADOPT-05-05(`rounded-xl` 이상 쓰지 않음)·ADOPT-02-02(12px 토큰 쓰지 않음)와 같은 방향이고, 상세 팝업이 일반 팝업보다 둥글지 않게 하기 위함이다. 관리자 콘솔 `review-design.css`에 이미 있는 12px·16px는 #115에서 `rounded-lg`로 바꾼다.
- 그림자: ADOPT-06-06(카드 `shadow-2xs`, 팝업 `shadow-2xl`)과 다르다. ADOPT-06-06 결정 전의 임시 기준이다(6절 머리 표). 서류 평가 탭은 서류 평가 앱을 따른다. 그 밖의 화면은 2026-12-01 기준 그림자를 그대로 두고(R12-10: 그림자는 떠 있는 것에만), 맞출지는 #116에서 정한다. [확인 필요: ADOPT-06-06과의 관계 팀 확인]

### 6-5. 화면 조각

| 조각 | 값 | 출처 | 관리자 콘솔(2026-12-01) |
| --- | --- | --- | --- |
| 탭 | 밑줄 탭: `text-sm`(14px) semibold, 선택된 탭 아래 2px `--primary` 막대. 서류 평가 앱 막대 색 `#64748b`는 참고 | 서류 평가 앱 `src/pages/recruiting-evaluation/ui/SegmentedTabs.tsx:43`(글자), `:47`(막대 위치), `review-design.css:831`–`:833`(막대 색), `:1305`(2px) | 알약 모양 탭(회색 상자 안의 흰 버튼) |
| 글자 버튼 | 테두리·바탕 없음, `--primary` semibold. 서류 평가 앱 `#475569`는 참고 | `review-design.css:1186`(`.review-link-button`) | 테두리 버튼 |
| 글자 입력칸(`input` 글자형, `textarea`) | 안내 글자 `--muted-foreground`. 평소 테두리는 6-3절의 글자 입력칸 테두리 색(ADOPT-05-01). 오류가 난 입력칸은 테두리 `--destructive`와 입력칸 아래 문구, `aria-invalid`로 알리고, 포커스 때도 윤곽선은 `--ring`을 씀(포커스 표시와 오류 표시를 따로 보임). 서류 평가 앱 `slate-200` 테두리(약 1.2:1)는 참고 | `src/shared/ui/systemStyles.ts:33` | 안내 글자 `slate-400`, 테두리 `slate-200` |
| 알림(Toast) | `--foreground` 바탕 흰 글자. 알림 안 버튼(닫기 등)의 포커스는 흰색 2px 윤곽선(키보드 포커스 줄). 서류 평가 앱 `slate-800`은 참고. 성공은 3초 뒤 사라짐. 실패는 닫을 때까지 남음(#113에서 정함, 2026-12-01. 서류 평가 앱은 실패도 3초 뒤 닫힘) | `src/shared/ui/Toast.tsx:16`, `:19`, `:33`(색·시간) | 실패는 `rose-700` |
| 말풍선 | `--foreground` 바탕 흰 글자, `text-xs`(12px), 모서리 `rounded-sm`. 서류 평가 앱은 11px·4px지만 R12-7(12px 이상)과 모서리 클래스에 맞춤 | `review-design.css:1216`–`:1226` | `Tooltip.tsx` |
| 키보드 포커스 | `--ring` 2px 윤곽선과 2px 간격(`outline-offset: 2px`, ADOPT-05-02). 간격 자리에는 부모 바탕이 보임(회색 면이나 어두운 알림 안에서는 흰색이 아님). 표 행과, 스크롤 영역(`overflow`) 안처럼 바깥 윤곽선이 잘리는 요소는 안쪽(`outline-offset: -2px`). 어두운 바탕(알림) 위 버튼은 흰색 2px 윤곽선(`--ring`은 `--foreground` 위 2.89:1로 3:1 미만). 글자 입력칸과 `select`도 포커스 때 같은 2px 윤곽선을 둬 평소 테두리와 구분함(#113에서 정함, 2026-12-01). 서류 평가 앱 `main`은 2px `#64748b`이고 입력칸은 윤곽선 없이 테두리 색만 `slate-400`으로 바꿈(참고. #39 머지 뒤 다시 확인) | `src/app/styles/index.css:6`–`:9`(입력칸을 빼는 이유), `:11`–`:14`, `:16`, `src/shared/ui/systemStyles.ts:33`(입력칸) | 화면마다 다름: 서류 평가 탭은 2px `#555`(`review-design.css:41`, 관리자 콘솔), 그 밖은 `focus-visible:ring-slate-300` 13곳, `focus-visible:outline-slate-600` 6곳, `ring-blue-500` 6곳(4개 파일) 등과 기본 `outline-ring/50`(`theme.css`) |
| 목록 항목(드롭다운·목록에서 키보드로 가리킨 항목) | `--muted` 바탕과 안쪽 2px `--ring` 윤곽선(`outline-offset: -2px`)을 함께 둠. 바탕만으로는 흰 바탕과 1.09:1이라 구분되지 않음. 안쪽 선을 `box-shadow`(`inset`)로 그리지 않음(Windows 고대비 모드에서 사라짐). 목록을 `document.body`에 그리는 조각(`SelectDropdown.tsx`, `CheckListPopover.tsx`)은 페이지 CSS가 닿지 않으므로 이 표시를 그 조각의 클래스에 둠 | 서류 평가 앱 PR #39(머지 전, 참고) | 화면마다 다름 |
| 표 | 관리자 콘솔의 2026-12-01 기준 구현 유지(R12-19) | - | - |

- 적용 범위: 공통 입력칸 클래스 `FIELD_INPUT`(`systemStyles.ts`)은 출결·시스템 및 계정 화면(회원 관리 포함)만 쓴다(`CredentialIssueModal.tsx`, `RosterSection.tsx`, `NewSemesterPanel.tsx`, `ExistingSemesterPanel.tsx`, `EventAttendanceManagePage.tsx`, `MemberManagementPage.tsx`, `DatePickerField.tsx`). 그래서 입력칸의 평소 테두리와 안내 글자 색은 #114에서 바꾸지 않고 #116에서 화면별로 바꾼다. #114는 색 변수와 화면 공통 영역(사이드바·상단바), 알림, 키보드 포커스를 바꾼다. 포커스 윤곽선은 앱 전체에 한 규칙으로 걸리므로 입력칸을 포함해 #114에서 한 번에 바꾼다.
- `FIELD_INPUT`을 쓰지 않고 `<input>`·`<textarea>`를 직접 쓰는 파일도 있다(2026-12-02 기준 26개 파일, `04-code-style.md` 부록의 R12-18 줄). 서류 평가 탭 파일은 #115, 출결·시스템 및 계정 화면 파일은 #116에서 바꾼다. 공통 입력 조각(`SearchInput.tsx`, `DateTextInput.tsx`, `PasswordResetDialog.tsx`, 로그인·계정 정보 전달 창, 내 계정 창)과 콘텐츠·리크루팅 공고 화면은 맡을 이슈가 아직 없다. [확인 필요: 담당 이슈]
- 알림: 서류 평가 앱은 성공·실패 알림이 같은 색이다. 상태를 색만으로 구분하지 않도록, 실패 알림은 문구로도 실패임을 알 수 있어야 한다.
- design-system 저장소로 옮길 값: 없음. 색은 ADOPT-05 값이고 모서리는 ADOPT-05-05의 클래스를 쓴다. 다만 글자 단계, 모서리 실제 크기, 그림자는 ADOPT 결정 전 임시 값이라 결정이 나면 이 저장소 값을 맞춘다(6절 머리 표).

### 6-6. 합격 기준

| 항목 | 기준 |
| --- | --- |
| 글자 대비 | 읽어야 하는 글자는 바탕 대비 4.5:1 이상 |
| 테두리·아이콘·포커스 대비 | 조작하거나 상태를 알아보는 데 필요한 경계(글자 입력칸 테두리, 선택 표시), 아이콘, 포커스 표시는 3:1 이상. 대상은 WCAG 2.2의 1.4.11(조작 요소와 그래픽의 대비) 범위이고, 구역만 나누는 구분선(`--border`, 흰 바탕 1.25:1)은 이 범위에 들지 않음 [확인 필요: 구분선 제외를 팀에서 확인] |
| 포커스 표시 | Tab으로 옮긴 포커스에 2px `--ring` 윤곽선과 2px 간격이 보임(표 행과 스크롤 영역 안은 안쪽, 어두운 바탕 위는 흰색 윤곽선). 간격이 있어 강조색 버튼 위에서도 보임. 드롭다운·목록에서 키보드로 가리킨 항목은 바탕과 안쪽 윤곽선으로 보임. R12-18 |
| 색이 아닌 구분 | 판정 버튼의 눌린 바탕(6-3절의 성공·경고·위험 바탕)은 흰 바탕 대비 약 1.0~1.1:1이라 색만으로는 선택 상태를 알 수 없음. 판정 버튼과 그 밖의 선택 버튼(켜고 끄는 버튼, 필터 버튼 등) 모두 선택 상태를 굵기와 함께 화면 읽기 프로그램이 알 수 있는 상태 속성(`aria-pressed`, 체크박스 모양이면 `aria-checked`)으로도 구분함. 눈에 보이는 체크 표시만으로는 화면 읽기 프로그램에 선택 상태가 전달되지 않으므로 상태 속성을 함께 둠(WCAG 2.2 1.4.1, 4.1.2) |
| 화면에 남는 알림 | 실패 알림의 닫기 버튼은 24×24px 이상(2.5.8)이고, 포커스 윤곽선은 알림 바탕 대비 3:1 이상(흰색). 알림이 키보드 포커스가 간 요소를 가리지 않음(2.4.11) |
| 말풍선 | 마우스나 포커스로 뜬 말풍선은 Esc로 닫을 수 있고, 마우스를 말풍선 위로 옮겨도 사라지지 않으며, 마우스나 포커스가 떠날 때까지 남음(1.4.13) |
| 오류 표시 | 오류는 빨강만으로 알리지 않고 글자로 알리며, 오류가 난 입력칸에 `aria-invalid`를 둠(engineering-playbook `products/admin.md` "접근성 최소 기준") |
| 움직임 | 운영체제의 움직임 줄이기 설정(`prefers-reduced-motion`)을 따름. 분할 화면 패널이 밀려 들어오는 이동 등 화면의 움직임이 대상(같은 기준) |
| 비활성 요소 | 비활성 요소(6-3절의 비활성 색 또는 투명도)는 글자·경계 대비 기준에서 뺌(WCAG 2.2 1.4.3·1.4.11의 예외) |
| 12px 미만 글자 | 직접 적은 `text-[Npx]`와 `.css` 파일의 `font-size` 중 12px 미만이 맡은 범위에서 0곳: #114(공통 조각), #115(서류 평가 탭), #116(출결·시스템 및 계정 화면)이 각 PR 머지 때 확인 |
| 키보드 | 마우스 없이 Tab·Enter만으로 사이드바의 모든 메뉴로 이동할 수 있고, 포커스가 어디 있는지 항상 보임. 화면 읽기 프로그램도 어느 메뉴가 현재 화면인지 알 수 있음 |
| 비교 | 두 앱을 같은 화면 크기(1440×900)로 띄워, 같은 화면(서류 평가 목록, 평가 상세, 사이드바 펼침·접힘)을 캡처해 PR에 나란히 올림 |
| 측정 방법 | 대비: Chrome 개발자 도구의 색 대비 표시나 WebAIM Contrast Checker로 글자색·바탕색 값을 넣어 계산함. 포커스: 개발자 도구의 계산된 스타일에서 `outline-width` 2px, `outline-offset` 2px를 확인함(표 행과 스크롤 영역(`overflow`) 안처럼 바깥 윤곽선이 잘리는 요소는 안쪽에 그리므로 `outline-offset` -2px). 알림 닫기 버튼은 Tab으로 옮겨 `outline-color`가 흰색(`rgb(255, 255, 255)`)인지 확인함. 목록 항목은 드롭다운을 열고 화살표 키로 옮기며 가리킨 항목의 `outline-offset` -2px와 `box-shadow: none`을 확인함. 12px 미만 글자: 아래 명령의 결과 가운데 12px 미만인 값(px 검사는 결과 전부, rem 검사는 rem 값 × 14가 12보다 작은 값)이 맡은 범위에서 0건. 키보드: 사이드바 첫 메뉴부터 Tab으로 끝까지 옮기며 메뉴마다 포커스가 보이는지 표로 적음. 캡처 파일 이름: `<이슈 번호>-<화면>-<before 또는 after>.png`(예: `114-sidebar-after.png`) |
| 표 | 바꾸기 전과 표 스타일이 같음(대비 기준에 못 미치는 상태 글자·열 머리 색만 올림, R12-19). 사이드바를 접으면 표가 바로 전체 폭으로 넓어지는 동작이 같음(출결 점수 집계 화면). 분할 화면 패널을 닫으면 목록이 즉시 전체 폭으로 넓어짐(감사 로그 화면. 닫을 때는 모션이 없고, 열 때만 패널이 밀려 들어옴) |

```bash
grep -rnE 'text-\[([0-9]|1[01])(\.[0-9]+)?px\]' src
grep -rnE 'font-size:[[:space:]]*([0-9]|1[01])(\.[0-9]+)?px' src --include='*.css'
# .css의 rem은 기본 글자 14px 기준이라, 결과 중 rem 값 × 14가 12보다 작은 값이 12px 미만임
grep -rnE 'font-size:[[:space:]]*0?\.[0-9]+rem' src --include='*.css'
```

## 멈춰야 하는 경우

- 공통 조각을 고치는데 쓰는 파일이 5개를 넘으면, 고치기 전에 영향 받는 화면 목록을 보여 주고 묻는다.
- 화면 하나만 쓰는 모양을 공통 조각에 옵션으로 넣어야 할 것 같으면 멈추고 묻는다. 대개 그 화면에서 `className`으로 덧붙이면 된다.
- 확인 창을 컴포넌트로 만들자는 요청(`PLT-CONFIRM` 등)을 받으면 `04-code-style.md` R12-15와 부록 B의 충돌을 알리고 묻는다.

## 끝내기 전 확인

```bash
npm run check-types
npm run lint
npm run format:check
npx tsx --test tests/*.test.ts
```

- [ ] 옮긴 조각을 쓰는 화면을 열어 전과 모양이 같은지 봄
- [ ] 2절 표의 상태와 변경 기록을 고침

## 부록 A. 이 문서를 만든 계기

2026-11-13 반기 관리 화면 작업에서, 칸을 합친 표의 세로줄이 빠지는 문제를 화면마다 직접 고치고 있었다. 표 모양을 한 곳에서 정하려고 `src/shared/ui/table/`을 만들었고, 같은 방식으로 다른 조각도 모으기 위해 이 문서를 만들었다.

## 부록 B. 다른 문서와 충돌하는 점

| 문서 | 지금 내용 | 이 문서 | 처리 |
| --- | --- | --- | --- |
| [`spec/00-platform.md`](spec/00-platform.md) `PLT-CONFIRM` | 공용 확인 모달을 만들고 브라우저 `confirm()`을 모두 없앤다 | 4절: 확인 창은 기본 창으로 통일 | 합의 필요 |
| [`03-wbs-fe.md`](03-wbs-fe.md) `PLT-CONFIRM`, `REC-POST`, `CNT-ARC` | 완료 기준 "`src/`에 브라우저 `confirm()` 0건", 삭제 확인을 공용 모달로 교체 | 같음 | 합의 필요 |
| 디자인 시스템 저장소 `docs/wbs/50-adopt.md` ADOPT-07-04 | 관리자 모달도 패키지 `Modal`(COMPONENT-25)을 씀 | 4절: 확인·안내는 기본 창, 입력하는 창만 `shared/ui/dialog/` | #97 "결정" 항목에 올림 |
| 디자인 시스템 저장소 `docs/wbs/50-adopt.md` ADOPT-07 목적 | 버튼·입력·모달 등은 패키지 컴포넌트를 씀 | 5-1절: 관리자 컴포넌트 코드는 이 저장소 `src/shared/ui/`에 둠 | #97 "ADOPT-07 변경 합의"에서 정함 |
| 저장소 `CLAUDE.md` "스타일" | `Btn`·`SectionCard`·`Tag`·`CardHeader`는 출결 계열 5개 파일에서 쓴다 | 2절: 2026-11-13 기준 쓰는 곳이 없다 | `CLAUDE.md` 문장 고침 필요 |

## 변경 기록

- 2026-12-04: 리뷰 반영(#113). 어두운 바탕 위 포커스(흰색 윤곽선), 키보드로 가리킨 목록 항목 표시, 오류 입력칸 포커스, 선택 버튼의 색이 아닌 구분을 정함. "흰 간격"을 "2px 간격"으로 고치고 안쪽 윤곽선 예외를 측정 방법에 넣음. hex는 6-3절에만 둠. 글자 단계·모서리 실제 크기·그림자를 ADOPT 결정 전 임시 값으로 표시함. 5절 토큰 경로를 engineering-playbook 기준(`home/` 토큰)으로 고침.
- 2026-12-01: 서류 평가 앱 `main` 기준 디자인 값(6절)을 정함(#113). 표 스타일과 접기 모션은 관리자 콘솔 구현을 유지함.
- 2026-12-01: 부문별 버튼 색(`trackAccent.ts`)의 색 코드 직접 사용을 1단계(값 정리)의 예외로 적음(#92).
- 2026-11-13: 여러 개 고르는 목록(체크박스 그룹)은 `shared/ui/CheckListPopover.tsx`로 정함. 동작은 Radix UI(`@radix-ui/react-popover`, `@radix-ui/react-checkbox`)가 맡고, 줄마다 체크박스가 있음.
- 2026-11-13: 처음 작성. 표 컴포넌트(`shared/ui/table/`) 위치와 컬럼 정의 관례, 옮길 대상 목록, 확인·안내 팝업은 브라우저 기본 창으로 정함(`04-code-style.md` R12-15~R12-17). 디자인 시스템 저장소 #97 구조에 맞춘 역할 나누기와 정리 순서(5절) 추가.
