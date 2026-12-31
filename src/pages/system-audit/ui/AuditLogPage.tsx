import { AUDIT_ACTIONS, AUDIT_CATEGORIES } from '@/entities/audit-log/model/types';
import { PAGE_LABELS } from '@/shared/config/pageLabels';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { Pagination } from '@/shared/ui/Pagination';
import { SearchInput } from '@/shared/ui/SearchInput';
import { FadeScrollRow } from '@/shared/ui/FadeScrollRow';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SplitListItem, SplitView } from '@/shared/ui/SplitView';
import { FIELD_TEXT_BTN, LIST_SECTION_TITLE, O_MARK } from '@/shared/ui/systemStyles';
import { FadeTd } from '@/shared/ui/table/FadeTd';
import { TABLE_BOX, TD_CLASS, TH_CLASS } from '@/shared/ui/table/tableStyles';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import { EMPTY_AUDIT_FILTER, useAuditLogPage } from '../model/useAuditLogPage';
import { AuditLogDetail } from './AuditLogDetail';
import { DateFilter } from './DateFilter';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

const EMPTY_CELL = '-';
/** 권한 유지 X. O(O_MARK)와 같은 모양에 글자색만 빨강이다. */
const X_MARK = 'font-mono text-sm font-bold text-red-600';
/**
 * 표의 열(전체 기록과 탭별 기록이 같다). 짧은 값(일시·이름·구분 등)은 너비를 고정하고,
 * 긴 글(권한명·행동)은 남은 너비를 나눠 쓴다(width 없음).
 */
const COLUMNS: readonly { id: string; label: string; width: string }[] = [
  { id: 'index', label: '#', width: 'w-[42px]' },
  { id: 'occurredAt', label: '일시', width: 'w-48' },
  { id: 'actor', label: '이름', width: 'w-24' },
  { id: 'role', label: '구분', width: 'w-24' },
  { id: 'hasPermission', label: '권한 유지', width: 'w-24' },
  { id: 'permission', label: '권한명', width: '' },
  { id: 'action', label: '행동', width: '' },
  { id: 'detail', label: '상세', width: 'w-28' },
];

/** 상세 보기 버튼. 상세 창을 연 행은 눌린 모양(진한 테두리·회색 바탕)으로 둔다. */
const DETAIL_BTN =
  'inline-flex h-7 cursor-pointer items-center gap-1 rounded-sm border px-2 text-xs font-semibold transition-colors';

interface AuditLogPageProps {
  /** 권한 관리 화면에서 수행자의 권한 창을 연다(회원 id). */
  onOpenPermissions: (userId: number) => void;
  /** 수행자를 동아리원 관리에서 찾아 연다(회원 id). */
  onOpenMember: (userId: number) => void;
}

/**
 * 보안 감사 로그(SYS-LOG). 관리자가 한 쓰기 작업을 누가(이름·등급) 언제 무엇을 했는지 보여 준다.
 * 왼쪽에서 분류(사이드바 메뉴 묶음과 같다)를 고르면 오른쪽에 기록이 최신 기록부터 나온다. 기록마다 권한 매트릭스의
 * 어느 권한으로 생성·수정·삭제 중 무엇을 했는지 보인다. 수행자가 지금도 권한이 있는지 함께 보이고,
 * 그 사람의 계정·권한 화면으로 바로 옮겨 갈 수 있다. 거르기·정렬·쪽 나누기는 모두 서버(임시 API)가 한다.
 * 조회에는 "보안 감사 로그 조회" 권한이 필요하다.
 */
