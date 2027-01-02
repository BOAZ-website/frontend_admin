import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';
import type { Database } from 'sql.js';

import { saveAttendanceRecord } from '../src/entities/study-team/api/teamRepository';
import { listUsers } from '../src/entities/user/api/usersRepository';
import {
  currentSemester,
  listMembers,
  listSemesters,
  listTeams,
  loadSessions,
  semesterWeeks,
} from '../src/shared/api/mock/queries';
import { TRACKS } from '../src/entities/track/model/track';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql as schema, seedSql as seed } from './dbSql';

// 유저 DB + 행사 DB(앱과 같은 순서로 함께 올린다)

/** 개발용 시드(db/study-seed-dev.sql)가 멘멘 스터디 제출에 붙여 둔 샘플 PDF 경로. */
const SAMPLE_MENTORING_PDF_PATH = 'files/study/sample-mentoring-report.pdf';

/** 현재 반기의 주차 목록(반기별 상태는 semester_weeks에 있다). */
const currentWeeks = (db: Database) => semesterWeeks(db, currentSemester(db).cohort);

async function freshDb(): Promise<Database> {
  const SQL = await initSqlJs();
  return createDatabase(SQL, schema, seed);
}

/** 현재 반기 ADV 팀의 팀원과 주차별 출결. */
const advTeamsOf = (db: Database) =>
  listTeams(db, { group: 'ADV', semesterCohort: currentSemester(db).cohort }).map((team) => ({
    team,
    members: listMembers(db, team),
    sessions: loadSessions(db, team),
  }));

test('시드가 스키마의 제약(외래키·CHECK)을 모두 통과해 로드된다', async () => {
  const db = await freshDb();
  assert.equal(queryAll(db, 'PRAGMA foreign_key_check').length, 0);
  assert.ok(listUsers(db).length >= 30);
});

test('개발용 테스트 계정 시드(*-seed-dev.sql)를 더해도 외래키를 모두 통과한다', async () => {
  const db = await freshDb();
  db.run(devSeedSql);
  assert.equal(queryAll(db, 'PRAGMA foreign_key_check').length, 0);
  // 진행 26-2(27기), 진행 예정 27-1(28기), 종료 26-1·25-2·25-1·24-2. 27-1 BASE 분석 명단은 28기다(27기는 ADV로 등록돼 있다).
  assert.deepEqual(
    queryAll(db, 'SELECT cohort, is_current, is_preparing FROM cohorts ORDER BY cohort'),
    [
      { cohort: 23, is_current: 0, is_preparing: 0 },
      { cohort: 24, is_current: 0, is_preparing: 0 },
      { cohort: 25, is_current: 0, is_preparing: 0 },
      { cohort: 26, is_current: 0, is_preparing: 0 },
      { cohort: 27, is_current: 1, is_preparing: 0 },
      { cohort: 28, is_current: 0, is_preparing: 1 },
    ],
  );
  assert.deepEqual(
    queryAll<{ term: number }>(
      db,
      `SELECT DISTINCT u.term FROM base_track_members tm JOIN member u ON u.id = tm.user_id
        WHERE tm.team_id = 'base_28_analysis' ORDER BY u.term`,
    ).map((r) => r.term),
    [28],
  );
});

test('부문은 tracks 테이블의 백엔드 코드만 쓸 수 있고, FE 부문 상수와 같은 순서다', async () => {
  const db = await freshDb();
  assert.deepEqual(
    queryAll<{ code: string }>(db, 'SELECT code FROM tracks ORDER BY sort_order').map(
      (r) => r.code,
    ),
    [...TRACKS],
  );
  assert.throws(() => db.run("UPDATE activity_group SET track = '기획' WHERE id = 101"));
  assert.throws(() => db.run("UPDATE member SET track = '기획' WHERE id = 15"));
});

