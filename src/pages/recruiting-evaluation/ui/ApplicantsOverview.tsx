import { useState } from 'react';

import { TRACK_IMAGE } from '@/entities/user/model/trackImage';
import { dateTimeTextOf } from '@/shared/lib/date';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { useLoaded } from '@/shared/lib/useLoaded';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { FilterDropdown, type FilterDropdownOption } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import {
  APPLICANT_SORT_LABELS,
  type ApplicantListQuery,
  type ApplicantSort,
  DEFAULT_APPLICANT_QUERY,
  displayValue,
  filterApplicants,
  summarizeApplicants,
  TRACK_FILTER_OPTIONS,
} from '../model/applicantList';
import {
  type ApplicantAnswerDto,
  type ApplicantEvaluationDto,
  APPLICATION_STATUS_LABELS,
  TRACK_LABELS,
} from '../model/types';
import { useVisibleTracks } from '../model/useVisibleTracks';
import { ApplicantDetailModal } from './ApplicantDetailModal';
import { ValueText } from './ValueText';
import { centerRowOnKeyboardFocus, openRowOnKey } from './rowKeyboard';

interface ApplicantsOverviewProps {
  fetchApplicants: () => Promise<ApplicantEvaluationDto[]>;
  fetchAnswers: (applicantIdKey: string) => Promise<ApplicantAnswerDto[]>;
  /** 제출 완료 지원자를 개인 평가 화면에서 연다. */
  onEvaluate: (applicantId: number) => void;
}

const STATUS_FILTER_OPTIONS: readonly FilterDropdownOption<ApplicantListQuery['status']>[] = [
  { value: 'ALL', label: '전체' },
  { value: 'SUBMITTED', label: APPLICATION_STATUS_LABELS.SUBMITTED },
  { value: 'DRAFT', label: APPLICATION_STATUS_LABELS.DRAFT },
];

const SORT_OPTIONS: readonly FilterDropdownOption<ApplicantSort>[] = (
  Object.keys(APPLICANT_SORT_LABELS) as ApplicantSort[]
).map((sort) => ({ value: sort, label: APPLICANT_SORT_LABELS[sort] }));

const COLUMNS = ['이름', '부문', '학교', '전공', '학기', '졸업 예정', '제출일', '상태'];
/** 열 너비의 비율. 필터·검색으로 행이 바뀌어도 열 너비가 그대로이게 표를 table-fixed로 두고 이 비율을 쓴다. */
const COLUMN_WEIGHTS: Record<string, number> = {
  이름: 10,
  부문: 9,
  학교: 16,
  전공: 16,
  학기: 7,
  '졸업 예정': 12,
  제출일: 18,
  상태: 12,
};
const TOTAL_WEIGHT = COLUMNS.reduce((sum, label) => sum + COLUMN_WEIGHTS[label], 0);

