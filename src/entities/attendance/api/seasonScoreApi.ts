import { api, withQuery } from '@/shared/api/client';
import { responseData } from '@/shared/api/responseData';

import type { SeasonScores, SeasonScoreUnit } from '../model/seasonScoreDto';

export async function fetchSeasonScores(
  seasonId: number,
  unit: SeasonScoreUnit = 'SEASON',
): Promise<SeasonScores> {
  return responseData(
    await api.get(withQuery(`/api/v1/admin/attendance/seasons/${seasonId}/scores`, { unit })),
  );
}
