import { useRef, useState } from 'react';

import { toLoadFailure } from '@/shared/lib/formatApiError';
import { useLoaded } from '@/shared/lib/useLoaded';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { FadeScrollRow } from '@/shared/ui/FadeScrollRow';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { RefreshButton } from '@/shared/ui/RefreshButton';
import { SearchInput } from '@/shared/ui/SearchInput';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import {
  displayValue,
  phoneText,
  REVIEW_SORT_LABELS,
  REVIEW_SORT_OPTIONS,
  type ReviewSort,
  TRACK_FILTER_OPTIONS,
} from '../model/applicantList';
import {
  type RegistrationResult,
  registrationRequestFailureOf,
  registrationResultsOf,
  registrationRows,
  registrationSummaryOf,
} from '../model/memberRegistration';
import {
  type ApplicantAnswerDto,
  type ApplicantEvaluationDto,
  type PromoteUsersRequest,
  type PromoteUsersResponse,
  type SubmittedApplicantDto,
  TRACK_LABELS,
  type TrackType,
} from '../model/types';
import { ApplicantDetailModal } from './ApplicantDetailModal';
import { centerRowOnKeyboardFocus, openRowOnKey } from './rowKeyboard';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

interface MemberRegistrationListProps {
  fetchApplicants: () => Promise<ApplicantEvaluationDto[]>;
  fetchAnswers: (applicantIdKey: string) => Promise<ApplicantAnswerDto[]>;
  /** 부원 등록 요청. 200이면 실패 목록을 돌려주고, 요청 자체가 실패하면 던진다. */
  promoteUsers: (request: PromoteUsersRequest) => Promise<PromoteUsersResponse>;
  /** 부원 등록 권한(MEMBER_PROMOTION_WRITE)이 있는지. 없으면 등록 버튼을 막고 이유를 보여 준다(R11-2). */
  canRegister: boolean;
}

// 서류 평가 목록 표(MyEvaluationList)와 같은 방식: 짧은 열은 고정 너비, 이메일·대학교·전공은 남는 너비를 나눠 쓴다.
// 긴 글자는 끝을 흐리게 지우고 마우스를 올리면 전체가 보인다.
const COLUMNS: {
  label: string;
  width?: string;
  value: (row: SubmittedApplicantDto) => string;
}[] = [
  { label: '이름', width: '96px', value: (row) => displayValue(row.name) },
  { label: '부문', width: '96px', value: (row) => TRACK_LABELS[row.track] },
  { label: '이메일', value: (row) => displayValue(row.email) },
  { label: '연락처', width: '128px', value: (row) => phoneText(row.phone) },
  { label: '생년월일', width: '104px', value: (row) => displayValue(row.birth_date) },
  { label: '대학교', value: (row) => displayValue(row.university) },
  { label: '전공', value: (row) => displayValue(row.major) },
];

const WAITING: RegistrationResult = { status: 'WAITING' };

/** 이 화면에서 등록을 마친 결과. 다음 등록 대상에서 뺀다. */
const isDone = (result?: RegistrationResult) =>
  result?.status === 'REGISTERED' || result?.status === 'ALREADY_MEMBER';

/**
 * 합격자 부원 등록. 등록하기 버튼은 아직 등록하지 않은 최종 합격자 전체를 한 번에 등록한다(행별·선택 등록 없음).
 * 부문 필터·검색은 표 보기에만 쓰고 등록 대상은 바꾸지 않는다. 등록 결과는 누른 뒤 뜨는 알림으로 알린다.
 */
