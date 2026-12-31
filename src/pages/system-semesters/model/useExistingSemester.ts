import { useEffect, useRef, useState } from 'react';
import { MAX_VOID_WEEKS } from '@/entities/cohort/model/schedule';

import {
  cancelEnrollment,
  createEnrollments,
  enrollmentErrorMemberIds,
  fetchSeasonWeeks,
  setWeekVoid,
  updateEnrollment,
} from '@/entities/cohort/api/seasonApi';
import type {
  CommonWeekDto,
  RosterEntryDto,
  RosterKind,
  SemesterHalf,
} from '@/entities/cohort/model/dto';
import type {
  BaseWeekday,
  Season,
  SeasonInfo,
  SeasonPatch,
  SeasonWeek,
} from '@/entities/cohort/model/season';
import type { MemberSummary } from '@/entities/club-member/model/types';
import { useSeasonRoster } from '@/entities/cohort/model/useSeasonRoster';
import { useSeasonSchedule } from '@/entities/cohort/model/useSeasonSchedule';
import { alertApiError } from '@/shared/lib/alertApiError';
import { monthDayOf } from '@/shared/lib/date';
import type { ToastMessage } from '@/shared/ui/Toast';
import { registerLeaveGuard } from '@/shared/lib/leaveGuard';

import { mergeRowDraft, type RosterRowDraft } from './roster';
import {
  changedFieldsOf,
  commonWeeksOfForm,
  type DateTextErrorHandler,
  type DateTextErrors,
  displayWeekNoOf,
  formFromSchedule,
  firstErrorField,
  focusField,
  halfOfSemesterName,
  SCHEDULE_FIELDS,
  scheduleFieldErrors,
  scheduleFieldId,
  type ScheduleField,
  type ScheduleFieldErrors,
  SEMESTER_NAME_FORMAT_ERROR,
  SEMESTER_NAME_PATTERN,
  semesterHalfError,
  shownFieldErrors,
  type ScheduleForm,
  voidChangesOf,
} from './scheduleForm';

/** 진행 예정 반기에서 기간·시작일 말고 더 고치는 값(ATT-04). */
interface SeasonBasics {
  name: string;
  half: SemesterHalf;
  scoreRuleSetId: number | null;
  /** ADV 팀장 입력 시작 주차(ADV 활동 주차 번호). null이면 팀장 입력을 열지 않는다. */
  advLeaderEntryWeekNo: number | null;
  /** BASE 부문별 활동 요일. BASE·멘멘 진행일을 서버가 이 요일로 계산한다(ATT-04, DRAFT만). */
  baseWeekdays: readonly BaseWeekday[];
}

/** 지금 보내고 있는 요청. 요청 중에는 입력과 다른 버튼을 막는다(R7-8). */
type Pending = 'schedule' | 'roster' | 'status' | 'void';

