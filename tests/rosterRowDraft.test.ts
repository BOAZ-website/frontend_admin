import assert from 'node:assert/strict';
import test from 'node:test';

import type { RosterEntryDto } from '../src/entities/cohort/model/dto';
import { mergeRowDraft } from '../src/pages/system-semesters/model/roster';

const SAVED: RosterEntryDto = {
  enrollmentId: 1,
  version: 0,
  userId: 'u_1',
  name: '홍길동',
  term: 27,
  track: 'ENGINEERING',
  parallelTrack: 'ANALYSIS',
  kind: 'BASE',
  memberStatus: 'ACTIVE',
  menmenJoined: true,
  isParallelCompleted: false,
  hasAttendance: false,
  note: null,
  groups: [],
};

test('keeps only fields that differ from the saved row', () => {
  assert.deepEqual(mergeRowDraft(SAVED, undefined, { kind: 'ADV', note: '메모' }), {
    kind: 'ADV',
    note: '메모',
  });
});

test('returns null when every field is back to the saved value', () => {
  const draft = mergeRowDraft(SAVED, undefined, { kind: 'ADV' }) ?? undefined;
  assert.equal(mergeRowDraft(SAVED, draft, { kind: 'BASE' }), null);
});

test('treats a blank note as the saved empty note', () => {
  assert.equal(mergeRowDraft(SAVED, undefined, { note: '   ' }), null);
});

test('clears the parallel track when the row becomes a completed cohort', () => {
  assert.deepEqual(mergeRowDraft(SAVED, undefined, { kind: 'EXTRA' }), {
    kind: 'EXTRA',
    parallelTrack: null,
  });
});
