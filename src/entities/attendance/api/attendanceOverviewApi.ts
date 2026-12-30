import { api, withQuery } from '@/shared/api/client';

import type { AttendanceOverview } from '../model/attendanceOverviewDto';

/** ATT-79 출결 종합 조회. 여러 값 필터는 쉼표로 이어 보낸다(예: season_role=BASE,ADV). */
export async function fetchAttendanceOverview(
  seasonId: number,
  query: { season_role?: string; activity_type?: string; period_type?: string } = {},
): Promise<AttendanceOverview> {
  const response = await api.get<{ status: number; data: AttendanceOverview }>(
    withQuery(`/api/v1/admin/attendance/seasons/${seasonId}/overview`, query),
  );
  return response.data;
}