export function MemberRegistrationList({
  fetchApplicants,
  fetchAnswers,
  promoteUsers,
  canRegister,
}: MemberRegistrationListProps) {
  const list = useLoaded('applicants', fetchApplicants);
  const resize = useColumnResize({
    columnIds: ['#', ...COLUMNS.map((column) => column.label)],
    storageKey: 'boaz_table_columns:member-registration',
  });
  const [track, setTrack] = useState<'ALL' | TrackType>('ALL');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<ReviewSort>('SUBMITTED_DESC');
  const [results, setResults] = useState<Record<number, RegistrationResult>>({});
  const [isRegistering, setIsRegistering] = useState(false);
  // 상태 반영 전에 버튼을 두 번 눌러도 요청이 한 번만 가게 한다.
  const registeringRef = useRef(false);
  const [detail, setDetail] = useState<ApplicantEvaluationDto | null>(null);

  const candidates = registrationRows(list.data ?? [], { track: 'ALL', search: '', sort });
  const rows = registrationRows(list.data ?? [], { track, search, sort });
  const isFirstLoad = list.isLoading && !list.data;
  // 등록 대상: 아직 부원이 아니고 이 화면에서도 등록을 마치지 않은 최종 합격자 전체.
  const targetIds = [
    ...new Set(
      candidates
        .filter((row) => !row.is_promoted_to_member && !isDone(results[row.user_id]))
        .map((row) => row.user_id),
    ),
  ];

  const handleRegister = async () => {
    const targets = targetIds;
    if (registeringRef.current || targets.length === 0) return;
    const names = targets
      .map((id) => displayValue(candidates.find((row) => row.user_id === id)?.name))
      .join(', ');
    if (
      !window.confirm(
        `아직 등록하지 않은 최종 합격자 ${targets.length}명을 부원으로 등록합니다.\n${names}\n\n등록하면 되돌릴 수 없습니다. 진행할까요?`,
      )
    ) {
      return;
    }
    registeringRef.current = true;
    setIsRegistering(true);
    const previous = results;
    const withStatus = (pick: (userId: number) => RegistrationResult) =>
      Object.fromEntries(targets.map((id) => [id, pick(id)]));
    setResults((current) => ({ ...current, ...withStatus(() => ({ status: 'REGISTERING' })) }));
    try {
      const next = registrationResultsOf(targets, await promoteUsers({ user_ids: targets }));
      setResults((current) => ({ ...current, ...next }));
      window.alert(registrationSummaryOf(next));
      list.reload();
    } catch (error) {
      const failure = registrationRequestFailureOf(error);
      setResults((current) => ({
        ...current,
        ...withStatus((id) =>
          failure.isUnknown ? { status: 'UNKNOWN' } : (previous[id] ?? WAITING),
        ),
      }));
      window.alert(failure.message);
    } finally {
      registeringRef.current = false;
      setIsRegistering(false);
    }
  };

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
    <section aria-label="합격자 목록">
      {/* 툴바: 오른쪽에 부문 필터·정렬·검색·새로고침 */}
      <div className="review-list-toolbar flex items-center justify-end gap-3 pb-3">
        <FadeScrollRow label="목록 필터" className="flex items-center gap-2 text-xs">
          <FilterDropdown
            ariaLabel="부문 필터"
            title="부문"
            value={track}
            options={TRACK_FILTER_OPTIONS}
            onChange={setTrack}
          />
          <FilterDropdown
            ariaLabel="정렬"
            title={REVIEW_SORT_LABELS.SUBMITTED_DESC}
            value={sort}
            options={REVIEW_SORT_OPTIONS}
            onChange={setSort}
          />
          <SearchInput
            ariaLabel="합격자 검색"
            placeholder="이름·이메일·학교·전공"
            value={search}
            onChange={setSearch}
          />
          <RefreshButton isLoading={list.isLoading} onClick={list.reload} />
        </FadeScrollRow>
      </div>

      <div className="rounded-md border border-slate-200 bg-white">
        {isFirstLoad ? (
          <p role="status" className="p-6 text-sm">
            합격자 목록을 불러오는 중입니다.
          </p>
        ) : (
          <>
            <ScrollTableBox>
              {/* review-register-table은 열 너비를 !important로 정해 끈 너비를 덮으므로, 끈 뒤에는 이 클래스를 뺀다. */}
              <table
                className={`review-list-table ${resize.tableStyle ? '' : 'review-register-table'} w-full min-w-[942px] table-fixed text-xs`}
                style={resize.tableStyle}
              >
                <colgroup>
                  <col style={{ width: resize.widthOf('#') ?? '42px' }} />
                  {COLUMNS.map((column) => (
                    <col
                      key={column.label}
                      style={{ width: resize.widthOf(column.label) ?? column.width }}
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
                    {COLUMNS.map((column) => (
                      <ResizableTh
                        key={column.label}
                        scope="col"
                        resize={resize}
                        columnId={column.label}
                        label={column.label}
                        className="px-4 py-3 text-left"
                      />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, rowIndex) => {
                    return (
                      <tr
                        key={row.id}
                        tabIndex={0}
                        onClick={() => setDetail(row)}
                        onKeyDown={openRowOnKey(() => setDetail(row))}
                        onFocus={centerRowOnKeyboardFocus}
                        className="cursor-pointer"
                      >
                        <td className="px-4">{rowIndex + 1}</td>
                        {COLUMNS.map((column, index) => (
                          <td
                            key={column.label}
                            className={`px-4 ${index === 0 ? 'font-semibold' : ''}`}
                          >
                            <FadeOverflowText text={column.value(row)} />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ScrollTableBox>

            {rows.length === 0 && (
              <p role="status" className="border-t border-slate-200 p-8 text-center text-sm">
                {candidates.length === 0
                  ? '등록할 최종 합격자가 없습니다.'
                  : '조건에 맞는 합격자가 없습니다.'}
              </p>
            )}
          </>
        )}

        {detail && (
          <ApplicantDetailModal
            applicant={detail}
            fetchAnswers={fetchAnswers}
            onClose={() => setDetail(null)}
            onMissing={handleMissing}
            withSubmittedAt
          />
        )}
      </div>

      {/* 등록 버튼은 표 상자 밖 오른쪽 아래에 늘 보인다. 권한이 없거나 등록할 사람이 없으면 누를 수 없다. */}
      {!isFirstLoad && (
        <div className="review-list-actions flex items-center justify-end gap-3 pt-3 text-xs">
          {!canRegister && (
            <span id="member-register-denied" className="text-slate-500">
              부원 등록 권한이 없습니다.
            </span>
          )}
          <button
            type="button"
            disabled={!canRegister || isRegistering || targetIds.length === 0}
            aria-describedby={canRegister ? undefined : 'member-register-denied'}
            onClick={() => void handleRegister()}
            className="px-4"
          >
            {isRegistering ? '등록 중…' : '등록하기'}
          </button>
        </div>
      )}
    </section>
  );
}
