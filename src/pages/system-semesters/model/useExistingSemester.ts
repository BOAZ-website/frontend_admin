import { useEffect, useState } from 'react';
import { MAX_VOID_WEEKS } from '@/entities/cohort/model/schedule';

import {
  cancelEnrollment,
  createEnrollment,
  setWeekVoid,
  updateEnrollment,
} from '@/entities/cohort/api/seasonApi';
import type {
  CommonWeekDto,
  RosterEntryDto,
  RosterKind,
  SemesterHalf,
} from '@/entities/cohort/model/dto';
import type { Season, SeasonInfo, SeasonWeek } from '@/entities/cohort/model/season';
import type { MemberSummary } from '@/entities/club-member/model/types';
import { useSeasonRoster } from '@/entities/cohort/model/useSeasonRoster';
import { useSeasonSchedule } from '@/entities/cohort/model/useSeasonSchedule';
import { alertApiError } from '@/shared/lib/alertApiError';
import { addDaysIso } from '@/shared/lib/calendar';
import { monthDayOf } from '@/shared/lib/date';
import { registerLeaveGuard } from '@/shared/lib/leaveGuard';

import { mergeRowDraft, type RosterRowDraft } from './roster';
import {
  commonWeeksOfForm,
  displayWeekNoOf,
  formFromSchedule,
  firstErrorField,
  focusField,
  SCHEDULE_FIELDS,
  scheduleFieldErrors,
  scheduleFieldId,
  type ScheduleField,
  type ScheduleFieldErrors,
  SEMESTER_NAME_PATTERN,
  semesterHalfError,
  shownFieldErrors,
  type ScheduleForm,
} from './scheduleForm';

export { MAX_VOID_WEEKS };

/** 진행 예정 반기에서 기간·시작일 말고 더 고치는 값(ATT-04). */
export interface SeasonBasics {
  name: string;
  half: SemesterHalf;
  scoreRuleSetId: number | null;
  /** ADV 팀장 입력 시작 주차(ADV 활동 주차 번호). null이면 팀장 입력을 열지 않는다. */
  advLeaderEntryWeekNo: number | null;
}

/** 지금 보내고 있는 요청. 요청 중에는 입력과 다른 버튼을 막는다(R7-8). */
type Pending = 'schedule' | 'roster' | 'status' | 'void';

