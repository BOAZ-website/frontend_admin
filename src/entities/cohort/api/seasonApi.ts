/**
 * 반기 관리 API 호출(백엔드 /api/v1/admin/attendance). 응답의 { status, data }를 벗기고 snake_case를 화면 모델로 바꾼다.
 * 명세 모양은 model/seasonDto.ts, 화면 모델은 model/season.ts다. 명단(ATT-18·19·21·22)은 아직 협의 중이라 바뀌면 이 파일만 고친다.
 */
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import { ApiError } from '@/shared/api/apiError';
import { api, withQuery } from '@/shared/api/client';
import { responseData } from '@/shared/api/responseData';
import type { Track } from '@/entities/track/model/track';

import type { ParallelQuitDto, RosterEntryDto, SemesterActivity } from '../model/dto';
import {
  type Season,
  type SeasonArchiveReadiness,
  type SeasonInfo,
  type SeasonInput,
  type SeasonPatch,
  type SeasonPreviewResult,
  type SeasonWeek,
  type ScoreRuleSetOption,
  type WeekVoidImpact,
} from '../model/season';
import type {
  ArchiveReadiness,
  BaseWeekday,
  CreateSeasonResult,
  Enrollment,
  EnrollmentList,
  PeriodInput,
  ScoreRuleSetItem,
  SeasonDetail,
  SeasonListItem,
  SeasonPreview,
  SeasonPreviewRequest,
  SeasonRoleValue,
  SeasonWeek as SeasonWeekResponse,
  UpdateSeasonRequest,
  WeekVoidResult,
} from '../model/seasonDto';

const BASE = '/api/v1/admin/attendance';

const START_KEY_OF: Record<SemesterActivity, keyof SeasonDetail & `${string}_start_on`> = {
  BASE: 'base_start_on',
  ADV: 'adv_start_on',
  STUDY_VACATION: 'vacation_study_start_on',
  STUDY_TERM: 'semester_study_start_on',
};

const toSeason = (item: SeasonListItem): Season => ({
  id: item.id,
  name: item.name,
  half: item.half,
  status: item.status,
  baseTerm: item.base_term,
  advTerm: item.adv_term,
  startDate: item.start_date,
  endDate: item.end_date,
  isEditable: item.is_editable,
});

const periodsOf = ({ vacation, term }: Pick<SeasonPatch, 'vacation' | 'term'>): PeriodInput[] => [
  ...(vacation
    ? [
        {
          period_type: 'VACATION' as const,
          start_date: vacation.startDate,
          end_date: vacation.endDate,
        },
      ]
    : []),
  ...(term
    ? [{ period_type: 'SEMESTER' as const, start_date: term.startDate, end_date: term.endDate }]
    : []),
];

const startsOf = (starts: Partial<Record<SemesterActivity, string>>) =>
  Object.fromEntries(
    Object.entries(starts).map(([activity, date]) => [
      START_KEY_OF[activity as SemesterActivity],
      date,
    ]),
  );

/** ATT-82 화면 기본 요일(시각화 월·엔지니어링 수·분석 목). */
// shortcut: 반기 만들기 화면에 요일 입력칸이 없어 기본 요일을 보낸다. 요일을 고르게 할 때 SeasonInput에 넣는다.
const DEFAULT_BASE_WEEKDAYS: BaseWeekday[] = [
  { track: 'VISUALIZATION', day_of_week: 'MONDAY' },
  { track: 'ENGINEERING', day_of_week: 'WEDNESDAY' },
  { track: 'ANALYSIS', day_of_week: 'THURSDAY' },
];

const toPreviewRequest = (input: SeasonInput): SeasonPreviewRequest => ({
  name: input.name,
  half: input.half,
  base_term: input.baseTerm,
  adv_term: input.advTerm,
  periods: periodsOf(input),
  base_start_on: input.activityStarts.BASE,
  adv_start_on: input.activityStarts.ADV,
  vacation_study_start_on: input.activityStarts.STUDY_VACATION,
  semester_study_start_on: input.activityStarts.STUDY_TERM,
  void_week_nos: input.voidWeekNos,
  base_weekdays: DEFAULT_BASE_WEEKDAYS,
});

/** 반기 목록(ATT-01). 진행 예정 → 진행 → 종료, 최근 반기부터. */
export async function fetchSeasons(): Promise<Season[]> {
  return responseData<SeasonListItem[]>(await api.get(`${BASE}/seasons`)).map(toSeason);
}

/**
 * BASE 기수로 반기 ID를 찾는다. 옛 반기 목록(`/api/v1/semesters`)은 기수만 주므로, 반기 ID를 받는 명세 경로를 부르기 전에 바꾼다.
 * 반기 ID는 기수와 다른 값이다(ATT-01 `id`).
 */
