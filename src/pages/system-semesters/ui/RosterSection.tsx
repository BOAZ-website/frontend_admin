import { useState } from 'react';
import { Ban, Minus, Plus } from 'lucide-react';
import type { ReactNode } from 'react';

import { CLUB_MEMBER_STATUS_LABELS } from '@/entities/club-member/model/types';
import type { RosterEntryDto, RosterKind } from '@/entities/cohort/model/dto';
import type { ParallelQuitType } from '@/entities/score-rule/model/parallelScore';
import { FIELD_INPUT, MODAL_CONFIRM_BTN } from '@/shared/ui/systemStyles';
import { FadeScrollRow } from '@/shared/ui/FadeScrollRow';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { Tooltip } from '@/shared/ui/Tooltip';
import {
  type DataTableCellContext,
  type DataTableColumn,
  DataTable,
} from '@/shared/ui/table/DataTable';
import { getTrackFilterLabel, TRACKS, trackLabelOf } from '@/entities/track/model/track';

import { parallelActionOf, type RosterRowDraft } from '../model/roster';
import { ParallelApplyDialog } from './ParallelApplyDialog';
import { ParallelQuitDialog } from './ParallelQuitDialog';
import { SectionBox } from './SectionBox';

/** 관리 칸의 제외(−)·되돌리기(+) 버튼. 동아리원 명단 관리 칸의 아이콘 버튼과 같은 모양이다. 줄 높이를 늘리지 않게 위아래로 당긴다. */
const ACTION_ICON_BTN =
  '-my-2 inline-flex size-8 cursor-pointer items-center justify-center rounded-sm text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400';
const KIND_LABEL: Record<RosterKind, string> = { BASE: 'BASE', ADV: 'ADV', EXTRA: '수료 기수' };

/** 명단 표의 한 줄: 저장된 사람(고친 값을 덮어 보인다). */
interface RosterRow {
  entry: RosterEntryDto;
  /** 저장된 병행 부문. 지금 값과 다르면 방금 고른 병행이라 바꿀 수 있다. */
  savedParallelTrack: RosterEntryDto['parallelTrack'];
}

/** 병행을 포기한 사람의 병행 칸에 부문 뒤에 붙이는 글자. */
const QUIT_LABEL: Record<ParallelQuitType, string> = { GIVE_UP: '포기', FORCE_MAJEURE: '불가항력' };
/** 편집할 때의 병행 칸. 표 글자 그대로 두고 밑줄로 누를 수 있음을 알린다. */
const PARALLEL_TEXT_BTN =
  'cursor-pointer rounded-sm underline decoration-slate-300 underline-offset-4 transition-colors hover:text-slate-900 hover:decoration-slate-600';
/** 병행 칸을 누르면 여는 창과 그 접근성 이름. */
const ACTION_LABEL = { apply: '병행 신청', quit: '병행 포기' } as const;

/** 병행하지 않는 사람의 병행 칸 글자. 편집할 때 드롭다운 첫 선택지와 같다. */
const NO_PARALLEL_LABEL = '해당 없음';

/** 병행 부문과 병행 수료 여부. 병행하지 않으면 연한 회색 「해당 없음」. */
const parallelText = (entry: RosterEntryDto) => {
  const label = parallelLabel(entry);
  if (!label) return <span className="text-slate-400">{NO_PARALLEL_LABEL}</span>;
  if (entry.parallelQuit || entry.isParallelCompleted === null) return label;
  return `${label} · ${entry.isParallelCompleted ? '수료' : '미수료'}`;
};

/** 병행 부문 이름. 포기했으면 뒤에 종류를 붙인다. 병행하지 않으면 null. */
const parallelLabel = ({ parallelTrack, parallelQuit, term }: RosterEntryDto) => {
  const label = trackLabelOf(parallelTrack, term);
  return label && parallelQuit ? `${label} (${QUIT_LABEL[parallelQuit.type]})` : label;
};

/** 비고 길이 한도(백엔드 ATT-19·21). */
const MAX_NOTE_LENGTH = 500;

