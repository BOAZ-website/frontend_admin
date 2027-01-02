/**
 * 출결 API 호출: 기준 데이터(반기·주차), 점수.
 * 화면은 경로를 직접 쓰지 않고 이 함수들을 부른다.
 */
import { api, withQuery } from '@/shared/api/client';

import type {
  AttendanceMetaResponse,
  AttendanceScoresQuery,
  AttendanceScoresResponse,
} from '../model/dto';

// ───────────────────────────── 기준 데이터 ─────────────────────────────

/**
 * 출결 화면 기준 데이터: 반기 목록·현재/다음 반기·부문, 요청한 반기(생략하면 현재 반기)의 주차 상태·날짜·기본 주차.
 * 반기별 조회·수정은 entities/cohort/api/seasonApi를 쓴다.
 */
export function fetchAttendanceMeta(
  query: { semester?: string; period?: '방학' | '학기' } = {},
): Promise<AttendanceMetaResponse> {
  return api.get(withQuery('/api/v1/attendance/meta', query));
}

// ───────────────────────────── 점수 ─────────────────────────────

/** 팀·회원별 출결 점수와 주차별 점수. */
export function fetchAttendanceScores(
  query: AttendanceScoresQuery = {},
): Promise<AttendanceScoresResponse> {
  return api.get(withQuery('/api/v1/attendance/scores', { ...query }));
}
