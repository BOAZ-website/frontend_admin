import type { PeriodTypeValue, SeasonStatusValue } from '@/entities/cohort/model/seasonDto';
import type { Track } from '@/entities/track/model/track';
import { api, withQuery } from '@/shared/api/client';
import { responseData } from '@/shared/api/responseData';

/** BASE 출결 상태. */
export type BaseStatus =
  | 'PRESENT'
  | 'LATE'
  | 'EARLY_LEAVE'
  | 'EXCUSED_ABSENCE'
  | 'APPROVED_ABSENCE'
  | 'UNEXCUSED_LATE'
  | 'UNEXCUSED_ABSENCE';

export type BaseEditBlockedReason =
  'SEASON_ARCHIVED' | 'SEASON_NOT_ACTIVE' | 'BASE_NOT_STARTED' | 'SEASON_WEEK_VOIDED';

export interface BaseRecord {
  record_id: number;
  status: BaseStatus;
  source: 'DIRECT' | 'SUBMISSION';
  version: number;
}

export interface BaseSummary {
  total_count: number;
  recorded_count: number;
  unrecorded_count: number;
  /** 상태별 인원 */
  status_counts: { status: BaseStatus; count: number }[];
}

export interface BaseSheetWeek {
  week_id: number;
  week_no: number;
  /** BASE 활동 주차 번호 */
  activity_week_no: number | null;
  period_type: PeriodTypeValue;
  period_week_no: number;
  start_date: string;
  end_date: string;
  is_void: boolean;
  is_current: boolean;
  is_closed: boolean;
  session: { session_id: number | null; held_on: string | null };
  can_edit: boolean;
  edit_blocked_reason: BaseEditBlockedReason | null;
  summary: BaseSummary;
}

export interface BaseSheetRow {
  enrollment_id: number;
  member_id: number;
  name: string;
  name_suffix: string | null;
  term: number;
  is_parallel: boolean;
  /** 주차별 칸 */
  cells: {
    week_id: number;
    record: BaseRecord | null;
    /**
     * 가장 최근 정정 사유.
     * shortcut: 백엔드 응답에 없어 임시 API만 준다. 백엔드 응답에 추가되면 지운다. 그전에 실서버를 연결하면 정정한 칸도 '정정 이력 없음'으로 보인다.
     */
    reason?: string | null;
  }[];
}

/** ATT-37 응답. */
export interface BaseSheet {
  season: { season_id: number; status: SeasonStatusValue };
  track: Track;
  allowed_statuses: BaseStatus[];
  weeks: BaseSheetWeek[];
  rows: BaseSheetRow[];
}

/** ATT-38 요청. */
export interface SaveBaseRecordsRequest {
  week_id: number;
  track: Track;
  cells: {
    enrollment_id: number;
    /** 저장할 출결 상태 */
    status: BaseStatus | null;
    /** 정정 사유 */
    reason?: string;
    /** 조회한 기록의 id와 버전 */
    record_id: number | null;
    version: number | null;
  }[];
}

export interface BaseRecordResult {
  enrollment_id: number;
  result: 'CREATED' | 'UPDATED' | 'DELETED' | 'UNCHANGED' | 'CONFLICT' | 'INVALID';
  error_code: 'INVALID_INPUT_VALUE' | 'OPTIMISTIC_LOCK_CONFLICT' | null;
  /** 칸의 출결 기록 */
  record: BaseRecord | null;
}

/** ATT-38 응답. */
export interface SaveBaseRecordsResponse {
  session: { session_id: number; held_on: string | null };
  summary: BaseSummary;
  results: BaseRecordResult[];
}

const BASE = '/api/v1/admin/attendance/base';

/** BASE 출석부를 조회한다(ATT-37). */
export async function fetchBaseSheet(
  track: Track,
  target: { season_id: number } | { week_id: number },
): Promise<BaseSheet> {
  return responseData(await api.get(withQuery(`${BASE}/sheet`, { track, ...target })));
}

/** BASE 출결을 저장한다(ATT-38). 칸별 결과는 results에 있다. */
export async function saveBaseRecords(
  request: SaveBaseRecordsRequest,
): Promise<SaveBaseRecordsResponse> {
  return responseData(await api.put(`${BASE}/records`, request), 'write');
}