/** 반기 하나를 보고 고치는 화면 상태: 일정·명단 초안, 진행 중인 주차, 처리 함수. */
export interface ExistingSemesterState {
  /** 보여 줄 일정(초안이 있으면 초안). 읽는 중이면 null. */
  form: ScheduleForm | null;
  scheduleError: Error | null;
  isScheduleLoading: boolean;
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
  /** 휴강으로 고른 주(월요일 날짜). 저장하지 않은 선택이 있으면 그 선택이다. 설정 탭과 일정 탭이 보이고, 고친 탭에서 저장한다. */
  voidDates: readonly string[];
  /** 고른 휴강을 초안에 넣는다. 저장 버튼으로 다른 설정과 함께 저장한다(ATT-09). */
  handleChangeVoidDates: (dates: readonly string[]) => void;
  /** 저장된 반기 상세(ATT-02). 읽는 중이면 null. */
  info: SeasonInfo | null;
  /** 저장된 공통 주차(ATT-08). 읽는 중이면 null. */
  weeks: SeasonWeek[] | null;
  /** 일정을 고칠 수 있다(진행 예정·진행 반기). 종료 반기이거나 최신 일정을 읽지 못했으면 false다. */
  isEditable: boolean;
  /** 설정(기간, 요일, 시작일, 이름, 운영)이나 휴강을 고쳤다. */
  isScheduleDirty: boolean;
  /** 저장된 명단. 읽는 중이면 null. */
  savedMembers: RosterEntryDto[] | null;
  rosterError: Error | null;
  isRosterLoading: boolean;
  reloadRoster: () => void;
  excludedIds: ReadonlySet<number>;
  isRosterReadOnly: boolean;
  /** 명단은 「편집」을 눌러야 고친다. 그 버튼을 보일지(종료 반기가 아니고 아직 고치는 중이 아님). */
  canStartRosterEdit: boolean;
  /** 명단을 고치는 중(「취소」를 보인다). */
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
  /**
   * 입력 중인 이름을 설정 초안에 넣는다(저장 버튼으로 함께 저장, ATT-04). 상·하반기는 이름 끝자리로 정한다.
   * 형식이 틀린 이름도 넣고, 저장할 때 basicsErrors로 막는다.
   */
  handleRename: (name: string) => void;
  /** ADV 팀장 입력 시작 주차로 고를 수 있는 ADV 활동 주차 번호와 지금 가리키는 날짜. */
  advEntryWeekOptions: { weekNo: number; label: string }[];
  /** 저장된 명단 줄에서 고친(아직 저장하지 않은) 구분·병행·비고. userId별. */
  rowDrafts: ReadonlyMap<number, RosterRowDraft>;
  handleChangeRow: (userId: number, patch: RosterRowDraft) => void;
  isDirty: boolean;
  pending: Pending | null;
  handleChangeSchedule: (form: ScheduleForm) => void;
  handleBlurScheduleField: (field: ScheduleField) => void;
  /** 날짜 칸이 글자를 틀리게 받았을 때의 이유를 저장 검사에 쓰려고 받는다. */
  handleDateTextError: DateTextErrorHandler;
  handleSaveSchedule: () => void;
  /** 저장하지 않은 설정 수정(기간, 요일, 시작일, 이름, 운영, 휴강)을 버리고 저장된 값으로 되돌린다. */
  handleCancelSchedule: () => void;
  /**
   * 설정을 고쳤으면 저장할지 묻는다. 확인하면 저장에 성공한 뒤 proceed를 부르고 false, 취소하면 머물러 false.
   * 저장하는 중이면 묻지 않고 그 저장이 성공한 뒤 proceed를 부르고 false. 고친 설정이 없으면 true(부른 쪽이 바로 옮긴다).
   */
  confirmSaveSettings: (proceed: () => void) => boolean;
  /** 설정을 저장했다는 안내. 저장하면 채우고, 토스트가 닫히면 비운다. */
  saveToast: ToastMessage | null;
  closeSaveToast: () => void;
  handleToggleExcluded: (userId: number) => void;
  /** 고른 사람을 명단에 넣는다. 실패하면 걸린 회원 id(failedIds)를 함께 준다. */
  handleAddMembers: (
    members: readonly MemberSummary[],
  ) => Promise<{ isSaved: boolean; failedIds: number[] }>;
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
  /** 반기 설정(일정, 휴강, 이름)을 고칠 권한(SEASON_CONFIG_WRITE). 없으면 보기만 한다. */
  canConfig: boolean;
  /** 명단을 추가, 수정, 취소할 권한(ATTENDANCE_ROSTER_WRITE). */
  canWriteRoster: boolean;
}

/**
 * 진행 예정 반기는 모든 설정을 고친다. 진행 반기는 명단(병행 정보, 수료 기수 추가)과 휴강 주차만 고치고,
 * 종료 반기는 조회만 한다(서버도 409로 막는다). 저장 실패는 알리고 초안은 그대로 둔다(R10-4).
 */
