import assert from 'node:assert/strict';
import test from 'node:test';

import type { SeasonScoreRow } from '../src/entities/attendance/model/seasonScoreDto';
import { parallelDeductions } from '../src/pages/attendance-scores/model/parallelDeductions';

const rowOf = (details: [ruleKey: string, count: number, points: number][]) =>
  ({
    scores: [
      {
        kind: 'SESSION',
        details: details.map(([rule_key, count, points]) => ({
          rule_key,
          count,
          points,
          subtotal: count * points,
        })),
      },
    ],
  }) as unknown as SeasonScoreRow;

test('병행 줄은 병행 부문 칸의 횟수에 항목별 배점을 곱하고 점수에 안 드는 칸은 세지 않는다', () => {
  // 휴강 주차의 지각은 호출하는 쪽이 null로 넘긴다.
  assert.deepEqual(
    parallelDeductions(rowOf([['LATE', 1, -1]]), [null, 'LATE', 'PRESENT']),
    [-1, 0, 0, -1],
  );
  assert.deepEqual(
    parallelDeductions(
      rowOf([
        ['EARLY_LEAVE', 1, -1],
        ['EXCUSED_ABSENCE', 2, -3],
        ['PARALLEL_COMPLETED', 1, 10],
      ]),
      ['EARLY_LEAVE', 'EXCUSED_ABSENCE'],
    ),
    [0, -1, -3, 6],
  );
});

test('무단지각이 묶음 감점으로 환산되면 병행 줄에는 무단지각 감점을 넣지 않는다', () => {
  const late = ['UNEXCUSED_LATE', 'UNEXCUSED_LATE', 'UNEXCUSED_LATE', 'UNEXCUSED_LATE'] as const;
  assert.deepEqual(
    parallelDeductions(rowOf([['UNEXCUSED_LATE', 2, -1]]), late.slice(0, 2)),
    [-2, 0, 0, -2],
  );
  assert.deepEqual(
    parallelDeductions(
      rowOf([
        ['UNEXCUSED_LATE', 1, -1],
        ['UNEXCUSED_LATE_BUNDLE', 1, -4],
      ]),
      late,
    ),
    [0, 0, 0, 0],
  );
});