/** 전체 지원 현황(EVL-APP). DRAFT를 포함한 지원서 목록과 지원서 상세를 보여 준다. */
export function ApplicantsOverview({
  fetchApplicants,
  fetchAnswers,
  onEvaluate,
}: ApplicantsOverviewProps) {
  const list = useLoaded('applicants', fetchApplicants);
  const resize = useColumnResize({
    columnIds: ['#', ...COLUMNS],
    storageKey: 'boaz_table_columns:applicants-overview',
  });
  const [query, setQuery] = useState<ApplicantListQuery>(DEFAULT_APPLICANT_QUERY);
  const [detail, setDetail] = useState<ApplicantEvaluationDto | null>(null);

  const applicants = list.data ?? [];
  const rows = filterApplicants(applicants, query);
  const isFirstLoad = list.isLoading && !list.data;
  const visibleTracks = useVisibleTracks();
  const summary = summarizeApplicants(applicants);
  // 부원 등록 요약과 같은 모양. 부문 칸은 계정이 볼 수 있는 부문만 둔다(부문은 임시저장 포함 전체 지원자를 센다).
  const stats: [string, number, string?][] = [
    ['지원자 수', summary.total],
    ['제출 완료', summary.submitted],
    ['임시저장', summary.draft],
    ...visibleTracks.tracks.map((track): [string, number, string] => [
      TRACK_LABELS[track],
      applicants.filter((applicant) => applicant.track === track).length,
      TRACK_IMAGE[track],
    ]),
  ];

  const updateQuery = (patch: Partial<ApplicantListQuery>) =>
    setQuery((current) => ({ ...current, ...patch }));

  const handleMissing = () => {
    setDetail(null);
    list.reload();
  };

  if (list.error) {
    return (
      <LoadFailureNotice
        failure={toLoadFailure(list.error)}
        onRetry={list.reload}
        isRetrying={list.isLoading}
        title="지원자 목록을 불러오지 못했습니다."
      />
    );
  }

  return (
    // 요약 칸 배치는 화면 폭이 아니라 이 영역의 폭(@container)을 따른다. 사이드바를 펴면 영역이 좁아지기 때문이다.
    <div className="@container space-y-4">
      {isFirstLoad && (
        <p role="status" className="rounded-md border border-slate-200 bg-white p-6 text-sm">
          지원자 목록을 불러오는 중입니다.
        </p>
      )}

      {visibleTracks.error && (
        <LoadFailureNotice
          failure={toLoadFailure(visibleTracks.error)}
          onRetry={visibleTracks.reload}
          isRetrying={visibleTracks.isLoading}
          title="부문별 지원자 수를 불러오지 못했습니다."
        />
      )}

      <section
        aria-label="지원 현황 요약"
        className="mb-12 grid grid-cols-2 gap-y-4 rounded-md border border-slate-200 bg-white px-8 py-7 @lg:grid-cols-3 @4xl:grid-flow-col @4xl:grid-cols-none @4xl:auto-cols-[minmax(0,1fr)] @4xl:items-center @4xl:px-0"
      >
        <dl className="contents">
          {stats.map(([label, count, image], index) => (
            <div
              key={label}
              className={`px-2 text-center ${index > 0 ? '@4xl:border-l @4xl:border-slate-200' : ''}`}
            >
              <dt className="flex items-center justify-center gap-1.5 text-sm leading-5 text-slate-500">
                {image && (
                  <img
                    src={image}
                    alt=""
                    width={20}
                    height={20}
                    className="size-5 object-contain"
                  />
                )}
                {label}
              </dt>
              <dd className="mt-2 text-3xl leading-9 font-semibold text-slate-900">{`${count}명`}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-label="지원자 목록">
        <div className="review-list-toolbar flex flex-wrap items-center justify-end gap-3 pb-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <FilterDropdown
              ariaLabel="제출 상태 필터"
              title="전체"
              value={query.status}
              options={STATUS_FILTER_OPTIONS}
              onChange={(status) => updateQuery({ status })}
            />
            <FilterDropdown
              ariaLabel="부문 필터"
              title="부문"
              value={query.track}
              options={TRACK_FILTER_OPTIONS}
              onChange={(track) => updateQuery({ track })}
            />
            <FilterDropdown
              ariaLabel="정렬"
              title={APPLICANT_SORT_LABELS.SUBMITTED_DESC}
              value={query.sort}
              options={SORT_OPTIONS}
              onChange={(sort) => updateQuery({ sort })}
            />
            <div className="review-search-group">
              <SearchInput
                ariaLabel="지원자 검색"
                placeholder="이름, 이메일, 학교, 전공"
                value={query.search}
                onChange={(search) => updateQuery({ search })}
              />
            </div>
          </div>
        </div>

        <div className="rounded-md border border-slate-200 bg-white">
          <div className="review-table-scroll">
            <table
              className="review-list-table w-full min-w-[922px] table-fixed text-xs"
              style={resize.tableStyle}
            >
              <colgroup>
                <col style={{ width: resize.widthOf('#') ?? '42px' }} />
                {COLUMNS.map((label) => (
                  <col
                    key={label}
                    style={{
                      width:
                        resize.widthOf(label) ?? `${(COLUMN_WEIGHTS[label] / TOTAL_WEIGHT) * 100}%`,
                    }}
                  />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <ResizableTh
                    scope="col"
                    resize={resize}
                    columnId="#"
                    label="#"
                    isFixedWidth
                    className="px-4 py-3 text-left"
                  />
                  {COLUMNS.map((label) => (
                    <ResizableTh
                      key={label}
                      scope="col"
                      resize={resize}
                      columnId={label}
                      label={label}
                      className="px-4 py-3 text-left"
                    />
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((applicant, rowIndex) => (
                  <tr
                    key={applicant.id}
                    tabIndex={0}
                    aria-label={`${displayValue(applicant.name)} 지원서 상세`}
                    onClick={() => setDetail(applicant)}
                    onKeyDown={openRowOnKey(() => setDetail(applicant))}
                    onFocus={centerRowOnKeyboardFocus}
                    className="cursor-pointer"
                  >
                    <td className="px-4">{rowIndex + 1}</td>
                    <td className="px-4 font-semibold">
                      <FadeOverflowText text={displayValue(applicant.name)} />
                    </td>
                    <td className="px-4">
                      <ValueText value={applicant.track ? TRACK_LABELS[applicant.track] : '-'} />
                    </td>
                    <td className="px-4">
                      <ValueText value={displayValue(applicant.university)} />
                    </td>
                    <td className="px-4">
                      <ValueText value={displayValue(applicant.major)} />
                    </td>
                    <td className="px-4 text-right">
                      <ValueText value={displayValue(applicant.last_semester)} />
                    </td>
                    <td className="px-4">
                      <ValueText value={displayValue(applicant.graduation_date)} />
                    </td>
                    <td className="px-4 whitespace-nowrap">
                      <ValueText
                        value={
                          applicant.submitted_at ? dateTimeTextOf(applicant.submitted_at) : '-'
                        }
                      />
                    </td>
                    <td className="px-4">{APPLICATION_STATUS_LABELS[applicant.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!isFirstLoad && rows.length === 0 && (
            <div role="status" className="flex flex-col items-center gap-3 p-8 text-sm">
              {applicants.length === 0 ? (
                <p>등록된 지원자가 없습니다.</p>
              ) : (
                <p>조건에 맞는 지원자가 없습니다.</p>
              )}
            </div>
          )}
        </div>
      </section>

      {detail && (
        <ApplicantDetailModal
          applicant={detail}
          fetchAnswers={fetchAnswers}
          onClose={() => setDetail(null)}
          onMissing={handleMissing}
          onEvaluate={onEvaluate}
        />
      )}
    </div>
  );
}