export async function fetchSeasonIdOfTerm(baseTerm: number): Promise<number> {
  const season = (await fetchSeasons()).find((item) => item.baseTerm === baseTerm);
  // 프론트가 만드는 오류 코드는 HTTP_ERROR 등 세 개뿐이다(R10-3).
  if (!season)
    throw new ApiError(
      404,
      'HTTP_ERROR',
      `${baseTerm}기 반기를 찾을 수 없습니다. 반기 관리에서 이 기수의 반기를 확인해 주세요.`,
    );
  return season.id;
}

/** 반기 상세(ATT-02). */
export async function fetchSeason(seasonId: number): Promise<SeasonInfo> {
  const detail = responseData<SeasonDetail>(await api.get(`${BASE}/seasons/${seasonId}`));
  const rangeOf = (type: 'VACATION' | 'SEMESTER') => {
    const period = detail.periods.find((item) => item.period_type === type);
    return period ? { startDate: period.start_date, endDate: period.end_date } : null;
  };
  const entry = detail.adv_leader_entry_from_week;
  // 상세에는 반기 시작·종료일이 없어 기간에서 정한다(목록 ATT-01과 같은 값).
  const dates = detail.periods.flatMap((period) => [period.start_date, period.end_date]).sort();
  return {
    ...toSeason({
      ...detail,
      start_date: dates[0] ?? '',
      end_date: dates[dates.length - 1] ?? '',
    }),
    activityStarts: {
      BASE: detail.base_start_on,
      ADV: detail.adv_start_on,
      STUDY_VACATION: detail.vacation_study_start_on,
      STUDY_TERM: detail.semester_study_start_on,
    },
    vacation: rangeOf('VACATION'),
    term: rangeOf('SEMESTER'),
    advLeaderEntryWeekNo: detail.adv_leader_entry_from_week_no,
    advLeaderEntryWeek: entry && { weekId: entry.week_id, weekNo: entry.week_no },
    scoreRuleSet: detail.score_rule_set.id ? detail.score_rule_set : null,
    baseWeekdays: detail.base_weekdays.map((w) => ({ track: w.track, dayOfWeek: w.day_of_week })),
  };
}

/** 반기 공통 주차(ATT-08). 반기 조회 권한이 없는 팀장은 담당 그룹 id를 보내야 읽을 수 있다. */
export async function fetchSeasonWeeks(seasonId: number, groupId?: number): Promise<SeasonWeek[]> {
  const weeks = responseData<SeasonWeekResponse[]>(
    await api.get(withQuery(`${BASE}/seasons/${seasonId}/weeks`, { group_id: groupId })),
  );
  return weeks.map((week) => ({
    weekId: week.week_id,
    weekNo: week.week_no,
    periodType: week.period_type,
    startDate: week.start_date,
    endDate: week.end_date,
    isVoid: week.is_void,
    periodWeekNo: week.period_week_no,
    isCurrent: week.is_current,
    isClosed: week.is_closed,
    activityWeekNos: {
      BASE: week.activity_week_nos.base,
      ADV: week.activity_week_nos.adv,
      STUDY_VACATION: week.activity_week_nos.vacation_study,
      STUDY_TERM: week.activity_week_nos.semester_study,
    },
    isAdvLeaderEntryStart: week.is_adv_leader_entry_start,
  }));
}

/** 새 반기 미리보기(ATT-82). 주차와 자동 명단을 계산만 한다. */
export async function previewSeason(input: SeasonInput): Promise<SeasonPreviewResult> {
  const preview = responseData<SeasonPreview>(
    await api.post(`${BASE}/seasons/preview`, toPreviewRequest(input)),
  );
  return {
    isDuplicateName: preview.conflicts.duplicate_year_half,
    isDuplicateBaseTerm: preview.conflicts.duplicate_base_term,
    totalWeekCount: preview.total_week_count,
    rosterSummary: preview.roster_summary.map((item) => ({
      term: item.term,
      kind: item.season_role === 'BASE' ? 'BASE' : 'ADV',
      count: item.count,
    })),
    rosterMembers: preview.roster_members.map((member) => ({
      memberId: member.member_id,
      name: displayNameOf(member.name, member.name_suffix),
      term: member.term,
      track: member.track,
      kind: member.season_role,
    })),
  };
}

/** 반기 확정(ATT-03). 진행 예정 반기가 되고 BASE·ADV 기수 활동 회원으로 명단이 자동으로 생긴다. */
export async function createSeason(
  input: SeasonInput & { scoreRuleSetId: number },
): Promise<{ id: number; name: string }> {
  const result = responseData<CreateSeasonResult>(
    await api.post(`${BASE}/seasons`, {
      ...toPreviewRequest(input),
      score_rule_set_id: input.scoreRuleSetId,
    }),
    'write',
  );
  return { id: result.id, name: result.name };
}