export function useExistingSemester({
  season,
  onChanged,
  canConfig,
  canWriteRoster,
}: UseExistingSemesterOptions): ExistingSemesterState {
  const { name } = season;
  const isLocked = season.status !== 'DRAFT';
  const isRosterWritable = season.status !== 'ARCHIVED' && canWriteRoster;
  const scheduleState = useSeasonSchedule(season.id);
  // 권한이 없으면 그 부분은 종료 반기처럼 보기만 한다(버튼을 숨긴다). 실제 검사는 서버가 한다.
  // 다시 읽지 못해 이전 일정을 보이는 동안에도 보기만 한다. 낡은 값을 고쳐 저장하면 최신 값을 되돌릴 수 있다.
  const isEditable = season.status !== 'ARCHIVED' && canConfig && scheduleState.error === null;
  const rosterState = useSeasonRoster(season.id);
  const saved = scheduleState.data;
  const [draftForm, setDraftForm] = useState<ScheduleForm | null>(null);
  const [dateTextErrors, setDateTextErrors] = useState<DateTextErrors>({});
  const [draftBasics, setDraftBasics] = useState<SeasonBasics | null>(null);
  // 내가 바꾼 휴강 주(월요일 날짜 → 휴강 여부). 기간을 바꿔도 같은 달력 주를 가리키도록 번호 대신 날짜로 둔다(ATT-04와 같다).
  // 고른 목록 전체가 아니라 바꾼 주만 두어, 다른 운영진이 그사이 바꾼 휴강을 저장할 때 되돌리지 않는다.
  const [draftVoidChanges, setDraftVoidChanges] = useState<ReadonlyMap<string, boolean> | null>(
    null,
  );
  const [rowDrafts, setRowDrafts] = useState<ReadonlyMap<number, RosterRowDraft>>(new Map());
  const [draftExcludedIds, setDraftExcludedIds] = useState<ReadonlySet<number>>(new Set());
  const [pending, setPending] = useState<Pending | null>(null);
  // 진행 반기 명단은 평소에는 보기만 하고, 「수정」을 누른 동안만 고친다(진행 예정 반기는 늘 고친다).
  const [isRosterEditing, setIsRosterEditing] = useState(false);
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [isAttempted, setIsAttempted] = useState(false);
  // 설정을 저장한 뒤 새 값을 다시 읽어 올 때까지 초안을 둔다. 바로 지우면 옛 값이 잠깐 보였다가 바뀐다.
  // 설정만 저장되고 휴강은 실패했으면('settings') 휴강 초안은 남긴다.
  const [refreshing, setRefreshing] = useState<'all' | 'settings' | null>(null);
  const [saveToast, setSaveToast] = useState<ToastMessage | null>(null);
  // 진행 중인 설정 저장. 저장 요청은 여러 개라(ATT-04, ATT-09 주마다) 끝날 때까지 같은 저장을 다시 보내지 않는다.
  const savingRef = useRef<Promise<boolean> | null>(null);
  // 저장이 끝나면 옮길 곳. 저장하는 동안 여러 번 누르면 마지막에 누른 곳만 남는다.
  const nextMoveRef = useRef<(() => void) | null>(null);
  if (refreshing && !scheduleState.isLoading) {
    setRefreshing(null);
    setDraftForm(null);
    setDraftBasics(null);
    if (refreshing === 'all') setDraftVoidChanges(null);
  }
  const busy = pending ?? (refreshing ? 'schedule' : null);

  const isSettingsDirty = draftForm !== null || draftBasics !== null;
  const isScheduleDirty = isSettingsDirty || draftVoidChanges !== null;
  const isDirty = isScheduleDirty || rowDrafts.size > 0 || draftExcludedIds.size > 0;
  const isRosterDirty = rowDrafts.size > 0 || draftExcludedIds.size > 0;
  const discardMessage = `${name} 반기의 저장하지 않은 변경을 버리고 나갈까요?`;
  // 다른 메뉴·다른 반기로 옮길 때: 설정을 고쳤으면 저장할지 묻고(취소하면 머묾), 명단만 고쳤으면 버릴지 묻는다.
  // 확인 함수가 지금 초안을 읽어야 하므로 렌더마다 다시 등록한다(등록은 변수 하나를 바꿀 뿐이다).
  useEffect(() => {
    if (!isDirty) return undefined;
    return registerLeaveGuard((proceed) => {
      // 최신 일정을 읽지 못해 저장할 수 없으면 설정 수정도 버릴지 묻는다.
      if (!isScheduleDirty || (!isEditable && busy !== 'schedule'))
        return window.confirm(discardMessage);
      // 명단 수정도 있으면 설정을 저장한 뒤 명단 수정을 버릴지 한 번 더 묻는다.
      return confirmSaveSettings(
        isRosterDirty ? () => window.confirm(discardMessage) && proceed() : proceed,
      );
    });
  });
  // 새로고침·탭 닫기는 브라우저가 묻는다.
  useEffect(() => {
    if (!isDirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  // 저장 중에도 입력칸을 글자로 바꾸지 않는다(깜빡임). 대신 저장 중 고친 값은 받지 않는다(handleChange*).
  const isScheduleReadOnly = !isEditable;
  const savedVoidDates =
    saved?.weeks.filter((week) => week.isVoid).map((week) => week.startDate) ?? [];
  const periodForm = draftForm ?? (saved && formFromSchedule(saved.schedule));
  // 휴강은 날짜로 골라 두고 지금 기간의 주차 번호로 바꿔 얹는다. 달력과 활동 기간이 저장 전 모습을 보이고, 기간 밖으로 밀려난 주는 빠진다.
  const form = periodForm && {
    ...periodForm,
    voidWeekNos: commonWeeksOfForm(periodForm)
      .filter(
        ({ startDate }) => draftVoidChanges?.get(startDate) ?? savedVoidDates.includes(startDate),
      )
      .map((week) => week.weekNo),
  };
  const voidDates = form
    ? commonWeeksOfForm(form)
        .filter((week) => week.isVoid)
        .map((week) => week.startDate)
    : [];
  const fieldErrors = form && !isLocked ? scheduleFieldErrors(form, dateTextErrors) : {};
  const savedBasics: SeasonBasics | null = saved && {
    name: saved.info.name,
    half: saved.info.half,
    scoreRuleSetId: saved.info.scoreRuleSet?.id ?? null,
    advLeaderEntryWeekNo: saved.info.advLeaderEntryWeekNo,
    baseWeekdays: saved.info.baseWeekdays,
  };
  const basics = draftBasics ?? savedBasics;
  // 고친 값이 저장된 값과 같아지면 초안을 지워 저장 버튼을 다시 활성화로 돌린다.
  // shortcut: JSON 문자열로 비교한다. 요일 순서만 바뀌어도 다르다고 보지만 화면이 순서를 바꾸지 않는다.
  const setBasicsDraft = (next: SeasonBasics) =>
    setDraftBasics(JSON.stringify(next) === JSON.stringify(savedBasics) ? null : next);
  const basicsErrors = {
    ...(basics && !SEMESTER_NAME_PATTERN.test(basics.name) && { name: SEMESTER_NAME_FORMAT_ERROR }),
    ...(basics && { half: semesterHalfError(basics.half, basics.name) }),
  };
  const hasBasicsError = basicsErrors.name !== undefined || basicsErrors.half !== undefined;
  // ADV 출결 제출 시작 주차는 ADV 활동 주차 중에서 고른다. 번호는 휴강을 건너뛴 ADV 주차(ATT-08)다.
  const advEntryWeekOptions = (saved?.weeks ?? []).flatMap((week) => {
    const no = week.activityWeekNos.ADV;
    return no === null
      ? []
      : [
          {
            weekNo: no,
            label: `${no}주차`,
          },
        ];
  });
  const weekIdOf = (weekNo: number) => saved?.weeks.find((week) => week.weekNo === weekNo)?.weekId;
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

  /** 고친 설정을 저장한다. 저장했거나 고친 것이 없으면 true, 입력 오류·요청 실패면 false. */
  const saveSchedule = (): Promise<boolean> => {
    if (savingRef.current) return savingRef.current;
    if (!isScheduleDirty) return Promise.resolve(true);
    if (!isEditable) return Promise.resolve(false);
    const first = isSettingsDirty ? firstErrorField(fieldErrors, SCHEDULE_FIELDS) : undefined;
    if (first || (isSettingsDirty && hasBasicsError)) {
      setIsAttempted(true);
      if (first) focusField(scheduleFieldId(first));
      return Promise.resolve(false);
    }
    const saving = run('schedule', async () => {
      // 바꾼 칸만 보낸다. 보내지 않은 칸은 서버가 그대로 둔다(ATT-04).
      const savedForm = saved && formFromSchedule(saved.schedule);
      const changed = draftForm && savedForm ? changedFieldsOf(savedForm, draftForm) : {};
      const basics = draftBasics && savedBasics ? changedFieldsOf(savedBasics, draftBasics) : {};
      const patch: SeasonPatch = {
        // 방학과 학기는 서로 이어지는 기간이라 하나만 바꿔도 함께 보낸다.
        ...((changed.vacation || changed.term) && {
          vacation: draftForm?.vacation,
          term: draftForm?.term,
        }),
        ...(changed.starts && {
          activityStarts: savedForm
            ? changedFieldsOf(savedForm.starts, changed.starts)
            : changed.starts,
        }),
        ...basics,
        scoreRuleSetId: basics.scoreRuleSetId ?? undefined,
      };
      if (Object.values(patch).some((value) => value !== undefined))
        await scheduleState.save(patch);
      if (!draftVoidChanges) return;
      // 기간을 함께 바꿨으면 주차 id가 바뀌므로 저장한 뒤 주차를 다시 읽어 날짜로 맞춘다(ATT-08).
      // 휴강 API는 주 하나씩 받고(ATT-09) 지정할 때마다 반기 한도를 검사하므로, 푸는 주를 먼저 보내 한도를 비운다.
      // 중간에 실패해도 다시 저장하면 아직 다른 주만 보낸다.
      try {
        const changed = (await fetchSeasonWeeks(season.id)).filter(
          (week) => (draftVoidChanges.get(week.startDate) ?? week.isVoid) !== week.isVoid,
        );
        const unvoided = changed.filter((week) => week.isVoid);
        for (const week of [...unvoided, ...changed.filter((week) => !week.isVoid)])
          await setWeekVoid(week.weekId, !week.isVoid);
      } catch (error) {
        // 설정은 이미 저장됐으므로 새 값을 읽은 뒤 설정 초안만 지운다. 남겨 두면 다시 저장할 때 그사이 다른 운영진이 바꾼 칸을 되돌린다.
        setRefreshing('settings');
        throw error;
      } finally {
        scheduleState.reload();
      }
    }).then((isSaved) => {
      if (!isSaved) return false;
      setRefreshing('all');
      // 이름도 함께 고쳤으면 새 이름으로 알린다.
      const savedName = draftBasics?.name ?? name;
      setSaveToast({
        id: Date.now(),
        message: `${savedName} 반기 ${isSettingsDirty ? '설정' : '휴강'}을 저장했습니다.`,
        tone: 'success',
      });
      return true;
    });
    savingRef.current = saving;
    void saving.finally(() => {
      savingRef.current = null;
    });
    return saving;
  };
  /** 고친 명단(뺀 사람, 고친 줄)을 저장한다. 저장했거나 고친 것이 없으면 true, 요청 실패면 false. */
  const saveRoster = (): Promise<boolean> => {
    if (!savedMembers || !isRosterDirty) return Promise.resolve(true);
    // 명단 API는 한 줄씩 받는다(ATT-19·21·22). 저장한 줄은 바로 초안에서 지워, 중간에 실패해도
    // 저장하지 못한 줄만 남기고 다시 누르면 그 줄만 다시 보낸다.
    return run('roster', async () => {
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
            ...(draft.parallelQuit !== undefined && { parallelQuit: draft.parallelQuit }),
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
      return isSaved;
    });
  };
  /** 저장이 성공하면 마지막에 누른 곳으로 한 번만 옮긴다. 실패하면 머문다. */
  const moveAfter = (saving: Promise<boolean>, proceed: () => void) => {
    const isWaiting = nextMoveRef.current !== null;
    nextMoveRef.current = proceed;
    if (isWaiting) return;
    void saving.then((isSaved) => {
      const move = nextMoveRef.current;
      nextMoveRef.current = null;
      if (isSaved) move?.();
    });
  };
  const confirmSaveSettings = (proceed: () => void): boolean => {
    if (!isScheduleDirty) return true;
    // 저장하는 중에 다른 탭·메뉴를 누르면 다시 묻거나 보내지 않고, 그 저장이 성공한 뒤 옮긴다(실패하면 머문다).
    if (savingRef.current) {
      moveAfter(savingRef.current, proceed);
      return false;
    }
    // 저장을 마치고 새 값을 읽는 중이면 이미 저장됐으므로 묻지 않고 옮긴다. 바로 true를 돌려주면 proceed에 든
    // 다음 확인(명단 수정을 버릴지)을 건너뛰므로 proceed로 옮긴다.
    if (refreshing === 'all') {
      proceed();
      return false;
    }
    // 최신 일정을 읽지 못해 저장할 수 없으면 탭은 그냥 옮긴다. 초안은 남고, 화면을 나갈 때 버릴지 묻는다.
    if (!isEditable) return true;
    if (
      !window.confirm(
        `${name} 반기에서 고친 내용을 저장하고 옮길까요?\n취소하면 이 화면에 머뭅니다.`,
      )
    )
      return false;
    moveAfter(saveSchedule(), proceed);
    return false;
  };

  return {
    form,
    scheduleError: scheduleState.error,
    isScheduleLoading: scheduleState.isLoading,
    reloadSchedule: scheduleState.reload,
    scheduleErrors: shownFieldErrors(fieldErrors, touched, isAttempted),
    isScheduleReadOnly,
    isScheduleLocked: isLocked,
    // 휴강은 서버에 저장된 기간의 주차로 바로 저장하므로, 저장하지 않은 기간 변경이 있으면 막는다.
    isVoidReadOnly: !isEditable || busy !== null || draftForm !== null,
    handleChangeVoidWeek: (weekNo, isVoid) => {
      if (savedVoidWeekNos.includes(weekNo) === isVoid) return;
      if (isVoid && savedVoidWeekNos.length >= MAX_VOID_WEEKS) return;
      // 확인을 먼저 받는다. 취소하면 서버에 아무 요청도 보내지 않는다.
      if (!window.confirm(voidSaveConfirmMessage([{ weekNo, isVoid }], weekOf, weekLabelOf)))
        return;
      const weekId = weekIdOf(weekNo);
      // API 오류가 아니라 화면이 가진 주차 목록의 문제라, 요청 없이 직접 안내한다.
      if (weekId === undefined) {
        window.alert(
          `${weekNo}주차 정보를 찾지 못했습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.`,
        );
        return;
      }
      void run('void', async () => {
        await setWeekVoid(weekId, isVoid);
        scheduleState.reload();
      });
    },
    voidDates,
    handleChangeVoidDates: (dates) => {
      if (busy !== null || !isEditable) return;
      // 저장된 휴강과 같아지면 초안을 지워 저장 버튼을 다시 숨긴다.
      // 화면에 보이던 휴강과 비교한다. 줄인 기간 밖으로 밀려나 보이지 않는 휴강은 내가 푼 것이 아니다.
      const changes = new Map(draftVoidChanges);
      for (const [date, isVoid] of voidChangesOf(voidDates, dates)) {
        if (savedVoidDates.includes(date) === isVoid) changes.delete(date);
        else changes.set(date, isVoid);
      }
      setDraftVoidChanges(changes.size > 0 ? changes : null);
    },
    info: saved?.info ?? null,
    weeks: saved?.weeks ?? null,
    isEditable,
    isScheduleDirty,
    savedMembers,
    rosterError: rosterState.error,
    isRosterLoading: rosterState.isLoading,
    reloadRoster: rosterState.reload,
    excludedIds: draftExcludedIds,
    // 진행 예정 반기도 진행 반기처럼 편집을 눌러야 명단을 고친다(취소·저장은 명단 탭 줄 오른쪽).
    isRosterReadOnly: !isRosterWritable || !isRosterEditing,
    canStartRosterEdit: isRosterWritable && !isRosterEditing,
    isRosterEditing,
    handleStartRosterEdit: () => setIsRosterEditing(true),
    handleCancelRosterEdit: () => {
      const hasChanges = draftExcludedIds.size > 0 || rowDrafts.size > 0;
      if (hasChanges && !window.confirm('바꾼 명단을 저장하지 않고 수정을 끝낼까요?')) return;
      setDraftExcludedIds(new Set());
      setRowDrafts(new Map());
      setIsRosterEditing(false);
    },
    appliedRule: saved?.info.scoreRuleSet ?? null,
    appliedRuleError: scheduleState.error,
    basics,
    basicsErrors: shownFieldErrors(basicsErrors, touched, isAttempted),
    handleChangeBasics: (patch) => {
      if (busy === null && basics && isEditable) setBasicsDraft({ ...basics, ...patch });
    },
    handleRename: (nextName) => {
      if (busy !== null || !basics || !isEditable) return;
      setBasicsDraft({
        ...basics,
        name: nextName,
        half: halfOfSemesterName(nextName) ?? basics.half,
      });
    },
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
    pending: busy,
    handleChangeSchedule: (next) => {
      if (busy === null && isEditable) setDraftForm(next);
    },
    handleDateTextError: (key, error) =>
      setDateTextErrors((current) => ({ ...current, [key]: error ?? undefined })),
    handleBlurScheduleField: (field) => {
      if (!touched.has(field)) setTouched(new Set([...touched, field]));
    },
    handleSaveSchedule: () => void saveSchedule(),
    handleCancelSchedule: () => {
      if (busy !== null) return;
      setDraftForm(null);
      setDraftBasics(null);
      setDraftVoidChanges(null);
      setTouched(new Set());
      setIsAttempted(false);
    },
    confirmSaveSettings,
    saveToast,
    closeSaveToast: () => setSaveToast(null),
    handleToggleExcluded: (userId) => {
      const next = new Set(draftExcludedIds);
      if (!next.delete(userId)) next.add(userId);
      setDraftExcludedIds(next);
    },
    handleAddMembers: async (members) => {
      // 고른 사람을 한 번에 보낸다(ATT-19). 실패하면 아무도 들어가지 않으므로 체크는 그대로 두고,
      // 걸린 회원(data.member_ids)을 돌려줘 표시한다. 걸린 회원이 없는 실패면 명단이 바뀌었을 수 있어 다시 읽는다.
      let failedIds: number[] = [];
      const isSaved = await run('roster', async () => {
        try {
          await createEnrollments(
            season.id,
            members.map((member) => {
              const kind = kindOf(member.term);
              return { memberId: member.id, seasonRole: kind === 'EXTRA' ? 'COMPLETED' : kind };
            }),
          );
        } catch (error) {
          failedIds = enrollmentErrorMemberIds(error);
          if (failedIds.length === 0) rosterState.reload();
          throw error;
        }
        rosterState.reload();
      });
      return { isSaved, failedIds };
    },
    handleSaveRoster: () => void saveRoster(),
  };
}
