import { useState } from 'react';

import type { AdvLeaderWeek } from '@/entities/attendance/api/advLeaderApi';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import { getTrackLabel, groupByTrack, trackLabelOf } from '@/entities/track/model/track';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { InlineLoadFailure } from '@/shared/ui/status/InlineLoadFailure';
import { PageLoadingBody, PageLoadingState } from '@/shared/ui/status/PageLoadingState';
import { INDEX_WIDTH } from '@/shared/ui/table/columnWidths';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { BODY_CELL, HEAD_ROW, NAME_CELL, ROW_CLASS } from '@/shared/ui/table/tableStyles';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import {
  ADV_ENTRY_STATUSES,
  ADV_STATUS,
  initialAdvStatuses,
  isAdvEntryTarget,
} from '../model/advEntry';
import {
  blockedTextOf,
  moveAfterConfirm,
  useDraftLeaveGuard,
  useFileDraft,
  useSubmitRequest,
} from '../model/submissionDraft';
import { type AdvInputState, useInputPageData } from '../model/useInputPageData';
import { PhotoLightbox } from './EvidenceSlots';
import {
  HostListHeader,
  InputPageHeader,
  InputSplitLayout,
  MemberTh,
  NumberTabBar,
  PanelHeader,
  StatusButtons,
  StatusText,
  TeamCard,
} from './InputPageParts';
import { SubmissionEditToggle, SubmissionHeader, SubmissionPhoto } from './SubmissionParts';

/** 팀원 표의 열 id. */
type MemberColumnId = 'index' | 'name' | 'year' | 'track' | 'status';
/** 팀원 표를 처음 그릴 때의 열 너비(px). 출결은 버튼이 깨지지 않는 최소 폭이고 남는 폭을 채운다. */
const DEFAULT_MEMBER_COL_WIDTHS: Record<MemberColumnId, number> = {
  index: INDEX_WIDTH,
  name: 110,
  year: 75,
  track: 85,
  status: 220,
};
const MEMBER_COLUMN_IDS: readonly MemberColumnId[] = ['index', 'name', 'year', 'track', 'status'];

/** 출결을 내지 않는 팀원(휴동, 병행 포기)의 회색 줄. */
const INACTIVE_ROW_CLASS =
  'h-12 cursor-default divide-x divide-slate-200 bg-slate-100 [&_td]:!text-slate-400 [&_td_*]:!text-slate-400';

/** 제출 시각(ISO, 한국 시각)을 `MM-DD HH:mm`으로. */
const formatSubmittedAt = (value: string) => value.slice(5, 16).replace('T', ' ');

// 미래 주차(진행 예정)로 옮기기 전에 브라우저 확인 창으로 한 번 묻는다.
const confirmFutureWeek = (weekNum: number) =>
  window.confirm(
    `${weekNum}주차는 아직 진행 전입니다. 출결 입력과 제출은 세션이 열린 뒤에 할 수 있습니다.\n이동할까요?`,
  );

/** 그사이 다시 제출됐거나 승인됐거나 팀원이 빠져 최신 내용을 읽어야 하는 오류. */
const CONFLICT_CODES = [
  'OPTIMISTIC_LOCK_CONFLICT',
  'SUBMISSION_ALREADY_CONFIRMED',
  'SUBMISSION_ITEM_NOT_MEMBER',
];

interface InputPageProps {
  title: string;
  isHost: boolean;
  /** HOST가 맡은 ADV 팀 id. 처음 고를 팀이다. 없으면 빈 문자열. */
  currentHostTeam: string;
  /** 현재 반기의 지금 기간. 처음 여는 방학/학기 탭에 쓴다. */
  currentPeriod: '방학' | '학기' | null;
  /** 현재 반기의 ADV 기수. 부문 이름을 정한다. */
  advTerm: number | null;
}

