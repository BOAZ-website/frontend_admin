/**
 * 운영 빌드 결과물에 개발용 기준 날짜 코드와 패널이 없는지 실제 번들로 확인한다.
 * 운영 빌드는 import.meta.env.DEV가 false라 shouldUseMockApi() 분기가 통째로 빠져야 한다.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';

import { build, type Rollup } from 'vite';

test(
  '운영 번들에 boaz_dev_today, 개발 기준 날짜 패널, 임시 API 본체가 없다',
  { timeout: 120_000 },
  async () => {
    const result = (await build({
      configFile: join(import.meta.dirname, '..', 'vite.config.ts'),
      mode: 'production',
      logLevel: 'silent',
      build: { write: false },
    })) as Rollup.RollupOutput | Rollup.RollupOutput[];
    const outputs = (Array.isArray(result) ? result : [result]).flatMap(({ output }) => output);

    const names = outputs.map((item) => item.fileName);
    assert.deepEqual(
      names.filter((name) => /devclock/i.test(name)),
      [],
    );

    const code = outputs.map((item) => (item.type === 'chunk' ? item.code : '')).join('\n');
    assert.ok(code.length > 10_000, '번들을 읽지 못했다');
    for (const marker of [
      'boaz_dev_today',
      'boaz_dev_scenario',
      'boaz_dev_cases_open',
      '클라우드 실습',
      "'boaz_dev'",
      '개발 기준 날짜',
      '__mock-ping',
      'setupWorker',
    ]) {
      assert.equal(code.includes(marker), false, `${marker} 가 운영 번들에 있다`);
    }
  },
);
