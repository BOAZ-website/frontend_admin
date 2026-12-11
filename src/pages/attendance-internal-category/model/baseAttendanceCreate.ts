import { baseTeamId } from '@/entities/study-team/model/db';
import { getTrackFilterLabel, type Track } from '@/entities/track/model/track';

import type { TeamMeta } from '../ui/InternalCategoryAttendancePage';

const BASE_TRACK_DESCRIPTIONS: Record<Track, string> = {
  ANALYSIS: '데이터 분석 & 머신러닝',
  VISUALIZATION: '데이터 시각화 & 대시보드',
  ENGINEERING: '데이터 엔지니어링 & MLOps',
};

/**
 * BASE 트랙 목록. 부문(반기 API의 tracks)은 DB에 데이터가 없는 기수에서도 항상 보이도록,
 * 그 기수의 트랙 팀이 있으면 그 팀을, 없으면 빈 트랙(트랙원 0명)을 채워 넣는다.
 * 한 반기 BASE에는 그 기수와 직전 기수가 함께 있어서, 이름은 저장된 팀 이름 대신 여러 기수용 부문 이름(분석은 AI)을 쓴다.
 */
export function buildBaseTrackTeams(
  teams: readonly TeamMeta[],
  cohort: number,
  tracks: readonly Track[],
): TeamMeta[] {
  return tracks.map((track) => {
    const name = getTrackFilterLabel(track);
    const team = teams.find(
      (item) => item.track === track && item.id === baseTeamId(cohort, track),
    );
    return team
      ? { ...team, name }
      : {
          id: baseTeamId(cohort, track),
          name,
          leader: '',
          description: BASE_TRACK_DESCRIPTIONS[track],
          memberCount: 0,
          track,
        };
  });
}