/** 반기 하나를 보고 고치는 화면 상태: 일정·명단 초안, 진행 중인 주차, 처리 함수. */
export interface ExistingSemesterState {
  /** 보여 줄 일정(초안이 있으면 초안). 읽는 중이면 null. */
  form: ScheduleForm | null;
  scheduleError: Error | null;
  reloadSchedule: () => void;
  /** 일정 칸 아래에 보일 오류. 손대지 않은 칸은 저장을 누르기 전까지 숨긴다. */
  scheduleErrors: ScheduleFieldErrors;
  isScheduleReadOnly: boolean;
  /** 기간·1주차 시작일을 고칠 수 없는 반기다(진행 중·종료). 기수·일정을 요약 표로 보인다. */
  isScheduleLocked: boolean;
  /**
   * 휴강을 고칠 수 없다: 종료 반기, 요청 중, 저장하지 않은 기간·시작일 변경이 있을 때
   * (휴강은 서버에 저장된 기간의 주차로 바로 저장하므로 기간을 먼저 저장해야 한다).
   */
  isVoidReadOnly: boolean;
  /** 공통 주차 휴강을 넣거나 뺀다: 확인을 받은 뒤 바로 저장한다(ATT-09). */
  handleChangeVoidWeek: (weekNo: number, isVoid: boolean) => void;
  /** 확인 창 없이 휴강을 바로 저장한다. 화면에서 영향 건수를 보여 주고 확인받은 뒤 부른다(ATT-09). */
  saveVoidWeek: (weekId: number, isVoid: boolean) => Promise<boolean>;
  /**
   * 학기 종료일을 7일 늘려 공통 주차를 맨 뒤에 하나 더하고 바로 저장한다. 기간은 진행 예정 반기만 바꿀 수 있어(ATT-04)
   * 진행 예정이 아니거나 저장하지 않은 일정 변경이 있으면 null이다.
   */
  addTermWeek: (() => Promise<boolean>) | null;
  /** 저장된 반기 상세(ATT-02). 읽는 중이면 null. */
  info: SeasonInfo | null;
  /** 저장된 공통 주차(ATT-08). 읽는 중이면 null. */
  weeks: SeasonWeek[] | null;
  /** 일정·명단을 고칠 수 있는 반기다(진행 예정·진행). 종료 반기는 저장 버튼을 그리지 않는다. */
  isEditable: boolean;
  isScheduleDirty: boolean;
  /** 저장된 명단. 읽는 중이면 null. */
  savedMembers: RosterEntryDto[] | null;
  rosterError: Error | null;
  reloadRoster: () => void;
  excludedIds: ReadonlySet<string>;
  isRosterReadOnly: boolean;
  /** 진행 반기 명단은 「수정」을 눌러야 고친다. 그 버튼을 보일지(진행 반기이고 아직 고치는 중이 아님). */
  canStartRosterEdit: boolean;
  /** 진행 반기 명단을 고치는 중(「취소」를 보인다). */
  isRosterEditing: boolean;
  handleStartRosterEdit: () => void;
  handleCancelRosterEdit: () => void;
  /** 이 반기의 점수 규칙 버전. 읽는 중이거나 없으면 null. */
  appliedRule: { id: number; name: string } | null;
  appliedRuleError: Error | null;
  /** 진행 예정 반기의 이름·상하반기·점수 규칙·ADV 팀장 입력 시작 주차(초안이 있으면 초안). 읽는 중이면 null. */
  basics: SeasonBasics | null;
  basicsErrors: { name?: string; half?: string };
  handleChangeBasics: (patch: Partial<SeasonBasics>) => void;
  /** ADV 팀장 입력 시작 주차로 고를 수 있는 ADV 활동 주차 번호와 지금 가리키는 날짜. */
  advEntryWeekOptions: { weekNo: number; label: string }[];
  /** 저장된 명단 줄에서 고친(아직 저장하지 않은) 구분·병행·비고. userId별. */
  rowDrafts: ReadonlyMap<string, RosterRowDraft>;
  handleChangeRow: (userId: string, patch: RosterRowDraft) => void;
  isDirty: boolean;
  pending: Pending | null;
  handleChangeSchedule: (form: ScheduleForm) => void;
  handleBlurScheduleField: (field: ScheduleField) => void;
  handleSaveSchedule: () => void;
  handleToggleExcluded: (userId: string) => void;
  /** 고른 사람을 명단에 바로 저장한다(ATT-19, 한 명씩). 모두 저장했으면 true. */
  handleAddMembers: (members: readonly MemberSummary[]) => Promise<boolean>;
  handleSaveRoster: () => void;
}

/**
 * 휴강을 바꾸기 전 확인 문구: 주차마다 한 줄. 서버에 묻지 않고 화면의 주차로 만든다(취소하면 요청을 보내지 않는다).
 * 출결 기록은 지우지 않고 점수 계산에서만 빼거나 다시 넣는다(ATT-09).
 */
function voidSaveConfirmMessage(
  changes: readonly { weekNo: number; isVoid: boolean }[],
  weekOf: (weekNo: number) => CommonWeekDto | undefined,
  weekLabelOf: (weekNo: number) => number,
): string {
  const lines = changes.map(({ weekNo, isVoid }) => {
    const week = weekOf(weekNo);
    const dates = week ? `(${monthDayOf(week.startDate)} ~ ${monthDayOf(week.endDate)})` : '';
    return `${weekLabelOf(weekNo)}주차${dates} ${isVoid ? '휴강' : '휴강 해제'}`;
  });
  return `휴강을 저장할까요?\n${lines.join('\n')}`;
}

interface UseExistingSemesterOptions {
  season: Season;
  onChanged: () => void;
}

/**
 * 진행 예정 반기는 모든 설정을 고친다. 진행 반기는 명단(병행 정보, 수료 기수 추가)과 휴강 주차만 고치고,
 * 종료 반기는 조회만 한다(서버도 409로 막는다). 저장 실패는 알리고 초안은 그대로 둔다(R10-4).
 */
