import assert from 'node:assert/strict';
import test from 'node:test';

import { buildScoreCsv } from '../src/pages/attendance-scores/model/scoreCsv';

test('점수 집계표 CSV는 숫자는 그대로, 사용자 입력은 수식을 막고, 빈 값 -는 그대로 적는다', () => {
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
        sessionWeeks: ['미정', '출석'],
        scores: [null, null, null, 3, 0, 3],
      },
    ],
  );
  assert.equal(
    csv,
    '\uFEFF"기수","부문","이름","1주차","2주차","지각","조퇴","결석","출석점수","스터디 점수","총 점수"\n' +
      '"28기","분석","홍길동","출석","결석",0,-1,0,10,-2.5,7.5\n' +
      '"27기","","\'=SUM(A1)","미정","출석","-","-","-",3,0,3\n',
  );
});
