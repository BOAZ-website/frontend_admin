import assert from 'node:assert/strict';
import test from 'node:test';

import type { RosterEntryDto } from '../src/entities/cohort/model/dto';
import { mergeRowDraft, parallelActionOf } from '../src/pages/system-semesters/model/roster';

const SAVED: RosterEntryDto = {
  enrollmentId: 1,
  version: 0,
  userId: 1,
  name: '홍길동',
  term: 27,
  track: 'ENGINEERING',
  parallelTrack: 'ANALYSIS',
  parallelQuit: null,
  kind: 'BASE',
  memberStatus: 'ACTIVE',
  menmenJoined: true,
  isParallelCompleted: false,
  hasAttendance: false,
  hasParallelAttendance: false,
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

test('병행 포기는 저장된 값과 다를 때만 남기고, 병행 부문을 지우면 포기 정보도 지운다', () => {
  const quit = { on: '2026-10-05', type: 'GIVE_UP', reason: '취업으로 병행이 어려움' } as const;
  assert.deepEqual(mergeRowDraft(SAVED, undefined, { parallelQuit: quit }), { parallelQuit: quit });
  const quitted = { ...SAVED, parallelQuit: quit };
  assert.equal(mergeRowDraft(quitted, undefined, { parallelQuit: { ...quit } }), null);
  assert.deepEqual(mergeRowDraft(quitted, undefined, { parallelTrack: null }), {
    parallelTrack: null,
    parallelQuit: null,
  });
});

test('병행 칸은 출결이 시작된 병행만 포기 창을 연다', () => {
  const action = (patch: Partial<RosterEntryDto>, saved = SAVED.parallelTrack) =>
    parallelActionOf({ ...SAVED, ...patch }, saved);
  // BASE·ADV 모두 본래 부문 출결만으로 잠기지 않는다.
  for (const kind of ['BASE', 'ADV'] as const) {
    assert.equal(action({ kind, hasAttendance: true }), 'apply');
    assert.equal(action({ kind, hasAttendance: true, hasParallelAttendance: true }), 'quit');
  }
  // ADV 팀이 2곳 이상이면 출결이 없어도 잠근다. 스터디는 세지 않는다.
  const group = (groupId: string, groupType: 'ADV' | 'STUDY') => ({
    groupId,
    name: groupId,
    groupType,
    studyKind: null,
  });
  const adv = (...groups: RosterEntryDto['groups']) => action({ kind: 'ADV', groups });
  assert.equal(adv(group('a', 'ADV')), 'apply');
  assert.equal(adv(group('a', 'ADV'), group('b', 'ADV')), 'quit');
  assert.equal(adv(group('a', 'ADV'), group('1', 'STUDY')), 'apply');
  // 아직 저장하지 않은 부문, 병행이 없는 줄, 이미 포기한 줄
  assert.equal(action({ hasParallelAttendance: true }, 'VISUALIZATION'), 'apply');
  assert.equal(action({ parallelTrack: null, hasAttendance: true }, null), 'apply');
  const parallelQuit = { on: '2026-10-05', type: 'GIVE_UP', reason: '취업 준비' } as const;
  assert.equal(action({ parallelQuit }), 'quit');
});
