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
| 정본 | 두 문서의 값이나 규칙이 다를 때 따르는 문서. 이 문서에서는 항상 문서(`04-code-style.md`, 이 문서 6절 등)를 가리키며, WBS 진행 현황표나 `theme.css` 같은 코드 파일을 뜻하지 않음 |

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
├── table/            표 (Table.tsx, DataTable.tsx, ScrollTableBox.tsx, tableStyles.ts)  ← 2026-11-13 처음 만든 폴더
├── scrollbar/        떠 있는 스크롤 막대 (FloatingScrollbars.tsx, scrollbarStyles.ts의 막대 색·두께)  ← 2026-12-13
├── <다음 조각>/        버튼, 팝업 바탕 등을 옮길 때 같은 모양으로 만든다
├── Tooltip.tsx       아직 폴더로 옮기지 않은 조각(2절 표)
└── systemStyles.ts   클래스 이름 묶음. 2절 표의 조각을 다 옮기면 지운다
```

| ID | 규칙 | 검사 |
| --- | --- | --- |
| D1-1 | **반드시** 디자인 시스템 컴포넌트는 `src/shared/ui/<이름>/` 폴더에 둠. 폴더 이름은 영어 소문자와 하이픈(`04-code-style.md` 4절) | 리뷰 |
| D1-2 | **금지**: 디자인 시스템 컴포넌트가 업무 데이터(회원, 반기, 출결 등)의 타입이나 화면 문구를 아는 것. 대신 화면이 값과 글자를 넘김 | 리뷰(`shared/ui`의 `shared/api`·`config`·`db` import는 ESLint) |
| D1-3 | **금지**: 화면별 설정(표의 컬럼 배열, 선택지 목록)을 `src/shared/ui/`에 두는 것. 대신 그 화면 폴더(`src/pages/<화면>/`)에 둠 | 리뷰 |
| D1-4 | **반드시** 다른 조각과 겹치는 모양(테두리 색, 모서리, 글자 크기)은 `04-code-style.md` 12절 값을 씀 | 리뷰 |
| D1-5 | **권장** 컴포넌트 이름과 속성 이름은 널리 쓰는 라이브러리 관례를 따름(표는 TanStack Table). 나중에 라이브러리로 바꿀 때 고칠 곳을 줄이기 위해서다 | 리뷰 |

- 근거: 폴더 하나에 한 조각을 모으면, 조각과 design-system `admin/` 명세가 1:1로 대응하고 코드 위치를 다시 정할 때도 폴더째 옮기면 된다. 화면별 설정이 공통 폴더에 섞이면 한 화면을 고칠 때 다른 화면이 깨진다.
- 다시 볼 때: 관리자 컴포넌트 코드는 이 저장소에 둔다(engineering-playbook 결정 0039). 관리자 콘솔 조각을 쓰는 앱이 둘 이상이 되어 코드 위치를 새 결정으로 바꾸면 이 절의 경로를 고친다.

## 2. 옮길 대상

`src/shared/ui/`에 지금 있는 것과, 화면마다 클래스 이름으로 맞추고 있는 것이다. 개수는 그 조각을 가져다 쓰는 파일 수(2026-11-13).

| 조각 | 지금 위치 | 쓰는 파일 | 옮길 곳 | 상태 |
| --- | --- | --- | --- | --- |
| 표 | `table/Table.tsx`, `table/DataTable.tsx` | 2 (반기 관리) | 그대로 | 일부 완료. 남은 8개 파일은 3절 |
| 표 클래스 | `table/tableStyles.ts`의 `TABLE_BOX`·`TH_CLASS`·`TD_CLASS`·`ROW_CLASS`(2026-12-13 `systemStyles.ts`에서 옮김) | 11 | `Table` 조각으로 바꾼 뒤 삭제 | 일부 완료. 폴더는 옮김, 쓰는 화면은 `Table`로 바꿀 때 지움 |
| 스크롤 막대 | `scrollbar/` (`FloatingScrollbars.tsx`, `scrollbarStyles.ts`, `scrollbarGeometry.ts`, `scrollingState.ts`) | 1 (`app/main.tsx`) | 그대로 | 완료(#181). 브라우저 막대는 `app/styles/tailwind.css`에서 모두 숨기고 이 막대를 내용 위에 겹쳐 그림. 규칙은 `04-code-style.md` R12-20 |
| 버튼 | `CreateButton.tsx`, `systemStyles.ts`의 `MODAL_CONFIRM_BTN`·`MODAL_CANCEL_BTN`·`ICON_BTN`·`FIELD_TEXT_BTN` | 5 / 10 / 8 / 2 / 5 | `button/` | 대기 |
| 입력칸 | `systemStyles.ts`의 `FIELD_INPUT`, `DateTextInput.tsx`, `DatePickerField.tsx` | 8 / 2 / 1 | `field/` | 일부 완료. 칸 아래 오류 문구 `field/FieldError.tsx`를 추가하고 `FormField`가 씀. `ComboInput`·`DateTextInput`·`DatePickerField`·`SelectDropdown`이 `aria-invalid`·`aria-describedby`를 입력 요소에 붙임(#94). 입력칸 자체는 아직 옮기지 않음. 화면 적용: 행사 출결·스터디 생성·출결 규칙·리크루팅 공고·문항·후기·아카이빙 편집은 오류를 `FieldError`로 칸 아래에 띄우고 입력 요소에 `aria-invalid`·`aria-describedby`를 붙임(#198). 그 밖의 화면은 고칠 때 적용함 |
| 드롭다운 | `SelectDropdown.tsx`, `FilterDropdown.tsx`(도구 줄 필터, 높이 40px) | 6 / 4 | `dropdown/` | 대기 |
| 팝업 바탕 | `dialog/Dialog.tsx`(2026-11-23 추가), `modalStyles.ts`의 `MODAL_SURFACE`, `shared/lib/useDialogKeyboard.ts` | 1 / 10 / 9 | `dialog/` | 일부 완료. `Dialog` 추가, 내 계정 창에 적용(#92. 함께 적용한 로그인 창은 #172에서 삭제). 나머지 팝업은 고칠 때 바꿈(04-code-style 기존 위반 목록). 확인·안내 창은 4절 |
| 여러 개 고르기(체크박스 그룹) | `CheckListPopover.tsx` (Radix Popover + Checkbox) | 1 (반기 관리 휴강) | `checklist/` | 정함: 여러 개 고르는 목록은 이 조각만 씀 |
| 말풍선 | `Tooltip.tsx` | 14 | `tooltip/` | 대기 |
| 밑줄 탭 | `tabs/UnderlineTabs.tsx`(2026-12-09 추가) | 1 (출결 점수 집계) | 그대로 | 일부 완료. 출결 점수 집계의 집계 탭에 씀(#124). 서류 평가 탭은 서류 평가 앱과 같은 `SegmentedTabs`를 그대로 씀. 콘텐츠 아카이브 탭(`ArchivingSection.tsx`)도 이 조각을 씀(#140). 리크루팅 공고 화면 위 탭 5개도 이 조각을 씀(#141). 출결 화면의 방학·학기 전환은 알약 모양 토글로 둠(2026-12-09 결정) |
| 묶음 토글 | `tabs/SegmentedToggle.tsx`(2026-12-11 추가) | 4 (출결 방학·학기 전환, FAQ 분류, 리크루팅 공고 문항 분류·미리보기 트랙) | 그대로 | 완료(#140, #141). 출결 화면 안에 직접 그리던 토글을 꺼낸 것이라 모양은 같음 |
| 분할 화면 | `SplitView.tsx` | 8 | `split-view/` | 대기 |
| 읽기 실패 안내 | `status/LoadFailureNotice.tsx`, `status/PageLoadingState.tsx`(`PageLoadingState`·`PageLoadingBody`) | 26 | 그대로 | 완료(#191). 서류 평가 탭 오류 안내처럼 본문 영역 가운데에 제목·오류 코드와 HTTP 상태·다시 시도 버튼을 세로로 둠. 화면이 `toLoadFailure(error)`(`shared/lib/formatApiError`)로 만든 요약을 `failure`로 넘기고(조각은 `shared/api`를 모름, #261), 403은 권한 안내만 보이고 다시 시도 버튼을 숨김. 다시 시도는 데이터 훅의 `reload`에 연결 |
| 빈 상태 안내 | `empty/EmptyState.tsx`(2026-12-12 추가) | 18 | 그대로 | 완료(#175). 6-5절 "빈 상태" |
| 쓰는 곳 없음 | `SectionCard.tsx`, `CardHeader.tsx`, `Tag.tsx` | 0 | 삭제 | 삭제 완료(#172) |
| 글자 버튼 묶음 | `Btn.tsx` | 3 (리크루팅 공고) | `button/` | 대기. #141에서 모서리를 `rounded-sm`으로, 그림자를 없애고 위험 버튼을 흰 바탕 `red-600` 글자로 맞춤 |

| ID | 규칙 | 검사 |
| --- | --- | --- |
| D2-1 | **반드시** 조각 하나를 옮기는 PR에서 그 조각을 쓰는 파일의 import를 모두 고침. 옛 위치에 다시 내보내는 파일을 남기지 않음(`04-code-style.md` R3-4) | `tsc`·리뷰 |
| D2-2 | **반드시** 옮긴 뒤 이 표의 "상태"를 "완료"로 고치고 변경 기록에 한 줄 남김 | 리뷰 |

- 근거: 위 표의 쓰는 파일 수는 `grep -rl "shared/ui/<이름>'" src`, 클래스는 `grep -rlw <이름> src`로 셌다.
- 다시 볼 때: 조각을 하나 옮길 때마다.

### 2-1. 이전 후보 조건

디자인 시스템 `admin/`에 명세를 옮기기 전에 조각이 갖춰야 할 조건(코드는 이 저장소에 두지만, 코드 위치를 다시 정할 때 그대로 옮길 수 있게 유지함. 결정 0039): (a) 업무 타입·화면 문구를 모름(D1-2) (b) 앱 전용 `shared/api`·`config`·`db`와 상위 층에 의존하지 않음 (c) 토큰·Tailwind 클래스·props만 씀. (b)는 ESLint가 `shared/ui`에서 막음(#261). `shared/lib`는 위반은 아니지만 조각을 옮길 때 같이 가야 하는 동반 파일로 적음. 표기: ○ 충족, △ 일부, × 미충족. 2026-12-18, `dev` 기준.

D5-1에 따라 1단계(값 정리)가 끝나기 전에는 `admin/`으로 옮기지 않음. 아래 단계는 모두 "2단계까지"이고 4단계 이전 실행은 1단계 뒤. 1단계 완료 확인은 "E4 밖에서 6-3절에 없는 색 클래스 0건"인데, 2026-12-18 기준 6-3절 밖 색 클래스(`sky|blue|rose|…-숫자`)가 `src` 전체 138곳(E4·#125 예외 포함이라 실제 남은 수는 이보다 적을 수 있음)이고 `src/shared/ui`는 5곳임(`Tooltip.tsx` rose-300, `PdfPreviewModal.tsx` rose-700, `DateTextInput.tsx` rose 3곳).

| 조각 | 파일 | a | b | c | 먼저 고칠 점 | 5-2절 단계 |
| --- | --- | --- | --- | --- | --- | --- |
| 표 | `table/Table.tsx`, `DataTable.tsx`, `ScrollTableBox.tsx`, `ResizableTh.tsx`, `ColumnResizeHandle.tsx`, `useColumnResize.ts`, `measureColumnWidth.ts`, `withFade.tsx`, `FadeTd.tsx`, `tableStyles.ts`, `nameColumn.ts`, `columnWidths.ts` | ○ (업무 규칙이던 `studyRoundColumns.ts`는 #261에서 출결 화면 `model/`로 뺌) | ○ | △ | 직접 적은 hex `#4b4d52`(`tableStyles.ts`, `Table.tsx`)를 6-6절 클래스로, `nameColumn.ts`의 글꼴 문자열 `'600 14px Pretendard, sans-serif'`는 `core/` 글꼴 정정(design-system#98 2번) 뒤 맞춤. 표를 아직 안 쓰는 화면 8개 전환(3절) | 2 일부 완료 |
| 스크롤 막대 | `scrollbar/*` 4개 | ○ | ○ | △ | `scrollbarStyles.ts`의 직접 hex `#e2e8f0` → `slate-200` 대응 확인 | 2 완료(#181) → 3 대기 |
| 읽기 실패 안내 | `status/LoadFailureNotice.tsx`, `PageLoadingState.tsx`, `RETRY_BTN` | △ 기본 문구('데이터를 불러오지 못했습니다.', '권한이 없습니다.', '다시 시도')는 업무 무관한 공통 문구 | ○ (#261에서 `failure` 요약을 받게 바꿈) | ○ | `RETRY_BTN`은 `systemStyles.ts`에 있어 같이 가야 함 | 2 완료(#191) |
| 빈 상태 | `empty/EmptyState.tsx` | ○ | ○ | ○ | 없음 | 2 완료(#175) |
| 버튼 | `CreateButton.tsx`, `Btn.tsx`, `RefreshButton.tsx`, 버튼 클래스(`modalStyles.ts`, `systemStyles.ts`의 `MODAL_*_BTN`·`ICON_BTN`·`PILL_*`·`FIELD_TEXT_BTN`) | ○ | ○ | ○ | 한 화면 전용이던 클래스 상수(`ID_CHIP`은 system-accounts, `ADD_ROW_BTN`은 recruiting-manage, `MODAL_PRIMARY_BTN`은 attendance-internal-category)는 #261에서 해당 화면으로 옮김(D1-3). `O_MARK`는 "팀장, 권한 매트릭스" 주석이라 이름·설명 정리 | 2 대기 |
| 입력칸 | `field/FieldError.tsx`, `FormField.tsx`, `StepperInput.tsx`, `ClearFieldButton.tsx`, `PasswordVisibilityButton.tsx`, `DateTextInput.tsx`, `DatePickerField.tsx`, `SearchInput.tsx`, `FIELD_*` | ○ (한국어 기본 문구 '검색', '비밀번호 보기'는 업무 무관) | ○ (`DatePickerField`는 `lib/calendar`·`lib/date` 동반) | △ | `DateTextInput.tsx` 오류 테두리 `rose-*`: 6-3절 메모가 "예외로 둘지 [확인 필요]". 입력 요소 직접 사용 26개 파일은 #115·#116 | 2 일부 완료 |
| 드롭다운 | `SelectDropdown.tsx`, `FilterDropdown.tsx`, `useListboxKeyboard.ts` | ○ | ○ (`lib/isScrolledOut` 동반) | ○ | 없음 | 2 대기 |
| 팝업 틀 | `dialog/Dialog.tsx`, `EditDialogFooter.tsx`, `modalStyles.ts` | ○ (기본 문구 '저장'·'등록'·'창 닫기') | ○ (`lib/useDialogKeyboard` 동반) | ○ | 없음 | 2 일부 완료 |
| 직접 만든 팝업 | `PdfPreviewModal.tsx` | ○ | ○ | △ | 틀을 따로 가져(R12-17 기존 위반) `Dialog` 위로 합치고, 오류 문구의 `text-rose-700`을 6-3절 오류 색으로 바꾼 뒤 후보. `FormDialog.tsx`는 쓰는 곳이 없어 지움(#248) | 2 대기 |
| 여러 개 고르기 | `CheckListPopover.tsx` | ○ | ○ | ○ | Radix Popover·Checkbox 의존(이미 `package.json`에 있음). 2절 "정함" | 2 정함 |
| 말풍선 | `Tooltip.tsx` | ○ | ○ (`lib/hoverCard` 동반) | △ | `text-rose-300`이 6-3절 밖 | 2 대기 |
| 분할 화면 | `SplitView.tsx` | ○ (주석 예시에만 업무 단어) | ○ (`lib/useSplitRatio` 동반) | ○ | JSDoc 예시 문구 정리 정도 | 2 대기 |
| 탭 | `tabs/UnderlineTabs.tsx`, `SegmentedToggle.tsx`, `tabHitArea.ts` | ○ | ○ | ○ | 없음 | 2 완료·일부 완료 |
| 알림 | `Toast.tsx`, `useToast.tsx` | ○ | ○ | ○ | 2절 표에 행이 없음 → 행 추가 | 2 표에 없음 |
| 그 밖 | `Pagination.tsx`, `FadeOverflowText.tsx`, `TrashIcon.tsx` | ○ | ○ | ○ | 2절 표에 행이 없음 | 2 표에 없음 |
| 상태 고르기 | `StatusSegment.tsx` | △ (제네릭 props라 업무 타입은 모르지만 JSDoc·이름이 "출결") | ○ | ○ | `SegmentedToggle`과 역할이 겹치는지 확인 | 2 표에 없음 |

## 3. 표

```tsx
// 목록 표: 화면 폴더에 컬럼 배열을 두고 DataTable에 넘긴다(src/pages/system-semesters/ui/RosterSection.tsx)
const columns: DataTableColumn<RosterRow>[] = [
  { id: 'term', header: '기수', size: 48, accessorFn: ({ entry }) => entry.term },
  { id: 'name', header: '이름', size: 96, accessorFn: ({ entry }) => entry.name, meta: { isKey: true } },
  { id: 'groups', header: '참여 그룹', accessorFn: ({ entry }) => entry.groups.map((g) => g.name).join(', '), meta: { align: 'left', isWrapped: true } },
];
<DataTable columns={columns} data={rows} getRowId={({ entry }) => entry.userId} />

// 칸 합치기처럼 줄마다 모양이 다른 표: Table 조각을 직접 쓴다(src/shared/ui/table/Table.tsx)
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
| FAQ 삭제 확인 `ConfirmModal`(2곳) | `src/pages/content-faq/ui/FaqSection.tsx` | 기본 창으로 바꿈(2026-12-11 완료, #140) |
| 정회원 승격 확인(체크 칸 2개) | `src/pages/recruiting-evaluation/ui/EvaluationManagePage.tsx` | 결정 필요: 체크 칸을 없애고 기본 창으로 바꿀지 |
| 새 반기 명단 확인 | `src/pages/system-semesters/ui/RosterConfirmDialog.tsx` | 남김(창 안에서 명단을 고침, D4-2) |

지금 기본 창을 쓰는 곳: `window.confirm` 38곳, `window.alert` 20곳, `alertApiError` 16곳(합쳐서 `src/` 27개 파일).

- 근거: 위 개수는 `grep -rhoE "window\.confirm|window\.alert|alertApiError\(" src`로 셌다.
- 다시 볼 때: 부록 B의 `PLT-CONFIRM` 충돌이 정리되면 그 줄을 지운다. 표의 창을 바꿀 때마다 "처리"를 "완료"로 고친다.

## 5. 디자인 시스템 저장소와 나누는 일

디자인 시스템은 [`BOAZ-website/design-system`](https://github.com/BOAZ-website/design-system) 저장소에서 진행한다. 저장소 구조는 그 저장소 이슈 [#97](https://github.com/BOAZ-website/design-system/issues/97)(공통 `core/`·홈페이지 `home/`·관리자 `admin/` 분리)에서 정한다. 두 앱이 함께 쓰는 것은 `core/` 글꼴(글꼴 스택, 굵기 300·400·600·700)뿐이고, 관리자 콘솔은 `home/` 토큰을 쓰지 않는다. 관리자 콘솔의 값과 화면 조각은 확정 전까지 이 저장소(이 문서, `theme.css`, `src/shared/ui/`)가 정하고, 확정된 것부터 design-system `admin/`으로 옮긴다(engineering-playbook `products/design-system.md`, 결정 0017. 결정 0010 33번을 대체함). 옮기는 것은 명세와 토큰이고, 관리자 컴포넌트 코드는 이 저장소에 둔다(결정 0039). 이 절은 그 구조에서 이 저장소(`frontend_admin`)가 무엇을 맡고, 어떤 순서로 코드를 정리하는지 적는다.

### 5-1. 무엇을 어디에 두나

| 내용 | 디자인 시스템 저장소 | 이 저장소 |
| --- | --- | --- |
| 글꼴(글꼴 스택, 굵기) | `core/tokens/font.json` | 패키지에 `./core/*` export가 생기고 설치하기 전까지는 같은 값(Pretendard, 굵기 4종)을 `theme.css`에 직접 적음(ADOPT-02) |
| 색·글자 크기·모서리·그림자 값, 접근성 기준 | 확정된 값부터 `admin/tokens/`로 옮김(결정 0017) | 확정 전까지 이 문서 6절이 정본이고 `src/app/styles/theme.css`에 반영함. `home/` 토큰은 설치·import하지 않음 |
| 관리자 컴포넌트 명세(모양·동작·접근성) | 확정된 것부터 `admin/`으로 옮김(결정 0017) | 그 전까지는 이 문서 6절과 `04-code-style.md` 12절이 기준 |
| 관리자 컴포넌트 코드 | 두지 않음 | `src/shared/ui/<이름>/`(1절 D1-1)가 정본. 쓰는 앱이 하나뿐이라 패키지로 빼면 수정마다 디자인 시스템 릴리스가 필요하고, 앱 Tailwind 설정(소스 스캔 범위, 키보드 포커스 변형)과 묶여 있어 빼지 않음(결정 0039). 쓰는 앱이 둘 이상이 되면 다시 정함 |
| 관리자 사용 규칙(Tailwind 클래스, 확인·안내 창) | 확정된 것부터 `admin/`으로 옮김(결정 0017) | 코드 규칙은 [`04-code-style.md`](04-code-style.md)가 정본 |
| 화면별 설정(표 컬럼 배열 등) | 두지 않음 | 그 화면 폴더(D1-3) |

### 5-2. 정리 순서

`1 값 정리 → 2 조각 폴더화 → 3 명세 작성 → 4 값 이전 → 5 막기`

| 단계 | 할 일 | 이 저장소에서 하는 것 | 완료 확인 |
| --- | --- | --- | --- |
| 1. 값 정리 | 화면의 색을 6-3절 클래스(서류 평가 앱과 같은 Tailwind 클래스)로 맞춤. 6-3절에 없는 색(`sky-*`, `blue-*`, `rose-*`, 직접 적은 hex 등)을 6-3절 클래스로 바꿈. 출결·시스템 및 계정 화면 표(E4)는 그대로 둠 | `theme.css`의 역할 변수와 `--radius`(0.75rem)는 서류 평가 앱과 같은 값이라 바꾸지 않음(`04-code-style.md` 12-1절). 값은 6절(서류 평가 앱 배포본 기준), 화면 적용은 #114~#116(디자인 시스템 ADOPT-05·06에서 이관) | E4 밖에서 6-3절에 없는 색 클래스가 `src`에 0건 |
| 2. 조각 폴더화 | 2절 표의 조각을 `src/shared/ui/<이름>/`으로 옮김 | 조각 하나 = PR 하나. 표(`table/`)는 2026-11-13에 시작함 | 2절 표 상태가 모두 "완료" |
| 3. 명세 작성 | 옮긴 조각의 모양·동작을 design-system `admin/`에 명세로 적음(결정 0017) | 명세 첫머리에 대응하는 코드 경로(`frontend_admin/src/shared/ui/<이름>/`)를 적음(결정 0039). 명세와 코드가 다르면 D5-3에 따라 맞춤 | 조각마다 명세가 있음 |
| 4. 값 이전 | 확정된 관리자 값을 design-system `admin/tokens/`로 옮김(결정 0017). `home/` 토큰은 쓰지 않음 | 옮긴 값을 패키지에서 가져오고 `theme.css`의 같은 값을 지움 | `theme.css`에 `admin/tokens/`와 같은 값 0건, `grep -rE -- '-boaz-' src` 0건(`core/` 글꼴 import 제외, ADOPT-02-02) |
| 5. 막기 | 6-3절 목록 밖 Tailwind 색을 쓰지 못하게 함 | ESLint `no-restricted-syntax` 허용 목록(서류 평가 앱도 `slate-*`를 쓰므로 Tailwind 팔레트 전체를 끄는 `@theme { --color-*: initial; }`는 쓰지 않음) | 1단계 치환이 모두 끝난 뒤 차단. 6-3절 밖 색 클래스가 CI에서 막힘 |

| ID | 규칙 | 검사 |
| --- | --- | --- |
| D5-1 | **반드시** 1단계가 끝나기 전에는 관리자 값을 design-system `admin/`으로 옮기지 않음. 값을 바꿀 때마다 디자인 시스템 릴리스가 필요해지기 때문이다. **금지**: `home/` 토큰(`home/tailwind-theme.css` 등)을 설치·import하는 것(결정 0017) | 리뷰 |
| D5-2 | **반드시** 조각을 옮기는 PR과 화면 기능 PR을 나눔(D0-2) | 리뷰 |
| D5-3 | **반드시** 디자인 시스템 명세와 이 저장소 코드가 다르면 명세를 고칠지 코드를 고칠지 먼저 묻고, 정한 쪽으로 맞춤. 명세가 있는 조각의 `src/shared/ui/` 코드를 바꾸는 PR은 design-system 명세를 같이 고치거나(명세 PR 번호), 고칠 필요가 없다고 PR 본문에 적음(결정 0039) | 리뷰 |

- 근거: 2026-11-13 기준 이 저장소에는 shadcn 컴포넌트 파일이 없고(`src/components/ui` 없음), shadcn 역할 이름은 `theme.css` 변수로만 있으며 화면에서 `bg-primary`를 쓰는 곳은 0곳이다. 그래서 역할 이름으로 화면을 바꾸는 1단계가 먼저 끝나야 값 이전(4단계)이 화면을 깨지 않는다.
- 예외: 부문별 "변경" 버튼 색(`src/entities/user/model/trackAccent.ts`)은 부문 캐릭터 그림에서 뽑은 색 코드(hex)를 직접 적는다. Tailwind 기본 색에 맞는 것이 없고, 글자 대비는 5.4~7.7:1로 기준(4.5:1)을 넘는다. 1단계에서 부문 색 역할 이름(토큰)을 만들면 그쪽으로 옮긴다.
- 다시 볼 때: #97 구조가 바뀌면 5-1절 표를 고친다. 4단계가 끝나면 D5-1을 지운다.

## 6. 디자인 기준 값

관리자 콘솔은 서류 평가 앱(`BOAZ-website/frontend_recruiting_admin`)과 같은 서비스로 보이도록 **레이아웃·글자·색·모서리·그림자·화면 조각·키보드 포커스를 모두 서류 평가 앱 `main` 최신 기준으로 맞춘다**(#113, 2026-12-07 확정). 2026-12-02에 정한 "색은 design-system ADOPT-05 값, 서류 평가 앱 색은 참고"와 2026-12-06 ADOPT-05-05 모서리(6.5·8.5·10.5px)는 이 기준으로 대체한다. 결정 0017로 관리자 값은 이 저장소가 정하므로 이 절이 관리자 콘솔 디자인 값의 정본이고, 확정된 값부터 design-system `admin/`으로 옮긴다. 이 절의 값이 `04-code-style.md` 12절 규칙의 기준이다.

| 항목 | 내용 |
| --- | --- |
| 기준 | 서류 평가 앱 `main`의 최신 커밋(2026-12-08 확인 bd1db6e, BOAZ-website/frontend_recruiting_admin#78 머지 뒤). 배포본이 아니라 `main` 최신을 기준으로 함(배포본은 `main`보다 늦을 수 있음). 머지 전 브랜치(PR 등)의 값은 쓰지 않음. 서류 평가 앱이 보관되기 전(2026-12-25까지) `main`의 스타일 파일이 바뀌면 이 절의 값과 출처 줄을 다시 맞춤. `review-design.css` 출처 줄은 #122에서 정리한 관리자 콘솔 파일에 맞췄고, 그 밖의 출처 줄은 bd1db6e의 서류 평가 앱 파일에 맞춤(#115). **보관 뒤에는 이 절이 정본이고 서류 평가 앱과 동기화하지 않음** |
| 서류 평가 앱과 다르게 두는 것 | 아래 "예외" 표의 항목만. 그 밖에는 서류 평가 앱 값을 그대로 씀 |
| 출처 표기 | 값마다 파일·줄을 적음(`App.tsx`는 `src/app/App.tsx`, `review-design.css`는 `src/app/styles/review-design.css`, `index.css`는 `src/app/styles/index.css`). `review-design.css:줄`은 관리자 콘솔 파일의 줄임(#122). 두 저장소에 같은 이름의 파일이 있으므로, 그 밖에 표시가 없는 출처는 서류 평가 앱 파일임. 관리자 콘솔 파일은 "(관리자 콘솔)"을 붙이거나 "관리자 콘솔(2026-12-01)" 열에 적음 |
| 적용 | 색 변수·`--radius`·화면 공통 영역(사이드바·상단바)·공통 조각·키보드 포커스는 #114, 서류 평가 탭은 #115, 출결·시스템 및 계정 화면은 #116 |
| 값의 출처 구분 | hex 값은 6-3절 표에만 적고, 다른 절은 역할 변수 이름이나 Tailwind 클래스로 가리킴. 서체·굵기는 design-system에서 두 앱이 함께 쓰는 유일한 토큰(`core/tokens/font.json`, 굵기 300·400·600·700, 결정 0017) |
| 이 절에 적는 것 | 값만 적음. 컴포넌트 구조, 접근성 속성 같은 구현 방법은 #114·#115·#116에서 정함 |

**예외: 서류 평가 앱과 다르게 두는 것**

| # | 항목 | 관리자 콘솔 | 서류 평가 앱 | 이유 |
| --- | --- | --- | --- | --- |
| E1 | 글자 크기 | Tailwind 글자 단계 12·14·16·18·20·24px만 씀(6-2절). `text-3xl` 이상은 R12-7대로 14px 기준 그대로 둠(예: 지원자 수 26.25px) | 11·13·15·21px도 직접 씀 | #111(PR #117)로 머지됐고 ADOPT-06-07로 확정됨. 12px 미만 금지(R12-7) |
| E2 | 굵기 | 300·400·600·700만 씀. 서류 평가 앱의 medium(500)은 400 | 메뉴 항목 등에 500 | 결정 0017의 `core/` 글꼴 굵기 4종 |
| E3 | 간격 | 정수 간격 클래스만 씀(반 단위는 가장 가까운 정수). 예: 사이드바 메뉴 줄 사이 `space-y-1`(3.5px) | `px-2.5`, `space-y-0.5`(1.75px) 등 | R12-5 |
| E4 | 출결·시스템 및 계정 화면 표 | 2026-12-10 #138에서 글자 크기·굵기·색·행 높이·칸 사이 선을 서류 평가 표와 같게 맞춤(6-6절). 다르게 두는 것은 표 상자 모양, 칸 좌우 여백·열 너비, 칸 안 버튼·입력칸 크기, 출결 화면의 상태·점수 글자 색(6-6절), 이름 칸 글자색(`slate-900`)뿐임. 여닫을 때 표가 바로 넓어지는 동작은 유지 | 회색 머리글, 50px 행, 가운데 정렬 | R12-19(2026-12-01 PM 확정 내용을 2026-12-10 #138에서 바꿈) |
| E5 | 사이드바 접기 | 모션 없이 바로 접힘 | 0.2초 폭 줄임 모션(`App.tsx:626`) | R12-19(표가 바로 전체 폭으로 넓어지는 동작 유지) |
| E6 | 상단바 경로 표시 | 상단바 왼쪽에 화면 경로(예: 출결 관리 > 출결 점수 집계)를 둠(6-1절) | 화면 제목·경로 없음 | 관리자 콘솔은 메뉴가 3단계라 현재 위치를 알려야 함 |
| E7 | 떠 있는 사이드바 닫힘 | 메뉴를 눌러도 열린 채 두고, 커서가 메뉴 둘레 여유 영역(오른쪽 16px)을 넘어 본문 쪽으로 가면 바로 닫음 | 메뉴를 누르면 바로 닫고, 벗어나면 0.2초 뒤에 닫음 | 메뉴에 가려진 본문 왼쪽의 탭·버튼을 누르면 메뉴 항목이 대신 눌리던 문제를 막고, 메뉴를 여러 번 옮겨 다닐 수 있게 함(2026-12-07, PR #119) |
| E8 | 목록 표 번호 열 | 모든 목록 표 맨 앞(체크박스 열이 있으면 그 다음)에 번호(`#`) 열을 둠(6-6절) | 번호 열 없음 | 몇 번째 줄인지 바로 가리키고 건수를 눈으로 확인하게 함(2026-12-31, #560) |

### 6-1. 레이아웃

| 항목 | 값 | 출처 | 관리자 콘솔(2026-12-01) |
| --- | --- | --- | --- |
| 전체 바탕 | `bg-[#f8fafc]` | `App.tsx:619` | 같은 색(`src/app/styles/theme.css:5`) |
| 사이드바 폭·바탕 | `w-60`(210px), 바탕 흰색, 오른쪽 테두리 `border-slate-200/40`(40% 투명도), 옅은 그림자 `shadow-[0_0_15px_rgba(0,0,0,0.02)]`(R12-10 예외). 끌어서 폭을 바꾸는 관리자 콘솔 기능(저장 키 `boaz_sidebar_width`)은 서류 평가 앱에 없어 #114에서 뺌 | `App.tsx:626`, `:627` | 기본 260px, 180~480px로 끌어서 조절(`src/widgets/sidebar/ui/Sidebar.tsx:55`) |
| 사이드바 머리 | 높이 `h-14`, 아래 테두리 `slate-100`, 브랜드 글자 `text-sm`(14px, E1) semibold, 로고 `size-7` 원형 | `App.tsx:636`, `:141`, `:148` | `text-sm` semibold `slate-900` |
| 접힌 사이드바 미리보기 | 사이드바를 접은 뒤 ☰나 왼쪽 끝 띠(12px)에 마우스가 0.3초 머물면 떠 있는 사이드바가 열림(`rounded-lg`, 테두리 `slate-200`, 떠 있는 그림자). 메뉴를 눌러도 열린 채 두고, 커서가 메뉴 둘레의 보이지 않는 여유 영역(오른쪽 16px, 위아래 틈, 왼쪽 끝)을 벗어나면 닫음. 오른쪽(본문 쪽)으로 벗어나면 바로, 위쪽(☰)으로 벗어나면 0.2초 뒤에 닫음(E7). 키보드로 ☰에 오면 열고, 포커스가 메뉴 밖으로 나가면 닫음 | `App.tsx:641`–`:705` | 없음. #114(PR #119)에서 넣음 |
| 메뉴 그룹 제목 | `text-xs`(12px) semibold `slate-500` | `App.tsx:587` | 10.5px bold 대문자 `slate-400` |
| 메뉴 항목 | `text-sm`(14px), 모서리 `rounded-lg`, 평소 `font-normal`(E2) 메뉴 글자색(6-3절), 마우스를 올리면 `slate-100` 바탕·`slate-900` 글자, 현재 메뉴는 semibold `slate-900`·`slate-100` 바탕·왼쪽 3px 현재 메뉴 표시선(6-3절) | `App.tsx:601`–`:604` | `text-xs`, 현재 메뉴는 연한 파란 바탕 |
| 상단바 | 높이 `h-14`(49px), 바탕 흰색, 아래 테두리 `border-slate-200/80`(80% 투명도) | `App.tsx:756` | 같음 |
| 상단바 사용자 이름 | `text-lg`(18px) bold `slate-900`, 앞에 본인 부문 캐릭터 그림(26px 원형) | `App.tsx:763`, `:772` | `text-sm`, 앞에 사람 아이콘 |
| 상단바 왼쪽 | 서류 평가 앱에는 화면 제목·경로가 없음 | `App.tsx:756`–`:760` | 경로 표시(예: 출결 관리 > 출결 점수 집계). 메뉴가 3단계라 그대로 둠 |
| 본문 여백 | `px-8 py-7` | `App.tsx:710` | 같음 |

- 메뉴 구조: 서류 평가 앱은 2단계(그룹 → 화면)이고 관리자 콘솔은 3단계(섹션 → 그룹 → 화면)다. 맨 위 섹션 줄은 메뉴와 같은 `rounded-lg`·`text-sm` semibold로 두고, 고른 섹션은 바탕 없이 글자 `slate-900`과 아이콘 `slate-700`으로만 구분한다. 바탕(`slate-100`)과 왼쪽 표시선은 현재 화면 줄에만 둬서 현재 위치가 한곳에만 보이게 한다(#114, PR #119).

### 6-2. 글자

| 항목 | 값 | 출처 |
| --- | --- | --- |
| 서체 | Pretendard(두 앱 같음, 공용 토큰) | `src/app/styles/theme.css`의 `--font-sans` |
| 기본 글자 | 14px(두 앱 같음) | `src/app/styles/theme.css:4` |
| 크기 단계 | Tailwind 글자 단계 12·14·16·18·20·24px(`text-xs`~`text-2xl`)와 R12-7. 서류 평가 앱의 21px 대신 `text-xl` 20px, 13·15px 대신 가까운 단계를 씀(E1). #111(PR #117, 2026-12-02 머지)에서 정하고 2026-12-06 ADOPT-06-07로 확정됨 | #111, ADOPT-06-07 |
| 화면 제목 | 24px(`text-2xl`) bold `slate-900` `tracking-tight`. 서류 평가 탭 제목과 같음(#138) | `review-design.css:736` |
| 굵기 | semibold(600)를 주로 쓰고, 제목만 bold(700)(E2). 서류 평가 앱의 medium(500)과 `font-black`(900)은 쓰지 않음. 출결·시스템 및 계정 화면 표 안도 같음(E4는 표 모양만 유지). 굵기 클래스가 없는 `h1`~`h4`·`label`·`button`의 기본 굵기는 normal(400)(#136) | `src/app/styles/theme.css:171`, `:177`, `:183`, `:189`, `:195`, `:201`(관리자 콘솔, 기본 요소의 `font-weight`) |

### 6-3. 색

색의 정본은 이 표다(결정 0017). 값은 서류 평가 앱 배포본에서 가져왔다. 서류 평가 앱처럼 화면은 이 표의 Tailwind 클래스를 직접 쓰고, `theme.css`의 역할 변수(`--primary`, `--destructive`, `--ring` 등)는 서류 평가 앱과 같은 값으로 그대로 둔다(두 앱 모두 `--primary`·`--destructive`가 `#ef4444`, `--ring`이 `#3b82f6`이고 화면에서 이 변수를 쓰지 않음). 그래서 이 문서에서 색을 가리킬 때는 역할 변수 이름이 아니라 이 표의 클래스(`slate-500` 등)로 적는다. 대비는 흰 바탕(`#FFFFFF`) 기준이고, 다른 바탕이면 괄호에 적었다.

| 역할 | 클래스·값 | 출처 |
| --- | --- | --- |
| 전체 바탕 | `bg-[#f8fafc]`(`slate-50`) | `App.tsx:619` |
| 카드·팝업·사이드바·상단바 바탕 | `bg-white` `#ffffff` | `App.tsx:626`, `:756` |
| 본문 글자 | `slate-900` `#0f172a`(17.85:1) | `App.tsx:603` |
| 보조 글자, 밑줄 탭 막대 | `slate-500` `#64748b`(4.76:1, `#f8fafc` 위 4.55:1) | `App.tsx:587`, `review-design.css:718` |
| 메뉴 글자, 글자 버튼 | `slate-600` `#475569`(7.58:1) | `App.tsx:604`, `review-design.css:1001` |
| 구분선·카드 테두리 | `slate-200` `#e2e8f0`. 사이드바 오른쪽은 40%, 상단바 아래는 80% 투명도 | `App.tsx:627`, `:701`, `:756` |
| 보조 면(현재 메뉴, 표 머리글, 배지 바탕) | `slate-100` `#f1f5f9`. 마우스 올림은 `slate-100/70` | `App.tsx:603`, `:604` |
| 현재 메뉴 표시선 | `slate-700` `#334155`(`#f1f5f9` 위 9.45:1) | `App.tsx:603` |
| 주 버튼 | `bg-slate-900` `#0f172a`, 마우스 올림 `bg-slate-800` `#1e293b`, 글자 `text-white` | `src/app/main.tsx:21` |
| 위험·오류 글자 | `red-600` `#dc2626`(4.83:1) | `src/shared/ui/Toast.tsx:25` |
| 키보드 포커스 선 | `slate-400` `#94a3b8`(흰 바탕 2.56:1, 서류 평가 앱과 같음. engineering-playbook `products/admin.md` "접근성 최소 기준"과 다른 저장소 명세 예외, 6-7절) | `review-design.css:64`, `:78` |
| 서류 평가 탭 본문 글자 | `#303236`(12.84:1). 인라인 색을 덮어쓰는 글자 `#4b4d52`(8.46:1) | `review-design.css:5`, `:22` |
| 서류 평가 탭 보조 글자 | `#73757b`(4.61:1, 마우스 올림 바탕 `#f5f5f6` 위 4.23:1, 서류 평가 앱과 같음. 4.23:1은 6-7절 예외) | `review-design.css:6` |
| 서류 평가 탭 테두리 | `#e6e6e9` | `review-design.css:30` |
| 서류 평가 탭 입력칸 | 바탕 `#fafafa`, 테두리 `#e6e6e9`(바탕 대비 1.19:1, 서류 평가 앱과 같음, 6-7절 대비 예외) | `review-design.css:52`–`:55` |
| 서류 평가 탭 버튼 | 마우스 올림 바탕 `#f5f5f6`. 선택된 버튼 바탕 `#ededf0`, 테두리 `#cccccc` | `review-design.css:43`–`:50` |
| 판정: 합격 | 글자 `#0f5132`, 바탕 `#def2e6`(8.0:1), 테두리 `#b6e3c9` | `review-design.css:466`–`:472` |
| 판정: 보류 | 글자 `#7c4a03`, 바탕 `#fef3c7`(6.65:1), 테두리 `#fde68a` | `review-design.css:473`–`:479` |
| 판정: 불합격 | 글자 `#8a1c32`, 바탕 `#fce4e6`(7.58:1), 테두리 `#f8b4bc` | `review-design.css:480`–`:486` |
| 알림·말풍선 바탕 | `slate-800` `#1e293b`. 위 글자 `#ffffff`(14.63:1) | `src/shared/ui/Toast.tsx:24`, `Tooltip.tsx` |
| 출결 화면 표 안 상태 글자·점수 글자 색 | 화면 공통 한 벌(E4). 값은 6-6절 "출결 화면 표 공용 값" | `src/entities/attendance/ui/attendStatusTextClass.ts`, `ScoreValue.tsx`(관리자 콘솔) |

- 서류 평가 탭(`.evaluation-page`)은 위 표의 "서류 평가 탭" 값으로 `--foreground`·`--muted-foreground`를 덮어쓰고 글자·바탕·테두리 클래스를 일괄로 바꾼다. 서류 평가 앱과 같은 방식이다(`review-design.css:4`–`:8`).
- 판정 색은 판정 버튼(`.review-choices`)과 표 열 머리(`review-design.css:201`–`:209`)에 쓴다. 관리자 콘솔 출결 화면의 상태 칩과 같은 색이다(`review-design.css:460` 주석). 상태는 색만으로 구분하지 않는다(6-7절).
- 밝은 회색: `#94a3b8`(`slate-400`)와 그보다 밝은 회색은 읽는 글자에 쓰지 않는다. 읽는 글자의 가장 밝은 색은 `slate-500`(서류 평가 탭 안은 `#73757b`)다.
- 2026-12-07 기준 관리자 콘솔 `theme.css`의 역할 변수는 서류 평가 앱과 같다. 화면에 남은 `sky-*`·`blue-*`·`rose-*` 등은 #114~#116에서 이 표의 클래스로 바꾼다.
- 2026-12-09 #125에서 출결·시스템 및 계정 화면의 표 밖 색을 이 표의 클래스로 바꿨다. 반기 관리 달력의 기간 구분 색(`src/pages/system-semesters/ui/SemesterCalendar.tsx`의 `sky-*`·`pink-*`)과, 표와 같은 출결 버튼 색(지각 `#fceed2` 등)을 쓰는 출결 버튼 묶음(`src/pages/attendance-events/ui/EventAttendanceManagePage.tsx`, `src/pages/attendance-input/ui/InputPage.tsx`, `src/pages/attendance-internal-category/ui/InternalCategoryAttendancePage.tsx`)은 그대로 둔다. 서류 평가 화면과 함께 쓰는 `src/shared/ui/DateTextInput.tsx`의 오류 테두리 `rose-*`도 범위 밖이라 그대로 둔다. 이 출결 버튼 묶음에서 선택하지 않은 버튼 글자(`text-slate-500`)는 `slate-100` 바탕 위 대비가 4.34:1로 4.5:1에 못 미치지만, 2026-12-09 `text-slate-600`으로 올려 본 화면을 보고 지금 색을 두기로 했다(#131 리뷰). 예외 표(E1~E8)에 넣을지는 정하지 않았다[확인 필요: 예외로 둘지].

### 6-4. 모서리와 그림자

서류 평가 앱과 같게 `--radius`는 0.75rem(기본 글자 14px에서 10.5px) 그대로 둔다. 공용 조각과 화면은 Tailwind 모서리 클래스를 쓰고, 서류 평가 탭 전용 조각은 서류 평가 앱 `review-design.css`의 px 값을 그대로 쓴다.

| 대상 | 값 | 출처 |
| --- | --- | --- |
| 입력칸, 버튼, 드롭다운(공용 조각) | `rounded-sm`(6.5px) | `src/shared/ui/SelectDropdown.tsx:144`, `src/app/main.tsx:21` |
| 표, 카드, 목록 상자, 알림 | `rounded-md`(8.5px) | `src/shared/ui/SelectDropdown.tsx:168`, `src/shared/ui/Toast.tsx:55` |
| 팝업 창, 사이드바 메뉴 항목, 떠 있는 사이드바 | `rounded-lg`(10.5px) | `App.tsx:601`, `:701` |
| 배지 원형 표시, 프로필 사진, 현재 메뉴 표시선, 밑줄 탭 막대 | `rounded-full` | `App.tsx:141`, `:603` |
| 서류 평가 탭 전용 조각(`.css`) | 서류 평가 앱 값 그대로: 버튼·입력칸 8px, 작은 표시(태그·상태 요약 상자·빈 목록 안내·작은 도구 버튼) 6px, 말풍선·표 안 입력칸 4px, 포커스를 받는 문항 10px, 큰 패널(답변·평가 양식·목록 상자) 12px, 지원자 상세 팝업 16px, 평가 도구 줄의 공용 버튼·입력칸 0.25rem(3.5px) | `review-design.css:41`, `:55`, `:92`, `:136`, `:245`, `:261`, `:312`, `:321`, `:590`, `:633`, `Tooltip.tsx` |
| 그림자 | 드롭다운·팝업처럼 떠 있는 것과 사이드바(옅은 그림자)에만 씀. 서류 평가 화면 안 카드·표·패널은 그림자를 끔 | `review-design.css:34`(그림자 끔), `:246`(상세 팝업), `src/shared/ui/FilterDropdown.tsx:189`(드롭다운, 관리자 콘솔), `App.tsx:626`(사이드바) |

- `rounded-xl` 이상은 서류 평가 앱 화면 코드(`.tsx`)에 0곳이라 쓰지 않는다. 지원자 상세 팝업의 16px는 서류 평가 탭 `.css`에만 둔다.
- 2026-12-06 design-system ADOPT-05-05(6.5·8.5·10.5px, `rounded-xl` 이상 금지)는 공용 조각에서는 이 절과 같고, 서류 평가 탭 전용 조각의 px 값과 사이드바 그림자(ADOPT-06-06)만 다르다. design-system `docs/wbs/50-adopt.md`를 이 절에 맞추는 일은 design-system 이슈([design-system#115](https://github.com/BOAZ-website/design-system/issues/115))로 처리한다.

### 6-5. 화면 조각

| 조각 | 값 | 출처 | 관리자 콘솔(2026-12-01) |
| --- | --- | --- | --- |
| 주 버튼 | 높이 `h-9`, `rounded-sm`, `slate-900` 바탕, `text-xs` semibold 흰 글자, 마우스를 올리면 한 단계 밝은 바탕 | `src/app/main.tsx:21` | 화면마다 다름(`bg-slate-900`·`bg-blue-600` 등 5종) |
| 탭 | 밑줄 탭: `text-sm`(14px) semibold, 탭 사이 `gap-8`, 아래 테두리 `slate-200`, 선택된 탭 아래 `slate-500` 막대(기본 탭은 `h-0.5`, 기본 글자 14px에서 1.75px). 지원자 상세의 탭 줄은 탭 사이 12px, 막대 2px, 막대 끝이 각짐. Tab으로 오면 글자 둘레에 위아래 6px, 양옆 10px를 띄운 `slate-400` 1px 선·모서리 6px 상자를 그림(관리자 콘솔 `UnderlineTabs`도 같음) | `src/pages/recruiting-evaluation/ui/SegmentedTabs.tsx:32`, `:43`, `:47`, `review-design.css:717`–`:719`, `:1091`–`:1095`, `:1123`–`:1126` | 알약 모양 탭(회색 상자 안의 흰 버튼) |
| 회차·주차 탭 줄 | 넘치면 가려진 쪽에 테두리·바탕·그림자 없는 화살표(마우스를 올리거나 Tab으로 오면 `slate-200` 60% 바탕, `rounded-sm`)를 보이고 그쪽 끝을 2.5rem 흐리게 지움. 화살표는 탭을 가리지 않게 줄 왼쪽 바깥과 오른쪽 빈자리에 둠. 공용 조각 `ArrowScrollRow.tsx`를 쓰고 화면마다 화살표를 따로 만들지 않음 | `src/shared/ui/ArrowScrollRow.tsx`, `src/shared/lib/useScrollFade.ts` | 스터디 출결 관리만 이 모양, 나머지 출결 화면은 둥근 흰 버튼과 회색 그라데이션 |
| 회차·주차 탭 버튼 | 높이 `h-11`, 너비 `w-[58px]`("전체"는 `w-[74px]`), `rounded-sm`, `text-xs` bold. 고른 탭은 `slate-700` 바탕 흰 글자. 승인 대기 탭은 `orange-50` 바탕에 `orange-200` 테두리, `orange-700` 글자(올리면 `orange-100` 70%)이고 고르면 `orange-100` 바탕에 `orange-500` 테두리(1px). 휴강 탭은 같은 방식으로 `pink-50`, `pink-200`, `pink-700`(올리면 `pink-100` 70%)이고 고르면 `pink-100` 바탕에 `pink-500` 테두리(1px). 두 탭은 말풍선과 `aria-label`로 "승인 대기", "휴강 주차"를 알림(막힘, 휴강, 승인 대기, 예정 순으로 우선). 모양은 `periodTabClass` 한 곳에 두고 화면마다 다시 적지 않음 | `src/entities/attendance/ui/periodTabClass.ts`(관리자 콘솔) | 출결 관리 `h-11`, 출결 입력 34px |
| 필터 줄 | 표·목록 위의 필터·정렬·검색 줄은 폭이 모자라도 줄을 바꾸지 않고 항상 한 줄. 넘치면 가로로 넘기고 가려진 쪽 끝을 2.5rem 흐리게 지움. 넓은 화면에서는 오른쪽에 붙이고, 왼쪽의 "총 N명"은 고정하고 필터 묶음만 넘김. 전체 지원 현황의 숫자 요약 상자도 같은 방식(칸 최소 폭 9rem, 흐림은 상자 테두리가 아니라 안쪽 숫자에만 걸림). 공용 조각 `FadeScrollRow.tsx`를 쓰고, 줄 안에서 `absolute`로 펼치는 것(감사 로그의 날짜 달력)은 잘리므로 이 조각 밖에 둠 | `src/shared/ui/FadeScrollRow.tsx`(관리자 콘솔) | 좁으면 여러 줄로 내려감 |
| 출결 수정 버튼 | 테두리 없는 아이콘 버튼 `size-8`: 평소 연필(`Pencil`, `slate-400`), 수정 중 체크(`slate-800`, `slate-100` 바탕). 말풍선과 `aria-label`은 시작 "출결 수정", 끝은 칸을 고를 때마다 저장하면 "수정 종료", 모아 두었다가 이 버튼으로 저장하면 "저장". 출결 관리는 표가 가로로 넘쳐도 보이게 표 머리글이 아니라 표 위 줄(BASE·ADV는 표 바로 위 오른쪽 끝)에 둠. 화면마다 따로 만들지 않음 | `src/entities/attendance/ui/EditToggleButton.tsx`(관리자 콘솔) | 연필 버튼 3종과 알약 글자 버튼 2종 |
| 출결 고르기 | 주차·회차 하나를 고칠 때는 버튼 묶음(`StatusSegment.tsx`)을 쓰고, 열 너비는 버튼 수에 맞춰 넓힘. 여러 주차가 한 표에 있는 BASE·ADV 전체 주차 표는 보기 전용이라 고르는 조각을 두지 않음. ADV·스터디 출결 입력 화면은 아직 별도 구현 `StatusButtons`(`InputPageParts.tsx`)를 씀 | `src/shared/ui/StatusSegment.tsx`(관리자 콘솔) | BASE·ADV 주차 하나의 수정은 드롭다운 |
| CSV 버튼 이름 | 글자·말풍선·`aria-label` 모두 "CSV 다운로드". 무엇의 CSV인지 구분해야 하면 앞에 붙임(예: "전체 명단 CSV 다운로드") | 관리자 콘솔 규칙 | "CSV 추출", "CSV 저장"이 섞임 |
| 날짜 표기 | `YYYY-MM-DD`(예: `2026-07-06`), 시각이 붙으면 `2026-07-06 14:30`. 점 표기와 두 자리 연도는 쓰지 않음. 연도를 뺀 짧은 표기(`07-06`, `7/6` 등)는 아직 정하지 않음. 예외: 감사 로그는 서버가 준 일시를 초까지 그대로 보임 | 관리자 콘솔 규칙(R13-6) | 점 표기(`2026.07.06`)와 두 자리 연도가 섞임 |
| 글자 버튼 | 테두리·바탕 없음, 글자 버튼 색(6-3절) semibold | `review-design.css:997`–`:1002` | 테두리 버튼 |
| 글자 입력칸(`input` 글자형, `textarea`, `select`) | 서류 평가 탭은 6-3절 서류 평가 탭 입력칸 값, `rounded-sm`, 글자 13px 대신 `text-xs`(12px, E1). 그 밖의 화면은 흰 바탕과 `slate-200` 테두리. 오류가 난 입력칸은 테두리 `red-600`와 입력칸 아래 문구, `aria-invalid`로 알림 | `review-design.css:52`–`:57`, `:506` | 안내 글자 `slate-400`, 테두리 `slate-200` |
| 가져오기 오류 행 목록 | 명단 CSV에서 가져오지 않은 행을 파일 칸 바로 아래에 보여 줌. 첫 줄은 "N개 행은 가져오지 않았습니다…" `text-xs` semibold, 그 아래에 "N행: 이유"를 한 줄씩 `text-xs`로 적고, 글자색은 칸 아래 오류 문구와 같은 `red-600`. 목록은 `role="alert"`라 화면 낭독기가 바로 읽고, 96px(`max-h-24`) 높이를 넘으면 목록만 스크롤됨. 행 번호는 올린 파일의 줄 번호(머리글·빈 줄 포함). 새 파일을 고르거나 파일을 지우면 사라짐(#201) | `src/pages/attendance-events/ui/NewEventRosterSection.tsx`, `FieldError.tsx`의 `FIELD_ERROR` 색과 같음 | 없음(새 조각) |
| 알림(Toast) | 화면 아래 가운데, `rounded-md`, `text-sm`. 성공은 어두운 바탕(6-3절) 흰 글자, 아래에서 살짝 떠오르며 나타나고 3초 뒤 사라짐(연속으로 띄우면 앞 알림을 바로 없애고 새로 떠오르며 시간을 다시 셈. 되돌리기 같은 단추가 있으면 5초). 화면은 `useToast`(`src/shared/ui/useToast.tsx`)로 띄우고 위치·모양을 따로 만들지 않음. 실패는 흰 바탕·`slate-200` 테두리·`red-600` 글자이고 닫기 버튼을 누를 때까지 남음 | `src/shared/ui/Toast.tsx:19`–`:25`, `:55` | 실패는 `rose-700` 바탕 |
| 말풍선 | 어두운 바탕(6-3절) 흰 글자, `text-xs`(12px, E1. 서류 평가 앱 11px), 4px. 공용 말풍선(`Tooltip.tsx`)은 화면 왼쪽·오른쪽 끝에서 8px 안쪽에 들어오게 가로 위치를 옮기고, 화면 폭에서 16px를 뺀 폭보다 긴 글자는 줄바꿈함(#127). 검은 말풍선은 아랫줄과 이웃 버튼을 가리지 않게 마우스 오른쪽 아래 14px에 띄워 마우스를 따라가고, 마우스를 받지 않으며 벗어나거나 스크롤하면 닫음(키보드 포커스로 연 말풍선은 스크롤해도 버튼을 따라감). 오른쪽 자리가 모자라면 마우스 왼쪽에, 아래 자리가 모자라면 마우스 위에 둠(밀면 마우스와 버튼을 덮음). 키보드 포커스로 열리면 버튼 기준 자리에 띄움. 흰 상자(달력 요약)는 칸 기준 그대로 둠. 서류 평가 탭 지원자 이름도 공용 말풍선을 씀(#585) | `Tooltip.tsx` | `Tooltip.tsx` |
| 드롭다운 목록 | 떠 있는 그림자 `0 12px 32px -14px rgba(15, 23, 42, 0.28)`, 선택지는 모서리 없음. 고른 항목은 `slate-100` 바탕과 아래 1px `slate-100` 선, 키보드·마우스로 가리킨 항목은 `slate-200` 바탕 | `src/shared/ui/FilterDropdown.tsx:189`, `:202`–`:206`(관리자 콘솔) | 화면마다 다름 |
| 키보드 포커스 | 아래 표 | `index.css:6`–`:29`, `review-design.css:60`–`:95` | 화면마다 다름: 서류 평가 탭은 2px `#555`, 그 밖은 `focus-visible:ring-slate-300` 13곳, `focus-visible:outline-slate-600` 6곳, `ring-blue-500` 6곳 등과 기본 `outline-ring/50`(`theme.css`) |
| 표 | 서류 평가 탭은 서류 평가 표, 출결·시스템 및 계정 화면은 화면마다 지금 표 스타일 그대로(6-6절) | 6-6절 | - |

**키보드 포커스** (서류 평가 앱 방식)

| 대상 | 포커스 표시 | Tab으로 옮긴 포커스가 6-5절 키보드 포커스 표의 모양으로 보이고, Windows 고대비 모드에서 1px 윤곽선이 보임 |
| --- | --- | --- |
| 입력칸이 아닌 요소 전체 | 브라우저 윤곽선을 끔(`outline: none`) | `index.css:9`–`:12` |
| 글자 입력칸, `select`, `textarea` | 덧그리는 선 없이 1px 테두리 색만 `slate-400`으로 진해짐(마우스로 눌러도 보임). 오류가 난 입력칸도 포커스 중에는 테두리가 `slate-400`이고, 오류는 입력칸 아래 오류 문구와 `aria-invalid`로 계속 알림. 그래서 포커스 표시(테두리)와 오류 표시(문구)가 서로 다른 요소로 구분됨. 포커스가 떠나면 테두리가 `red-600`로 돌아옴(서류 평가 앱과 같음) | `review-design.css:62`–`:65` |
| 테두리 없는 입력칸을 감싼 상자(`src/pages/attendance-rules/ui/ScoreInput.tsx`의 배점·횟수 칸) | 안쪽 `input`에 테두리가 없어 전역 규칙이 보이지 않으므로, 테두리를 그리는 바깥 상자에 `focus-within:border-slate-400`을 둠. 전역 포커스 규칙의 예외 | `ScoreInput.tsx:51` |
| 드롭다운 버튼(`role="combobox"`) | Tab으로 왔을 때 1px 테두리 색만 `slate-400`으로 진해짐 | `review-design.css:67`–`:69` |
| 그 밖의 버튼 | Tab으로 왔을 때만 안쪽 1px `slate-400` 선. 연한 바탕(`slate-100` 70%)은 서류 평가 탭(`review-design.css`)과 사이드바·상단바처럼 바탕을 정한 곳에만 둠. 앱 전체 규칙으로 바탕을 덮으면 `style`로 바탕을 준 버튼이나 색 있는 영역 안 버튼의 글자가 안 보이게 되기 때문(PR #119 리뷰) | `review-design.css:75`–`:89`, `index.css`(관리자 콘솔) |
| 주 버튼 | Tab으로 왔을 때 바깥 2px `slate-400` 선(`ring-2`). 로그인 버튼도 같음(#585) | `src/app/main.tsx:21`, `LoginForm.tsx` |
| 사이드바 메뉴, 상단바 로그아웃 | Tab으로 왔을 때만 바깥 1px `slate-400` 선(`ring-1`)과 `slate-100` 70% 바탕 | `App.tsx:601`, `:788` |
| 포커스를 받는 영역(문항, 인적사항 묶음) | 버튼과 같은 선·바탕, `rounded-md` | `review-design.css:91`–`:95` |
| 서류 평가 표 행(`tr`) | 선 없이 `slate-100` 바탕만(6-6절 "행"). 관리자 콘솔 앱 전체 포커스 규칙(안쪽 1px 선)은 서류 평가 탭(`.evaluation-page`) 안에 걸지 않으므로, 서류 평가 탭은 서류 평가 앱 `review-design.css`의 포커스 규칙만 씀(이름·글자 버튼은 바깥 1px 선 하나) | `review-design.css:234`–`:236`, `index.css:14`–`:29`(관리자 콘솔) |
| Windows 고대비 모드(`forced-colors: active`) | 입력칸을 포함한 모든 요소에 1px `CanvasText` 윤곽선을 되살림. 이 모드에서는 `box-shadow`와 바탕색이 지워지기 때문. 서류 평가 앱은 서류 평가 탭 입력칸에서 `.evaluation-page :is(input, select, textarea):focus`의 `outline: none !important`가 이 규칙보다 우선해 윤곽선이 사라지므로, 관리자 콘솔은 #114에서 이 우선순위를 고쳐 입력칸에도 윤곽선이 보이게 함. 예외: 밑줄 탭(`.underline-tab`)은 글자 둘레 여백 상자의 1px 테두리가 이 모드에서도 시스템 색으로 남으므로 윤곽선을 겹쳐 그리지 않음(#124) | `index.css:45`–`:49`, `review-design.css:62`–`:65` |
| 알림 안 닫기 버튼 | 다른 버튼과 같은 안쪽 1px `slate-400` 선과 연한 바탕. 서류 평가 앱 코드의 `focus-visible:outline-red-600!`은 전역 `outline: none`에 가려 그려지지 않으므로 관리자 콘솔은 그 클래스를 두지 않음 | `src/shared/ui/Toast.tsx:64`, `index.css:9`–`:12` |

- 적용 범위: 포커스 규칙은 앱 전체에 한 규칙으로 걸리므로 #114에서 한 번에 바꾼다. 화면 파일에 직접 붙은 포커스 클래스(`focus:border-slate-400` 등)는 맡은 화면 범위대로 #115·#116에서 지운다.
- 공통 입력칸 클래스 `FIELD_INPUT`(`systemStyles.ts`)은 출결·시스템 및 계정 화면(회원 관리 포함)만 쓴다. 그래서 입력칸의 평소 테두리와 안내 글자 색은 #116에서 화면별로 바꾼다.
- `FIELD_INPUT`을 쓰지 않고 `<input>`·`<textarea>`를 직접 쓰는 파일도 있다(2026-12-02 기준 26개 파일, `04-code-style.md` 부록의 R12-18 줄). 서류 평가 탭 파일은 #115, 출결·시스템 및 계정 화면 파일은 #116에서 바꾼다. 공통 입력 조각(`SearchInput.tsx`, `DateTextInput.tsx`, 로그인·계정 정보 전달 창, 내 계정 창)과 콘텐츠·리크루팅 공고 화면은 맡을 이슈가 아직 없다. [확인 필요: 담당 이슈]
- design-system 저장소로 옮길 값: 이 절의 값은 확정된 것부터 design-system `admin/`으로 옮긴다(결정 0017, 5-2절 4단계). 옮기기 전까지 이 절이 정본이다.

**빈 상태**(#175)

항목이 없어 보일 것이 없을 때는 `src/shared/ui/empty/EmptyState.tsx` 하나를 쓴다. 읽지 못했을 때의 안내(`DataLoadFailedNotice`)와 확인·안내 팝업은 이 조각이 아니다. 경우는 4가지이고, `variant`로 고른다.

| 경우 | variant | 모양 | 쓰는 곳 |
| --- | --- | --- | --- |
| 처음부터 등록된 항목이 없음 | `first` | 점선 상자(`border-dashed border-slate-300`, `rounded-md`, 흰 바탕, `px-6 py-14`), 가운데 정렬. 제목 `text-sm` semibold `slate-700`, 보조 문장 `text-xs` `slate-500`. 다음 행동이 있으면 버튼 1개(`action`, 흰 바탕 `slate-200` 테두리 `rounded-sm` `text-xs` semibold) | 화면이나 패널 전체가 빔 |
| 검색·필터 결과가 없음 | `filtered` | 테두리 없이 `Search` 아이콘(28px `slate-300`), 제목, 보조 문장, "조건 초기화" 버튼. `onReset`이 반드시 있어야 함 | 조건을 걸어 목록·표가 빔 |
| 목록 안 작은 묶음이 빔 | `group` | 상자 없이 `text-xs` `slate-500` 한 줄. 왼쪽 정렬(바로 위 묶음 제목과 줄을 맞춤) | 부문별·묶음별 목록의 빈 묶음 |
| 표 안이 빔 | `table` | 내용만: `py-6` `text-sm` `slate-500` 가운데 | `DataTable`의 `empty`나 직접 그린 표의 빈 줄, 테두리 상자 안(FAQ 표, 아카이빙 목록) |

- 색은 `slate`만 쓴다. 오류 색과 `role`은 두지 않는다(실패가 아니라 정상 상태).
- 표 안은 칸(`<td colSpan>`)을 쓰는 쪽이 만들고 이 조각은 내용만 그린다. `DataTable`은 `empty`가 있고 줄이 없으면 열 전체를 덮는 칸을 만들어 그 안에 `empty`를 넣는다. 그러니 `empty`에는 `<EmptyState variant="table" />`를 넘기고, `<td>`를 또 넣지 않는다.
- 문구: 처음부터 없음은 "등록된 ○○이/가 없습니다.", 검색·필터 결과는 "조건에 맞는 ○○이/가 없습니다."로, 끝에 마침표를 항상 붙인다. 조사 이/가는 ○○의 받침에 맞춘다. 보조 문장도 마침표로 끝낸다.
- 같은 화면에 같은 빈 상태가 두 번 나오면(왼쪽 목록과 오른쪽 작업 패널) 작업 패널에 `first`를, 목록에는 `group` 한 줄만 둔다.
- 점선 상자(`first`)를 테두리 있는 상자 안에 넣지 않는다(테두리가 겹침). 테두리 상자 안에서 처음부터 비면 `table`을 쓴다.
- 조건이 하나도 걸리지 않았는데 `filtered`를 쓰지 않는다(초기화할 것이 없음). 조건이 걸렸는지로 `filtered`와 `first`·`table`을 나눈다.
- 아이콘은 `filtered`의 `Search`만 둔다. 화면마다 다른 아이콘을 얹지 않는다.

### 6-6. 표

서류 평가 탭의 표는 서류 평가 앱과 같게 맞춘다. 서류 평가 탭 밖의 표(출결·시스템 및 계정·콘텐츠·리크루팅 공고)는 글자와 행을 서류 평가 표와 같은 값으로 맞춘다(#138): 머리글 `bg-slate-100`·14px·semibold·`#4b4d52`, 본문 칸 14px·normal·`#4b4d52`, 위아래 `py-4`로 행 48px, 칸·행 사이 `slate-200` 1px 선. 이름 칸과 분할 화면 왼쪽 목록 항목은 semibold `slate-900`으로 두어 다른 칸과 구분한다(서류 평가 표의 이름 칸 `#4b4d52`와 다름). 머리글 바탕은 열 뜻과 상관없이 `slate-100` 하나로 쓴다. 열 너비를 고정한 표(`table-fixed`)는 열보다 긴 글자가 옆 칸으로 넘치지 않게 한다. 머리글 칸은 말줄임(`truncate`), 본문 칸은 끝을 흐리고(`FadeOverflowText`, 흐림 너비 `min(2.5rem, 40%)`) 마우스를 올리면 전체 글자를 보인다. 표 위 도구 줄의 검색칸·필터 버튼 글자도 14px로 쓴다. 표 상자 모양, 칸 좌우 여백·열 너비, 칸 안 버튼·입력칸 크기는 화면마다 지금 값을 둔다(E4). 출결 상태 글자 색은 화면마다 두지 않고 출결 화면 전체가 한 벌을 쓴다(아래 "출결 화면 표 공용 값").

**서류 평가 표(서류 평가 앱과 같음)**

| 항목 | 값 |
| --- | --- |
| 쓰는 화면 | 서류 평가 탭(전체 지원 현황, 부문별 목록, 운영진 평가 현황) |
| 표 상자 | 상자 안에서 스크롤, 높이 상한 `calc(100vh - 200px)`, 큰 패널 모서리 12px(6-4절) |
| 머리글 | 목록 표는 14px, 칸 여백 위아래 14px·좌우 12px(행 약 47px). 운영진 평가 현황 표는 11px, 행 높이 44px. 둘 다 `slate-100` 90% 바탕, semibold `#334155`, 가운데 정렬, 스크롤해도 위에 고정, 아래 1px `slate-200` 선 |
| 본문 칸 | 목록 표는 14px, 칸 여백 위아래 14px·좌우 12px. 운영진 평가 현황 표는 12px, 위아래 6px. 둘 다 가운데 정렬이고, 운영진 평가 현황의 의견·면접 추천 질문 칸만 왼쪽 정렬 |
| 행 | 목록 표는 고정 높이 없이 내용과 칸 여백으로 정해짐, 운영진 평가 현황 표는 50px. 행 사이·칸 사이 `slate-200` 1px 선, 마우스 올림 `#f8fafc` 70%, 키보드로 옮긴 행 `slate-100` 바탕 |
| 판정 열 | 합격·보류·불합격 열 머리 글자는 6-3절 판정 글자색, 같은 열 숫자 칸은 연한 판정 바탕(`#f2faf5`, `#fffbeb`, `#fef5f6`) |
| 출처 | `review-design.css:150`–`:239`, `:765`–`:795` |

**출결·시스템 및 계정 표(관리자 콘솔 구현 그대로)**

2026-12-07 기준(`style/#114-focus-toast-baseline`의 `c93a3e0`) 화면마다 쓰는 스타일을 그대로 유지한다. 지금 네 가지 모양이 있다.

| 모양 | 쓰는 화면(파일) | 표 상자 | 머리글 | 본문·행 |
| --- | --- | --- | --- | --- |
| 출결 관리형 | BASE·ADV·스터디 출결 관리(`InternalCategoryAttendancePage.tsx`), 출결 입력(`InputPage.tsx`), 행사 출결(`EventAttendanceManagePage.tsx`), 그룹 계정 관리(`HostsPage.tsx`) | 흰 바탕, `slate-200` 테두리, `rounded-md`(8.5px), `shadow-2xs` | 머리 행 `h-11`, `slate-100` 90% 바탕, 11px bold(화면에 따라 `slate-500`·`slate-700`·`slate-900`, 글자 크기는 #116에서 12px로 올림), 아래 `slate-200` 선 | 칸 사이 `slate-200` 세로선, 가운데 정렬, 출결 상태는 상태 글자색(출석·지각·인정결석 등)으로 표시, 행 46px 안팎 |
| 점수 집계형 | 출결 점수 집계(`ScoresPage.tsx`) | 상자 없음 | `#f8fafc` 바탕, 12px bold `slate-700`, 묶음 머리글(방학 세션 출결 점수 등)은 `blue-50` 70% 바탕·`blue-900` 글자, 칸 오른쪽 `slate-200` 60% 선 | 12px medium `slate-600`, `px-3 py-3`(행 38px), 칸 오른쪽 `slate-100` 선, 마우스 올림 `slate-50` 70% |
| 출결 규정형 | 출결 규정 관리(`RulesPage.tsx`) | 표 전용 상자 클래스 없음(추정, 화면에서 확인 못 함) | 굵기 400, `px-3 py-2.5` | `slate-800`, 편집 칸은 `py-1.5`, 마우스 올림 `slate-50` 40% |
| 공용 표형 | 운영진 계정(`OperatorRosterTable.tsx`, `HolderProfileTable.tsx`, `GroupLeaderTable.tsx`, `PermissionMatrix.tsx`), 감사 로그(`AuditLogPage.tsx`), 반기 관리(`RosterSection.tsx`), 회원 관리(`MemberManagementPage.tsx`) | `TABLE_BOX`: 흰 바탕, `slate-200` 테두리, `rounded-md` | `TH_CLASS`: `slate-100` 90% 바탕, `text-xs` bold `slate-700`, `px-2 py-1` | `TD_CLASS`·`ROW_CLASS`: `text-xs`, `px-2 py-2`, 가운데 정렬, 행 `h-11`(반기 명단은 `h-8`), 칸 사이 `slate-200` 세로선, 마우스 올림 `slate-50` 70%. 공용 표 컴포넌트 `src/shared/ui/table/`도 같은 값 |

- 출처: 위 파일(관리자 콘솔)의 `<th>`·`<td>`·`<tr>` 클래스와 `src/shared/ui/systemStyles.ts:9`–`:19`, `src/shared/ui/table/Table.tsx`. BASE Term 출결 관리와 출결 점수 집계는 2026-12-07 개발 서버에서 계산된 스타일로 확인함
- 2026-12-10 #138 뒤로 위 표의 머리글·본문 글자 값(크기·굵기·색)은 이 절 첫 문단의 값으로 바뀌었고, 표 상자 칸만 지금도 맞다. 묶음 머리글의 색 바탕(점수 집계형)도 `slate-100`으로 바뀌었다
- (#138 전 기록) 위 표는 그때 모양을 기록한 것이다. 그때 바꾼 것은 두 가지다: 12px 미만 글자(머리 행·칸의 11px 등)는 #116에서 12px로 올리고, 대비 기준(R12-7)에 못 미치는 글자색은 올린다(예: '미정' `slate-400` → `slate-500`, R12-19)
- 출결 관리형 표 상자의 `shadow-2xs`는 표 유지 예외로 그대로 둔다(R12-10 예외)
- 사이드바를 접거나 분할 화면 패널을 닫으면 표가 바로 전체 폭으로 넓어지는 동작(모션 없음, E5)도 그대로 둔다
- 새 화면에 표를 넣을 때는 출결·시스템 및 계정 화면이면 공용 표형(`src/shared/ui/table/`)을, 서류 평가 탭이면 서류 평가 표를 쓴다

**출결 화면 표 공용 값**(2026-12-30)

대상: BASE·ADV·스터디 출결 관리, 출결 점수 집계, 행사 출결·점수 집계, 출결 입력. 코드 규칙은 [`04-code-style.md`](04-code-style.md) 12-5절.

| 상태 | 표 안 글자(`ATTEND_STATUS_TEXT`, `src/entities/attendance/ui/attendStatusTextClass.ts`) |
| --- | --- |
| 출석 | `text-emerald-700` semibold |
| 지각, 조퇴 | `text-amber-700` semibold |
| 결석 | `text-rose-600` semibold |
| 인정결석 | `text-blue-700` semibold |
| 비대면 | `text-indigo-700` semibold |
| 무단지각 | `text-orange-700` semibold |
| 무단결석 | `text-red-700` semibold |
| 미정 | `text-slate-500` normal |

| 점수(`ScoreValue.tsx`, 표기 `scoreText.ts`) | 표기 | 색·굵기 |
| --- | --- | --- |
| 양수 | `+2.5` | `text-slate-700` semibold |
| 음수 | `-1` | `text-rose-600` semibold |
| 0 | `0`(부호 없음) | `text-slate-500` normal |
| 읽지 못함 | `-` | `text-slate-500` normal |

- 점수 글자는 14px 고정폭(`font-mono`). 단위 `점`은 칸에 따라 붙임
- 횟수(`CountValue.tsx`): 1 이상은 `#4b4d52` normal, 0과 읽지 못함(`-`)은 `text-slate-500` normal
- 상태 버튼 색: `ATTEND_STATUS_STYLES`(`attendStatusButtonClass.ts`)
- 삭제 메뉴 항목(팀 삭제, 행사 삭제): `text-rose-600`, 마우스 올림 `bg-rose-50`(`MENU_DANGER`, `src/shared/ui/systemStyles.ts`)
- 스터디 점수 머리글 안내(`STUDY_TEAM_SCORE_NOTE`, 두 줄): 멘멘 `친바 가점 + 스터디 점수` / `+ 미이수 감점 + 팀장 가점`, 일반 `스터디 점수 + 미이수 감점` / `+ 팀장 가점`

| 열 | 기본 너비(px) | 정의 |
| --- | --- | --- |
| 순번(#) | 42 | `INDEX_WIDTH`(`src/shared/ui/table/columnWidths.ts`) |
| 기수 | 52 | `TERM_WIDTH` |
| 부문 | 72 | `TRACK_WIDTH` |
| 주차·회차 | 92 | `WEEK_WIDTH` |
| 이름 | 112(긴 이름은 180까지) | `NAME_WIDTH`, `NAME_MAX_WIDTH`(`nameColumn.ts`) |
| 횟수 | 80 | `COUNT_WIDTH`(`src/pages/attendance-internal-category/model/tableColumnWidths.ts`) |
| 이름이 긴 횟수(친바 참여 횟수 등) | 96 | `STUDY_SCORE_COL_WIDTHS.longCount`(같은 파일) |
| 점수 | 104 | `SCORE_WIDTH`(같은 파일) |
| 스터디 하나의 총 점수(멘멘·일반 집계의 총 점수, 스터디 팀 표의 점수) | 136 | `STUDY_SCORE_COL_WIDTHS.studyTotal`(같은 파일) |
| 최종 스터디 점수(전체 집계) | 112 | `STUDY_SCORE_COL_WIDTHS.overallTotal`(같은 파일) |

- 관리자 페이지의 모든 목록 표는 맨 앞(체크박스 열이 있으면 그 다음)에 번호(`#`) 열(42px)을 두고 보이는 순서대로 1부터 매김(E8). 쪽이 나뉘면 번호를 이어 매김. 한 사람이 두 줄로 나뉘면 번호 하나로 합침. CSV에는 넣지 않음. 미리보기 표, 권한 표, 규칙 설명 표, 한 줄짜리 표는 제외
- BASE·ADV 전체 주차 표의 결석(55), 무단결석(68), 지각조퇴(68, 지각과 조퇴 배점이 다르면 88), 병행 여부(82) 열과 주차 하나의 팀 표(이름 100, 기수 70, 부문 80), 점수 집계 표의 점수 열(70~110)은 위 값과 다른 자체 너비를 씀

### 6-7. 합격 기준

| 항목 | 기준 |
| --- | --- |
| 같은 모양 | 서류 평가 앱 보관 전(2026-12-25까지)에는 두 앱을 같은 화면 크기(1440×900)로 띄워 같은 화면(서류 평가 목록, 평가 상세, 사이드바 펼침·접힘)을 캡처해 PR에 나란히 올리고, 예외(E1~E8) 밖의 색·모서리·그림자·포커스 표시가 같음. 보관 뒤에는 이 절의 값과 비교함 |
| 글자 대비 | 읽어야 하는 글자는 바탕 대비 4.5:1 이상. 예외는 마우스 올림처럼 잠깐 생기는 상태만 둠(engineering-playbook 결정 0020): 서류 평가 탭 보조 글자 `#73757b`가 버튼 마우스 올림 바탕 `#f5f5f6` 위에 놓이는 동안 4.23:1(평소 흰 바탕 4.61:1, Q4). 평소 상태는 예외가 아님. 그래서 지원자 상세의 빈 답변 안내(`.review-answers-empty`, 글자 `#73757b`·바탕 `#f5f6f8` 4.26:1)는 #115에서 서류 평가 앱 #72와 같은 `#6b6e75`(4.72:1)로 올림 |
| 테두리·포커스 대비 | 서류 평가 앱과 같게 둠. 포커스 표시 `slate-400` 1px(흰 바탕 2.56:1, 주 버튼만 바깥 2px)는 engineering-playbook `products/admin.md` "접근성 최소 기준"의 대비 3:1과 두께 2px **모두** 못 미치며, engineering-playbook 결정 0020에 따라 저장소 명세 예외로 둠(Q1). 입력칸 테두리(서류 평가 탭 `#e6e6e9` 1.19:1, 그 밖의 화면 `slate-200` 1.23:1)는 그대로 둠(Q2). playbook 최소 기준에 입력칸 경계 대비 항목이 없고, 입력칸은 라벨·안내 글자로 알아볼 수 있기 때문 |
| 포커스 표시 | Tab으로 옮긴 포커스가 6-5절 키보드 포커스 표의 모양으로 보이고, Windows 고대비 모드에서 1px 윤곽선이 보임 |
| 색이 아닌 구분 | 판정 버튼과 그 밖의 선택 버튼은 선택 상태를 굵기(bold)와 상태 속성으로도 구분함. 일반 버튼(`<button>`)은 `aria-pressed`, 체크박스 모양의 사용자 정의 요소는 `role="checkbox"`와 `aria-checked`, 네이티브 체크박스(`<input type="checkbox">`)는 `checked` 속성을 씀. 일반 버튼에 `aria-checked`만 붙이지 않음(WCAG 2.2 1.4.1, 4.1.2). 알림 실패는 바탕·글자색과 `role="alert"`로 성공과 구분함 |
| 화면에 남는 알림 | 실패 알림의 닫기 버튼은 24×24px 이상(2.5.8). 알림이 키보드 포커스가 간 요소를 가리지 않음(2.4.11) |
| 말풍선 | 마우스나 포커스로 뜬 말풍선은 Esc로 닫을 수 있고, 마우스나 포커스가 떠날 때까지 남음(1.4.13). 검은 말풍선은 마우스를 따라가 마우스를 그 위로 옮길 수 없음(1.4.13의 "말풍선 위로 옮겨도 남음"을 지키지 않는 예외, 2027-01-02 결정. 말풍선이 가리는 내용은 마우스를 움직이면 보임). 서류 평가 탭 지원자 이름 말풍선도 이 기준을 지킴(#585). 서류 평가 앱은 보관 예정이라 고치지 않음 |
| 오류 표시 | 오류는 빨강만으로 알리지 않고 글자로 알리며, 오류가 난 입력칸에 `aria-invalid`를 둠(engineering-playbook `products/admin.md` "접근성 최소 기준") |
| 움직임 | 운영체제의 움직임 줄이기 설정(`prefers-reduced-motion`)을 따름 |
| 비활성 요소 | 비활성 요소는 글자·경계 대비 기준에서 뺌(WCAG 2.2 1.4.3·1.4.11의 예외) |
| 12px 미만 글자 | 직접 적은 `text-[Npx]`와 `.css` 파일의 `font-size` 중 12px 미만이 맡은 범위에서 0곳: #114(공통 조각), #115(서류 평가 탭), #116(출결·시스템 및 계정 화면)이 각 PR 머지 때 확인 |
| 키보드 | 마우스 없이 Tab·Enter만으로 사이드바의 모든 메뉴로 이동할 수 있고, 포커스가 어디 있는지 항상 보임. 화면 읽기 프로그램도 어느 메뉴가 현재 화면인지 알 수 있음(`aria-current="page"`). #114 완료 때 서류 평가 탭 입력칸을 Tab으로 옮기고 공용 드롭다운(`SelectDropdown`, `FilterDropdown`)을 방향키로 옮기며 6-5절 표시가 보이는지 확인함. 지금 두 드롭다운은 Escape만 처리하므로, #114 범위에 서류 평가 앱(`useListboxKeyboard.ts`)과 같은 키보드 동작을 넣음: 열 때 첫 옵션(또는 고른 옵션)으로 포커스, 위아래 방향키 이동, Enter로 고르기, Escape 뒤 버튼으로 포커스 복귀. 서류 평가 탭의 `#555` 2px 윤곽선(관리자 콘솔 `review-design.css`)과 화면 파일에 붙은 포커스 클래스는 #114의 전역 규칙으로 대신함 |
| 표 | 서류 평가 탭 밖 표의 머리글·본문 칸이 14px `#4b4d52`이고 머리글 굵기 600, 이름 칸 굵기 600 `slate-900`, 글자만 있는 행 높이 48px, 긴 글자는 옆 칸으로 넘치지 않고 본문 칸은 끝이 흐려지며 마우스를 올리면 전체가 보임(6-6절, #138). 사이드바를 접으면 표가 바로 전체 폭으로 넓어짐(출결 점수 집계 화면). 분할 화면 패널을 닫으면 목록이 즉시 전체 폭으로 넓어짐(감사 로그 화면) |
| 측정 방법 | 대비: Chrome 개발자 도구의 색 대비 표시나 WebAIM Contrast Checker로 계산함. 포커스: 개발자 도구의 계산된 스타일에서 입력칸은 `border-color`, 버튼은 `box-shadow`(안쪽 1px, 주 버튼은 바깥 2px, 사이드바 메뉴는 바깥 1px)와 `background-color`를 확인하고, 선 색이 모두 `slate-400`(`#94a3b8`, 계산값 `oklch(0.704 0.04 256.788)`)인지 봄. 알림 안 닫기 버튼도 다른 버튼과 같은 안쪽 선과 바탕인지 봄. 그다음 렌더링 탭의 `forced-colors: active` 흉내로 `outline` 1px를 확인함. 모서리: 계산된 `border-radius`가 6-4절 값과 같음. 12px 미만 글자: 아래 명령의 결과 가운데 12px 미만인 값(px 검사는 결과 전부, rem 검사는 rem 값 × 14가 12보다 작은 값)이 맡은 범위에서 0건. 캡처 파일 이름: `<이슈 번호>-<화면>-<before 또는 after>.png`(예: `114-sidebar-after.png`) |

| # | 확인할 것 | 담당 | 기한 |
| --- | --- | --- | --- |
| Q1 | ~~포커스 선 `slate-400` `#94a3b8`은 흰 바탕 2.56:1로 3:1에 못 미침. 서류 평가 앱 값 그대로 둘지, 두 앱 모두 `#64748b`(4.76:1)로 올릴지~~ 답: 서류 평가 앱과 같게 그대로 둠(`slate-400` 1px). engineering-playbook#179에서 PM이 대비·두께 모두 저장소 명세 예외로 두기로 정함(결정 0020, 2026-12-07) | PM | #114 시작 전 |
| Q2 | ~~입력칸 테두리가 입력칸 경계 3:1에 못 미침: 서류 평가 탭 `#e6e6e9`(입력칸 바탕 `#fafafa` 대비 1.19:1), 그 밖의 화면 `slate-200` `#e2e8f0`(흰 입력칸 대비 1.23:1). 서류 평가 앱 값 그대로 둘지, 입력칸 테두리만 3:1 이상 색으로 올릴지~~ 답: 2026-12-07 PM 결정(PR #118 리뷰)으로 그대로 둠. playbook 접근성 최소 기준에 입력칸 경계 대비 항목이 없고, 입력칸은 라벨·안내 글자로 알아볼 수 있음 | PM | #114 시작 전 |
| Q3 | 서류 평가 앱은 앱 전체에 Tailwind `slate`(파란 기가 도는 회색)를, 서류 평가 탭 안에만 중립 회색(`#303236`·`#73757b`·`#e6e6e9` 등)을 섞어 씀. 지금은 서류 평가 앱과 같게 두 회색을 함께 두었음(6-3절). 관리자 콘솔을 한 회색으로 통일할지, 통일한다면 두 앱을 함께 바꿀지 | PM | #115 시작 전 |
| Q4 | ~~서류 평가 탭 보조 글자 `#73757b`는 버튼 마우스 올림 바탕 `#f5f5f6` 위에서 4.23:1로 글자 대비 4.5:1에 못 미침. 서류 평가 앱 값 그대로 둘지, 그 바탕 위에서만 `slate-500` `#64748b`처럼 더 진한 색을 쓸지~~ 답: 서류 평가 앱과 같게 그대로 둠(`#73757b`). engineering-playbook#179에서 PM이 마우스 올림처럼 잠깐 생기는 상태만 예외로 두기로 정함(결정 0020, 2026-12-07) | PM | #115 시작 전 |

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
| 디자인 시스템 저장소 `docs/wbs/50-adopt.md` ADOPT-07 목적 | 버튼·입력·모달 등은 패키지 컴포넌트를 씀 | 5-1절: 관리자 컴포넌트 코드는 이 저장소 `src/shared/ui/`에 둠 | engineering-playbook 결정 0039로 이 문서 쪽으로 정함. 디자인 시스템 문서는 BOAZ-website/design-system#165에서 고침 |
| 저장소 `CLAUDE.md` "스타일" | `Btn`·`SectionCard`·`Tag`·`CardHeader`는 출결 계열 5개 파일에서 쓴다 | 2절: 2026-11-13 기준 쓰는 곳이 없다 | `CLAUDE.md` 문장 고침(#172) |

## 변경 기록

- 2026-12-31: `review-design.css`에서 쓰지 않는 규칙을 지우고 문항 간격 규칙을 한곳에 모음(#122). 6절의 `review-design.css` 출처 줄을 관리자 콘솔 파일 기준으로 바꾸고, 6-4절에서 지운 체크 표시 모서리(4px)와 배지 원형 표시 출처를 뺌. 6-6절 서류 평가 탭 표의 글자 크기·칸 여백·정렬을 실제 화면 값으로 고침. 화면에 보이는 값은 바뀌지 않음.
- 2026-12-31: 6-5절 회차·주차 탭 버튼에 승인 대기(주황)와 휴강(분홍) 모양(평소 연한 바탕, 고르면 바탕과 테두리가 진해짐)을 더하고 탭 아래 "검토 대기" 글자를 없앰. 화면 문구 "검토 대기"는 "승인 대기"로 바꿈(#564).
- 2026-12-31: 표·목록 위 필터 줄과 전체 지원 현황 숫자 요약을 항상 한 줄로 두고 넘치면 가로로 넘기기로 함(#563). 6-5절 표에 "필터 줄"을 더하고, `FilterDropdown` 목록은 잘리지 않게 화면 맨 위층에 띄움.
- 2027-01-02: 6-5절 말풍선 행에 검은 말풍선을 마우스 오른쪽 아래에 띄워 따라가게 하는 규칙을 적음.
- 2027-01-01: 서류 평가 탭 지원자 이름 말풍선을 공용 `Tooltip`으로 바꿔 6-7절 기준에 맞추고, 로그인 버튼에 주 버튼 포커스 선을 둠(#585).
- 2026-12-31: 번호(`#`) 열 규칙을 출결 화면에서 관리자 페이지의 모든 목록 표로 넓히고 예외 E8을 더함(#560).
- 2026-12-31: 출결 화면의 목록 표 맨 앞에 번호(`#`) 열을 두기로 하고 6-6절에 적음(#560).
- 2026-12-31: BASE와 ADV 전체 주차 표를 보기 전용으로 바꿔 6-5절 출결 고르기에서 드롭다운을 뺌. BASE 주차 하나의 팀 표에 병행 여부 열(82)을 더했다가(#520) 다시 뺌. 병행 여부는 전체 주차 표에만 있음.
- 2026-12-31: 6-5절 표에 회차·주차 탭 버튼 높이(`h-11`), 출결 수정 버튼(연필 아이콘 한 벌), 출결 고르기(주차·회차 하나는 버튼 묶음), CSV 버튼 이름("CSV 다운로드"), 날짜 표기(`YYYY-MM-DD`)를 더하고 화면을 맞춤.
- 2026-12-31: 출결 관리와 출결 입력의 회차·주차 탭 줄 화살표를 테두리 없는 모양 하나로 맞추고 `ArrowScrollRow.tsx`로 모음. 6-5절 표에 줄을 더함.
- 2026-12-26: engineering-playbook 결정 0039(관리자 컴포넌트 코드는 이 저장소에 두고 design-system `admin/`에는 명세·토큰만 둠)에 맞춤(#411). 1절의 "패키지로 뺄 때" 문구, 2절 이전 조건, 5절과 5-1절 근거, 3단계와 D5-3의 명세·코드 불일치 처리, 부록 B ADOPT-07 행을 고침.
- 2026-12-21: 쓰는 곳이 없는 `FormDialog.tsx`를 지움(#248).
- 2026-12-18: shared 경계 lint를 추가하고(`shared/ui`의 `shared/api`·`config`·`db` import 금지), 읽기 실패 안내가 `failure`를 받게 바꿈. `studyRoundColumns`·`PasswordResetDialog`를 화면으로 옮기고 2-1절 이전 후보 조건 표를 추가함(#261).
- 2026-12-17: 칸보다 긴 표 본문 글자를 말줄임표 대신 끝 흐림(`FadeOverflowText`, 표는 `table/withFade.tsx`, `table/FadeTd.tsx`)으로 바꾸고 마우스를 올리면 전체를 보이게 함. 좌우 패널을 `SplitView.tsx`와 `shared/lib/useSplitRatio.ts`로 통일하고(목록 최소 120px, 패널에 340px 남김) 2절 표의 분할 화면 쓰는 파일 수를 8로 고침. 6-6절과 6-7절의 표 설명을 고침.

- 2026-12-12: 6-5절에 명단 가져오기 오류 행 목록(행 번호와 이유, `red-600`, `role="alert"`) 모양을 적음(#201).
- 2026-12-12: 읽기 실패 안내를 `src/shared/ui/status/`로 합침. `LoadFailureNotice`(오류색, 오류 코드·상태, 403이면 권한 안내)를 만들고 `PageLoadingState`·`PageLoadingBody`를 옮겼으며, `DataLoadFailedNotice`와 `widgets/page-loading`을 지움(#191).
- 2026-12-12: 항목이 없을 때의 안내를 `shared/ui/empty/EmptyState.tsx` 하나로 모음(#175). 6-5절에 "빈 상태" 4가지(처음부터 없음·검색 결과 없음·묶음이 빔·표 안이 빔)와 문구 형식("등록된 ○○이/가 없습니다.", 마침표)을 적고, 2절 표에 이 조각을 더함. 출결·콘텐츠·시스템 및 계정·리크루팅 공고 화면의 빈 상태 안내를 이 조각으로 바꿈.
- 2026-12-11: 리크루팅 공고 화면(모집 공고 관리, 지원서 문항 설정, 지원자 화면 미리보기, 지원서 CSV 추출, 사전 알림 명단)의 탭·토글·검색칸·표·팝업·알림을 공용 조각으로 바꾸고, `rounded-xl` 이상 모서리·떠 있지 않은 카드의 그림자·`blue-*`·`red-*` 강조색·직접 적은 hex를 6-3·6-4절 값으로 맞춤(#141). 2절 표에 `Btn.tsx`를 쓰는 곳 3개로 고쳐 적음.
- 2026-12-11: 도구 줄의 필터 드롭다운(`FilterDropdown.tsx`)과 검색칸(`SearchInput.tsx`)을 서류 평가 탭과 같은 크기로 맞춤(#144). 드롭다운 버튼은 높이 40px·왼쪽 여백 16px·오른쪽 여백 40px, 검색칸은 높이 40px·너비 240px·왼쪽 여백 36px. 이 값을 공용 조각의 기본값으로 두고 서류 평가 탭이 덮어쓰던 `review-design.css` 규칙을 지움. 같은 줄의 추가 버튼(`CreateButton.tsx`)·기수 선택·날짜 필터도 높이 40px. 동아리원 명단·감사 로그·행사 출결·아카이빙이 화면 안에 직접 적던 검색칸을 `SearchInput`으로 바꿈. 필터와 검색칸은 도구 줄 오른쪽에 두고, 아카이빙의 추가 버튼은 탭 줄 오른쪽에 둠.
- 2026-12-11: 콘텐츠 관리 화면(아카이빙, FAQ, 커리큘럼, 수료자 후기)의 탭·필터·표·버튼·팝업을 공용 조각으로 바꿈(#140). 2절 표에 묶음 토글(`tabs/SegmentedToggle.tsx`)을 적고, FAQ 확인 창을 기본 창으로 바꾼 것을 4절 표에 적음.
- 2026-12-10: 서류 평가 탭 밖 표의 글자 크기·굵기·색·행 높이와 화면 제목 크기를 서류 평가 탭과 같게 맞춤(#138). 예외 E4를 표 상자·칸 여백·상태 색·이름 칸 색으로 좁히고 6-2·6-6·6-7절을 고침. 이름 칸과 분할 화면 왼쪽 목록 항목은 semibold `slate-900`, 머리글 바탕은 `slate-100` 하나, 열 너비 고정 표의 칸은 말줄임, 표 위 도구 줄 글자는 14px로 정함.
- 2026-12-10: 6-2절 굵기 줄을 고침. 화면의 `font-medium`(500)을 `font-normal`(400)로, `font-black`(900)을 `font-bold`(700)로 바꾸고, `theme.css` 기본 요소(`h1`~`h4`, `label`, `button`)의 굵기를 400으로 바꿈(#136).
- 2026-12-09: 6-5절에 테두리 없는 입력칸을 감싼 상자의 포커스 표시(`focus-within`) 예외를 적고, 6-3절 그대로 둔 색에 출결 버튼 묶음 2곳과 `DateTextInput` 오류 테두리, 선택하지 않은 출결 버튼 글자 대비(4.34:1)를 그대로 둔 이유를 더함(#131 리뷰).
- 2026-12-09: 6-3절에 #125에서 출결·시스템 및 계정 화면의 색을 바꾼 결과와 그대로 둔 곳(반기 관리 달력 기간 구분 색, 행사 빠른 추가 창의 출결 버튼 색)을 적음(#125).
- 2026-12-09: 6-5절 말풍선 행에 공용 말풍선의 화면 가장자리 보정(8px 안쪽)과 긴 글자 줄바꿈을 적음(#127).
- 2026-12-09: 2절 표에 밑줄 탭(`tabs/UnderlineTabs.tsx`)을 적음(#124). 밑줄 탭의 키보드 포커스는 지원자 상세 탭처럼 글자 둘레에 여백을 둔 상자로 그림(6-5절 탭 행). 출결 점수 집계의 알약 모양 집계 탭을 이 조각으로 바꿈. 두 출결 화면의 방학·학기 전환과 부문·기수 필터 5곳은 알약 모양 그대로 둠.
- 2026-12-08: 6절 출처 줄을 서류 평가 앱 `main` bd1db6e 기준으로 다시 맞춤(#115). 이름 말풍선 출처가 관리자 콘솔 파일 줄을 가리키던 것을 서류 평가 앱 파일 줄로 고침.
- 2026-12-08: 서류 평가 탭 지원자 이름 말풍선이 6-7절 말풍선 기준(Esc로 닫기 등)을 아직 못 지킨다는 것과 맡을 이슈(#110)를 6-5·6-7절에 적음(#115).
- 2026-12-08: 서류 평가 앱 `main`이 문항 구분선을 문항 영역 밖에 그리도록 바뀌어(bd1db6e) 예외 E8을 지움. 기준 커밋을 bd1db6e로 고침(#115).
- 2026-12-08: 관리자 콘솔 앱 전체 포커스 규칙을 서류 평가 탭 안에 걸지 않게 함(이름·글자 버튼 포커스가 두 겹으로 보이던 문제). 가로로 넘치는 표 답변 상자의 포커스 선과 창 안 Tab 이동(목록 밖 요소에서 화면 순서대로 다음·앞 요소로)을 더함(#115).
- 2026-12-08: 예외 E8(문항 사이 구분선을 문항 영역 밖에 그려 포커스 상자 안에 선이 들어가지 않게 함)을 더함(#115, PR #121).
- 2026-12-08: 6절 기준을 "2026-12-06 배포본"에서 서류 평가 앱 `main` 최신(d49fae3)으로 바꿈(#115). 운영 배포본(1da2931)이 `main`보다 앞선 커밋이라 두 화면이 다를 수 있어, 기준을 `main`으로 정함.
- 2026-12-08: 6-5절 키보드 포커스 표에 서류 평가 표 행(선 없이 바탕만, 관리자 콘솔 전역 선을 뺌)을 적음(#115). PR #121 리뷰로 잠시 더했던 예외 E8(이름 말풍선 공용 `Tooltip`, 표 높이 하한)은 서류 평가 앱 `main`과 같게 두기로 하여 뺌.
- 2026-12-08: 6절 출처 줄을 서류 평가 앱 2026-12-08 `main`(#68·#72 머지 뒤) 기준으로 다시 맞춤. 6절 표에 적힌 값 가운데 바뀐 것은 빈 답변 안내 글자 `#6b6e75`뿐임. 서류 평가 앱은 이 사이에 답변 상자·문항 구분선 모양도 바꿨고, 이는 6절 표에 없는 서류 평가 탭 전용 규칙이라 `review-design.css`를 그대로 옮겨 맞춤(#115).
- 2026-12-07: PR #119 리뷰 반영(#114). 앱 전체 포커스는 안쪽 선만 두고 연한 바탕은 서류 평가 탭·사이드바·상단바에만 둠. 3단계 메뉴의 섹션 줄 모양과 E3 예(사이드바 메뉴 간격)를 적음.
- 2026-12-07: 접힌 사이드바 미리보기 동작을 적고, 메뉴를 눌러도 열린 채 두고 오른쪽으로 벗어나면 바로 닫는 동작을 예외 E7로 넣음(#114, PR #119).
- 2026-12-07: PM이 engineering-playbook#179에서 포커스 표시와 마우스 올림 상태 보조 글자를 서류 평가 앱과 같게 두기로 정함(결정 0020). 6-7절에 예외가 대비·두께를 모두 포함하고 잠깐 생기는 상태에만 적용된다고 적음. 평소 상태라 예외가 아닌 빈 답변 안내(4.26:1)를 #115에서 올리고, 서류 평가 탭 입력칸의 고대비 모드 윤곽선을 #114에서 되살린다고 적음(#113).
- 2026-12-07: 포커스 표시(`slate-400` 1px)와 서류 평가 탭 보조 글자(`#73757b`)를 서류 평가 앱과 같게 되돌리고 예외 E7을 지움(#113). playbook 접근성 최소 기준과 다른 점은 6-7절에 저장소 명세 예외로 적고, 최종 결정은 engineering-playbook#179로 넘김.
- 2026-12-07: PR #118 리뷰의 PM 결정 반영(#113). playbook 접근성 최소 기준을 예외 E7로 넣음: 포커스 표시 `slate-500` 2px, 서류 평가 탭 마우스 올림 바탕 위 보조 글자 `#6b6e74`. Q1·Q2·Q4 답을 PM 결정으로 고침(같은 날 뒤 커밋에서 포커스·보조 글자는 서류 평가 앱과 같게 되돌림). 서류 평가 앱 보관 뒤에는 이 절이 정본임을 적음. 출결 표 12px 미만 글자는 #116에서 12px로 올리고 `shadow-2xs`는 유지 예외로 적음. #114 범위에 공용 드롭다운 방향키 동작을 넣음.
- 2026-12-07: Q1·Q2·Q4(포커스 선, 입력칸 테두리, 마우스 올림 바탕 위 보조 글자의 대비)를 서류 평가 앱 배포본과 같게 그대로 두기로 정함(#113). 같은 날 뒤 커밋에서 PM 결정으로 개정됨: Q1·Q4는 E7, Q2만 그대로.
- 2026-12-07: 서류 평가 앱과 똑같이 맞추도록 고침(#113). `--radius`(0.75rem)와 `theme.css` 역할 변수를 서류 평가 앱과 같은 값으로 그대로 두고, 색은 서류 평가 앱과 같은 Tailwind 클래스로 적음(6-3). 서류 평가 탭 전용 조각의 모서리는 서류 평가 앱 px 값을 그대로 씀(6-4). 표 예외(E4)를 출결·시스템 및 계정 화면으로 좁히고 서류 평가 탭 표는 서류 평가 앱과 같게 함. 6-6절에 서류 평가 표 값과, 그대로 두는 출결·시스템 및 계정 표 네 가지 모양을 적고, 합격 기준을 6-7절로 옮김. 사이드바·상단바 테두리 투명도, 상세 탭 줄 간격, 사이드바 메뉴의 바깥 포커스 선을 서류 평가 앱 값으로 고침.
- 2026-12-07: 리뷰 반영(#113). 예외 E6(상단바 경로 표시)과 `text-3xl` 이상 예외(E1)를 넣음. 오류 입력칸의 포커스 표시(테두리)와 오류 표시(문구)를 나눠 적음. 대비가 못 미치는 일반 화면 입력칸 테두리를 Q2에, 마우스 올림 바탕 위 보조 글자를 Q4로 넣음. 측정 방법에 포커스 색 값 확인과 #114 완료 때 확인할 Tab·방향키 이동을 넣음. 제목 굵기 출처 줄을 `theme.css:171`~`:189`로 고침.
- 2026-12-07: 6절을 서류 평가 앱 2026-12-06 배포본 기준으로 다시 씀(#113). 색(ADOPT-05 이관 전 값 대신 서류 평가 앱 값), 모서리(6.5·8.5·10.5px 대신 6·8·10·12·16px, `--radius` 12px), 키보드 포커스(2px `--ring` 윤곽선 대신 테두리 색·안쪽 1px 선, 고대비 모드만 윤곽선), 알림·탭·글자 버튼·주 버튼을 서류 평가 앱 값으로 바꿈. 서류 평가 앱과 다르게 두는 것은 예외 표(E1~E5)로 모음. 대비 3:1에 못 미치는 포커스 선·입력칸 테두리는 Q1·Q2로 남김. (같은 날 뒤 커밋에서 개정됨: 모서리는 `--radius` 0.75rem 그대로 두고 공용 조각 6.5·8.5·10.5px, 예외는 E1~E7, Q1·Q2·Q4는 PM 결정으로 정함.)
- 2026-12-07: engineering-playbook 결정 0017(두 앱이 함께 쓰는 범위를 글꼴로 한정)에 맞춤(#113). 5절에서 `home/` 토큰 사용을 빼고 확정된 관리자 값을 `admin/`으로 옮기도록 고침. 6절을 관리자 디자인 값의 정본으로 적고, 2026-12-06 확정된 글자 단계·모서리 실제 크기·그림자(ADOPT-06-07·05-05·06-06)의 "임시 값" 표시를 지움.
- 2026-12-04: 리뷰 반영(#113). 어두운 바탕 위 포커스(흰색 윤곽선), 키보드로 가리킨 목록 항목 표시, 오류 입력칸 포커스, 선택 버튼의 색이 아닌 구분을 정함. "흰 간격"을 "2px 간격"으로 고치고 안쪽 윤곽선 예외를 측정 방법에 넣음. hex는 6-3절에만 둠. 글자 단계·모서리 실제 크기·그림자를 ADOPT 결정 전 임시 값으로 표시함. 5절 토큰 경로를 engineering-playbook 기준(`home/` 토큰)으로 고침.
- 2026-12-01: 서류 평가 앱 `main` 기준 디자인 값(6절)을 정함(#113). 표 스타일과 접기 모션은 관리자 콘솔 구현을 유지함.
- 2026-12-01: 부문별 버튼 색(`trackAccent.ts`)의 색 코드 직접 사용을 1단계(값 정리)의 예외로 적음(#92).
- 2026-11-13: 여러 개 고르는 목록(체크박스 그룹)은 `shared/ui/CheckListPopover.tsx`로 정함. 동작은 Radix UI(`@radix-ui/react-popover`, `@radix-ui/react-checkbox`)가 맡고, 줄마다 체크박스가 있음.
- 2026-11-13: 처음 작성. 표 컴포넌트(`shared/ui/table/`) 위치와 컬럼 정의 관례, 옮길 대상 목록, 확인·안내 팝업은 브라우저 기본 창으로 정함(`04-code-style.md` R12-15~R12-17). 디자인 시스템 저장소 #97 구조에 맞춘 역할 나누기와 정리 순서(5절) 추가.
