import assert from 'node:assert/strict';
import test from 'node:test';

import { TRACKS } from '../src/entities/track/model/track';
import type {
  AdvTrackSheet,
  AdvTrackSheetRow,
} from '../src/entities/attendance/api/advAttendanceApi';
import {
  advSheetAttendees,
  buildAdvAttendance,
} from '../src/pages/attendance-internal-category/model/advSheetView';
import {
  advTrackBoard,
  advTrackCellRequest,
  advTrackEditModeOf,
  advTrackName,
  advTrackOfViewId,
  advTrackViewId,
  advTrackViewTitle,
  canEditAdvTrackCell,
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

/** 1주차는 지난 주, 2주차는 이번 주, 3주차는 다음 주다. */
function sheetOf(over: Partial<AdvTrackSheet['weeks'][number]> = {}): AdvTrackSheet {
  const weekOf = (week_no: number): AdvTrackSheet['weeks'][number] => ({
    week_id: 100 + week_no,
    week_no,
    activity_week_no: week_no,
    period_type: 'VACATION',
    period_week_no: week_no,
    start_date: ['2026-07-06', '2026-07-13', '2026-07-20'][week_no - 1],
    end_date: ['2026-07-12', '2026-07-19', '2026-07-26'][week_no - 1],
    is_void: false,
    is_current: week_no === 2,
    is_closed: week_no === 1,
    entry_mode: 'DIRECT',
    can_edit: true,
    edit_blocked_reason: null,
    summary: {
      total_count: 2,
      recorded_count: 1,
      unrecorded_count: 1,
      missing_submission_count: 0,
      status_counts: [],
    },
    ...over,
  });
  const weeks = [1, 2, 3].map(weekOf);
  const rowOf = (enrollment_id: number, group_id: number | null): AdvTrackSheetRow => ({
    enrollment_id,
    member_id: enrollment_id,
    name: '홍길동',
    name_suffix: null,
    term: 26,
    is_parallel: false,
    is_on_leave: false,
    parallel_quit_on: null,
    group_id,
    group_name: group_id === null ? null : '시험 팀',
    cells: weeks.map(({ week_id, week_no }) => ({
      week_id,
      record:
        week_no === 1 && group_id !== null
          ? { record_id: 9, status: 'LATE', source: 'DIRECT', version: 3 }
          : null,
      effective_status: week_no === 1 && group_id !== null ? 'LATE' : null,
      is_missing_submission: false,
      submission_status: null,
    })),
  });
  return {
    season: { season_id: 27, status: 'ACTIVE' },
    track: 'VISUALIZATION',
    allowed_statuses: ['PRESENT', 'LATE', 'REMOTE'],
    weeks,
    rows: [rowOf(1, 7), rowOf(2, null)],
  };
}

test('draws members without a team and the track of the sheet', () => {
  const board = advTrackBoard(sheetOf());
  assert.deepEqual(
    advSheetAttendees(board, 1).map(({ id, teamId, teamName, track }) => [
      id,
      teamId,
      teamName,
      track,
    ]),
    [
      ['1', '7', '시험 팀', 'VISUALIZATION'],
      ['2', '', '', 'VISUALIZATION'],
    ],
  );
  const attendance = buildAdvAttendance(board, undefined);
  assert.equal(attendance['w1|study|7'].statuses['1'], 'late');
  assert.equal(attendance['w1|study|'].statuses['2'], 'unmarked');
});

test('edits the current week inline and closed weeks with the edit button', () => {
  const modesOf = (sheet: AdvTrackSheet) =>
    [0, 1, 2, 3].map((week) => advTrackEditModeOf(sheet, week));
  assert.deepEqual(modesOf(sheetOf()), [null, 'BUTTON', 'INLINE', null]);
  const blocked = [null, null, null, null];
  assert.deepEqual(modesOf(sheetOf({ can_edit: false })), blocked);
  assert.deepEqual(modesOf(sheetOf({ activity_week_no: null })), blocked);
  assert.equal(advTrackEditModeOf(undefined, 1), null);
});

test('sends only the changed cell with its version', () => {
  const sheet = sheetOf();
  assert.equal(advTrackCellRequest(sheet, 1, 1, 'late'), null);
  assert.deepEqual(advTrackCellRequest(sheet, 1, 1, 'present', '출석부 확인 후 정정'), {
    week_id: 101,
    track: 'VISUALIZATION',
    cells: [
      {
        enrollment_id: 1,
        status: 'PRESENT',
        record_id: 9,
        version: 3,
        reason: '출석부 확인 후 정정',
      },
    ],
  });
  assert.ok(advTrackCellRequest(sheet, 2, 2, 'present'));
  // 아직 오지 않은 주차, 명단에 없는 회원.
  assert.equal(advTrackCellRequest(sheet, 2, 3, 'present'), null);
  assert.equal(advTrackCellRequest(sheet, 99, 2, 'present'), null);
});

test('does not edit members on leave or after quitting the parallel track', () => {
  const sheet = sheetOf();
  const canEdit = (over: Partial<AdvTrackSheetRow>, week: number) =>
    canEditAdvTrackCell({ ...sheet, rows: [{ ...sheet.rows[0], ...over }] }, 1, week);
  assert.equal(canEdit({}, 1), true);
  assert.equal(canEdit({ is_on_leave: true }, 1), false);
  assert.equal(canEdit({ parallel_quit_on: '2026-07-15' }, 1), true);
  assert.equal(canEdit({ parallel_quit_on: '2026-07-15' }, 2), false);
});
