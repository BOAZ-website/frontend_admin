import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import type { RuleSetDetail, RuleSetList } from '../src/entities/score-rule/model/ruleSet';
import { createRouter } from '../src/shared/api/mock/router';
import { adminAccountRoutes } from '../src/shared/api/mock/routes/adminAccountRoutes';
import { ruleSetRoutes } from '../src/shared/api/mock/routes/ruleSetRoutes';
import { seasonScoreRoutes } from '../src/shared/api/mock/routes/seasonScoreRoutes';
import { createDatabase, execute } from '../src/shared/db/createDatabase';

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const BASE = '/api/v1/admin/attendance/score-rule-sets';

test('기본값과 다른 배점의 새 규칙 버전이 반기 점수 집계에 쓰인다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(
    SQL,
    [read('schema.sql'), read('event-schema.sql')].join('\n'),
    [read('seed.sql'), read('event-seed.sql'), read('seed-dev.sql')].join('\n'),
  );
  const router = createRouter([...ruleSetRoutes, ...seasonScoreRoutes, ...adminAccountRoutes]);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const { data: list } = router.dispatch(db, 'GET', BASE, undefined) as { data: RuleSetList };
  const rules = list.required_rule_keys.flatMap(({ scope, rule_keys: keys }) =>
    keys.map((rule_key) => ({
      scope,
      rule_key,
      points: scope === 'SESSION' && rule_key === 'PRESENT' ? 50 : 0,
    })),
  );
  const { data: created } = router.dispatch(db, 'POST', BASE, {
    name: '배점 확인',
    unexcused_late_bundle_size: 9,
    study_complete_max_absences: 4,
    rules,
  }) as { data: RuleSetDetail };
  execute(db, 'UPDATE activity_season SET score_rule_set_id = ? WHERE id = 27', [created.id]);

  const { data } = router.dispatch(
    db,
    'GET',
    '/api/v1/admin/attendance/seasons/27/scores',
    undefined,
  ) as { data: SeasonScores };
  assert.equal(data.score_rule_set.unexcused_late_bundle_size, 9);
  assert.equal(data.score_rule_set.study_complete_max_absences, 4);
  const [{ values }] = db.exec('SELECT present_score FROM score_rules WHERE rowid = ' + created.id);
  assert.equal(values[0][0], 50);
});