/** 바꾼 칸만 담은 수정 요청. 방학과 학기 기간은 하나만 바꿔도 보낸다. */
export function updateSeasonRequestOf(patch: SeasonPatch): UpdateSeasonRequest {
  return {
    ...(patch.name !== undefined && { name: patch.name }),
    ...(patch.half !== undefined && { half: patch.half }),
    ...(patch.activityStarts && startsOf(patch.activityStarts)),
    ...(patch.advLeaderEntryWeekNo !== undefined && {
      adv_leader_entry_from_week_no: patch.advLeaderEntryWeekNo,
    }),
    ...(patch.scoreRuleSetId !== undefined && { score_rule_set_id: patch.scoreRuleSetId }),
    ...((patch.vacation || patch.term) && { periods: periodsOf(patch) }),
    ...(patch.baseWeekdays && {
      base_weekdays: patch.baseWeekdays.map((w) => ({ track: w.track, day_of_week: w.dayOfWeek })),
    }),
  };
}

/** 진행 예정 반기 수정(ATT-04). 보낸 칸만 바꾼다. 진행·종료 반기는 409 SEASON_NOT_DRAFT. */
export async function updateSeason(seasonId: number, patch: SeasonPatch): Promise<void> {
  await api.patch(`${BASE}/seasons/${seasonId}`, updateSeasonRequestOf(patch));
}

/** 진행 예정 반기 삭제(ATT-83). 출결 기록이 있으면 409 SEASON_NOT_DELETABLE. */
export async function deleteSeason(seasonId: number): Promise<void> {
  await api.delete(`${BASE}/seasons/${seasonId}`);
}

/** 진행 예정 반기 활성화(ATT-05). 진행 반기가 남아 있으면 409 ACTIVE_SEASON_EXISTS. */
export async function activateSeason(seasonId: number): Promise<void> {
  await api.patch(`${BASE}/seasons/${seasonId}/activate`);
}

/** 반기 종료 사전 점검(ATT-10). 조회만 한다. */
export async function fetchArchiveReadiness(seasonId: number): Promise<SeasonArchiveReadiness> {
  const readiness = responseData<ArchiveReadiness>(
    await api.get(`${BASE}/seasons/${seasonId}/archive-readiness`),
  );
  return {
    blockReason: readiness.season_block_reason,
    canArchive: readiness.can_archive === true,
    lastWeek: readiness.last_week && {
      weekNo: readiness.last_week.week_no,
      isClosed: readiness.last_week.is_closed,
    },
    blockingItems: readiness.blocking_items.map((item) => ({
      reason: item.reason,
      groupName: item.group_name,
      weekNo: item.week_no,
      roundNo: item.round_no,
    })),
    newbieStudyMissing: readiness.newbie_study_missing.map((member) => ({
      name: displayNameOf(member.name, member.name_suffix),
      term: member.term,
    })),
  };
}

/** 진행 반기 종료(ATT-11). 점검을 통과하지 못하면 409 SEASON_NOT_FINISHED. */
export async function archiveSeason(seasonId: number): Promise<void> {
  await api.patch(`${BASE}/seasons/${seasonId}/archive`, { confirm: true });
}

/** 공통 주차 하나를 휴강으로 지정하거나 푼다(ATT-09). 반기 전체 MAX_VOID_WEEKS(4)주까지. */
export async function setWeekVoid(weekId: number, isVoid: boolean): Promise<void> {
  await api.patch(`${BASE}/weeks/${weekId}/void`, { is_void: isVoid });
}

/** 휴강을 저장하지 않고 영향 건수만 본다(ATT-09 dry_run). */
export async function previewWeekVoid(weekId: number, isVoid: boolean): Promise<WeekVoidImpact> {
  const result = responseData<WeekVoidResult>(
    await api.patch(withQuery(`${BASE}/weeks/${weekId}/void`, { dry_run: true }), {
      is_void: isVoid,
    }),
  );
  return {
    sessionCount: result.impact.session_count,
    recordCount: result.impact.record_count,
    pendingSubmissionCount: result.impact.pending_submission_count,
    confirmedSubmissionCount: result.impact.confirmed_submission_count,
    studyRoundCount: result.impact.study_round_count,
  };
}