test('ADV 팀의 조회는 팀, 팀원, 주차별 출결을 그룹 id로 읽는다', async () => {
  const db = await freshDb();
  const teams = advTeamsOf(db);
  assert.equal(teams.length, 9);
  const { team, members, sessions } = teams.find((row) => row.team.id === '101')!;
  assert.deepEqual(
    [team.teamName, team.track, team.leaderId],
    ['LLM Agentic 워크플로우', 'ANALYSIS', 46],
  );
  assert.equal(members.length, 4);
  assert.equal(members[0].term, 27);
  const [week1] = sessions;
  assert.deepEqual([week1.weekNum, week1.submitted], [1, true]);
  assert.match(week1.photo?.url ?? '', /images\/.+\.jpg$/);
  assert.ok(week1.records.some((record) => record.memberId === '1001'));
});

test('시드의 스터디 그룹과 구성원이 그대로 있다', async () => {
  const db = await freshDb();
  // 현재 기수(27기) 6개 + 지난 기수(26기) 3개
  assert.deepEqual(
    queryAll(
      db,
      `SELECT activity_season_id AS season, COUNT(*) AS n FROM activity_group
        WHERE group_type = 'STUDY' GROUP BY 1 ORDER BY 1`,
    ),
    [
      { season: 26, n: 3 },
      { season: 27, n: 6 },
    ],
  );
  assert.deepEqual(
    queryAll(
      db,
      `SELECT g.name, g.study_kind, g.track, u.id, u.name AS leader, u.term FROM activity_group g
         JOIN admin_group_leader l ON l.current_group_id = g.id
         JOIN member_enrollment e ON e.id = l.enrollment_id JOIN member u ON u.id = e.member_id
        WHERE g.id = 1`,
    ),
    [{ name: 'A조', study_kind: 'MENMEN', track: 'ANALYSIS', id: 15, leader: '남민서', term: 26 }],
  );
  assert.equal(queryAll(db, 'SELECT id FROM group_membership WHERE group_id = 1').length, 4);
  // 멘멘은 회차마다 멘멘, 친바 두 줄이다.
  assert.deepEqual(
    queryAll(
      db,
      `SELECT s.study_row FROM attendance_session s JOIN study_round r ON r.id = s.study_round_id
        WHERE r.group_id = 1 AND r.round_no = 1 ORDER BY s.id`,
    ),
    [{ study_row: 'MENMEN' }, { study_row: 'CHINBA' }],
  );
});

test('출결 입력은 그 팀원의 칸만 바꾸고, 조회는 같은 DB에서 바뀐 값을 읽는다', async () => {
  const db = await freshDb();
  const week3 = () =>
    advTeamsOf(db).flatMap(({ sessions }) =>
      sessions.filter((session) => session.weekNum === 3).flatMap((session) => session.records),
    );
  const before = week3();
  saveAttendanceRecord(db, {
    teamId: '101',
    weekId: 'w3',
    memberId: '1001',
    subType: '',
    status: 'late',
    memo: undefined,
  });
  assert.deepEqual(
    week3(),
    before.map((record) => (record.memberId === '1001' ? { ...record, status: 'late' } : record)),
  );
});

test('멘멘 스터디와 일반 스터디는 종류(study_kind)로 따로 조회된다', async () => {
  const db = await freshDb();
  const mentoring = queryAll<{ team_name: string; track: string }>(
    db,
    "SELECT name AS team_name, track FROM activity_group WHERE activity_season_id = 27 AND study_kind = 'MENMEN'",
  );
  const general = queryAll<{ team_name: string }>(
    db,
    "SELECT name AS team_name FROM activity_group WHERE activity_season_id = 27 AND study_kind = 'GENERAL'",
  );
  assert.deepEqual(mentoring, [
    { team_name: 'A조', track: 'ANALYSIS' },
    { team_name: 'B조', track: 'VISUALIZATION' },
  ]);
  assert.deepEqual(
    general.map((r) => r.team_name).sort(),
    [
      'LLM Agent & RAG 스터디',
      '쿠버네티스 스터디',
      '태블로 & D3.js 스터디: 인터랙티브 웹 데이터 시각화와 대시보드 설계 실습 및 발표회',
      '테라폼 스터디',
    ].sort(),
  );
});

