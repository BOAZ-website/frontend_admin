import assert from 'node:assert/strict';
import test from 'node:test';

import { buildScoreCsv } from '../src/pages/attendance-scores/model/scoreCsv';

test('점수 집계표 CSV는 숫자는 그대로, 문자열은 따옴표로 감싸고 줄은 CRLF로 나눈다', () => {
  const csv = buildScoreCsv(
    ['1주차', '2주차'],
    [
      {
        term: 28,
        trackLabel: '분석',
        name: '홍길동',
        sessionWeeks: ['출석', '결석'],
        scores: [0, -1, 0, 10, -2.5, 7.5],
      },
      {
        term: 27,
        trackLabel: '',
        name: '=SUM(A1)',
        sessionWeeks: ['미정', '-'],
        scores: ['-', '-', '-', 3, 0, 3],
      },
    ],
  );
  assert.equal(
    csv,
    '\uFEFF"기수","부문","이름","1주차","2주차","지각","조퇴","결석","출석점수","스터디 점수","총 점수"\r\n' +
      '"28기","분석","홍길동","출석","결석",0,-1,0,10,-2.5,7.5\r\n' +
      '"27기","","\'=SUM(A1)","미정","\'-","\'-","\'-","\'-",3,0,3',
  );
});
