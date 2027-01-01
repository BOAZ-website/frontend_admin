import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import {
  DRAFT_TTL_MS,
  forgetDraftsExcept,
  keepDraftForRelogin,
  purgeExpiredDrafts,
  registerDraftSnapshot,
  takeRecoveredDraft,
} from '../src/pages/recruiting-evaluation/model/draftRecovery';

const DRAFT = { decision: 'PASS', score: 8, memo: '의견', interview_question: '질문' } as const;
const KEY = 'boaz_evaluation_drafts';
const store = new Map<string, string>();
let isBlocked = false;

beforeEach(() => {
  store.clear();
  isBlocked = false;
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (isBlocked) throw new Error('QuotaExceededError');
        store.set(key, value);
      },
      removeItem: (key: string) => store.delete(key),
    },
  });
});
// 남은 만료 타이머를 지워 테스트 프로세스가 30분 기다리지 않게 한다.
afterEach(() => forgetDraftsExcept());

function keep(accountId: number, applicantId: number, now?: number): boolean {
  const unregister = registerDraftSnapshot(() => ({ accountId, applicantId, draft: DRAFT }));
  const isKept = keepDraftForRelogin(now) !== null;
  unregister();
  return isKept;
}

test('같은 계정과 지원서로만 한 번 꺼낸다', () => {
  assert.equal(keep(1, 101), true);
  assert.equal(takeRecoveredDraft(2, 101), null);
  assert.equal(takeRecoveredDraft(1, 102), null);
  assert.deepEqual(takeRecoveredDraft(1, 101), DRAFT);
  assert.equal(takeRecoveredDraft(1, 101), null);
  assert.equal(store.has(KEY), false);
});

test('남길 초안이 없거나 저장소를 쓸 수 없으면 남기지 않는다', () => {
  assert.equal(keepDraftForRelogin(), null);
  const unregister = registerDraftSnapshot(() => null);
  assert.equal(keepDraftForRelogin(), null);
  unregister();
  isBlocked = true;
  assert.equal(keep(1, 101), false);
});

test('30분이 지난 초안은 저장소에서 지운다', () => {
  const now = Date.now();
  keep(1, 101, now);
  purgeExpiredDrafts(now + DRAFT_TTL_MS - 1);
  assert.equal(store.has(KEY), true);
  purgeExpiredDrafts(now + DRAFT_TTL_MS);
  assert.equal(store.has(KEY), false);
});

test('다른 계정으로 로그인하면 그 계정 것만, 로그아웃하면 모두 지운다', () => {
  keep(1, 101);
  keep(2, 101);
  forgetDraftsExcept(2);
  assert.equal(takeRecoveredDraft(1, 101), null);
  assert.deepEqual(takeRecoveredDraft(2, 101), DRAFT);
  keep(1, 101);
  forgetDraftsExcept();
  assert.equal(store.has(KEY), false);
});

test('깨진 저장값과 고를 수 없는 판정은 되살리지 않는다', () => {
  store.set(KEY, '{');
  assert.equal(takeRecoveredDraft(1, 101), null);
  const broken = { ...DRAFT, decision: 'PENDING' };
  store.set(
    KEY,
    JSON.stringify([{ accountId: 1, applicantId: 101, savedAt: Date.now(), draft: broken }]),
  );
  assert.equal(takeRecoveredDraft(1, 101), null);
});
