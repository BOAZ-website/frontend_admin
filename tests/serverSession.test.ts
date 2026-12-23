import assert from 'node:assert/strict';
import test from 'node:test';
import { serverSession } from '../src/entities/auth/model/serverSession';
import { ApiError } from '../src/shared/api/apiError';

const me = {
  admin_id: 42,
  name: '운영진',
  display_name: '운영진',
  team_name: '서비스운영팀',
  effective_permissions: [],
};
const claims = {
  type: 'ADMIN',
  tokenType: 'ACCESS',
  sub: '42',
  username: 'operator',
  role: 'TEAM',
};
const tokenOf = (payload: unknown) =>
  `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`;

test('인증된 계정과 일치하는 표시용 역할 네 종류를 읽는다', () => {
  for (const role of ['MASTER', 'SUPER', 'TEAM', 'HOST'] as const) {
    const session = serverSession(tokenOf({ ...claims, role }), me);
    assert.equal(session.role, role);
    assert.equal(session.kind, role === 'HOST' ? 'HOST' : 'ADMIN');
    assert.equal(session.teamName, role === 'HOST' ? null : me.team_name);
    assert.equal(session.accountId, 42);
    // 실제 HOST 그룹 연결은 별도 후속 작업이며 여기서 추정하지 않는다.
    assert.deepEqual(session.leaderTeamIds, []);
  }
});

test('잘못된 형식·계정·토큰 종류·역할은 거절하고 민감 값 없이 실패 단계를 남긴다', (t) => {
  const logs: unknown[][] = [];
  t.mock.method(console, 'error', (...args: unknown[]) => logs.push(args));
  const tokens = [
    'no-dot-token',
    'a.@@.b',
    tokenOf({ ...claims, sub: '43' }),
    tokenOf({ ...claims, tokenType: 'REFRESH' }),
    tokenOf({ ...claims, role: 'UNKNOWN' }),
    tokenOf({ ...claims, type: 'USER' }),
  ];
  for (const token of tokens) {
    assert.throws(
      () => serverSession(token, me),
      (error: unknown) => error instanceof ApiError && error.code === 'INVALID_RESPONSE',
    );
  }
  assert.equal(logs.length, tokens.length);
  assert.ok(logs.some((entry) => JSON.stringify(entry).includes('token-format')));
  assert.ok(logs.some((entry) => JSON.stringify(entry).includes('session-claims')));
  assert.ok(tokens.every((token) => !JSON.stringify(logs).includes(token)));
  assert.equal(JSON.stringify(logs).includes('operator'), false);
});
