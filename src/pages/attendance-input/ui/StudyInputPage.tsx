import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import type {
  LeaderStudyGroup,
  LeaderStudyRound,
  StudyEntryRow,
  StudyEntryStatus,
} from '@/entities/attendance/api/studyLeaderApi';
import { EditToggleButton } from '@/entities/attendance/ui/EditToggleButton';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { WeekHeading } from '@/entities/attendance/ui/WeekHeading';
import { getCurrentTrackLabel, getTrackLabel, groupByTrack } from '@/entities/track/model/track';
import { isApiError } from '@/shared/api/apiError';
import { alertApiError } from '@/shared/lib/alertApiError';
import { formatFileSize } from '@/shared/lib/file';
import { confirmLeave, registerLeaveGuard } from '@/shared/lib/leaveGuard';
import { DatePickerField } from '@/shared/ui/DatePickerField';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { PdfPreviewModal } from '@/shared/ui/PdfPreviewModal';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { PageLoadingBody, PageLoadingState } from '@/shared/ui/status/PageLoadingState';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import {
  BODY_CELL,
  HEAD_ROW,
  NAME_CELL,
  pairRowClass,
  TEXT_BODY,
} from '@/shared/ui/table/tableStyles';
import { INDEX_WIDTH } from '@/shared/ui/table/columnWidths';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';
import { useToast } from '@/shared/ui/useToast';

import { useStudyInputData, type StudyInputState } from '../model/useStudyInputData';
import { PdfSlot, PhotoLightbox, PhotoSlot } from './EvidenceSlots';
import {
  CancelEditButton,
  HostListHeader,
  InputPageHeader,
  InputSplitLayout,
  MemberTh,
  NumberTabBar,
  PanelHeader,
  StatusButtons,
  StatusText,
  SubmissionLabel,
  SubmitIconButton,
  TeamCard,
} from './InputPageParts';

/** 출결 선택지(서버의 allowed_statuses)의 글자와 버튼 색. */
const STUDY_STATUS: Record<StudyEntryStatus, { label: string; tone: AttendanceStatus }> = {
  PRESENT: { label: '출석', tone: 'present' },
  ABSENT_STUDY: { label: '결석', tone: 'absent' },
};
const ROW_LABEL: Record<StudyEntryRow, string> = {
  MENMEN: '멘멘',
  CHINBA: '친바',
  GENERAL: '일반',
};
const BLOCKED_LABEL: Record<string, string> = {
  WEEK_NOT_STARTED: '아직 시작하지 않은 주차입니다.',
  SEASON_WEEK_VOIDED: '휴강 주차입니다.',
  SUBMISSION_ALREADY_CONFIRMED: '이미 승인된 출결입니다.',
  SEASON_NOT_ACTIVE: '진행 중인 반기가 아닙니다.',
  PERIOD_ENDED: '스터디 진행 기간이 끝났습니다.',
};

type MemberColumnId = 'index' | 'name' | 'year' | 'type' | 'status' | 'count';
/** 팀원 표를 처음 그릴 때의 열 너비(px). 누적 출석은 최소 폭이고 남는 폭을 채운다. */
const DEFAULT_COL_WIDTHS: Record<MemberColumnId, number> = {
  index: INDEX_WIDTH,
  name: 110,
  year: 75,
  type: 64,
  status: 150,
  count: 120,
};

interface FileDraft {
  file: File;
  /** 미리 보기용 주소(URL.createObjectURL). 바꾸거나 지울 때 풀어 준다. */
  url: string;
}

const draftOf = (file: File): FileDraft => ({ file, url: URL.createObjectURL(file) });
const releaseDraft = (draft: FileDraft | null) => {
  if (draft) URL.revokeObjectURL(draft.url);
};

/** 회차·스터디·기간을 바꾸면 입력 초안이 사라지므로, 제출하지 않은 입력이 있으면 먼저 묻는다. */
const moveAfterConfirm = (move: () => void) => {
  if (confirmLeave(move)) move();
};

