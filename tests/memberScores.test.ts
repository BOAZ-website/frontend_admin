import assert from 'node:assert/strict';
import test, { after, before, mock } from 'node:test';

import initSqlJs from 'sql.js';

import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import {
  baseMemberScores,
  memberScoreKey,
  memberScoreOf,
} from '../src/pages/attendance-internal-category/model/memberScores';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

before(() => mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00+09:00') }));
after(() => mock.timers.reset());

test('BASE 점수는 반기 등록마다 세션 점수 소계를 그대로 쓴다', async () => {
  const db = createDatabase(await initSqlJs(), schemaSql, `${seedSql}\n${devSeedSql}`);
  const router = createRouter(MOCK_ROUTES);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const { rows } = (
    router.dispatch(db, 'GET', '/api/v1/admin/attendance/seasons/27/scores?unit=VACATION') as {
      data: SeasonScores;
    }
  ).data;
  const scores = baseMemberScores(rows);

  assert.equal(scores.size, rows.length);
  // 36번은 엔지니어링이 본래 부문이고 분석을 병행한다. 두 부문의 감점이 합쳐진 값이다.
  assert.equal(memberScoreOf(scores, '', '36')?.totalScore, -7);
  assert.equal(memberScoreOf(scores, '', '0'), undefined);
  assert.equal(memberScoreOf(null, '', '36'), undefined);
});

test('줄 구분을 모르면 멘멘 줄을 쓰고, 친바 줄이 없으면 멘멘으로 대신하지 않는다', () => {
  const score = { isLeader: false, attendedCount: 1, totalScore: 2 };
  const scores = new Map([[memberScoreKey('1', '2', '멘멘'), score]]);
  assert.equal(memberScoreOf(scores, '1', '2'), score);
  assert.equal(memberScoreOf(scores, '1', '2', '친바'), undefined);
});
