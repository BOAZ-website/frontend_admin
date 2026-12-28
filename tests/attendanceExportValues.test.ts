import assert from 'node:assert/strict';
import test from 'node:test';

import {
  attendedCountValue,
  concurrentValue,
  countValue,
  leaderValue,
  memoValue,
  nameValue,
  parallelScoreValue,
  studyScoreValue,
  teamScoreValue,
  termValue,
  trackValue,
  weekStatusValue,
} from '../src/pages/attendance-internal-category/model/attendanceExportValues';
import { BLANK_CELL } from '../src/shared/lib/csv';

test('기수·이름은 문자열, 없으면 기본값을 쓴다', () => {
  assert.equal(termValue({ term: 27 }), '27기');
  assert.equal(termValue(undefined), '28기');
  assert.equal(nameValue({ name: '홍길동' }), '홍길동');
  assert.equal(nameValue({ name: null }), '');
});

test('출결 코드는 문자열로 적고 기록이 없는 칸은 -(수식 방지 없음)다', () => {
  const row = {
    weekData: {
      1: { status: 'present' as const },
      2: { status: 'unexcusedAbsent' as const },
      3: { status: 'unmarked' as const },
    },
  };
  assert.equal(weekStatusValue(row, 1), '1');
  assert.equal(weekStatusValue(row, 2), 'X');
  assert.equal(weekStatusValue(row, 3), BLANK_CELL);
  assert.equal(weekStatusValue(row, 9), BLANK_CELL);
  assert.equal(weekStatusValue(undefined, 1), BLANK_CELL);
});

test('횟수·점수는 숫자 그대로(음수 포함)이고 없으면 0이다', () => {
  assert.equal(countValue({ totalScore: -3 }, 'totalScore'), -3);
  assert.equal(countValue({ absenceCount: 2 }, 'absenceCount'), 2);
  assert.equal(countValue({}, 'remoteCount'), 0);
  assert.equal(countValue(undefined, 'lateEarlyLeaveCount'), 0);
});

test('팀 점수 열은 소속 팀만 숫자, 나머지는 -다', () => {
  assert.equal(teamScoreValue({ teamId: 'a', totalScore: -1.5 }, 'a'), -1.5);
  assert.equal(teamScoreValue({ teamId: 'a' }, 'a'), 0);
  assert.equal(teamScoreValue({ teamId: 'b', totalScore: 4 }, 'a'), BLANK_CELL);
});

test('부문·병행·스터디장·스터디 점수·비고·참여 횟수 칸', () => {
  assert.equal(trackValue('AI'), 'AI');
  assert.equal(trackValue('', BLANK_CELL), BLANK_CELL);
  assert.equal(trackValue(''), '');
  assert.equal(concurrentValue({ isConcurrent: true }), '병행');
  assert.equal(concurrentValue({}), '비병행');
  assert.equal(leaderValue(true), '1');
  assert.equal(leaderValue(false), BLANK_CELL);
  assert.equal(studyScoreValue({ hasAllStudyRounds: true, totalScore: -2 }), -2);
  assert.equal(studyScoreValue({ hasAllStudyRounds: false, totalScore: 5 }), '');
  assert.equal(memoValue({ weekData: { 2: { memo: '=사유' } } }, 2), '=사유');
  assert.equal(memoValue({}, 2), '');
  assert.equal(attendedCountValue({ attendedCount: 3 }), '3회');
  assert.equal(attendedCountValue(undefined), '0회');
});

test('점수를 읽지 못한 칸(null)은 0이 아니라 -다', () => {
  const row = {
    teamId: 'a',
    totalScore: null,
    parallelScore: null,
    attendedCount: null,
    isConcurrent: true,
  };
  assert.equal(countValue(row, 'totalScore'), BLANK_CELL);
  assert.equal(teamScoreValue(row, 'a'), BLANK_CELL);
  assert.equal(parallelScoreValue(row), BLANK_CELL);
  assert.equal(attendedCountValue(row), BLANK_CELL);
  assert.equal(studyScoreValue({ ...row, hasAllStudyRounds: false }), BLANK_CELL);
  // 읽은 0점은 그대로 0이다.
  assert.equal(countValue({ totalScore: 0 }, 'totalScore'), 0);
  assert.equal(parallelScoreValue({ isConcurrent: true, parallelScore: 0 }), 0);
});
