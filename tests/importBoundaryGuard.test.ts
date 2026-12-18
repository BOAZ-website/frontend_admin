/**
 * 층 경계 lint(eslint.config.js)가 정적·동적 import, 별칭·상대 경로를 모두 잡는지 검사한다(R2-2, D1-2).
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { ESLint } from 'eslint';

const ROOT = join(import.meta.dirname, '..');
const eslint = new ESLint({ cwd: ROOT });

async function violations(file: string, code: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: join(ROOT, file) });
  return result.messages.filter((m) => /^boundary\/no-path$/.test(m.ruleId ?? '')).length;
}

const MOCK = 'src/shared/api/mock/zz.ts';
const UI = 'src/shared/ui/zz.ts';
const LIB = 'src/shared/lib/zz.ts';
const ENTITY = 'src/entities/zz.ts';

const blocked: [string, string][] = [
  [MOCK, "import '../../../app/App';"],
  [MOCK, "import '@/pages/x';"],
  [MOCK, "void import('../../../app/App');"],
  [MOCK, "void import('@/features/x');"],
  [UI, "import '@/shared/api/client';"],
  [UI, "void import('@/shared/api/client');"],
  [UI, "void import('../api/client');"],
  [UI, "import '../../shared/api/client';"],
  [UI, "void import('./../../shared/api/client');"],
  [UI, "import '@/shared/ui/../api/client';"],
  [UI, "export * from '../api/client';"],
  [UI, 'void import(`@/shared/api/client`);'],
  [UI, 'void import(`../api/client`);'],
  [UI, "void import('@/entities/x');"],
  [LIB, "void import('@/widgets/x');"],
  [LIB, "void import('../../pages/x');"],
  [ENTITY, "import '../pages/x';"],
  [ENTITY, "void import('@/pages/x');"],
  [ENTITY, "void import('../app/x');"],
];

for (const [file, code] of blocked) {
  test(`막는다: ${file} ${code}`, async () => {
    assert.ok((await violations(file, code)) > 0);
  });
}

test('이름만 비슷한 경로(@/shared/apiClient)는 막지 않는다', async () => {
  assert.equal(
    await violations(UI, "import '@/shared/apiClient'; void import('@/shared/apiClient');"),
    0,
  );
  assert.equal(await violations(UI, "import '../apiClient'; import './api';"), 0);
});

test('임시 API(mock)는 entities를 정적·동적 모두 가져올 수 있다', async () => {
  assert.equal(await violations(MOCK, "import '@/entities/x'; void import('@/entities/y');"), 0);
});