const ALL = 'ALL';
const TRACK_FILTER_OPTIONS = [
  { value: ALL, label: '전체 부문' },
  ...TRACKS.map((track) => ({ value: track, label: getTrackFilterLabel(track) })),
];

type RosterGroup = RosterEntryDto['groups'][number];

/**
 * 소속 그룹 열. 그룹 하나를 한 줄에 쓰고, 열은 size(px) 너비로 연다.
 * 이름이 칸보다 길면 끝을 그라데이션으로 흐리게 지운다. 전체 이름은 마우스를 올리면 말풍선으로 보인다(FadeOverflowText).
 * textMaxClass는 칸 안 글자 최대 너비(size에서 칸 좌우 여백 16px을 뺀 값)다. 열을 끌어 바꾸면 이 제한을 풀고 칸 너비만큼 보인다.
 * 그룹 이름은 최대 50자(ATT-26)라, 줄을 바꾸면 한 칸이 네 줄까지 늘어날 수 있어 자른다.
 */
const groupColumn = (
  id: string,
  header: string,
  size: number,
  textMaxClass: string,
  isKind: (group: RosterGroup) => boolean,
): DataTableColumn<RosterRow> => ({
  id,
  header,
  size,
  cell: ({ row }) => {
    const groups = row.entry.groups.filter(isKind);
    return groups.length > 0 ? (
      groups.map((group) => (
        // 그룹마다 한 줄. 잘린 이름은 끝을 흐리게 지우고, 마우스를 올리면 말풍선으로 전체 이름을 보인다.
        <FadeOverflowText
          key={group.groupId}
          text={group.name}
          className={`mx-auto w-max ${textMaxClass} in-data-resized:max-w-full`}
        />
      ))
    ) : (
      // 빈 칸의 '-'는 '해당 없음'처럼 연한 회색으로 둔다.
      <span className="text-slate-400">-</span>
    );
  },
  // 이름 길이가 줄마다 달라도 칸 가운데에 맞춘다.
  meta: { align: 'center', isWrapped: true },
});

interface RosterSectionProps {
  /** 구역 제목. 기본은 '명단'이고, 빈 문자열이면 그리지 않는다(명단 탭 안). */
  title?: string;
  /** 표 높이를 화면 높이에 맞춰 늘린다(명단 탭처럼 표가 패널의 주 내용일 때). */
  isTall?: boolean;
  /** 저장된 명단(새 반기 작성에서는 확인한 자동 명단). */
  saved: readonly RosterEntryDto[];
  /** 저장된 명단에서 뺄 사람(저장 전). */
  excludedIds: ReadonlySet<number>;
  /** 고칠 수 없는 반기(서비스운영팀장이 아닌 계정이 보는 종료 반기)면 값만 보인다. */
  isReadOnly: boolean;
  /** 명단을 저장하는 중. 그동안 예외 버튼을 막는다. */
  isSaving: boolean;
  onToggleExcluded?: (userId: number) => void;
  /** 저장된 줄에서 고친(저장 전) 구분·병행·비고. 주면 고치는 동안 세 칸을 입력으로 그린다(ATT-21). */
  rowDrafts?: ReadonlyMap<number, RosterRowDraft>;
  onChangeRow?: (userId: number, patch: RosterRowDraft) => void;
  /** 명단만 따로 저장한다. 없으면 저장 버튼을 그리지 않는다(새 반기 작성은 반기를 만들 때 함께 보낸다). */
  onSave?: () => void;
  /** 「명단」 제목 오른쪽 버튼(진행 반기의 「수정」·「취소」). */
  action?: ReactNode;
}

