import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { DEV_SEED_FILES, SEED_FILES } from '../src/shared/db/sqlFiles';

// 전화번호는 숫자만 저장한다(R10-18). 시드와 화면 샘플에 하이픈 든 전화번호가 남으면 형식 검사와 어긋난다.
const HYPHENATED_PHONE = /\b0\d{1,2}-\d{3,4}-\d{4}\b/;
const FILES = [
  ...[...SEED_FILES, ...DEV_SEED_FILES].map((name) => `../db/${name}`),
  '../src/pages/recruiting-evaluation/model/evaluationMock.ts',
  '../src/pages/recruiting-manage/ui/RecruitmentManagePage.tsx',
];

for (const file of FILES) {
  test(`${file.split('/').pop()}에 하이픈 든 전화번호가 없다`, () => {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.equal(HYPHENATED_PHONE.exec(text)?.[0], undefined);
  });
}
