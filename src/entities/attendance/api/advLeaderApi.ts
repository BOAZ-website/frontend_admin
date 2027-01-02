import type {
  AdvMember,
  AdvStatus,
  AdvSubmissionStatus,
} from '@/entities/attendance/api/advAttendanceApi';
import type { PeriodTypeValue } from '@/entities/cohort/model/seasonDto';
import type { Track } from '@/entities/track/model/track';
import { api } from '@/shared/api/client';
import { responseData } from '@/shared/api/responseData';
import type { components } from '@/shared/api/schema';

type Schemas = components['schemas'];

/** 팀장이 낼 수 있는 상태. 인정결석은 운영지원팀만 정한다. */
export type AdvLeaderStatus = Exclude<AdvStatus, 'APPROVED_ABSENCE'>;
export type AdvLeaderBlockedReason =
  'LEADER_ENTRY_NOT_OPEN' | 'WEEK_NOT_STARTED' | 'SUBMISSION_ALREADY_CONFIRMED';

/** ATT-67 ADV 팀의 이번 주. */
export interface AdvLeaderTarget extends Required<
  Pick<Schemas['CurrentTarget'], 'week_id' | 'week_no' | 'is_closed' | 'can_submit'>
> {
  activity_week_no: number | null;
  round_no: null;
  submission_status: AdvSubmissionStatus | null;
  blocked_reason: AdvLeaderBlockedReason | null;
}

export interface AdvLeaderEvidence extends Required<
  Pick<Schemas['Evidence'], 'evidence_id' | 'content_type' | 'file_size'>
> {
  /** 보관 기간이 지났으면 null */
  url: string | null;
  url_expires_at: string | null;
}

interface AdvLeaderEvidences {
  photo: AdvLeaderEvidence | null;
  /** ADV는 PDF를 받지 않아 항상 null이다. */
  pdf: null;
}

/** ATT-68 응답. */
export interface AdvLeaderWeek extends Required<
  Pick<Schemas['AdvLeaderWeekResponse'], 'can_submit'>
> {
  group: { group_id: number; name: string; track: Track };
  week: {
    week_id: number;
    week_no: number;
    activity_week_no: number | null;
    period_type: PeriodTypeValue;
    period_week_no: number;
    start_date: string;
    end_date: string;
    is_void: boolean;
    is_current: boolean;
    is_closed: boolean;
  };
  blocked_reason: AdvLeaderBlockedReason | null;
  allowed_statuses: AdvLeaderStatus[];
  /** 내지 않았으면 모두 null */
  submission: {
    submission_id: number | null;
    status: AdvSubmissionStatus | null;
    version: number | null;
    submitted_at: string | null;
    is_late: boolean | null;
  };
  members: (AdvMember & {
    assigned_on: string | null;
    item: { status: AdvLeaderStatus } | null;
  })[];
  evidences: AdvLeaderEvidences;
}

/** ATT-69 요청의 data. 그 주차의 출결 대상 전원을 보낸다. */
export interface SubmitAdvWeekRequest {
  /** 조회한 제출의 버전. 첫 제출이면 null */
  version: number | null;
  items: { enrollment_id: number; status: AdvLeaderStatus }[];
}

/** ATT-69 응답. */
export interface SubmitAdvWeekResponse extends Required<
  Pick<
    Schemas['AdvLeaderSubmissionResponse'],
    'submission_id' | 'status' | 'version' | 'submitted_at' | 'item_count'
  >
> {
  held_on: null;
  evidences: AdvLeaderEvidences;
}

const weekPath = (groupId: number, weekId: number) =>
  `/api/v1/admin/attendance/leader/groups/${groupId}/weeks/${weekId}/submission`;

/** 담당 ADV 팀의 주차 하나를 조회한다(ATT-68). */
export async function fetchLeaderAdvWeek(groupId: number, weekId: number): Promise<AdvLeaderWeek> {
  return responseData(await api.get(weekPath(groupId, weekId)));
}

/** 담당 ADV 팀의 주차 출결을 낸다(ATT-69). 사진은 첫 제출에 필수이고, 다시 낼 때 null이면 전 사진을 그대로 쓴다. */
export async function submitLeaderAdvWeek(
  groupId: number,
  weekId: number,
  request: SubmitAdvWeekRequest,
  photo: File | null,
): Promise<SubmitAdvWeekResponse> {
  const body = new FormData();
  body.append('data', new Blob([JSON.stringify(request)], { type: 'application/json' }));
  if (photo) body.append('photo', photo);
  return responseData(await api.put(weekPath(groupId, weekId), body), 'write');
}
