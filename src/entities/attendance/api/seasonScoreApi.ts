import { api, withQuery } from '@/shared/api/client';

import type { SeasonScores, SeasonScoreUnit } from '../model/seasonScoreDto';

export async function fetchSeasonScores(
  seasonId: number,
  unit: SeasonScoreUnit = 'SEASON',
): Promise<SeasonScores> {
  const response = await api.get<{ status: number; data: SeasonScores }>(
    withQuery(`/api/v1/admin/attendance/seasons/${seasonId}/scores`, { unit }),
  );
  return response.data;
}