/** 반기 출결·점수 명단: 기수·구분별 인원, 자동으로 만든 명단과 예외(빼기·더하기). */
export function RosterSection({
  title = '명단',
  isTall = false,
  saved,
  excludedIds,
  isReadOnly,
  isSaving,
  onToggleExcluded,
  rowDrafts,
  onChangeRow,
  onSave,
  action,
}: RosterSectionProps) {
  const editedCount = rowDrafts?.size ?? 0;
  const isDirty = excludedIds.size > 0 || editedCount > 0;
  // 저장된 줄은 병행·비고를 고친다(ATT-21). 구분은 반기 명단에서 고치지 않는다(동아리원 명단과 따로 저장돼 어긋나기 쉬움). 병행은 수료 기수가 아닐 때만 고른다(수료 기수는 병행을 정할 수 없다).
  // 멘멘·스터디·ADV 팀은 그룹 배정에서 정해지고 명단에서는 보기만 한다.
  const canEditSaved = (row: RosterRow) =>
    !isReadOnly && !isSaving && onChangeRow !== undefined && !excludedIds.has(row.entry.userId);

  // 저장된 줄은 고친 값(초안)을 덮어 보인다.
  const rows: RosterRow[] = saved.map((entry) => ({
    entry: { ...entry, ...rowDrafts?.get(entry.userId) },
    savedParallelTrack: entry.parallelTrack,
  }));
  // 콘텐츠 아카이빙과 같은 부문·기수·이름 필터. 화면에서만 거르고 저장할 명단은 그대로다.
  const [trackFilter, setTrackFilter] = useState<string>(ALL);
  const [termFilter, setTermFilter] = useState<string>(ALL);
  const [keyword, setKeyword] = useState('');
  /** 병행 신청, 포기 창을 연 사람과 종류. */
  const [parallelDialog, setParallelDialog] = useState<{
    userId: number;
    action: keyof typeof ACTION_LABEL;
  } | null>(null);
  const dialogEntry = rows.find(({ entry }) => entry.userId === parallelDialog?.userId)?.entry;
  const termOptions = [
    { value: ALL, label: '전체 기수' },
    ...[...new Set(rows.map(({ entry }) => entry.term))]
      .sort((a, b) => b - a)
      .map((term) => ({ value: String(term), label: `${term}기` })),
  ];
  const shownRows = rows.filter(
    ({ entry }) =>
      (trackFilter === ALL || entry.track === trackFilter) &&
      (termFilter === ALL || String(entry.term) === termFilter) &&
      entry.name.includes(keyword.trim()),
  );
  const isExcludedRow = ({ entry }: RosterRow) => excludedIds.has(entry.userId);
  // 열 정의(TanStack ColumnDef 관례). 예외 열은 고칠 수 있을 때만 붙인다.
  const columns: DataTableColumn<RosterRow>[] = [
    {
      id: 'index',
      header: <span className="text-xs font-normal text-slate-500">#</span>,
      // 세 자리 번호(12px)까지 칸 좌우 여백 8px 안에 들어가는 너비.
      size: 36,
      cell: ({ index }) => index + 1,
      // 줄 번호는 참고용이라 본문보다 작고 흐리게 둔다(slate-500: 흰 바탕 대비 4.5:1 이상).
      meta: { cellClassName: 'tabular-nums text-xs text-slate-500', isFixedWidth: true },
    },
    {
      id: 'term',
      header: '기수',
      size: 48,
      accessorFn: ({ entry }) => entry.term,
      meta: { cellClassName: 'tabular-nums' },
    },
    {
      id: 'track',
      header: '부문',
      size: 80,
      accessorFn: ({ entry }) => trackLabelOf(entry.track, entry.term),
    },
    {
      id: 'name',
      header: '이름',
      size: 96,
      accessorFn: ({ entry }) => entry.name,
      meta: {
        cellClassName: (row) =>
          `font-semibold ${isExcludedRow(row) ? 'text-slate-500' : 'text-[#4b4d52]'}`,
      },
    },
    {
      id: 'kind',
      header: '구분',
      size: 80,
      cell: ({ row }) =>
        isExcludedRow(row) ? (
          <span className="font-semibold text-slate-600">제외</span>
        ) : (
          KIND_LABEL[row.entry.kind]
        ),
    },
    {
      id: 'status',
      header: '활동 상태',
      size: 80,
      accessorFn: ({ entry }) => CLUB_MEMBER_STATUS_LABELS[entry.memberStatus],
    },
    {
      id: 'parallel',
      header: '병행',
      size: 96,
      cell: ({ row }) => {
        if (!canEditSaved(row) || row.entry.kind === 'EXTRA') return parallelText(row.entry);
        const { userId, parallelTrack } = row.entry;
        const action = parallelActionOf(row.entry, row.savedParallelTrack);
        const shownText = parallelLabel(row.entry) ?? NO_PARALLEL_LABEL;
        return (
          // 편집할 때도 글자만 보이고, 누르면 병행 신청(변경)이나 병행 포기 창이 열린다.
          <button
            type="button"
            className={`${PARALLEL_TEXT_BTN} ${parallelTrack ? '' : 'text-slate-400'}`}
            aria-label={`${row.entry.name}, ${shownText}, ${ACTION_LABEL[action]}`}
            onClick={() => setParallelDialog({ userId, action })}
          >
            {shownText}
          </button>
        );
      },
    },
    // 소속 그룹(ATT-18 groups[])을 종류별 열로 나눈다. 멘멘은 참여 여부(O/-) 대신 멘멘 스터디 이름을 보인다.
    groupColumn(
      'menmen',
      '멘멘 스터디',
      170,
      'max-w-[154px]',
      (group) => group.studyKind === 'MENMEN',
    ),
    groupColumn(
      'study',
      '일반 스터디',
      188,
      'max-w-[172px]',
      (group) => group.studyKind === 'GENERAL',
    ),
    groupColumn('advTeam', 'ADV 팀', 188, 'max-w-[172px]', (group) => group.groupType === 'ADV'),
    {
      id: 'note',
      header: '비고',
      size: 224,
      cell: ({ row }) =>
        canEditSaved(row) ? (
          // 입력칸(30px)이 줄 높이를 늘리지 않게 위아래 5px씩 당긴다.
          <input
            value={row.entry.note ?? ''}
            onChange={(event) => {
              onChangeRow?.(row.entry.userId, { note: event.target.value || null });
            }}
            aria-label={`${row.entry.name} 비고`}
            maxLength={MAX_NOTE_LENGTH}
            className={`${FIELD_INPUT} -my-[5px] h-[30px] w-full text-xs`}
          />
        ) : (
          (row.entry.note ?? <span className="block text-center text-slate-400">-</span>)
        ),
      meta: { align: 'left', isWrapped: true },
    },
    // 출결 기록이나 제출이 있는 사람은 명단에서 뺄 수 없다(ATT-22 409). 아무도 뺄 수 없으면 열을 감춘다.
    // 편집할 때만 있는 열이라 맨 끝에 고정해, 표를 옆으로 넘겨도 늘 보이게 한다.
    ...(isReadOnly || rows.every((row) => row.entry.hasAttendance)
      ? []
      : [
          {
            id: 'action',
            header: '관리',
            // 좁게 두어 고정해도 표를 덜 가린다.
            size: 48,
            meta: { isPinnedRight: true, isFixedWidth: true },
            cell: ({ row }: DataTableCellContext<RosterRow>) => {
              const isExcluded = isExcludedRow(row);
              const action = isExcluded ? '되돌리기' : '제외';
              const isLocked = row.entry.hasAttendance;
              // 출결이 시작돼 뺄 수 없는 사람은 금지 표시(⊘)를 보인다.
              const Icon = isLocked ? Ban : isExcluded ? Plus : Minus;
              const button = (
                <button
                  type="button"
                  className={ACTION_ICON_BTN}
                  disabled={isSaving || isLocked}
                  aria-label={`${row.entry.name} ${action}`}
                  onClick={() => onToggleExcluded?.(row.entry.userId)}
                >
                  <Icon size={16} aria-hidden="true" />
                </button>
              );
              return <Tooltip label={isLocked ? '반기 활동 중' : action}>{button}</Tooltip>;
            },
          },
        ]),
  ];

  return (
    <SectionBox title={title} action={action}>
      <div className="space-y-4">
        {/* 편집할 때 저장은 표 위에 둔다. 표 아래에 두면 긴 명단에 밀려 화면 밖으로 나간다.
            사람 추가는 명단 탭의 「추가」 창에서 바로 저장한다(ATT-19). */}
        {/* 저장 단추를 탭 줄에 두는 곳(onSave 없음)에서는 빈 칸을 그리지 않는다. 그리면 편집할 때마다 표가 한 칸 아래로 밀린다. */}
        {!isReadOnly && onSave && (
          <div className="flex items-center justify-end gap-3">
            {isDirty && (
              <p className="mr-auto text-xs text-slate-500">
                저장 전 · 제외 {excludedIds.size}
                {editedCount > 0 && ` · 수정 ${editedCount}`}
              </p>
            )}
            <button
              type="button"
              className={MODAL_CONFIRM_BTN}
              disabled={!isDirty || isSaving}
              onClick={onSave}
            >
              {isSaving ? '저장 중' : '명단 저장'}
            </button>
          </div>
        )}
        {rows.length === 0 ? (
          <p className="text-xs text-slate-500">명단이 비어 있습니다.</p>
        ) : (
          <>
            <div className="flex justify-end">
              <FadeScrollRow label="목록 필터" className="flex items-center gap-2">
                <FilterDropdown<string>
                  ariaLabel="부문 필터"
                  title="전체 부문"
                  value={trackFilter}
                  options={TRACK_FILTER_OPTIONS}
                  onChange={setTrackFilter}
                />
                <FilterDropdown<string>
                  ariaLabel="기수 필터"
                  title="전체 기수"
                  value={termFilter}
                  options={termOptions}
                  onChange={setTermFilter}
                />
                <SearchInput
                  ariaLabel="이름"
                  value={keyword}
                  onChange={setKeyword}
                  placeholder="이름"
                />
              </FadeScrollRow>
            </div>
            {/* 멘멘 참여와 소속 그룹까지 출결·점수 계산이 이 명단을 기준으로 하므로 한 표에 모두 보인다. */}
            <DataTable
              caption="명단"
              columns={columns}
              data={shownRows}
              empty="조건에 맞는 사람이 없습니다."
              getRowId={({ entry }) => String(entry.userId)}
              rowClassName={(row) =>
                // 제외한 줄은 바탕을 한 단계 진하게 칠하고 글자를 흐리게 한다. 칸 경계선(slate-200)이 보이게 바탕은 그보다 옅게 두고,
                // 되돌리기(+) 버튼이 있는 관리 칸(마지막 칸)은 흐리게 하지 않고, 고정 칸 바탕도 줄과 같게 칠한다.
                isExcludedRow(row)
                  ? 'bg-slate-100 hover:bg-slate-100 [&>td:not(:last-child)]:opacity-50 [&>td:last-child]:bg-slate-100'
                  : ''
              }
              // shortcut: 29rem은 1440×900에서 잰 표 위 영역(제목·탭·필터 줄)과 패널 아래 여백. 그 영역 높이가 바뀌면 다시 잰다.
              // 표 끝까지 굴린 휠이 바깥 패널까지 넘어가 패널이 따라 움직이지 않게 막는다.
              // 옆으로는 끝에서 튕기는 움직임도 끈다. 튕기면 오른쪽에 고정한 관리 칸이 표 끝에서 떨어져 보인다.
              scroll={{
                className: `${isTall ? 'max-h-[max(16rem,calc(100dvh-29rem))]' : 'max-h-96'} overscroll-y-contain overscroll-x-none`,
              }}
              tableClassName="min-w-[920px]"
              isResizable
              widthsKey="boaz_semester_roster_columns"
            />
          </>
        )}
      </div>
      {dialogEntry && parallelDialog?.action === 'apply' && (
        <ParallelApplyDialog
          ownTrack={dialogEntry.track}
          term={dialogEntry.term}
          current={dialogEntry.parallelTrack}
          onCancel={() => setParallelDialog(null)}
          onSave={(parallelTrack) => {
            onChangeRow?.(dialogEntry.userId, { parallelTrack });
            setParallelDialog(null);
          }}
        />
      )}
      {dialogEntry && parallelDialog?.action === 'quit' && (
        <ParallelQuitDialog
          isAdv={dialogEntry.kind === 'ADV'}
          current={dialogEntry.parallelQuit}
          onCancel={() => setParallelDialog(null)}
          onSave={(parallelQuit) => {
            onChangeRow?.(dialogEntry.userId, { parallelQuit });
            setParallelDialog(null);
          }}
        />
      )}
    </SectionBox>
  );
}