/** ADV Term 출결 입력 탭. 담당 팀의 주차별 출결을 제출한다. 스터디 출결 입력은 StudyInputPage가 맡는다. */
export function InputPage({
  title,
  isHost,
  currentHostTeam,
  currentPeriod,
  advTerm,
}: InputPageProps) {
  const data = useInputPageData(
    currentPeriod,
    isHost && currentHostTeam ? Number(currentHostTeam) : null,
  );
  const [isFullScreen, setIsFullScreen] = useState(false);
  /** 패널 머리에서 제출 상태와 버튼이 들어갈 자리. 주차 패널이 그려 넣는다. */
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const { entryState, period, team, week, visibleWeeks, weekState } = data;

  const selectPeriod: AdvInputState['selectPeriod'] = (next) => {
    if (next !== period) moveAfterConfirm(() => data.selectPeriod(next));
  };
  const selectTeam: AdvInputState['selectTeam'] = (next) => {
    if (next !== team?.id) moveAfterConfirm(() => data.selectTeam(next));
  };
  const selectWeek: AdvInputState['selectWeek'] = (next) => {
    const target = visibleWeeks.find((item) => item.weekId === next);
    if (!target || next === week?.weekId) return;
    if (target.status === 'UPCOMING' && !confirmFutureWeek(target.weekNum)) return;
    moveAfterConfirm(() => data.selectWeek(next));
  };

  if (!entryState.data) {
    return (
      <PageLoadingState
        className="flex flex-col flex-1 h-full min-h-0 space-y-3 w-full"
        header={
          <div className="flex min-h-7.5 items-center justify-between border-b border-slate-200/80 pb-3 gap-3 shrink-0">
            <h2 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
              <FadeOverflowText text={title} />
            </h2>
          </div>
        }
        failure={toLoadFailure(entryState.error)}
        onRetry={entryState.reload}
        loadingMessage="출결 정보를 불러오는 중입니다."
        errorMessage="출결 정보를 불러오지 못했습니다."
      />
    );
  }

  const { teams, canWrite } = entryState.data;
  const leaderWeek = weekState.data;
  // 읽어 둔 값이 있는데 다시 읽기에 실패했으면 화면의 값이 옛 값일 수 있다.
  const reloadFailure = leaderWeek && !weekState.isLoading ? toLoadFailure(weekState.error) : null;
  // 확장하면 제목 줄을 숨기고 주차 줄은 패널 안에 둔다(출결 관리와 같음). 팀이 없으면 축소 버튼도 없어 분할로 둔다.
  const isExpanded = isFullScreen && team !== null;
  const weekBar = (
    <NumberTabBar
      unit="주차"
      resetKey={period}
      activeId={week?.weekId ?? 0}
      onSelect={selectWeek}
      items={visibleWeeks.map((item) => ({
        id: item.weekId,
        label: item.label,
        isBlocked: item.isBlocked,
        isVoid: item.isVoid,
        isFuture: item.status === 'UPCOMING',
        title: item.isBlocked
          ? `${item.label}는 ADV 출결 관리 탭에서 입력합니다`
          : item.status === 'UPCOMING'
            ? `${item.label} (진행 예정)`
            : item.label,
      }))}
    />
  );

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 space-y-3 w-full">
      {reloadFailure && (
        <InlineLoadFailure
          failure={reloadFailure}
          title={
            data.isReloadAfterSubmit
              ? '제출은 완료됐지만 최신 출결을 불러오지 못했습니다.'
              : '최신 출결을 불러오지 못했습니다.'
          }
          onRetry={weekState.reload}
        />
      )}
      {!isExpanded && (
        <InputPageHeader title={title} period={period} onPeriodChange={selectPeriod} />
      )}

      {!isExpanded && weekBar}

      <InputSplitLayout
        isFullScreen={isExpanded}
        isPanelBoxed={team !== null}
        list={
          <>
            {isHost && <HostListHeader />}

            {teams.length === 0 ? (
              <EmptyState variant="group" title="등록된 팀이 없습니다." />
            ) : (
              <div className="space-y-4">
                {groupByTrack(teams).map(({ track, items }) =>
                  items.length === 0 ? null : (
                    <div key={track} className="space-y-2">
                      <div className="px-1 pt-1">
                        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                          {getTrackLabel(track, advTerm)}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {items.map((item) => (
                          <TeamCard
                            key={item.id}
                            isCompact
                            title={item.name}
                            subtitle={item.leaderName ? `팀장: ${item.leaderName}` : undefined}
                            isSelected={item.id === team?.id}
                            onSelect={() => selectTeam(item.id)}
                          />
                        ))}
                      </div>
                    </div>
                  ),
                )}
              </div>
            )}
          </>
        }
      >
        {team === null ? (
          <EmptyState
            variant="first"
            title="등록된 팀이 없습니다."
            description={
              isHost
                ? '배정된 담당 팀이 없습니다. 운영지원팀에 문의하세요.'
                : 'ADV 출결 관리에서 팀을 개설하면 출결 입력을 시작할 수 있습니다.'
            }
          />
        ) : (
          <>
            {/* 머리와 주차 줄은 주차가 바뀌어도 그대로 둔다. 다시 그리면 주차 버튼의 포커스와 스크롤이 사라진다. */}
            <PanelHeader
              title={team.name}
              isHost={isHost}
              isFullScreen={isExpanded}
              onToggleFullScreen={() => setIsFullScreen(!isFullScreen)}
            >
              <div ref={setHeaderSlot} className="contents" />
            </PanelHeader>
            {isExpanded && weekBar}
            {week === null ? (
              <EmptyState variant="first" title="등록된 주차가 없습니다." />
            ) : leaderWeek && !weekState.isLoading ? (
              <AdvWeekPanel
                // 팀·주차·제출 판이 바뀌면 입력 초안을 새로 시작한다.
                key={`${leaderWeek.group.group_id}:${leaderWeek.week.week_id}:${leaderWeek.submission.version}`}
                leaderWeek={leaderWeek}
                canWrite={canWrite}
                isStale={reloadFailure !== null}
                headerSlot={headerSlot}
                onSubmit={data.submit}
                onConflict={data.reloadAfterConflict}
              />
            ) : (
              <PageLoadingBody
                failure={weekState.isLoading ? null : toLoadFailure(weekState.error)}
                onRetry={weekState.reload}
                loadingMessage="출결 정보를 불러오는 중입니다."
                errorMessage="출결 정보를 불러오지 못했습니다."
              />
            )}
          </>
        )}
      </InputSplitLayout>
    </div>
  );
}

