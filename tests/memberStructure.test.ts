/** 임시 DB의 동아리원(member)과 소셜 로그인 계정(users)이 나뉘어 있고, API의 회원 id가 member.id인지 확인한다(#370). */
import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { ScoreSheetResponse } from '../src/entities/attendance/model/dto';
import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import type { MemberListItem } from '../src/entities/club-member/model/memberDto';
import type { UserProfile } from '../src/entities/user/model/types';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { setSession } from '../src/shared/api/mock/session';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';
import { setStudyLeader } from './groupApi';

const ATTENDANCE = '/api/v1/admin/attendance';

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, `${seedSql}\n${devSeedSql}`);
  setSession(db, { adminId: 1 });
  const router = createRouter(MOCK_ROUTES);
  const get = <T>(path: string) => router.dispatch(db, 'GET', path, undefined) as T;
  return { db, get };
}

/** 계정 없는 회원에게도 계정을 붙인다. 계정 id와 회원 id를 섞어 쓰면 값이 어긋나게 id를 띄운다. */
function linkAccounts(db: Awaited<ReturnType<typeof setup>>['db']) {
  db.run(`INSERT INTO users (id, provider, provider_id, member_type)
          SELECT id + 5000, 'kakao', 't-' || id, 'MEMBER' FROM member WHERE source_user_id IS NULL`);
  db.run('UPDATE member SET source_user_id = id + 5000 WHERE source_user_id IS NULL');
}

test('승격 원본 계정은 28기 회원에게만 있고 계정 id는 회원 id와 다르다', async () => {
  const { db } = await setup();
  const rows = queryAll<{ id: number; term: number; source_user_id: number | null; name: string }>(
    db,
    'SELECT id, term, source_user_id, name FROM member',
  );
  assert.ok(rows.some((row) => row.term === 28));
  rows.forEach((row) => assert.equal(row.source_user_id !== null, row.term === 28));

  // source_user_id에는 외래 키가 없어 짝이 맞는지 여기서 본다.
  const linked = queryAll<{ id: number; user_id: number; member_type: string; provider: string }>(
    db,
    `SELECT u.id, a.id AS user_id, a.member_type, a.provider
       FROM member u JOIN users a ON a.id = u.source_user_id AND a.name = u.name`,
  );
  assert.equal(linked.length, rows.filter((row) => row.term === 28).length);
  // 나머지 계정은 아직 승격하지 않은 지원자뿐이다.
  assert.deepEqual(
    queryAll(
      db,
      `SELECT a.id, a.member_type FROM users a
        WHERE NOT EXISTS (SELECT 1 FROM member u WHERE u.source_user_id = a.id) ORDER BY a.id`,
    ),
    queryAll(
      db,
      "SELECT user_id AS id, 'OUTSIDER' AS member_type FROM applicants ORDER BY user_id",
    ),
  );
  linked.forEach((row) => {
    assert.notEqual(row.id, row.user_id);
    assert.deepEqual([row.member_type, row.provider], ['MEMBER', 'kakao']);
  });
});

test('users의 가입 경로는 백엔드처럼 소문자만 받고, 같은 소셜 계정은 하나만 둔다', async () => {
  const { db } = await setup();
  const insert = (provider: string, providerId: string) =>
    db.run("INSERT INTO users (provider, provider_id, member_type) VALUES (?, ?, 'OUTSIDER')", [
      provider,
      providerId,
    ]);
  assert.throws(() => insert('KAKAO', 'new-1'), /CHECK/);
  insert('google', 'new-1');
  assert.throws(() => insert('google', 'new-1'), /UNIQUE/);
});

test('MEM-07과 회원 선택 목록의 id는 계정이 있는 회원도 member.id다', async () => {
  const { get } = await setup();
  const { data } = get<{ data: MemberListItem }>('/api/v1/admin/members/1001');
  assert.deepEqual(data, {
    member_id: 1001,
    version: 0,
    name: '김하린',
    name_suffix: null,
    display_name: '김하린',
    term: 28,
    track: 'ANALYSIS',
    status: 'ACTIVE',
    parallel_track: null,
    phone: null,
    email: null,
    birth_date: null,
    university: null,
    major: null,
    team_name: null,
    is_leader: null,
  });

  const users = get<UserProfile[]>('/api/v1/users?semester=27-1');
  assert.equal(users.find((user) => user.id === 1001)?.provider, 'kakao');
  // 계정이 없는 27기 회원도 목록에서 빠지지 않는다.
  assert.equal(users.find((user) => user.id === 71)?.provider, null);
});

