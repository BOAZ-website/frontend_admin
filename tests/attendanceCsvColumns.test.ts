import assert from 'node:assert/strict';
import test from 'node:test';

import {
  matrixCsvColumns,
  studyCsvColumns,
} from '../src/pages/attendance-internal-category/model/attendanceCsvColumns';

const weeksOf = (suffix: string) =>
  [1, 2, 3].map((weekNum) => ({ weekNum, label: `${weekNum}${suffix}` }));
/** 2번은 날짜를 정하지 않았고(`-`), 3번은 값이 없다. */
const dates = { 1: ' 7/4 ', 2: '-' };
const labelsOf = (columns: readonly { label: string }[]) => columns.map((column) => column.label);

test('BASE CSV 머리글: 순번은 빼고 주차는 날짜로 적으며, 날짜가 없으면 주차 이름을 적는다', () => {
  assert.deepEqual(labelsOf(matrixCsvColumns(weeksOf('주차'), false, dates)), [
    '기수',
    '부문',
    '이름',
    '7/4',
    '2주차',
    '3주차',
    '결석',
    '무단결석',
    '지각조퇴',
    '병행 여부',
    '세션 출석 점수',
  ]);
});

test('ADV CSV 머리글에는 비대면 횟수가 더 있다', () => {
  assert.deepEqual(labelsOf(matrixCsvColumns(weeksOf('주차'), true, dates)), [
    '기수',
    '부문',
    '이름',
    '7/4',
    '2주차',
    '3주차',
    '결석',
    '무단결석',
    '지각조퇴',
    '비대면 횟수',
    '병행 여부',
    '세션 출석 점수',
  ]);
});

test('스터디 CSV 머리글: 순번과 사유는 없고 회차는 날짜와 회차를 함께 적으며, 유형은 멘멘에만 있다', () => {
  const rounds = ['7/4 (1회차)', '2회차', '3회차', '참여 횟수', '스터디장', '점수'];
  assert.deepEqual(labelsOf(studyCsvColumns(weeksOf('회차'), false, dates)), [
    '기수',
    '이름',
    ...rounds,
  ]);
  assert.deepEqual(labelsOf(studyCsvColumns(weeksOf('회차'), true, dates)), [
    '기수',
    '이름',
    '유형',
    ...rounds,
  ]);
});