test('DB 제약: 멘멘은 부문이 필수이고 일반 스터디는 부문이 없으며, ADV 팀은 부문이 필수이고 멘멘일 수 없다', async () => {
  const db = await freshDb();
  const insert = (type: string, kind: string | null, track: string | null) =>
    db.run(
      `INSERT INTO activity_group (activity_season_id, season_period_id, group_type, study_kind, name, track)
       VALUES (27, ?, ?, ?, ?, ?)`,
      [type === 'STUDY' ? 11 : null, type, kind, `제약-${kind}`, track],
    );
  assert.throws(() => insert('STUDY', 'MENMEN', null));
  assert.throws(() => insert('STUDY', 'GENERAL', 'ANALYSIS'));
  assert.throws(() => insert('ADV_TEAM', 'MENMEN', 'ANALYSIS'));
  assert.throws(() => insert('ADV_TEAM', null, null));
  assert.doesNotThrow(() => insert('ADV_TEAM', null, 'ANALYSIS'));
  assert.doesNotThrow(() => insert('STUDY', 'MENMEN', 'ANALYSIS'));
  assert.doesNotThrow(() => insert('STUDY', 'GENERAL', null));
});

test('DB 제약: 옛 출결 표에는 멘멘/친바 줄을 저장할 수 없다', async () => {
  const db = await freshDb();
  db.run("DELETE FROM attendance_records WHERE team_id = '101' AND week_id = 'w5'");
  const insertRecord = (subType: string) =>
    db.run(
      `INSERT INTO attendance_records (team_id, week_id, member_id, sub_type, status)
       VALUES ('101', 'w5', '1001', ?, 'unmarked')`,
      [subType],
    );
  assert.throws(() => insertRecord('멘멘'));
  assert.doesNotThrow(() => insertRecord(''));
});

test('주차 활성 상태는 DB의 semester_weeks 값에서 오고, 값을 바꾸면 그대로 반영된다', async () => {
  const db = await freshDb();
  const before = currentWeeks(db);
  assert.equal(before.length, 16);
  assert.deepEqual(
    before.filter((w) => w.status === 'OPEN').map((w) => w.weekNum),
    [3],
  );
  // 학기(9~16주차)는 아직 시작 전이라 전부 비활성이고, 출결 세션도 없다.
  assert.ok(before.filter((w) => w.period === '학기').every((w) => w.status === 'UPCOMING'));
  const [{ count }] = queryAll<{ count: number }>(
    db,
    "SELECT COUNT(*) AS count FROM attendance_sessions WHERE week_id IN ('w9','w10','w11','w12','w13','w14','w15','w16')",
  );
  assert.equal(count, 0);

  const { cohort } = currentSemester(db);
  db.run("UPDATE semester_weeks SET status = 'CLOSED' WHERE cohort = ? AND week_id = 'w3'", [
    cohort,
  ]);
  db.run("UPDATE semester_weeks SET status = 'OPEN' WHERE cohort = ? AND week_id = 'w4'", [cohort]);
  const after = currentWeeks(db);
  assert.equal(after.find((w) => w.weekNum === 3)?.status, 'CLOSED');
  assert.equal(after.find((w) => w.weekNum === 4)?.status, 'OPEN');
});

test('DB 제약: 주차 상태는 정해진 값만, 출결 세션은 존재하는 주차만 가리킨다', async () => {
  const db = await freshDb();
  assert.throws(() => db.run("UPDATE semester_weeks SET status = 'ACTIVE' WHERE week_id = 'w1'"));
  assert.throws(() =>
    db.run(
      "INSERT INTO attendance_sessions (team_id, week_id, submitted) VALUES ('101', 'w99', 0)",
    ),
  );
});