interface AdvWeekPanelProps {
  leaderWeek: AdvLeaderWeek;
  canWrite: boolean;
  /** 최신 값을 읽지 못했는지. 옛 값으로 제출하지 않게 막는다. */
  isStale: boolean;
  /** 패널 머리의 제출 상태·버튼 자리(createPortal). */
  headerSlot: HTMLElement | null;
  onSubmit: AdvInputState['submit'];
  /** 그사이 제출 상태가 바뀌어 실패했을 때 최신 내용을 다시 읽는다. */
  onConflict: () => void;
}

/** 오른쪽 패널의 머리 아래 내용과 머리의 제출 상태: 활동 사진, 출결 표. */
function AdvWeekPanel({
  leaderWeek,
  canWrite,
  isStale,
  headerSlot,
  onSubmit,
  onConflict,
}: AdvWeekPanelProps) {
  const { group, members, submission, evidences } = leaderWeek;
  const isWritable = canWrite && leaderWeek.can_submit;
  // 읽기만 하는 계정에는 내지 않은 출결을 출석으로 채워 보이지 않는다.
  const savedStatuses = initialAdvStatuses({ ...leaderWeek, can_submit: isWritable });
  const [statusDraft, setStatusDraft] = useState(savedStatuses);
  const [photoDraft, setPhotoDraft] = useFileDraft();
  const [isEditing, setIsEditing] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const { isSubmitting, send } = useSubmitRequest(CONFLICT_CODES, onConflict);

  // 처음 제출하기 전에는 바로 입력하고, 제출한 뒤에는 수정 모드(연필 버튼)에서만 고친다.
  const canEdit = isWritable && (submission.status === null || isEditing);
  const blockedText = blockedTextOf(leaderWeek.blocked_reason);
  const isTarget = (member: (typeof members)[number]) =>
    isAdvEntryTarget(member, leaderWeek.week.end_date);
  const targets = members.filter(isTarget);
  const options = ADV_ENTRY_STATUSES.filter((status) =>
    leaderWeek.allowed_statuses.includes(status),
  ).map((value) => ({ value, ...ADV_STATUS[value] }));

  const isDirty =
    photoDraft !== null ||
    targets.some(({ enrollment_id: id }) => statusDraft[id] !== savedStatuses[id]);
  useDraftLeaveGuard(isDirty, '제출하지 않은 ADV 출결을 버리고 이동할까요?');

  const photoUrl = photoDraft?.url ?? evidences.photo?.url ?? null;
  // 제출할 수 없는 이유. 없으면(null) 제출할 수 있다. 재제출 때는 이미 낸 사진을 그대로 쓴다.
  const submitBlock = !isWritable
    ? (blockedText ?? '제출할 수 없는 주차입니다.')
    : isSubmitting
      ? '제출 중입니다.'
      : isStale
        ? '최신 출결을 불러온 뒤 제출할 수 있습니다'
        : targets.length === 0
          ? '제출할 팀원이 없습니다.'
          : !targets.every((member) => statusDraft[member.enrollment_id])
            ? '모든 팀원의 출결을 골라 주세요.'
            : !photoDraft && !evidences.photo
              ? '활동 사진을 등록해 주세요.'
              : null;

  async function submit(): Promise<void> {
    if (submitBlock !== null) return;
    await send(() =>
      onSubmit(
        {
          version: submission.version,
          // submitBlock이 모든 팀원을 골랐는지 확인했으므로 빠지는 줄은 없다.
          items: targets.flatMap(({ enrollment_id }) => {
            const status = statusDraft[enrollment_id];
            return status ? [{ enrollment_id, status }] : [];
          }),
        },
        photoDraft?.file ?? null,
      ),
    );
  }

  function cancelEdit() {
    setPhotoDraft(null);
    setStatusDraft(savedStatuses);
    setIsEditing(false);
  }

  const resize = useColumnResize({
    columnIds: MEMBER_COLUMN_IDS,
    storageKey: 'boaz_table_columns:attendance-input-members',
  });
  /** 끌기 전 열 너비. 끈 뒤에는 useColumnResize의 너비를 쓴다. */
  const colWidth = (id: MemberColumnId) => resize.widthOf(id) ?? DEFAULT_MEMBER_COL_WIDTHS[id];
  // 끌기 전에는 기본 너비 합을 최소 폭으로 두고(출결 열이 남는 폭을 채움), 끈 뒤에는 열 너비 합으로 고정한다.
  const tableStyle = resize.tableStyle ?? {
    minWidth: MEMBER_COLUMN_IDS.reduce((sum, id) => sum + DEFAULT_MEMBER_COL_WIDTHS[id], 0),
  };
  const weekLabel = `${leaderWeek.week.week_no}주차`;

  return (
    <>
      <SubmissionHeader
        slot={headerSlot}
        status={submission.status}
        time={submission.submitted_at && formatSubmittedAt(submission.submitted_at)}
        isLate={submission.is_late === true}
        isEditing={isEditing}
        canWrite={canWrite}
        submitBlock={submitBlock}
        onCancelEdit={cancelEdit}
        onSubmit={() => void submit()}
      />

      {/* contents: 패널의 줄 간격(space-y)이 사진 칸 아래에 붙지 않게 한다. */}
      <div className="contents">
        <SubmissionPhoto
          draft={photoDraft}
          savedUrl={evidences.photo?.url ?? null}
          alt={`${group.name} ${weekLabel} 인증 사진`}
          canChange={canEdit && !isSubmitting}
          canEdit={canEdit}
          status={submission.status}
          blockedText={blockedText}
          onChange={setPhotoDraft}
          onZoom={() => setIsLightboxOpen(true)}
        />
      </div>

      {members.length === 0 ? (
        <EmptyState
          variant="first"
          title="등록된 팀원이 없습니다."
          description="팀 개설 시 등록된 팀원 명단이 표시됩니다."
        />
      ) : (
        <div className="w-full rounded-md border border-slate-200 bg-white overflow-hidden shadow-2xs">
          <ScrollTableBox className="select-none relative">
            <table className="w-full text-sm table-fixed border-collapse" style={tableStyle}>
              <thead className="bg-slate-100 select-none">
                <tr className={HEAD_ROW}>
                  <MemberTh id="index" label="#" resize={resize} width={colWidth('index')} />
                  <MemberTh id="name" label="이름" resize={resize} width={colWidth('name')} />
                  <MemberTh id="year" label="기수" resize={resize} width={colWidth('year')} />
                  <MemberTh id="track" label="부문" resize={resize} width={colWidth('track')} />
                  {/* 끌기 전에는 출결이 남는 폭을 채운다(너비를 정하지 않음). */}
                  <MemberTh
                    id="status"
                    label="출결"
                    isWide
                    resize={resize}
                    width={resize.widthOf('status')}
                    minWidth={DEFAULT_MEMBER_COL_WIDTHS.status}
                  >
                    <SubmissionEditToggle
                      status={submission.status}
                      isEditing={isEditing}
                      canWrite={canWrite}
                      isWritable={isWritable}
                      submitBlock={submitBlock}
                      lockedReason={blockedText ?? '수정할 수 없는 주차입니다.'}
                      onEdit={() => setIsEditing(true)}
                      onSubmit={() => void submit()}
                    />
                  </MemberTh>
                </tr>
              </thead>
              {members.map((member, index) => {
                const status = statusDraft[member.enrollment_id];
                const isActive = isTarget(member);
                return (
                  <tbody
                    key={member.enrollment_id}
                    className="border-b border-slate-200 last:border-b-0 font-mono [&>tr+tr]:border-t [&>tr+tr]:border-slate-200"
                  >
                    <tr className={isActive ? ROW_CLASS : INACTIVE_ROW_CLASS}>
                      <td className={BODY_CELL}>{index + 1}</td>
                      <td className={NAME_CELL}>
                        <FadeOverflowText text={displayNameOf(member.name, member.name_suffix)} />
                      </td>
                      <td className={`${BODY_CELL} whitespace-nowrap`}>{member.term}기</td>
                      <td className={`${BODY_CELL} font-sans whitespace-nowrap`}>
                        {trackLabelOf(group.track, member.term)}
                      </td>
                      <td className="relative px-2 py-1.5 text-center">
                        {canEdit && isActive ? (
                          <StatusButtons
                            value={status}
                            options={options}
                            disabled={isSubmitting}
                            onSelect={(next) =>
                              setStatusDraft((current) => ({
                                ...current,
                                [member.enrollment_id]: next,
                              }))
                            }
                          />
                        ) : (
                          <StatusText
                            status={status ? ADV_STATUS[status].tone : 'unmarked'}
                            label={status && ADV_STATUS[status].label}
                          />
                        )}
                      </td>
                    </tr>
                  </tbody>
                );
              })}
            </table>
          </ScrollTableBox>
        </div>
      )}

      {isLightboxOpen && photoUrl && (
        <PhotoLightbox
          url={photoUrl}
          caption={`${group.name} ${weekLabel} 출석 인증 사진`}
          onClose={() => setIsLightboxOpen(false)}
        />
      )}
    </>
  );
}