export function AuditLogPage({ onOpenPermissions, onOpenMember }: AuditLogPageProps) {
  const view = useAuditLogPage();
  const { sheet, filter, result, isLoading, error } = view;
  const items = result?.items ?? [];
  const total = result?.total ?? 0;
  const resize = useColumnResize({
    columnIds: COLUMNS.map((column) => column.id),
    storageKey: 'boaz_table_columns:audit-log:v2',
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <h1 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
          <FadeOverflowText text={PAGE_LABELS['system-audit']} />
        </h1>
      </div>

      <SplitView
        listLabel="감사 로그 분류 목록"
        list={
          <div className="space-y-4">
            <section className="space-y-2" aria-labelledby="audit-all-heading">
              <h2 id="audit-all-heading" className={LIST_SECTION_TITLE}>
                전체 기록
              </h2>
              <SplitListItem
                label="전체"
                isSelected={sheet === 'ALL'}
                onSelect={() => view.handleChangeSheet('ALL')}
              />
            </section>
            <section className="space-y-2" aria-labelledby="audit-category-heading">
              <h2 id="audit-category-heading" className={LIST_SECTION_TITLE}>
                탭별
              </h2>
              <ul className="space-y-2">
                {AUDIT_CATEGORIES.map((item) => (
                  <li key={item.id}>
                    <SplitListItem
                      label={item.label}
                      isSelected={sheet === item.id}
                      onSelect={() => view.handleChangeSheet(item.id)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          </div>
        }
        isOpen={sheet !== null}
        panelTitle={
          sheet === 'ALL'
            ? '전체 기록'
            : (AUDIT_CATEGORIES.find((item) => item.id === sheet)?.label ?? '')
        }
      >
        {/* 검색·필터: 날짜, 권한, 검색어 */}
        <div className="flex items-center justify-end gap-2">
          {/* 달력이 줄 안에서 펼쳐지므로(absolute) 넘치면 자르는 스크롤 줄 밖에 둔다. */}
          <DateFilter
            value={filter.date}
            onChange={(date) => view.handleChangeFilter({ date })}
            ariaLabel="날짜 필터(그날 기록만 보기)"
          />
          <FadeScrollRow label="목록 필터" className="flex items-center gap-2">
            <FilterDropdown
              ariaLabel="권한 필터"
              title="권한"
              value={filter.permission}
              options={view.permissionOptions}
              onChange={(permission) => view.handleChangeFilter({ permission })}
            />
            {/* 권한 목록을 읽지 못하면 드롭다운은 '전체'만 둔 채 그 옆에 한 줄로 알린다. */}
            {view.filtersError && (
              <p role="alert" className="text-xs text-red-600">
                권한 목록을 불러오지 못했습니다.{' '}
                <button type="button" className={FIELD_TEXT_BTN} onClick={view.reloadFilters}>
                  다시 불러오기
                </button>
              </p>
            )}
            <SearchInput
              ariaLabel="수행자, 대상, 액션 검색"
              value={filter.q}
              onChange={(q) => view.handleChangeFilter({ q })}
            />
          </FadeScrollRow>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-md border border-[#f8b4bc] bg-[#fce4e6] px-4 py-3 text-xs text-[#8a1c32]"
          >
            감사 로그를 불러오지 못했습니다.{' '}
            <button type="button" className={FIELD_TEXT_BTN} onClick={view.reloadLogs}>
              다시 불러오기
            </button>
          </p>
        )}

        {/* 기록 표 */}
        <div className={TABLE_BOX}>
          <ScrollTableBox>
            <table
              className={`w-full table-fixed border-collapse text-sm transition-opacity min-w-[1040px] ${isLoading && result ? 'opacity-60' : ''}`}
              style={resize.tableStyle}
              aria-busy={isLoading}
            >
              <thead className="select-none">
                <tr className="h-12 divide-x divide-slate-200 border-b border-slate-200">
                  {COLUMNS.map((column) => (
                    <ResizableTh
                      key={column.id}
                      resize={resize}
                      columnId={column.id}
                      label={column.label}
                      isFixedWidth={column.id === 'index'}
                      className={`${TH_CLASS} ${column.width}`}
                    />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {!result ? (
                  <tr>
                    <td
                      colSpan={COLUMNS.length}
                      className="py-10 text-center text-sm text-[#4b4d52]"
                    >
                      {error ? EMPTY_CELL : '감사 로그를 불러오는 중입니다.'}
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={COLUMNS.length}>
                      {view.isFiltered ? (
                        <EmptyState
                          variant="filtered"
                          title="조건에 맞는 기록이 없습니다."
                          onReset={() => view.handleChangeFilter(EMPTY_AUDIT_FILTER)}
                        />
                      ) : (
                        <EmptyState variant="table" title="등록된 기록이 없습니다." />
                      )}
                    </td>
                  </tr>
                ) : (
                  items.map((entry, index) => {
                    const isOpen = view.openEntry?.id === entry.id;
                    return (
                      <tr
                        key={entry.id}
                        className={`h-12 divide-x divide-slate-200 transition-colors ${
                          isOpen ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className={`${TD_CLASS} tabular-nums`}>
                          {(result.page - 1) * result.size + index + 1}
                        </td>
                        <FadeTd className={`${TD_CLASS} tabular-nums`}>{entry.occurredAt}</FadeTd>
                        <FadeTd className={TD_CLASS} title={entry.actorName ?? undefined}>
                          {entry.actorName && entry.actorUserId ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (entry.actorUserId) onOpenMember(entry.actorUserId);
                              }}
                              title="동아리원 명단에서 이 사람 보기"
                              className="max-w-full cursor-pointer align-middle text-sm font-semibold underline-offset-2 hover:underline"
                            >
                              <FadeOverflowText text={entry.actorName} />
                            </button>
                          ) : entry.actorName ? (
                            <FadeOverflowText
                              text={entry.actorName}
                              className="font-semibold text-slate-900"
                            />
                          ) : (
                            <span>{entry.actorId === null ? EMPTY_CELL : '삭제된 회원'}</span>
                          )}
                        </FadeTd>
                        <FadeTd className={`${TD_CLASS} font-mono`}>
                          {entry.actorRole ?? EMPTY_CELL}
                        </FadeTd>
                        <FadeTd
                          className={`${TD_CLASS} ${entry.actorHasPermission ? O_MARK : X_MARK}`}
                          title={
                            entry.actorHasPermission
                              ? '지금도 권한이 있습니다.'
                              : '지금은 권한이 없습니다.'
                          }
                        >
                          {entry.actorHasPermission ? 'O' : 'X'}
                        </FadeTd>
                        <FadeTd className={TD_CLASS}>
                          <FadeOverflowText text={entry.permission?.label ?? '매트릭스에 없음'} />
                        </FadeTd>
                        {/* 실제로 한 행동. 삭제는 되돌릴 수 없어 빨간 글자로 둔다. */}
                        <FadeTd
                          className={`${TD_CLASS} ${entry.operation === 'DELETE' ? 'text-red-600' : ''}`}
                        >
                          <FadeOverflowText text={AUDIT_ACTIONS[entry.action].label} />
                        </FadeTd>
                        <FadeTd className={TD_CLASS}>
                          <button
                            type="button"
                            onClick={() => view.handleOpenEntry(entry.id)}
                            aria-haspopup="dialog"
                            className={`${DETAIL_BTN} ${
                              isOpen
                                ? 'border-slate-400 bg-slate-100 text-slate-900'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900'
                            }`}
                          >
                            상세 보기
                          </button>
                        </FadeTd>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </ScrollTableBox>
        </div>

        {result && total > 0 && (
          <Pagination
            page={result.page}
            totalPages={view.lastPage}
            onChange={view.handleChangePage}
          />
        )}
      </SplitView>
      {view.openEntry && (
        <AuditLogDetail
          entry={view.openEntry}
          onClose={view.handleCloseEntry}
          onOpenPermissions={onOpenPermissions}
        />
      )}
    </div>
  );
}