test('개발용 시드의 멘멘 제출에는 마지막 회차만 빼고 샘플 PDF가 붙어 있고, 일반 스터디에는 없다', async () => {
  const db = await freshDb();
  db.run(devSeedSql);
  const pdfOf = (groupId: number, roundNo: number) =>
    queryAll<{ s3_key: string }>(
      db,
      `SELECT e.s3_key FROM submission_evidence e JOIN attendance_submission s ON s.id = e.submission_id
        WHERE e.evidence_type = 'PDF' AND s.group_id = ? AND s.round_no = ?`,
      [groupId, roundNo],
    )[0]?.s3_key;

  // 1, 2번은 26-2 멘멘 조, 7번은 지난 반기(26-1) 멘멘 조, 3번은 일반 스터디다.
  for (const groupId of [1, 2, 7]) {
    for (const roundNo of [1, 2])
      assert.ok(pdfOf(groupId, roundNo)?.endsWith(SAMPLE_MENTORING_PDF_PATH), `${groupId}`);
    assert.equal(pdfOf(groupId, 7), undefined);
  }
  assert.equal(pdfOf(3, 1), undefined);
});

test('샘플 PDF 파일이 실제로 public에 있다', () => {
  assert.ok(existsSync(new URL(`../public/${SAMPLE_MENTORING_PDF_PATH}`, import.meta.url)));
});

test('지난 기수(26기) 스터디는 그 기수의 그룹·구성원·출결만 가지고 있다', async () => {
  const db = await freshDb();
  const past = queryAll<{ id: number; members: number; rounds: number; empty: number }>(
    db,
    `SELECT g.id,
            (SELECT COUNT(*) FROM group_membership m WHERE m.group_id = g.id) AS members,
            (SELECT COUNT(*) FROM study_round r WHERE r.group_id = g.id) AS rounds,
            (SELECT COUNT(*) FROM study_round r WHERE r.group_id = g.id AND NOT EXISTS (
               SELECT 1 FROM attendance_session s JOIN attendance_record a ON a.session_id = s.id
                WHERE s.study_round_id = r.id)) AS empty
       FROM activity_group g WHERE g.activity_season_id = 26 ORDER BY g.id`,
  );
  // 7번 멘멘은 계획 7회 모두, 9번은 8회까지 진행했다. 8번은 학기 스터디라 출결 데이터가 없다.
  assert.deepEqual(past, [
    { id: 7, members: 4, rounds: 7, empty: 0 },
    { id: 8, members: 3, rounds: 0, empty: 0 },
    { id: 9, members: 3, rounds: 8, empty: 0 },
  ]);
});

test('이름 중복 제한은 기수 안에서만 적용된다(다른 기수의 같은 이름은 허용)', async () => {
  const db = await freshDb();
  // 스터디: 26기와 27기에 분석 'A조'가 하나씩 있다 → 시드가 통과했다는 것이 곧 증거다.
  assert.equal(
    queryAll(db, "SELECT id FROM activity_group WHERE name = 'A조' AND track = 'ANALYSIS'").length,
    2,
  );
  assert.throws(
    () =>
      db.run(
        `INSERT INTO activity_group (activity_season_id, season_period_id, group_type, study_kind, name, track)
         VALUES (27, 11, 'STUDY', 'MENMEN', 'A조', 'ANALYSIS')`,
      ),
    /UNIQUE constraint failed/,
  );
});

test('기수 목록은 DB의 cohorts에서 큰 기수부터 읽고, 26·27기가 들어 있다', async () => {
  const db = await freshDb();
  const cohorts = listSemesters(db).map((semester) => semester.cohort);
  assert.deepEqual(cohorts, [27, 26]);
  // 팀이 있는 기수는 모두 목록에 있어야 한다.
  const teamCohorts = new Set(
    queryAll<{ cohort: number }>(
      db,
      "SELECT activity_season_id AS cohort FROM activity_group WHERE group_type = 'STUDY'",
    ).map((row) => row.cohort),
  );
  assert.ok(teamCohorts.size > 0);
  teamCohorts.forEach((cohort) => assert.ok(cohorts.includes(cohort), String(cohort)));
});

test('ADV 1~2주차는 제출 완료, 진행 중인 3주차는 제출 전이다', async () => {
  for (const { team, sessions } of advTeamsOf(await freshDb()))
    assert.deepEqual(
      sessions.slice(0, 3).map((session) => session.submitted),
      [true, true, false],
      team.id,
    );
});
