import assert from 'node:assert/strict';
import test from 'node:test';

import type { AttendanceState } from '../src/entities/attendance/model/types';
import {
  applyAttendanceChange,
  baseTeamId,
  getStudyCell,
  studyDisplayName,
} from '../src/entities/study-team/model/db';

test('출결 변경은 새 객체를 돌려주고 원본은 바꾸지 않는다', () => {
  const attendance = {
    'w2|study|101': { statuses: { 1001: 'unmarked', 1002: 'late' } },
  } as unknown as AttendanceState;
  const next = applyAttendanceChange(attendance, {
    teamId: '101',
    weekNum: 2,
    memberKey: '1001',
    status: 'present',
  });
  assert.equal(getStudyCell(next, '101', 2, '1001')?.status, 'present');
  assert.equal(getStudyCell(next, '101', 2, '1002')?.status, 'late');
  assert.equal(getStudyCell(attendance, '101', 2, '1001')?.status, 'unmarked');
});

test('없는 주차 레코드에 대한 변경은 무시한다', () => {
  const next = applyAttendanceChange(
    {},
    { teamId: 'X', weekNum: 1, memberKey: 'm', status: 'present' },
  );
  assert.deepEqual(next, {});
});

test('팀 카드 제목은 설정한 스터디 이름이고, 없으면 팀 이름이다', () => {
  assert.equal(studyDisplayName({ teamName: 'A팀', studyName: '논문 리뷰' }), '논문 리뷰');
  assert.equal(studyDisplayName({ teamName: 'A팀', studyName: '' }), 'A팀');
});

test('BASE 트랙 id는 기수와 트랙으로 정해진다', () => {
  assert.equal(baseTeamId(27, 'ANALYSIS'), 'base_27_analysis');
  assert.equal(baseTeamId(26, 'ENGINEERING'), 'base_26_eng');
});