/** 점수 규칙 버전 목록(ATT-12). */
export async function fetchScoreRuleSets(): Promise<ScoreRuleSetOption[]> {
  const { rule_sets: ruleSets } = responseData<{ rule_sets: ScoreRuleSetItem[] }>(
    await api.get(`${BASE}/score-rule-sets`),
  );
  return ruleSets.map(({ id, name, used_by_seasons: seasons }) => ({
    id,
    name,
    usedBySeasons: seasons.map((season) => ({
      id: season.season_id,
      name: season.name,
      status: season.status,
    })),
  }));
}

export const toRosterEntry = (item: Enrollment): RosterEntryDto => ({
  enrollmentId: item.enrollment_id,
  version: item.version,
  userId: item.member_id,
  name: displayNameOf(item.name, item.name_suffix),
  term: item.term,
  track: item.track,
  parallelTrack: item.parallel_track,
  parallelQuit:
    item.parallel_quit_on && item.parallel_quit_type && item.parallel_quit_reason
      ? {
          on: item.parallel_quit_on,
          type: item.parallel_quit_type,
          reason: item.parallel_quit_reason,
        }
      : null,
  kind: item.season_role === 'COMPLETED' ? 'EXTRA' : item.season_role,
  memberStatus: item.member_status,
  menmenJoined: item.menmen_joined,
  isParallelCompleted: item.is_parallel_completed,
  hasAttendance: item.has_attendance,
  // 필드가 없으면 화면에서 잠그지 않고 서버의 409에 맡긴다.
  hasParallelAttendance: item.has_parallel_attendance ?? false,
  note: item.note,
  groups: item.groups.map((group) => ({
    groupId: String(group.group_id),
    name: group.name,
    groupType: group.group_type === 'ADV_TEAM' ? 'ADV' : 'STUDY',
    studyKind: group.study_kind,
  })),
});

/** 반기 명단(ATT-18, 협의 중). */
export async function fetchEnrollments(seasonId: number): Promise<RosterEntryDto[]> {
  const list = responseData<EnrollmentList>(
    await api.get(`${BASE}/seasons/${seasonId}/enrollments`),
  );
  return list.enrollments.map(toRosterEntry);
}

/**
 * 회원 여러 명을 한 번에 반기 명단에 넣는다(ATT-19). 한 명이라도 실패하면 아무도 들어가지 않는다.
 * 회원 때문에 실패하면 오류의 data.member_ids에 걸린 회원이 온다(enrollmentErrorMemberIds).
 * 멘멘 참여는 기본값(true), 병행·비고는 저장 뒤 명단 편집(ATT-21)에서 정한다. 친바 참여는 보내지 않는다.
 */
export async function createEnrollments(
  seasonId: number,
  members: readonly { memberId: number; seasonRole: SeasonRoleValue }[],
): Promise<void> {
  await api.post(`${BASE}/seasons/${seasonId}/enrollments`, {
    enrollments: members.map(({ memberId, seasonRole }) => ({
      member_id: memberId,
      season_role: seasonRole,
    })),
  });
}

/** ATT-19 실패 응답에서 걸린 회원 id를 읽는다. 회원 때문이 아닌 실패면 빈 배열. */
export function enrollmentErrorMemberIds(error: unknown): number[] {
  if (!(error instanceof ApiError)) return [];
  const ids = (error.data as { member_ids?: unknown } | null)?.member_ids;
  return Array.isArray(ids) ? ids.filter((id): id is number => typeof id === 'number') : [];
}

/**
 * 명단 한 줄의 구분·병행 부문·비고를 바꾼다(ATT-21, 협의 중). 준 칸만 보낸다(생략한 칸은 서버가 그대로 둔다).
 * parallelTrack·note에 null을 주면 지운다.
 */
export async function updateEnrollment(
  enrollmentId: number,
  version: number,
  patch: {
    seasonRole?: SeasonRoleValue;
    parallelTrack?: Track | null;
    /** null이면 포기 정보 세 값을 모두 지운다. */
    parallelQuit?: ParallelQuitDto | null;
    note?: string | null;
  },
): Promise<void> {
  await api.patch(`${BASE}/enrollments/${enrollmentId}`, {
    version,
    ...(patch.seasonRole !== undefined && { season_role: patch.seasonRole }),
    ...(patch.parallelTrack !== undefined && { parallel_track: patch.parallelTrack }),
    ...(patch.parallelQuit !== undefined && {
      parallel_quit_on: patch.parallelQuit?.on ?? null,
      parallel_quit_type: patch.parallelQuit?.type ?? null,
      parallel_quit_reason: patch.parallelQuit?.reason ?? null,
    }),
    ...(patch.note !== undefined && { note: patch.note }),
  });
}

/** 명단에서 뺀다(ATT-22, 협의 중). */
export async function cancelEnrollment(enrollmentId: number, version: number): Promise<void> {
  await api.delete(`${BASE}/enrollments/${enrollmentId}`, { version });
}
