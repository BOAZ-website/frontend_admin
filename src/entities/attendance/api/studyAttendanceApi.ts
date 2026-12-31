import { ApiError } from '@/shared/api/apiError';
import { api } from '@/shared/api/client';
import { responseData } from '@/shared/api/responseData';

export type StudyRow = 'MENMEN' | 'CHINBA' | 'GENERAL';
export type StudyStatus = 'PRESENT' | 'ABSENT_STUDY';

export interface StudyCell {
  enrollment_id: number;
  study_row: StudyRow;
  record: {
    record_id: number;
    status: StudyStatus;
    source: 'DIRECT' | 'SUBMISSION';
    version: number;
  } | null;
  reason: string | null;
  effective_status: StudyStatus | null;
}

export interface StudySheetRound {
  round_no: number;
  held_on: string | null;
  can_direct_edit: boolean;
  is_closed: boolean;
  display_status: StudyRoundItem['display_status'];
  /** 이 회차의 HOST 제출. 칸을 누르면 이 id로 제출 상세(ATT-44)를 연다. */
  submission: StudyRoundItem['submission'];
  cells: StudyCell[];
}

export interface StudySheetMember {
  enrollment_id: number;
  member_id: number;
  name: string;
  /** 동명이인 구분값(ATT-48). 없으면 null */
  name_suffix: string | null;
  term: number;
  /** 반기 역할(ATT-48). 멘멘에서 ADV는 멘토다. */
  season_role: 'BASE' | 'ADV' | 'COMPLETED';
}

export interface StudySheet {
  allowed_statuses: StudyStatus[];
  /** 이 스터디의 구성원. 출결표 행은 이 명단으로 그린다. */
  members: StudySheetMember[];
  rounds: StudySheetRound[];
  pending_submissions: {
    submission_id: number;
    round_no: number;
    version: number;
    submitted_at: string;
    submitted_by: { admin_id: number; name: string };
  }[];
}

/** ATT-49 회차 하나. 회차 버튼의 상태를 정한다. */
export interface StudyRoundItem {
  round_no: number;
  study_round_id: number | null;
  held_on: string | null;
  week: { week_id: number; week_no: number; activity_week_no: number | null } | null;
  is_closed: boolean;
  display_status:
    'PLANNED' | 'NOT_SUBMITTED' | 'PENDING' | 'CONFIRMED' | 'DIRECT_COMPLETED' | 'DIRECT_PARTIAL';
  submission: {
    submission_id: number | null;
    status: 'PENDING' | 'CONFIRMED' | null;
    version: number | null;
  };
}

/** ATT-49 응답. */
export interface StudyRoundList {
  group_id: number;
  study_kind: 'MENMEN' | 'GENERAL';
  period_type: 'VACATION' | 'SEMESTER';
  summary: { planned_sessions: number; confirmed_round_count: number };
  rounds: StudyRoundItem[];
}

const BASE = '/api/v1/admin/attendance';

export async function fetchStudySheet(groupId: number): Promise<StudySheet> {
  return responseData(await api.get(`${BASE}/study/groups/${groupId}/sheet`));
}

/** 스터디 회차 목록(ATT-49). 회차 버튼과 회차별 상태를 그린다. */
export async function fetchStudyRounds(groupId: number): Promise<StudyRoundList> {
  return responseData(await api.get(`${BASE}/study/groups/${groupId}/rounds`));
}

/** ATT-50 요청. */
export interface SaveStudyCellRequest {
  group_id: number;
  round_no: number;
  study_row: StudyRow;
  held_on?: string;
  /** 바꾼 칸만 보낸다. 새 칸은 record_id·version 둘 다 null(ATT-50). */
  cells: {
    enrollment_id: number;
    status: StudyStatus | null;
    record_id: number | null;
    version: number | null;
    reason?: string;
  }[];
}

export async function saveStudyCell(request: SaveStudyCellRequest): Promise<void> {
  const data = responseData<{ results: { result: string; error_code: string | null }[] }>(
    await api.put(`${BASE}/study/records`, request),
    'write',
  );
  const failure = data.results.find(({ result }) => result === 'CONFLICT' || result === 'INVALID');
  if (failure) {
    // 200 응답 안의 칸별 결과라 HTTP 상태가 없다. 0으로 두면 알림창에 오류 코드만 보인다.
    throw failure.result === 'CONFLICT'
      ? new ApiError(
          0,
          failure.error_code ?? 'OPTIMISTIC_LOCK_CONFLICT',
          '다른 운영진이 먼저 출결을 변경했습니다. 최신 출결을 다시 불러옵니다.',
        )
      : new ApiError(0, failure.error_code ?? 'INVALID_INPUT_VALUE', '출결을 저장하지 못했습니다.');
  }
}
