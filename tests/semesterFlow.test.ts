/**
 * 반기 전환 전체 흐름(#247): 반기 종료 → 다음 반기 시작 → 명단 등록 → 그룹 만들기 → 출결 제출 → 승인 → 점수 조회.
 * 끝에서 지난 반기가 읽기 전용인지, 새 반기와 지난 반기의 명단·점수가 섞이지 않는지 본다.
 * 기준 날짜는 Date를 고정해 옮긴다(종료 가능 여부·제출 가능 주차가 오늘 날짜를 따른다).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after, before, mock } from 'node:test';

import initSqlJs from 'sql.js';

import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import type { CreateSeasonRequest } from '../src/entities/cohort/model/seasonDto';
import { ApiError } from '../src/shared/api/apiError';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { exportSnapshot, restoreSnapshot } from '../src/shared/db/devSnapshot';

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const schema = `${read('schema.sql')}\n${read('event-schema.sql')}`;
const seed = `${read('seed.sql')}\n${read('event-seed.sql')}`;

const BASE = '/api/v1/admin/attendance';
const PREV = 27; // 시드의 26-2(진행 중)
const BEFORE_END = '2026-12-01T12:00:00+09:00';
const AFTER_END = '2027-01-04T12:00:00+09:00';
const HELD_ON = '2027-01-04';

const NEXT_SEASON: CreateSeasonRequest = {
  name: '27-1',
  half: 'H1',
  base_term: 28,
  adv_term: 27,
  score_rule_set_id: 1,
  periods: [
    { period_type: 'VACATION', start_date: '2026-12-28', end_date: '2027-02-28' },
    { period_type: 'SEMESTER', start_date: '2027-03-01', end_date: '2027-06-27' },
  ],
  base_start_on: '2027-01-04',
  adv_start_on: '2027-01-04',
  vacation_study_start_on: '2027-01-04',
  semester_study_start_on: '2027-03-01',
  void_week_nos: [7],
  base_weekdays: [
    { track: 'VISUALIZATION', day_of_week: 'MONDAY' },
    { track: 'ENGINEERING', day_of_week: 'WEDNESDAY' },
    { track: 'ANALYSIS', day_of_week: 'THURSDAY' },
  ],
};

before(() => mock.timers.enable({ apis: ['Date'], now: new Date(BEFORE_END) }));
after(() => mock.timers.reset());

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type Enrollment = { enrollment_id: number; member_id: string; term: number; season_role: string };

function expectApiError(work: () => unknown, status: number, code?: string) {
  assert.throws(
    work,
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === status &&
      (code === undefined || error.code === code),
  );
}

test('반기 종료부터 점수 조회까지 이어 가면 지난 반기는 읽기 전용이고 두 반기의 명단·점수는 섞이지 않는다', async () => {
  const SQL = await initSqlJs();
  // 반기를 닫은 뒤 새로고침한 것처럼 저장본으로 다시 연다(그래서 let).
  let db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T = unknown>(method: Method, path: string, body?: unknown) =>
    (router.dispatch(db, method, path, body) as { data: T }).data;
  const actAs = (accountId: number) =>
    router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId });
  const rosterOf = (seasonId: number) =>
    call<{ enrollments: Enrollment[] }>('GET', `${BASE}/seasons/${seasonId}/enrollments`)
      .enrollments;
  const scoresOf = (seasonId: number) =>
    call<SeasonScores>('GET', `${BASE}/seasons/${seasonId}/scores`);
  actAs(1);

  const prevRoster = rosterOf(PREV);
  const prevEnrollmentIds = new Set(prevRoster.map((row) => row.enrollment_id));
  assert.ok(
    prevRoster.some((row) => row.term === 26),
    '지난 반기 명단에는 26기가 있다',
  );

  // 1. 반기 종료: 학기가 끝나기 전에는 막히고, 끝난 뒤에는 종료된다.
  expectApiError(
    () => router.dispatch(db, 'PATCH', `${BASE}/seasons/${PREV}/archive`, { confirm: true }),
    409,
    'SEASON_NOT_FINISHED',
  );
  mock.timers.setTime(new Date(AFTER_END).getTime());
  assert.equal(
    call<{ status: string }>('PATCH', `${BASE}/seasons/${PREV}/archive`, { confirm: true }).status,
    'ARCHIVED',
  );
  // 새로고침: 저장본으로 다시 열어도 종료 상태와 외래 키 검사가 그대로다.
  const restored = restoreSnapshot(SQL, exportSnapshot(db));
  assert.ok(restored, '저장본을 다시 열지 못했다');
  db = restored;
  actAs(1); // 로그인 상태는 DB가 아니라 열린 DB 객체에 붙어 있어, 새로 연 DB에서는 다시 로그인한다.
  assert.deepEqual(db.exec('PRAGMA foreign_keys')[0].values, [[1]]);
  const prevScores = scoresOf(PREV);
  assert.equal(prevScores.source, 'SNAPSHOT');

  // 2. 다음 반기 시작: 만들고 활성화한다.
  const next = call<{ id: number }>('POST', `${BASE}/seasons`, NEXT_SEASON);
  assert.equal(
    call<{ status: string }>('PATCH', `${BASE}/seasons/${next.id}/activate`).status,
    'ACTIVE',
  );

  // 3. 명단 등록: 자동 명단은 26기를 포함하지 않고, 개별 등록한 회원이 더해진다.
  const autoRoster = rosterOf(next.id);
  assert.ok(autoRoster.length > 0);
  assert.ok(autoRoster.every((row) => row.term !== 26));
  const member = queryAll<{ id: string }>(
    db,
    `SELECT id FROM users WHERE club_status = 'ACTIVE' AND term = 26
        AND id NOT IN (SELECT member_id FROM member_enrollment WHERE activity_season_id = ?)
      LIMIT 1`,
    [next.id],
  )[0];
  const {
    enrollments: [added],
  } = call<{ enrollments: Enrollment[] }>('POST', `${BASE}/seasons/${next.id}/enrollments`, {
    enrollments: [{ member_id: member.id, season_role: 'COMPLETED' }],
  });
  assert.equal(rosterOf(next.id).length, autoRoster.length + 1);

  // 4. 그룹 만들기: 방학 일반 스터디(그룹장 포함 3명).
  // 그룹장은 아직 계정이 없는 회원이어야 HOST 계정을 발급할 수 있다.
  const hasAccount = new Set(
    queryAll<{ user_id: string }>(db, 'SELECT user_id FROM admin').map((row) => row.user_id),
  );
  const [leader, ...others] = [
    ...autoRoster.filter((row) => !hasAccount.has(row.member_id)),
    ...autoRoster.filter((row) => hasAccount.has(row.member_id)),
  ];
  const [second, third] = others;
  const vacation = queryAll<{ id: number }>(
    db,
    "SELECT id FROM season_period WHERE activity_season_id = ? AND period_type = 'VACATION'",
    [next.id],
  )[0];
  const group = call<{ id: number }>('POST', `${BASE}/seasons/${next.id}/groups`, {
    group_type: 'STUDY',
    study_kind: 'GENERAL',
    season_period_id: vacation.id,
    name: '반기 전환 스터디',
    planned_sessions: 7,
    leader_enrollment_id: leader.enrollment_id,
    member_enrollment_ids: [second.enrollment_id, third.enrollment_id],
  });
  const legacyTeamId = queryAll<{ legacy_team_id: string }>(
    db,
    'SELECT legacy_team_id FROM study_legacy_group WHERE group_id = ?',
    [group.id],
  )[0].legacy_team_id;
  // HOST 계정 API는 { status, data } 포장 없이 바로 돌려준다.
  const host = router.dispatch(db, 'POST', '/api/v1/hosts', {
    teamId: legacyTeamId,
    username: 'host_flow_1',
    password: 'Passw0rd!',
  }) as { id: number };

  // 5. 출결 입력: HOST가 1회차를 제출하면 승인 전까지는 대기 상태다.
  actAs(host.id);
  const submitUri = `${BASE}/leader/groups/${group.id}/rounds/1/submission`;
  const pending = call<{ members: { enrollment_id: number }[] }>('GET', submitUri);
  const submitted = call<{ submission_id: number; status: string; version: number }>(
    'PUT',
    submitUri,
    {
      data: {
        version: null,
        held_on: HELD_ON,
        items: pending.members.map(({ enrollment_id }) => ({
          enrollment_id,
          study_row: 'GENERAL',
          status: 'PRESENT',
        })),
      },
      photo: { type: 'image/png', size: 1, dataUrl: 'data:image/png;base64,AA==' },
    },
  );
  assert.equal(submitted.status, 'PENDING');

  // 6. 승인
  actAs(1);
  const approved = call<{ status: string }>(
    'PATCH',
    `${BASE}/submissions/${submitted.submission_id}/approve`,
    { version: submitted.version },
  );
  assert.equal(approved.status, 'CONFIRMED');

  // 7. 점수 조회: 새 반기는 실시간 집계에 출석이 잡힌다.
  const nextScores = scoresOf(next.id);
  assert.equal(nextScores.source, 'LIVE');
  const leaderRow = nextScores.rows.find((row) => row.enrollment_id === leader.enrollment_id);
  const studyScore = leaderRow?.study_groups.find((study) => study.group_id === group.id);
  assert.equal(studyScore?.confirmed_round_count, 1);
  assert.equal(studyScore?.present_count, 1);

  // 지난 반기는 읽기 전용이다.
  const [oldMember] = prevRoster;
  expectApiError(
    () =>
      router.dispatch(db, 'POST', `${BASE}/seasons/${PREV}/enrollments`, {
        enrollments: [{ member_id: member.id, season_role: 'COMPLETED' }],
      }),
    409,
  );
  expectApiError(
    () =>
      router.dispatch(db, 'PATCH', `${BASE}/enrollments/${oldMember.enrollment_id}`, {
        version: 0,
        note: '수정',
      }),
    409,
  );
  expectApiError(
    () =>
      router.dispatch(db, 'POST', `${BASE}/seasons/${PREV}/groups`, {
        group_type: 'STUDY',
        study_kind: 'GENERAL',
        season_period_id: 12,
        name: '지난 반기 스터디',
        planned_sessions: 10,
        leader_enrollment_id: oldMember.enrollment_id,
        member_enrollment_ids: [prevRoster[1].enrollment_id],
      }),
    409,
  );
  expectApiError(() => router.dispatch(db, 'PATCH', `${BASE}/seasons/${PREV}/activate`, {}), 409);

  // 두 반기의 명단·점수는 섞이지 않는다.
  const nextEnrollmentIds = new Set(rosterOf(next.id).map((row) => row.enrollment_id));
  assert.ok(nextEnrollmentIds.has(added.enrollment_id));
  assert.equal([...nextEnrollmentIds].filter((id) => prevEnrollmentIds.has(id)).length, 0);
  assert.deepEqual(
    rosterOf(PREV).map((row) => row.enrollment_id),
    [...prevEnrollmentIds],
  );
  assert.deepEqual(scoresOf(PREV), prevScores);
  assert.ok(nextScores.rows.every((row) => nextEnrollmentIds.has(row.enrollment_id)));
  assert.ok(prevScores.rows.every((row) => prevEnrollmentIds.has(row.enrollment_id)));
  assert.ok(
    prevScores.rows.every((row) => row.study_groups.every((study) => study.group_id !== group.id)),
  );
});
