import assert from 'node:assert/strict';
import test from 'node:test';

import { TRACKS } from '../src/entities/track/model/track';
import type { WeekInfo } from '../src/entities/attendance/model/week';
import {
  advTrackName,
  advTrackOfViewId,
  advTrackViewId,
  advTrackViewTitle,
  isAdvTrackWeekCorrectable,
  withTeamTrack,
} from '../src/pages/attendance-internal-category/model/advTrackView';

test('names the ADV list tracks', () => {
  assert.deepEqual(TRACKS.map(advTrackName), ['AI (분석)', '시각화', '엔지니어링']);
  assert.deepEqual(TRACKS.map(advTrackViewTitle), [
    'AI 출석 현황',
    '시각화 출석 현황',
    '엔지니어링 출석 현황',
  ]);
});

test('reads a track only from a track view id', () => {
  TRACKS.forEach((track) => assert.equal(advTrackOfViewId(advTrackViewId(track)), track));
  ['ALL', 'ANALYSIS', 'TRACK:ALL', '12'].forEach((id) =>
    assert.equal(advTrackOfViewId(id), undefined),
  );
});

test('corrects only closed weeks before the leader entry week from a track view', () => {
  const weeks = (['CLOSED', 'CLOSED', 'OPEN', 'CLOSED'] as const).map(
    (status, index): WeekInfo => ({
      id: `w${index + 1}`,
      weekNum: index + 1,
      label: `${index + 1}주차`,
      period: '방학',
      status,
    }),
  );
  const correctable = (leaderEntryFromWeek: number | null) =>
    [0, 1, 2, 3, 4].filter((week) => isAdvTrackWeekCorrectable(weeks, week, leaderEntryFromWeek));
  assert.deepEqual(correctable(4), [1, 2]);
  assert.deepEqual(correctable(2), [1]);
  assert.deepEqual(correctable(null), [1, 2, 4]);
});

test('uses the team track for each row of a member in two teams', () => {
  const rows = [
    { id: '7', teamId: '1', track: 'ANALYSIS' },
    { id: '7', teamId: '2', track: 'ANALYSIS' },
    { id: '8', teamId: '3', track: 'ENGINEERING' },
  ];
  const teams = [{ id: '1', track: 'ANALYSIS' }, { id: '2', track: 'VISUALIZATION' }, { id: '3' }];
  assert.deepEqual(
    withTeamTrack(rows, teams).map((row) => row.track),
    ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'],
  );
});
