import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSubscriptionCsv,
  subscriptionCsvFilename,
} from '../src/pages/recruiting-manage/model/subscriptionCsv';

test('전체 신청 명단의 순서와 화면의 신청 일시 형식을 유지한다', () => {
  const subscriptions = [
    { id: 2, email: 'second@example.com', created_at: '2026-12-22T12:30:00' },
    { id: 1, email: 'first@example.com', created_at: '2026-12-21T09:00:00' },
  ];
  assert.equal(
    buildSubscriptionCsv(subscriptions),
    '\uFEFF"이메일","신청 일시"\n"second@example.com","2026-12-22 12:30:00"\n"first@example.com","2026-12-21 09:00:00"\n',
  );
  assert.deepEqual(
    subscriptions.map((item) => item.id),
    [2, 1],
  );
});

test('쉼표·따옴표·줄바꿈은 보존하고 수식으로 시작하는 값은 실행을 막는다', () => {
  const csv = buildSubscriptionCsv([
    { id: 1, email: 'a,"b\nc@example.com', created_at: '2026-12-22T00:00:00' },
    { id: 2, email: ' =SUM(1,2)@example.com', created_at: '2026-12-22T00:00:00' },
  ]);
  assert.ok(csv.includes('"a,""b\nc@example.com"'));
  assert.ok(csv.includes('"\' =SUM(1,2)@example.com"'));
});

test('빈 명단은 파일 내용이 없고 파일명은 한국 시각을 사용한다', () => {
  assert.equal(buildSubscriptionCsv([]), '');
  assert.equal(
    subscriptionCsvFilename(new Date('2026-12-21T16:05:09Z')),
    'BOAZ_사전알림명단_20261222_010509.csv',
  );
});