/** 응답 안에서 enrollment_id와 member_id를 함께 가진 항목을 모두 모은다. */
function memberPairs(value: unknown): [number, number][] {
  if (Array.isArray(value)) return value.flatMap(memberPairs);
  if (typeof value !== 'object' || value === null) return [];
  const own: [number, number][] =
    'enrollment_id' in value &&
    'member_id' in value &&
    typeof value.enrollment_id === 'number' &&
    typeof value.member_id === 'number'
      ? [[value.enrollment_id, value.member_id]]
      : [];
  return [...own, ...Object.values(value).flatMap(memberPairs)];
}

test('그룹, 스터디 출석부, 반기 점수의 member_id가 반기 등록의 회원과 같다', async () => {
  const { db, get } = await setup();
  linkAccounts(db);
  const memberOf = new Map(
    queryAll<{ id: number; member_id: number }>(
      db,
      'SELECT id, member_id FROM member_enrollment',
    ).map((row) => [row.id, row.member_id]),
  );
  const groups = get<{ data: { group_id: string | number; group_type: string }[] }>(
    `${ATTENDANCE}/seasons/27/groups`,
  ).data;
  const study = groups.find((group) => group.group_type === 'STUDY');
  const adv = groups.find((group) => group.group_type === 'ADV_TEAM');
  assert.ok(study && adv);
  [
    `${ATTENDANCE}/seasons/27/groups`,
    `${ATTENDANCE}/groups/${study.group_id}`,
    `${ATTENDANCE}/groups/${adv.group_id}`,
    `${ATTENDANCE}/study/groups/${study.group_id}/sheet`,
    `${ATTENDANCE}/seasons/27/scores`,
  ].forEach((path) => {
    const pairs = memberPairs(get(path));
    assert.ok(pairs.length > 0, path);
    pairs.forEach(([enrollmentId, memberId]) =>
      assert.equal(memberId, memberOf.get(enrollmentId), path),
    );
  });
});

test('엑셀 양식 점수표의 스터디 점수가 같은 회원의 반기 STUDY 소계와 같다', async () => {
  const { db, get } = await setup();
  linkAccounts(db);
  const studyOf = new Map(
    get<{ data: SeasonScores }>(`${ATTENDANCE}/seasons/27/scores`).data.rows.map((row) => [
      row.member_id,
      row.scores.find((score) => score.kind === 'STUDY')?.subtotal ?? 0,
    ]),
  );
  const { members } = get<ScoreSheetResponse>('/api/v1/attendance/score-sheet?group=BASE');
  assert.ok(members.some((member) => member.baseStudyScore !== 0));
  members.forEach((member) => assert.equal(member.baseStudyScore, studyOf.get(member.id) ?? 0));
});

test('엑셀 양식 점수표의 병행 표시는 병행 부문이 등록된 회원에게만 붙는다', async () => {
  const { get } = await setup();
  const { members } = get<ScoreSheetResponse>('/api/v1/attendance/score-sheet?group=BASE');
  // 26-2 시드에서 병행 부문이 등록된 회원(member_enrollment.parallel_track)
  const parallel = [71, 72, 78];
  assert.deepEqual(
    members
      .filter((member) => member.parallelGiveup === '미연동')
      .map((member) => member.id)
      .sort((a, b) => a - b),
    parallel,
  );
  assert.ok(members.length > parallel.length);
  members
    .filter((member) => !parallel.includes(member.id))
    .forEach((member) => assert.equal(member.parallelGiveup, '-'));
});

test('엑셀 양식 점수표의 임원 점수는 현재 ADV 팀장과 스터디 그룹장만 받는다', async () => {
  const { db, get } = await setup();
  const officerScores = () =>
    new Map(
      get<ScoreSheetResponse>('/api/v1/attendance/score-sheet?group=BASE').members.map((member) => [
        member.id,
        member.officerScore,
      ]),
    );
  const before = officerScores();
  // 81은 ADV 팀장, 47은 스터디 37의 그룹장, 71과 72는 맡은 그룹이 없다.
  assert.deepEqual(
    [81, 47, 71, 72].map((id) => before.get(id)),
    [2, 2, 0, 0],
  );

  // 그룹장을 바꾸면 물러난 사람은 빠지고, BASE 팀장은 임원 점수를 받지 않는다.
  setStudyLeader(db, 37, 71);
  db.run("UPDATE teams SET leader_id = 72 WHERE id = 'base_27_analysis'");
  const after = officerScores();
  assert.deepEqual(
    [47, 71, 72].map((id) => after.get(id)),
    [0, 2, 0],
  );
});
