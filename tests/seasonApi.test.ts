import assert from 'node:assert/strict';
import test from 'node:test';

import { updateSeasonRequestOf } from '../src/entities/cohort/api/seasonApi';

const vacation = { startDate: '2027-01-04', endDate: '2027-02-21' };
const term = { startDate: '2027-03-01', endDate: '2027-06-13' };
const VACATION = { period_type: 'VACATION', start_date: '2027-01-04', end_date: '2027-02-21' };
const SEMESTER = { period_type: 'SEMESTER', start_date: '2027-03-01', end_date: '2027-06-13' };

test('방학과 학기 기간 가운데 바꾼 것만 보낸다', () => {
  assert.deepEqual(updateSeasonRequestOf({ vacation }), { periods: [VACATION] });
  assert.deepEqual(updateSeasonRequestOf({ term }), { periods: [SEMESTER] });
  assert.deepEqual(updateSeasonRequestOf({ vacation, term }), { periods: [VACATION, SEMESTER] });
  assert.deepEqual(updateSeasonRequestOf({ name: '27-1' }), { name: '27-1' });
});
