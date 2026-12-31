/**
 * 반기 관리 화면이 쓰는 반기 모델. 반기 관리 API(model/seasonDto.ts, snake_case)를 api/seasonApi.ts가 이 모양으로 바꾼다.
 * 출결 화면들은 아직 옛 반기 API(model/dto.ts의 SemesterDto)를 쓴다.
 */

import type { Track } from '@/entities/track/model/track';

import type { CommonWeekDto, SemesterActivity, SemesterHalf } from './dto';
import type { DayOfWeekValue, SeasonStatusValue } from './seasonDto';

/** 진행 예정(DRAFT)·진행(ACTIVE)·종료(ARCHIVED). */
type SeasonStatus = SeasonStatusValue;

/** 반기 목록의 한 반기(ATT-01). */
export interface Season {
  id: number;
  /** 예: '26-2'. */
  name: string;
  half: SemesterHalf;
  status: SeasonStatus;
  baseTerm: number;
  advTerm: number;
  startDate: string;
  endDate: string;
  /** 진행 예정 반기만 true. */
  isEditable: boolean;
}

/** 공통 주차(ATT-08). 휴강 저장은 weekId로 한다. */
export interface SeasonWeek extends CommonWeekDto {
  weekId: number;
  /** 방학·학기 안에서 센 주차 번호. */
  periodWeekNo: number;
  /** 오늘(한국 시각)이 든 주. */
  isCurrent: boolean;
  /** 이미 끝난 주. */
  isClosed: boolean;
  /** 활동별 주차 번호. 휴강 주와 활동 전·후 주는 null. */
  activityWeekNos: Record<SemesterActivity, number | null>;
  /** ADV 팀장 입력을 여는 첫 주. */
  isAdvLeaderEntryStart: boolean;
}

/** BASE 부문별 활동 요일(ATT-02 base_weekdays). */
export interface BaseWeekday {
  track: Track;
  dayOfWeek: DayOfWeekValue;
}

/** ATT-09 휴강 미리보기(dry_run)의 영향 건수. */
export interface WeekVoidImpact {
  sessionCount: number;
  recordCount: number;
  pendingSubmissionCount: number;
  confirmedSubmissionCount: number;
  studyRoundCount: number;
}

/** 반기 상세(ATT-02). */
export interface SeasonInfo extends Season {
  activityStarts: Record<SemesterActivity, string>;
  vacation: { startDate: string; endDate: string } | null;
  term: { startDate: string; endDate: string } | null;
  /** ADV 팀장 입력 시작 주차(ADV 활동 주차 번호, 저장값). null이면 팀장 입력을 열지 않는다. */
  advLeaderEntryWeekNo: number | null;
  /** 그 번호가 지금 가리키는 공통 주차(서버 계산). 번호가 없거나 그 주차가 반기에 없으면 null. */
  advLeaderEntryWeek: { weekId: number; weekNo: number } | null;
  scoreRuleSet: { id: number; name: string } | null;
  baseWeekdays: BaseWeekday[];
}

/** 반기 확정·미리보기에 보내는 입력(ATT-03·82). 확정만 scoreRuleSetId가 있다. */
export interface SeasonInput {
  name: string;
  half: SemesterHalf;
  baseTerm: number;
  advTerm: number;
  vacation: { startDate: string; endDate: string };
  term: { startDate: string; endDate: string };
  activityStarts: Record<SemesterActivity, string>;
  voidWeekNos: number[];
}

/** 진행 예정 반기 수정(ATT-04). 보낸 칸만 바꾼다. */
export interface SeasonPatch {
  name?: string;
  half?: SemesterHalf;
  vacation?: { startDate: string; endDate: string };
  term?: { startDate: string; endDate: string };
  activityStarts?: Partial<Record<SemesterActivity, string>>;
  /** ADV 활동 주차 번호. null이면 팀장 입력을 닫는다. */
  advLeaderEntryWeekNo?: number | null;
  scoreRuleSetId?: number;
  /** BASE 부문별 활동 요일. 세 부문을 모두 보낸다. */
  baseWeekdays?: readonly BaseWeekday[];
}

/** 새 반기 미리보기(ATT-82). 저장하지 않은 값이다. */
export interface SeasonPreviewResult {
  isDuplicateName: boolean;
  isDuplicateBaseTerm: boolean;
  totalWeekCount: number;
  rosterSummary: { term: number; kind: 'BASE' | 'ADV'; count: number }[];
  rosterMembers: {
    memberId: number;
    name: string;
    term: number;
    track: Track;
    kind: 'BASE' | 'ADV';
  }[];
}

/** 반기 종료 점검(ATT-10). 활성화 확인 흐름이 쓴다. */
export interface SeasonArchiveReadiness {
  blockReason: 'SEASON_NOT_ACTIVE' | 'SEASON_ARCHIVED' | null;
  canArchive: boolean;
  lastWeek: { weekNo: number; isClosed: boolean } | null;
  blockingItems: {
    reason: 'PENDING' | 'NOT_SUBMITTED';
    groupName: string;
    weekNo: number | null;
    roundNo: number | null;
  }[];
  /** 방학 스터디에 하나도 속하지 않은 신입(경고. 종료는 막지 않는다). 이름은 동명이인 표시까지 붙인 값. */
  newbieStudyMissing: { name: string; term: number }[];
}

/** 점수 규칙 버전 선택지(ATT-12). */
export interface ScoreRuleSetOption {
  id: number;
  name: string;
  /** 이 버전을 쓰는 반기. */
  usedBySeasons: Pick<Season, 'id' | 'name' | 'status'>[];
}
