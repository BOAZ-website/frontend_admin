import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { AttendanceMetaResponse } from '../src/entities/attendance/model/dto';
import { semestersByViewCohort } from '../src/pages/attendance-internal-category/model/semestersByViewCohort';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute } from '../src/shared/db/createDatabase';
import { schemaSql as schema, seedSql as seed } from './dbSql';

test('ADV 기수가 같은 진행 예정 반기가 있어도 화면이 보는 진행 중 반기를 고른다', async () => {
  const db = createDatabase(await initSqlJs(), schema, seed);
  const router = createRouter(MOCK_ROUTES);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const activeTerm = 27;
  const advTerm = 26;
  execute(db, "DELETE FROM activity_season WHERE status = 'DRAFT'");
  execute(
    db,
    `INSERT INTO activity_season (id, name, base_term, adv_term, year, half, status, score_rule_set_id)
     SELECT 99, '27-1', 28, ?, 2027, 'H1', 'DRAFT', score_rule_set_id FROM activity_season WHERE base_term = ?`,
    [advTerm, activeTerm],
  );
  const meta = router.dispatch(
    db,
    'GET',
    '/api/v1/attendance/meta',
    undefined,
  ) as AttendanceMetaResponse;

  assert.equal(semestersByViewCohort(meta.semesters, 'ADV')[advTerm]?.cohort, activeTerm);
  assert.equal(semestersByViewCohort(meta.semesters, 'BASE')[activeTerm]?.cohort, activeTerm);
});