interface StudyInputPageProps {
  title: string;
  /** 스터디 출결 입력 권한(ATTENDANCE_STUDY_ENTRY_OWN_GROUP_WRITE). 없으면 읽기만 한다. */
  canWrite: boolean;
  isHost: boolean;
  /** 현재 반기의 지금 기간. 처음 여는 방학/학기 탭에 쓴다. */
  currentPeriod: '방학' | '학기' | null;
  /** 현재 반기 기수. 부문 이름(28기부터 분석은 AI)을 정한다. */
  currentCohort: number | null;
}

/** 스터디 출결 입력 탭. ADV 출결 입력과 같은 모양으로 담당 스터디의 회차별 출결을 제출한다. */
export function StudyInputPage({
  title,
  canWrite,
  isHost,
  currentPeriod,
  currentCohort,
}: StudyInputPageProps) {
  const data = useStudyInputData(currentPeriod);
  const [isFullScreen, setIsFullScreen] = useState(false);
  /** 패널 머리에서 제출 상태와 버튼이 들어갈 자리. 회차 패널이 그려 넣는다. */
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const { groupsState, group, roundNo, roundState } = data;
  const selectPeriod: StudyInputState['selectPeriod'] = (next) => {
    if (next !== data.period) moveAfterConfirm(() => data.selectPeriod(next));
  };
  const selectGroup: StudyInputState['selectGroup'] = (next) => {
    if (next.group_id !== group?.group_id || (next.suggested_round_no ?? 1) !== roundNo)
      moveAfterConfirm(() => data.selectGroup(next));
  };
  const selectRound: StudyInputState['selectRound'] = (next) => {
    if (next !== roundNo) moveAfterConfirm(() => data.selectRound(next));
  };

  const header = (
    <InputPageHeader title={title} period={data.period} onPeriodChange={selectPeriod} />
  );

  if (!groupsState.data) {
    return (
      <PageLoadingState
        className="flex flex-col flex-1 h-full min-h-0 space-y-3 w-full"
        header={header}
        failure={toLoadFailure(groupsState.error)}
        onRetry={groupsState.reload}
        loadingMessage="담당 스터디를 불러오는 중입니다."
        errorMessage="담당 스터디를 불러오지 못했습니다."
      />
    );
  }

  const round = roundState.data;
  // HOST가 다른 기간에는 맡은 스터디가 있으면 지금 고른 기간에만 없다고 알린다.
  const hasOtherPeriodGroup = isHost && groupsState.data.length > 0;
  const emptyTitle = !isHost
    ? '등록된 스터디가 없습니다.'
    : hasOtherPeriodGroup
      ? `${data.period}에 담당 스터디가 없습니다.`
      : '담당 스터디가 없습니다.';
  // 확장하면 제목 줄을 숨기고 회차 줄은 패널 안에 둔다(출결 관리와 같음). 스터디가 없으면 축소 버튼도 없어 분할로 둔다.
  const isExpanded = isFullScreen && group !== null;
  const roundBar = (
    <NumberTabBar
      unit="회차"
      resetKey={`${data.period}:${group?.group_id ?? ''}`}
      activeId={roundNo ?? 0}
      onSelect={selectRound}
      items={Array.from({ length: group?.planned_sessions ?? 0 }, (_, index) => ({
        id: index + 1,
        label: `${index + 1}회차`,
        title: `${index + 1}회차`,
      }))}
    />
  );

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 space-y-3 w-full">
      {!isExpanded && header}

      {!isExpanded && roundBar}

      <InputSplitLayout
        isFullScreen={isExpanded}
        isPanelBoxed={group !== null}
        list={
          <StudyGroupList
            data={{ ...data, selectGroup }}
            isHost={isHost}
            currentCohort={currentCohort}
            emptyTitle={emptyTitle}
          />
        }
      >
        {group === null ? (
          <EmptyState
            variant="first"
            title={emptyTitle}
            description={
              !isHost
                ? '스터디 출결 관리에서 스터디를 생성하면 출결 입력을 시작할 수 있습니다.'
                : hasOtherPeriodGroup
                  ? undefined
                  : '담당 스터디가 있다면 운영지원팀에 문의하세요.'
            }
          />
        ) : (
          <>
            {/* 머리와 회차 줄은 회차가 바뀌어도 그대로 둔다. 다시 그리면 회차 버튼의 포커스와 스크롤이 사라진다. */}
            <PanelHeader
              title={group.name}
              isHost={isHost}
              isFullScreen={isExpanded}
              onToggleFullScreen={() => setIsFullScreen(!isFullScreen)}
            >
              <div ref={setHeaderSlot} className="contents" />
            </PanelHeader>
            {isExpanded && roundBar}
            {round && !roundState.isLoading ? (
              <StudyRoundPanel
                // 회차·제출 판이 바뀌면 입력 초안을 새로 시작한다.
                key={`${round.group.group_id}:${round.round_no}:${round.submission.version}`}
                round={round}
                canWrite={canWrite}
                headerSlot={headerSlot}
                onSubmit={data.submit}
                onConflict={roundState.reload}
              />
            ) : (
              <PageLoadingBody
                failure={roundState.isLoading ? null : toLoadFailure(roundState.error)}
                onRetry={roundState.reload}
                loadingMessage="회차 출결을 불러오는 중입니다."
                errorMessage="회차 출결을 불러오지 못했습니다."
              />
            )}
          </>
        )}
      </InputSplitLayout>
    </div>
  );
}

