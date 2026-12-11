import assert from 'node:assert/strict';
import test from 'node:test';

import { buildBaseTrackTeams } from '../src/pages/attendance-internal-category/model/baseAttendanceCreate';

test('names BASE track teams by the mixed-term track name, not the stored team name', () => {
  const stored = {
    id: 'base_27_analysis',
    name: '분석',
    leader: '',
    description: '',
    memberCount: 6,
    track: 'ANALYSIS',
  };

  const teams = buildBaseTrackTeams([stored], 27, ['ANALYSIS', 'VISUALIZATION']);

  assert.deepEqual(
    teams.map((team) => [team.id, team.name, team.memberCount]),
    [
      ['base_27_analysis', 'AI', 6],
      ['base_27_vis', '시각화', 0],
    ],
  );
});