export function useExistingSemester({
  season,
  onChanged,
}: UseExistingSemesterOptions): ExistingSemesterState {
  const { name } = season;
  const isLocked = season.status !== 'DRAFT';
  const isEditable = season.status !== 'ARCHIVED';
  const scheduleState = useSeasonSchedule(season.id);
  const rosterState = useSeasonRoster(season.id);
  const saved = scheduleState.data;
  const [draftForm, setDraftForm] = useState<ScheduleForm | null>(null);
  const [draftBasics, setDraftBasics] = useState<SeasonBasics | null>(null);
  const [rowDrafts, setRowDrafts] = useState<ReadonlyMap<string, RosterRowDraft>>(new Map());
  const [draftExcludedIds, setDraftExcludedIds] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState<Pending | null>(null);
  // 진행 반기 명단은 평소에는 보기만 하고, 「수정」을 누른 동안만 고친다(진행 예정 반기는 늘 고친다).
  const [isRosterEditing, setIsRosterEditing] = useState(false);
  const isActive = season.status === 'ACTIVE';
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [isAttempted, setIsAttempted] = useState(false);

  const isScheduleDirty = draftForm !== null || draftBasics !== null;
  const isDirty = isScheduleDirty || rowDrafts.size > 0 || draftExcludedIds.size > 0;
  useEffect(
    () =>
      isDirty
        ? registerLeaveGuard(() =>
            window.confirm(`${name}의 저장하지 않은 변경을 버리고 나갈까요?`),
          )
        : undefined,
    [isDirty, name],
  );

  const isScheduleReadOnly = !isEditable || pending !== null;
  const form = draftForm ?? (saved && formFromSchedule(saved.schedule));
  const fieldErrors = form && !isLocked ? scheduleFieldErrors(form) : {};
  const basics: SeasonBasics | null =
    draftBasics ??
    (saved && {
      name: saved.info.name,
      half: saved.info.half,
      scoreRuleSetId: saved.info.scoreRuleSet?.id ?? null,
      advLeaderEntryWeekNo: saved.info.advLeaderEntryWeekNo,
    });
  const basicsErrors = {
    ...(basics && !SEMESTER_NAME_PATTERN.test(basics.name) && { name: '26-2처럼 입력하세요' }),
    ...(basics && { half: semesterHalfError(basics.half, basics.name) }),
  };
  const hasBasicsError = basicsErrors.name !== undefined || basicsErrors.half !== undefined;
  // ADV 팀장 입력 시작 주차는 ADV 활동 주차 중에서 고른다. 번호는 휴강을 건너뛴 ADV 주차(ATT-08)다.
  const advEntryWeekOptions = (saved?.weeks ?? []).flatMap((week) => {
    const no = week.activityWeekNos.ADV;
    return no === null
      ? []
      : [
          {
            weekNo: no,
            label: `${no}주차 (${monthDayOf(week.startDate)} ~ ${monthDayOf(week.endDate)})`,
          },
        ];
  });
  const weekIdOf = (weekNo: number) => saved?.weeks.find((week) => week.weekNo === weekNo)?.weekId;
  const saveVoid = async (weekNo: number, isVoid: boolean) => {
    const weekId = weekIdOf(weekNo);
    if (weekId === undefined)
      throw new Error(`${weekNo}주차를 찾지 못했습니다. 다시 불러와 주세요.`);
    await setWeekVoid(weekId, isVoid);
  };
  const savedMembers = rosterState.members;
  const savedVoidWeekNos = form?.voidWeekNos ?? [];
  // 확인 창의 주차 번호는 휴강 목록과 같이 BASE·ADV 1주차부터 센 번호로 보인다.
  const weekLabelOf = (weekNo: number) =>
    form ? (displayWeekNoOf(form, weekNo) ?? weekNo) : weekNo;
  const commonWeeks = form ? commonWeeksOfForm(form) : [];
  const weekOf = (weekNo: number) => commonWeeks.find((week) => week.weekNo === weekNo);

  // 명단에 더할 사람의 구분: 반기의 BASE·ADV 기수면 그 구분, 그 밖은 수료 기수(ATT-82 자동 명단과 같은 기준).
  const kindOf = (term: number): RosterKind =>
    term === season.baseTerm ? 'BASE' : term === season.advTerm ? 'ADV' : 'EXTRA';

  const run = async (kind: Pending, work: () => Promise<unknown>): Promise<boolean> => {
    setPending(kind);
    try {
      await work();
    } catch (error) {
      alertApiError(error);
      return false;
    } finally {
      setPending(null);
    }
    onChanged();
    return true;
  };

  return {
    form,
    scheduleError: scheduleState.error,
    reloadSchedule: scheduleState.reload,
    scheduleErrors: shownFieldErrors(fieldErrors, touched, isAttempted),
    isScheduleReadOnly,
    isScheduleLocked: isLocked,
    // 휴강은 서버에 저장된 기간의 주차로 바로 저장하므로, 저장하지 않은 기간 변경이 있으면 막는다.
    isVoidReadOnly: !isEditable || pending !== null || draftForm !== null,
    handleChangeVoidWeek: (weekNo, isVoid) => {
      if (savedVoidWeekNos.includes(weekNo) === isVoid) return;
      if (isVoid && savedVoidWeekNos.length >= MAX_VOID_WEEKS) return;
      // 확인을 먼저 받는다. 취소하면 서버에 아무 요청도 보내지 않는다.
      if (!window.confirm(voidSaveConfirmMessage([{ weekNo, isVoid }], weekOf, weekLabelOf)))
        return;
      void run('void', async () => {
        await saveVoid(weekNo, isVoid);
        scheduleState.reload();
      });
    },
    saveVoidWeek: (weekId, isVoid) =>
      run('void', async () => {
        await setWeekVoid(weekId, isVoid);
        scheduleState.reload();
      }),
    addTermWeek:
      season.status === 'DRAFT' && saved && !isScheduleDirty
        ? () => {
            const { vacation, term } = formFromSchedule(saved.schedule);
            return run('schedule', () =>
              scheduleState.save({
                vacation,
                term: { ...term, endDate: addDaysIso(term.endDate, 7) },
              }),
            );
          }
        : null,
    info: saved?.info ?? null,
    weeks: saved?.weeks ?? null,
    isEditable,
    isScheduleDirty,
    savedMembers,
    rosterError: rosterState.error,
    reloadRoster: rosterState.reload,
    excludedIds: draftExcludedIds,
    isRosterReadOnly: !isEditable || (isActive && !isRosterEditing),
    canStartRosterEdit: isActive && !isRosterEditing,
    isRosterEditing: isActive && isRosterEditing,
    handleStartRosterEdit: () => setIsRosterEditing(true),
    handleCancelRosterEdit: () => {
      const hasChanges = draftExcludedIds.size > 0 || rowDrafts.size > 0;
      if (hasChanges && !window.confirm('바꾼 명단을 버리고 수정을 끝낼까요?')) return;
      setDraftExcludedIds(new Set());
      setRowDrafts(new Map());
      setIsRosterEditing(false);
    },
    appliedRule: saved?.info.scoreRuleSet ?? null,
    appliedRuleError: scheduleState.error,
    basics,
    basicsErrors: shownFieldErrors(basicsErrors, touched, isAttempted),
    handleChangeBasics: (patch) => basics && setDraftBasics({ ...basics, ...patch }),
    advEntryWeekOptions,
    rowDrafts,
    handleChangeRow: (userId, patch) => {
      const member = savedMembers?.find((m) => m.userId === userId);
      if (!member) return;
      const draft = mergeRowDraft(member, rowDrafts.get(userId), patch);
      const next = new Map(rowDrafts);
      if (draft) next.set(userId, draft);
      else next.delete(userId);
      setRowDrafts(next);
    },
    isDirty,
    pending,
    handleChangeSchedule: setDraftForm,
    handleBlurScheduleField: (field) => {
      if (!touched.has(field)) setTouched(new Set([...touched, field]));
    },
    handleSaveSchedule: () => {
      if (!draftForm && !draftBasics) return;
      const first = firstErrorField(fieldErrors, SCHEDULE_FIELDS);
      if (first || hasBasicsError) {
        setIsAttempted(true);
        if (first) focusField(scheduleFieldId(first));
        return;
      }
      void run('schedule', () =>
        scheduleState.save({
          ...(draftForm && {
            vacation: draftForm.vacation,
            term: draftForm.term,
            activityStarts: draftForm.starts,
          }),
          ...(draftBasics && {
            name: draftBasics.name,
            half: draftBasics.half,
            advLeaderEntryWeekNo: draftBasics.advLeaderEntryWeekNo,
            ...(draftBasics.scoreRuleSetId !== null && {
              scoreRuleSetId: draftBasics.scoreRuleSetId,
            }),
          }),
        }),
      ).then((isSaved) => {
        if (!isSaved) return;
        setDraftForm(null);
        setDraftBasics(null);
      });
    },
    handleToggleExcluded: (userId) => {
      const next = new Set(draftExcludedIds);
      if (!next.delete(userId)) next.add(userId);
      setDraftExcludedIds(next);
    },
    handleAddMembers: (members) =>
      // shortcut: 등록 API가 한 명씩 받아(ATT-19) 차례로 보낸다. 백엔드가 여러 명을 한 번에 받게 바뀌면 이 반복을 그 요청 하나로 바꾼다.
      // 한 사람이 실패해도 나머지는 계속 보낸다. 저장된 사람은 명단을 다시 읽으면 체크에서 빠지고, 실패한 사람만 체크가 남는다.
      // 첫 실패의 오류를 알리고, 한 명이라도 저장됐으면 상위 화면에도 바뀐 것을 알린다. 병행·비고는 저장 뒤 명단 편집(ATT-21)에서 정한다.
      run('roster', async () => {
        let firstError: unknown = null;
        let savedCount = 0;
        for (const member of members) {
          const kind = kindOf(member.term);
          try {
            await createEnrollment(
              season.id,
              member.id,
              kind === 'EXTRA' ? 'COMPLETED' : kind,
              null,
              { menmenJoined: true, note: null },
            );
            savedCount += 1;
          } catch (error) {
            firstError ??= error;
          }
        }
        rosterState.reload();
        if (firstError === null) return;
        if (savedCount > 0) onChanged();
        throw firstError;
      }),
    handleSaveRoster: () => {
      if (!savedMembers) return;
      // 명단 API는 한 줄씩 받는다(ATT-19·21·22). 저장한 줄은 바로 초안에서 지워, 중간에 실패해도
      // 저장하지 못한 줄만 남기고 다시 누르면 그 줄만 다시 보낸다.
      void run('roster', async () => {
        try {
          for (const member of savedMembers.filter((m) => draftExcludedIds.has(m.userId))) {
            await cancelEnrollment(member.enrollmentId ?? 0, member.version ?? 0);
            setDraftExcludedIds((ids) => new Set([...ids].filter((id) => id !== member.userId)));
            // 뺀 사람의 고친 값은 더 보낼 곳이 없다.
            setRowDrafts((drafts) => {
              const next = new Map(drafts);
              next.delete(member.userId);
              return next;
            });
          }
          for (const [userId, draft] of rowDrafts) {
            const member = savedMembers.find((m) => m.userId === userId);
            if (!member || draftExcludedIds.has(userId)) continue;
            await updateEnrollment(member.enrollmentId ?? 0, member.version ?? 0, {
              ...(draft.kind && { seasonRole: draft.kind === 'EXTRA' ? 'COMPLETED' : draft.kind }),
              ...(draft.parallelTrack !== undefined && { parallelTrack: draft.parallelTrack }),
              ...(draft.note !== undefined && { note: draft.note?.trim() || null }),
            });
            setRowDrafts((drafts) => {
              const next = new Map(drafts);
              next.delete(userId);
              return next;
            });
          }
        } finally {
          rosterState.reload();
        }
      }).then((isSaved) => {
        if (isSaved) setIsRosterEditing(false);
      });
    },
  };
}