interface StudyGroupListProps {
  data: StudyInputState;
  isHost: boolean;
  currentCohort: number | null;
  emptyTitle: string;
}

/** 왼쪽 목록: 멘멘 스터디(방학만, 부문별), 일반 스터디. 스터디가 없는 묶음은 그리지 않는다. */
function StudyGroupList({ data, isHost, currentCohort, emptyTitle }: StudyGroupListProps) {
  const { visibleGroups, group: selected, period } = data;
  const isMenmen = (item: LeaderStudyGroup) => period === '방학' && item.study_kind === 'MENMEN';
  const menmenTrackGroups = groupByTrack(visibleGroups.filter(isMenmen)).filter(
    (trackGroup) => trackGroup.items.length > 0,
  );
  const generalGroups = visibleGroups.filter((item) => !isMenmen(item));
  const renderCard = (item: LeaderStudyGroup) => (
    <TeamCard
      key={item.group_id}
      title={item.name}
      isSelected={selected?.group_id === item.group_id}
      onSelect={() => data.selectGroup(item)}
    />
  );

  return (
    <>
      {isHost && <HostListHeader />}
      {visibleGroups.length === 0 ? (
        <EmptyState variant="group" title={emptyTitle} />
      ) : (
        <div className="space-y-5">
          {menmenTrackGroups.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="px-1 text-xs font-bold text-slate-500 select-none">멘멘 스터디</h3>
              <div className="space-y-4 pl-2">
                {menmenTrackGroups.map(({ track, items }) => (
                  <div key={track} className="space-y-2">
                    <h4 className="px-1 text-xs font-bold text-slate-500 select-none">
                      {currentCohort === null
                        ? getCurrentTrackLabel(track)
                        : getTrackLabel(track, currentCohort)}
                    </h4>
                    <div className="space-y-2.5">{items.map(renderCard)}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
          {generalGroups.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="px-1 text-xs font-bold text-slate-500 select-none">일반 스터디</h3>
              <div className="space-y-2.5">{generalGroups.map(renderCard)}</div>
            </section>
          )}
        </div>
      )}
    </>
  );
}

interface StudyRoundPanelProps {
  round: LeaderStudyRound;
  canWrite: boolean;
  /** 패널 머리의 제출 상태·버튼 자리(createPortal). */
  headerSlot: HTMLElement | null;
  onSubmit: StudyInputState['submit'];
  /** 다른 사람이 먼저 제출해 실패했을 때 최신 내용을 다시 읽는다. */
  onConflict: () => void;
}

/** 오른쪽 패널의 머리 아래 내용과 머리의 제출 상태: 활동 사진·PDF, 진행일 입력, 출결 표(머리글에 회차·진행일). */
function StudyRoundPanel({
  round,
  canWrite,
  headerSlot,
  onSubmit,
  onConflict,
}: StudyRoundPanelProps) {
  const initialStatuses = (): Partial<Record<string, StudyEntryStatus>> =>
    Object.fromEntries(
      round.members.flatMap((member) =>
        member.items.map(
          (item) => [`${member.enrollment_id}:${item.study_row}`, item.status] as const,
        ),
      ),
    );
  const [statusDraft, setStatusDraft] = useState(initialStatuses);
  const [heldOnDraft, setHeldOnDraft] = useState(round.suggested_held_on ?? '');
  const [photoDraft, setPhotoDraft] = useState<FileDraft | null>(null);
  const [pdfDraft, setPdfDraft] = useState<FileDraft | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [isPdfPreviewOpen, setIsPdfPreviewOpen] = useState(false);
  const { showToast, toastNode } = useToast();

  const groupName = round.group.name;
  const isMenmen = round.group.study_kind === 'MENMEN';
  const isGeneral = round.group.study_kind === 'GENERAL';
  const status = round.submission.status;
  const isWritable = canWrite && round.can_submit;
  // 처음 제출하기 전에는 바로 입력하고, 제출한 뒤에는 수정 모드(연필 버튼)에서만 고친다.
  const canEdit = isWritable && (status === null || isEditing);
  const blockedText = round.blocked_reason
    ? (BLOCKED_LABEL[round.blocked_reason] ?? round.blocked_reason)
    : null;
  const slots = round.members.flatMap((member) =>
    member.study_rows.map((row) => ({ key: `${member.enrollment_id}:${row}`, member, row })),
  );

  const savedStatuses = initialStatuses();
  const isDirty =
    photoDraft !== null ||
    pdfDraft !== null ||
    heldOnDraft !== (round.suggested_held_on ?? '') ||
    slots.some(({ key }) => statusDraft[key] !== savedStatuses[key]);
  // 제출하지 않은 입력이 있으면 새로고침·탭 닫기와 다른 메뉴·회차·스터디로 옮기기 전에 묻는다(R12-14).
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    const unregister = registerLeaveGuard(() =>
      window.confirm('제출하지 않은 스터디 출결을 버리고 이동할까요?'),
    );
    return () => {
      window.removeEventListener('beforeunload', warn);
      unregister();
    };
  }, [isDirty]);

  const photoUrl = photoDraft?.url ?? round.evidences.photo?.url ?? null;
  const pdfUrl = pdfDraft?.url ?? round.evidences.pdf?.url ?? null;
  const pdfName = pdfDraft?.file.name ?? (round.evidences.pdf ? 'PDF 자료' : null);
  const showPdf = isMenmen || round.pdf_required || round.evidences.pdf !== null;
  const showHeldOn = isGeneral || round.suggested_held_on !== null;
  const isHeldOnEditable = isGeneral && canEdit;
  // 고칠 수 있을 때는 표 위 입력칸에 보이므로 머리글에는 적지 않는다.
  const headHeldOn = isHeldOnEditable ? null : round.suggested_held_on;

  // 제출할 수 없는 이유. 없으면(null) 제출할 수 있다. 재제출 때는 이미 낸 사진·PDF를 그대로 쓴다.
  const submitBlock = !isWritable
    ? (blockedText ?? '제출할 수 없는 회차입니다.')
    : isSubmitting
      ? '제출 중입니다.'
      : slots.length === 0
        ? '제출할 스터디원이 없습니다.'
        : !slots.every(({ key }) => statusDraft[key])
          ? '모든 스터디원의 출결을 골라 주세요.'
          : isGeneral && !heldOnDraft
            ? '진행일을 입력해 주세요.'
            : !photoUrl
              ? '활동 사진을 등록해 주세요.'
              : round.pdf_required && !pdfUrl
                ? 'PDF 파일을 등록해 주세요.'
                : null;

  async function submit(): Promise<void> {
    if (submitBlock !== null) return;
    setIsSubmitting(true);
    try {
      await onSubmit(
        {
          version: round.submission.version,
          ...(isGeneral ? { held_on: heldOnDraft } : {}),
          // submitBlock이 모든 칸을 골랐는지 확인했으므로 빠지는 칸은 없다.
          items: slots.flatMap(({ key, member, row }) => {
            const value = statusDraft[key];
            return value
              ? [{ enrollment_id: member.enrollment_id, study_row: row, status: value }]
              : [];
          }),
        },
        photoDraft?.file ?? null,
        pdfDraft?.file ?? null,
      );
    } catch (cause) {
      alertApiError(cause);
      // 다른 사람이 먼저 제출했을 때만 다시 읽는다. 그 밖의 실패는 입력한 값을 그대로 둔다(R10-4).
      if (isApiError(cause, { code: 'OPTIMISTIC_LOCK_CONFLICT' })) onConflict();
    } finally {
      setIsSubmitting(false);
    }
  }

  function cancelEdit() {
    releaseDraft(photoDraft);
    releaseDraft(pdfDraft);
    setPhotoDraft(null);
    setPdfDraft(null);
    setStatusDraft(initialStatuses());
    setHeldOnDraft(round.suggested_held_on ?? '');
    setIsEditing(false);
  }

  const columnIds: MemberColumnId[] = isMenmen
    ? ['index', 'name', 'year', 'type', 'status', 'count']
    : ['index', 'name', 'year', 'status', 'count'];
  const resize = useColumnResize({
    columnIds,
    storageKey: 'boaz_table_columns:attendance-input-study-members',
  });
  const colWidth = (id: MemberColumnId) => resize.widthOf(id) ?? DEFAULT_COL_WIDTHS[id];
  const tableStyle = resize.tableStyle ?? {
    minWidth: columnIds.reduce((sum, id) => sum + DEFAULT_COL_WIDTHS[id], 0),
  };

  return (
    <>
      {headerSlot &&
        createPortal(
          isEditing ? (
            <CancelEditButton onClick={cancelEdit} />
          ) : (
            <>
              <SubmissionLabel
                label={
                  status === 'CONFIRMED'
                    ? '승인 완료'
                    : status === 'PENDING'
                      ? '승인 대기'
                      : '미제출'
                }
              />
              {status === null && canWrite && (
                <SubmitIconButton blockedReason={submitBlock} onClick={() => void submit()} />
              )}
            </>
          ),
          headerSlot,
        )}

      <div
        className={
          showPdf || showHeldOn ? 'flex w-full flex-col items-center gap-3 py-2' : 'contents'
        }
      >
        <PhotoSlot
          url={photoUrl}
          alt={`${groupName} ${round.round_no}회차 인증 사진`}
          isEditMode={canEdit && !isSubmitting}
          canChange={canEdit && !isSubmitting}
          emptyMessage={
            canEdit
              ? '사진을 등록해 주세요'
              : status === null && blockedText
                ? blockedText
                : '등록된 사진이 없습니다'
          }
          onSelect={(file) => {
            releaseDraft(photoDraft);
            setPhotoDraft(draftOf(file));
          }}
          // 이미 제출한 사진은 지울 수 없고 바꾸기만 한다(재제출 때 사진을 빼면 그대로 둔다).
          onRemove={
            photoDraft
              ? () => {
                  releaseDraft(photoDraft);
                  setPhotoDraft(null);
                }
              : undefined
          }
          onZoom={() => setIsLightboxOpen(true)}
        />

        {showPdf && (
          <PdfSlot
            url={pdfUrl}
            name={pdfName}
            size={pdfDraft ? formatFileSize(pdfDraft.file.size) : null}
            canChange={canEdit && !isSubmitting}
            emptyMessage={canEdit ? '파일을 업로드해 주세요' : '등록된 파일이 없습니다'}
            onSelect={(file) => {
              releaseDraft(pdfDraft);
              setPdfDraft(draftOf(file));
              showToast('PDF를 첨부했습니다. 제출해야 저장됩니다.');
            }}
            onRemove={
              pdfDraft
                ? () => {
                    releaseDraft(pdfDraft);
                    setPdfDraft(null);
                  }
                : undefined
            }
            onPreview={() => setIsPdfPreviewOpen(true)}
          />
        )}

        {isHeldOnEditable && (
          <div className="flex w-full max-w-[360px] items-center gap-3">
            <span className="shrink-0 text-sm text-slate-700">진행일</span>
            <DatePickerField
              ariaLabel="진행일"
              value={heldOnDraft}
              onChange={setHeldOnDraft}
              disabled={isSubmitting}
            />
          </div>
        )}
      </div>

      {round.members.length === 0 ? (
        <EmptyState
          variant="first"
          title="등록된 팀원이 없습니다."
          description="스터디 생성 시 선택한 스터디원 명단이 표시됩니다."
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
                  {isMenmen && (
                    <MemberTh id="type" label="유형" resize={resize} width={colWidth('type')} />
                  )}
                  <MemberTh
                    id="status"
                    label="출결"
                    resize={resize}
                    width={colWidth('status')}
                    heading={
                      <>
                        <WeekHeading
                          label={`${round.round_no}회차`}
                          date={headHeldOn ?? undefined}
                          isSpacious={false}
                        />
                        <span className="sr-only">출결</span>
                      </>
                    }
                  />
                  {/* 끌기 전에는 누적 출석이 남는 폭을 채운다(너비를 정하지 않음). */}
                  <MemberTh
                    id="count"
                    label="누적 출석"
                    isWide
                    resize={resize}
                    width={resize.widthOf('count')}
                    minWidth={DEFAULT_COL_WIDTHS.count}
                  >
                    {/* 연필로 수정을 시작하고, 수정 중에는 같은 자리의 체크로 저장한다. */}
                    {(isEditing || (status !== null && isWritable)) && (
                      <EditToggleButton
                        isInHeadCell
                        isEditing={isEditing}
                        doneLabel="저장"
                        blockedReason={isEditing ? submitBlock : null}
                        onClick={() => (isEditing ? void submit() : setIsEditing(true))}
                      />
                    )}
                    {/* 승인됐거나 기간이 지나 고칠 수 없으면 연필을 흐리게 두고 이유를 보인다. */}
                    {status !== null && canWrite && !isWritable && (
                      <EditToggleButton
                        isInHeadCell
                        isEditing={false}
                        doneLabel="저장"
                        blockedReason={blockedText ?? '수정할 수 없는 회차입니다.'}
                      />
                    )}
                  </MemberTh>
                </tr>
              </thead>
              {round.members.map((member, index) => {
                const name = displayNameOf(member.name, member.name_suffix);
                const rowSpan = member.study_rows.length;
                return (
                  <tbody
                    key={member.enrollment_id}
                    className="border-b border-slate-200 last:border-b-0 font-mono [&>tr+tr]:border-t [&>tr+tr]:border-slate-200"
                  >
                    {member.study_rows.map((row, rowIndex) => {
                      const key = `${member.enrollment_id}:${row}`;
                      const value = statusDraft[key];
                      const isFirstRow = rowIndex === 0;
                      return (
                        <tr key={key} className={pairRowClass(rowIndex, rowSpan)}>
                          {isFirstRow && (
                            <>
                              <td rowSpan={rowSpan} className={BODY_CELL}>
                                {index + 1}
                              </td>
                              <td rowSpan={rowSpan} className={NAME_CELL}>
                                <FadeOverflowText text={name} />
                              </td>
                              <td rowSpan={rowSpan} className={`${BODY_CELL} whitespace-nowrap`}>
                                {member.term}기
                              </td>
                            </>
                          )}
                          {isMenmen && (
                            <td className={`${BODY_CELL} font-sans whitespace-nowrap`}>
                              {ROW_LABEL[row]}
                            </td>
                          )}
                          <td className="relative px-2 py-1.5 text-center">
                            {canEdit ? (
                              <StatusButtons
                                value={value}
                                options={round.allowed_statuses.map((item) => ({
                                  value: item,
                                  ...STUDY_STATUS[item],
                                }))}
                                disabled={isSubmitting}
                                onSelect={(next) =>
                                  setStatusDraft((current) => ({ ...current, [key]: next }))
                                }
                              />
                            ) : (
                              <StatusText status={value ? STUDY_STATUS[value].tone : 'unmarked'} />
                            )}
                          </td>
                          {isFirstRow && (
                            <td
                              rowSpan={rowSpan}
                              className={`relative border-l border-slate-200 px-3 py-2 text-center font-normal ${TEXT_BODY} text-sm font-sans tabular-nums whitespace-nowrap`}
                            >
                              {member.present_count}회
                            </td>
                          )}
                        </tr>
                      );
                    })}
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
          caption={`${groupName} ${round.round_no}회차 출석 인증 사진`}
          onClose={() => setIsLightboxOpen(false)}
        />
      )}
      {isPdfPreviewOpen && pdfUrl && (
        <PdfPreviewModal
          key={pdfUrl}
          url={pdfUrl}
          name={pdfName ?? 'PDF 자료'}
          onClose={() => setIsPdfPreviewOpen(false)}
        />
      )}
      {toastNode}
    </>
  );
}
