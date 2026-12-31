import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';
import type { Database } from 'sql.js';

import {
  loadTeamState,
  persistAttendance,
  persistMembers,
  persistTeams,
} from '../src/entities/study-team/api/teamRepository';
import { applyAttendanceChange, createStudyRecords } from '../src/entities/study-team/model/db';
import { listUsers } from '../src/entities/user/api/usersRepository';
import { currentSemester, listSemesters, semesterWeeks } from '../src/shared/api/mock/queries';
import { TRACKS } from '../src/entities/track/model/track';
import { ApiError } from '../src/shared/api/apiError';
import { createDatabase, inTransaction, queryAll } from '../src/shared/db/createDatabase';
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

/** 팀 → 팀원 → 출결 순서로 저장한다. 스터디는 이 저장소에 없어(activity_group) ADV 팀으로 확인한다. */
function createTeam(
  db: Database,
  input: Parameters<typeof createStudyRecords>[0],
): ReturnType<typeof createStudyRecords> {
  const before = loadTeamState(db);
  const created = createStudyRecords(input);
  inTransaction(db, () => {
    persistTeams(db, before.advTeams, [...before.advTeams, created.team], 'ADV');
    persistMembers(db, before.members, { ...before.members, [created.team.id]: created.members });
    persistAttendance(db, before.attendance, { ...before.attendance, ...created.attendance });
  });
  return created;
}

test('시드가 스키마의 제약(외래키·CHECK)을 모두 통과해 로드된다', async () => {
  const db = await freshDb();
  assert.equal(queryAll(db, 'PRAGMA foreign_key_check').length, 0);
  assert.ok(listUsers(db).length >= 30);
});

test('새 팀원의 부문이 백엔드 코드가 아니면 분석으로 채우지 않고 400으로 막는다', async () => {
  const db = await freshDb();
  const before = loadTeamState(db);
  const [teamId, members] = Object.entries(before.members)[0];
  const stranger = { id: 'm_new_x', name: '처음보는사람', year: '28', track: '기획' };
  assert.throws(
    () =>
      persistMembers(db, before.members, { ...before.members, [teamId]: [...members, stranger] }),
    (error: unknown) => error instanceof ApiError && error.status === 400,
  );
  assert.equal(queryAll(db, "SELECT 1 FROM member WHERE name = '처음보는사람'").length, 0);
});

test('이름·기수로만 찾는 새 팀원에 부문이 다른 동명이인이 있으면 아무나 고르지 않고 409로 막는다', async () => {
  const db = await freshDb();
  db.run("INSERT INTO member (id, name, term, track) VALUES (9003, '김서하', 27, 'ENGINEERING')");
  const before = loadTeamState(db);
  const [teamId, members] = Object.entries(before.members)[0];
  const twin = { id: 'm_new_twin', name: '김서하', year: '27', track: '분석' };
  assert.throws(
    () => persistMembers(db, before.members, { ...before.members, [teamId]: [...members, twin] }),
    (error: unknown) =>
      error instanceof ApiError && error.status === 409 && error.code === 'MEMBER_NAME_CONFLICT',
  );
});

test('지운 동명이인은 세지 않고, 이름·기수로 찾는 새 팀원을 살아 있는 회원으로 잇는다', async () => {
  const db = await freshDb();
  db.run(
    "INSERT INTO member (id, name, term, track, deleted_at) VALUES (9004, '김서하', 27, 'ENGINEERING', datetime('now'))",
  );
  const before = loadTeamState(db);
  // 김서하가 아직 없는 팀에 넣는다(한 팀에 같은 회원은 한 번만).
  const [teamId, members] = Object.entries(before.members).find(([, list]) =>
    list.every((member) => member.name !== '김서하'),
  )!;
  const twin = { id: 'm_new_twin', name: '김서하', year: '27', track: '분석' };
  persistMembers(db, before.members, { ...before.members, [teamId]: [...members, twin] });
  const linked = queryAll<{ user_id: number }>(
    db,
    "SELECT user_id FROM team_members WHERE id = 'm_new_twin'",
  );
  assert.deepEqual(linked, [{ user_id: 71 }]);
});

test('팀장 id 없이 이름만 있으면 최근 기수의 동명이인은 잇지 않고, 지운 회원은 세지 않는다', async () => {
  const db = await freshDb();
  db.run(`INSERT INTO member (id, name, term, track) VALUES
            (9005, '동명팀장', 27, 'ANALYSIS'), (9006, '동명팀장', 27, 'ENGINEERING')`);
  const saveLeaderByName = () => {
    const before = loadTeamState(db);
    const [team] = before.advTeams;
    const renamed = { ...team, leaderId: undefined, leaderName: '동명팀장' };
    persistTeams(db, before.advTeams, [renamed, ...before.advTeams.slice(1)], 'ADV');
    return queryAll<{ leader_id: number | null }>(db, 'SELECT leader_id FROM teams WHERE id = ?', [
      team.id,
    ])[0].leader_id;
  };
  assert.equal(saveLeaderByName(), null);
  db.run("UPDATE member SET deleted_at = datetime('now') WHERE id = 9006");
  assert.equal(saveLeaderByName(), 9005);
});

test('개발용 테스트 계정 시드(*-seed-dev.sql)를 더해도 외래키를 모두 통과한다', async () => {
  const db = await freshDb();
  db.run(devSeedSql);
  assert.equal(queryAll(db, 'PRAGMA foreign_key_check').length, 0);
  // 진행 26-2(27기), 진행 예정 27-1(28기), 종료 26-1·25-2·25-1·24-2. BASE 분석 묶음에 28기와 27기 회원이 함께 있다.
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
      `SELECT DISTINCT u.term FROM team_members tm JOIN member u ON u.id = tm.user_id
        WHERE tm.team_id = 'base_28_analysis' ORDER BY u.term`,
    ).map((r) => r.term),
    [27, 28],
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
  assert.throws(() => db.run("UPDATE teams SET track = '기획' WHERE id = 'adv_t1'"));
  assert.throws(() => db.run("UPDATE member SET track = '기획' WHERE id = 15"));
});

test('저장소가 팀·팀원·출결을 팀 id 기준으로 읽어 온다', async () => {
  const db = await freshDb();
  const state = loadTeamState(db);

  assert.equal(state.advTeams.length, 9);
  const team1 = state.advTeams.find((t) => t.id === 'adv_t1');
  assert.equal(team1?.teamName, '분석 1팀');
  assert.equal(team1?.studyKind, 'GENERAL');
  assert.equal(team1?.track, 'ANALYSIS');
  assert.equal(team1?.leaderId, 46);
  assert.equal(team1?.leaderName, '고준서');
  assert.equal(listUsers(db).find((user) => user.id === team1?.leaderId)?.term, 27);
  // 모든 팀이 부문을 가진다
  assert.ok(
    state.advTeams.every((t) =>
      ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'].includes(t.track ?? ''),
    ),
  );

  assert.equal(state.members['adv_t1'].length, 4);
  assert.equal(state.members['adv_t1'][0].year, '27');

  const week1 = state.attendance['w1|study|adv_t1'];
  assert.equal(week1.submitted, true);
  assert.match(week1.photoUrl ?? '', /images\/.+\.jpg$/);
  assert.ok('adv_1_1' in week1.statuses);
});

test('스터디는 옛 표에 없고, 시드의 그룹과 구성원이 ERD 표에 그대로 있다', async () => {
  const db = await freshDb();
  // 현재 기수(27기) 6개 + 지난 기수(26기) 3개
  assert.deepEqual(
    queryAll(
      db,
      `SELECT activity_season_id AS season, COUNT(*) AS n FROM activity_group GROUP BY 1 ORDER BY 1`,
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

test('팀을 만들면 팀·팀원·전 주차 출결이 DB에 저장되고 다시 읽힌다', async () => {
  const db = await freshDb();
  const { team, members } = createTeam(db, {
    id: 'adv_new',
    name: '새 팀',
    studyKind: 'GENERAL',
    track: 'ANALYSIS',
    isVacation: true,
    cohort: 27,
    leaderName: '남민서',
    members: listUsers(db).slice(0, 2),
  });

  const after = loadTeamState(db);
  assert.equal(after.advTeams.length, 10);
  assert.equal(after.members[team.id].length, 2);
  assert.equal(after.attendance[`w8|study|${team.id}`].statuses[members[0].id], 'unmarked');
  assert.equal(after.attendance[`w9|study|${team.id}`], undefined);
});

test('팀과 팀원 저장 뒤 오류가 나면 팀 생성 전체를 되돌린다', async () => {
  const db = await freshDb();
  const before = loadTeamState(db);
  const created = createStudyRecords({
    id: 'adv_rollback',
    name: '롤백 테스트',
    studyKind: 'GENERAL',
    track: 'ANALYSIS',
    isVacation: true,
    cohort: 27,
    leaderName: null,
    members: [],
  });
  assert.throws(
    () =>
      inTransaction(db, () => {
        persistTeams(db, before.advTeams, [...before.advTeams, created.team], 'ADV');
        persistMembers(db, before.members, {
          ...before.members,
          [created.team.id]: created.members,
        });
        throw new Error('출결 저장 실패');
      }),
    /출결 저장 실패/,
  );
  assert.equal(queryAll(db, 'SELECT id FROM teams WHERE id = ?', [created.team.id]).length, 0);
});

test('부문이 다르면 같은 이름의 팀을 만들 수 있고, 두 팀의 출결은 서로 섞이지 않는다', async () => {
  const db = await freshDb();
  const users = listUsers(db);
  const twin = createTeam(db, {
    id: 'adv_twin',
    name: '분석 1팀', // 시드의 분석 '분석 1팀'과 같은 이름
    studyKind: 'GENERAL',
    track: 'VISUALIZATION',
    isVacation: true,
    cohort: 26,
    leaderName: null,
    members: users.slice(0, 2),
  });
  assert.equal(loadTeamState(db).advTeams.filter((t) => t.teamName === '분석 1팀').length, 2);

  // 같은 이름의 두 팀 중 시각화 쪽에만 출결을 입력한다.
  const state = loadTeamState(db);
  persistAttendance(
    db,
    state.attendance,
    applyAttendanceChange(state.attendance, {
      teamId: 'adv_twin',
      weekNum: 1,
      memberKey: twin.members[0].id,
      status: 'present',
    }),
  );

  const after = loadTeamState(db);
  assert.equal(after.attendance['w1|study|adv_twin'].statuses[twin.members[0].id], 'present');
  assert.equal(
    after.attendance['w1|study|adv_t1'].statuses.adv_1_1,
    state.attendance['w1|study|adv_t1'].statuses.adv_1_1,
  );
});

test('같은 부문 안에서는 이름이 겹치면 DB가 거부하고, 실패하면 저장된 것이 없다', async () => {
  const db = await freshDb();
  const before = loadTeamState(db);
  const { team } = createStudyRecords({
    id: 'adv_dup',
    name: '분석 1팀',
    studyKind: 'GENERAL',
    track: 'ANALYSIS', // 시드의 '분석 1팀'과 같은 부문
    isVacation: true,
    cohort: 26,
    leaderName: null,
    members: [],
  });
  assert.throws(
    () => persistTeams(db, before.advTeams, [...before.advTeams, team], 'ADV'),
    /UNIQUE constraint failed: teams\.cohort, teams\.track, teams\.team_name/,
  );
  assert.equal(loadTeamState(db).advTeams.length, before.advTeams.length);
});

test('출결 입력은 DB에 반영되고, 조회는 같은 DB에서 바뀐 값을 읽는다', async () => {
  const db = await freshDb();
  const before = loadTeamState(db);
  persistAttendance(
    db,
    before.attendance,
    applyAttendanceChange(before.attendance, {
      teamId: 'adv_t1',
      weekNum: 3,
      memberKey: 'adv_1_1',
      status: 'late',
    }),
  );

  const after = loadTeamState(db);
  assert.equal(after.attendance['w3|study|adv_t1'].statuses.adv_1_1, 'late');
  assert.equal(
    after.attendance['w3|study|adv_t2'].statuses.adv_2_1,
    before.attendance['w3|study|adv_t2'].statuses.adv_2_1,
  );
});

test('명단에서 뺀 팀원의 출결 기록은 함께 사라지고 저장 시 오류가 나지 않는다', async () => {
  const db = await freshDb();
  const before = loadTeamState(db);
  persistMembers(db, before.members, {
    ...before.members,
    adv_t1: before.members['adv_t1'].filter((m) => m.id !== 'adv_1_2'),
  });

  persistAttendance(
    db,
    before.attendance,
    applyAttendanceChange(before.attendance, {
      teamId: 'adv_t1',
      weekNum: 1,
      memberKey: 'adv_1_1',
      status: 'absent',
    }),
  );

  const after = loadTeamState(db);
  assert.equal(after.members['adv_t1'].length, 3);
  assert.equal('adv_1_2' in after.attendance['w1|study|adv_t1'].statuses, false);
  assert.equal(after.attendance['w1|study|adv_t1'].statuses.adv_1_1, 'absent');
});

test('DB에 없는 이름의 팀원을 추가하면 member에도 함께 등록된다', async () => {
  const db = await freshDb();
  const before = loadTeamState(db);
  persistMembers(db, before.members, {
    ...before.members,
    adv_t1: [
      ...before.members['adv_t1'],
      { id: 'adv_1_new', name: '신규회원', year: '29', track: 'ANALYSIS' },
    ],
  });

  assert.ok(listUsers(db).some((u) => u.name === '신규회원' && u.term === 29));
  assert.equal(loadTeamState(db).members['adv_t1'].length, 5);
});

test('사진을 바꾸면 images에 새 경로가 쌓이고 팀을 지우면 하위 데이터가 함께 지워진다', async () => {
  const db = await freshDb();
  const before = loadTeamState(db);
  const record = before.attendance['w4|study|adv_t1'];
  persistAttendance(db, before.attendance, {
    ...before.attendance,
    'w4|study|adv_t1': {
      ...record,
      photoUrl: 'blob:http://localhost/abc',
      photoName: 'upload.jpg',
      photoSize: '1 MB',
    },
  });
  assert.equal(
    loadTeamState(db).attendance['w4|study|adv_t1'].photoUrl,
    'blob:http://localhost/abc',
  );

  persistTeams(
    db,
    before.advTeams,
    before.advTeams.filter((t) => t.id !== 'adv_t1'),
    'ADV',
  );
  const rest = loadTeamState(db);
  assert.equal(rest.advTeams.length, 8);
  assert.equal('w1|study|adv_t1' in rest.attendance, false);
  assert.equal(queryAll(db, "SELECT 1 FROM team_members WHERE team_id = 'adv_t1'").length, 0);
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

test('DB 제약: 옛 팀 표는 부문이 필수이고 스터디와 멘멘을 받지 않는다', async () => {
  const db = await freshDb();
  const insert = (kind: string, track: string | null, group = 'ADV', id = 'x') =>
    db.run(
      `INSERT INTO teams (id, group_type, track, team_name, study_name, period, kind, created_at)
       VALUES (?, ?, ?, ?, 's', '방학', ?, '2026-01-01')`,
      [id, group, track, `팀-${id}`, kind],
    );
  assert.throws(() => insert('GENERAL', null, 'ADV', 'no-track'));
  assert.throws(() => insert('MENTORING', 'ANALYSIS', 'ADV', 'adv-mentoring'));
  assert.throws(() => insert('GENERAL', 'ANALYSIS', 'STUDY', 'study'), /CHECK constraint failed/);
  assert.doesNotThrow(() => insert('GENERAL', 'VISUALIZATION', 'ADV', 'ok'));
});

test('DB 제약: 멘멘은 부문이 필수이고 일반 스터디는 부문이 없으며, ADV 팀은 멘멘일 수 없다', async () => {
  const db = await freshDb();
  const insert = (type: string, kind: string, track: string | null) =>
    db.run(
      `INSERT INTO activity_group (activity_season_id, season_period_id, group_type, study_kind, name, track)
       VALUES (27, 11, ?, ?, ?, ?)`,
      [type, kind, `제약-${kind}`, track],
    );
  assert.throws(() => insert('STUDY', 'MENMEN', null));
  assert.throws(() => insert('STUDY', 'GENERAL', 'ANALYSIS'));
  assert.throws(() => insert('ADV_TEAM', 'MENMEN', 'ANALYSIS'));
  assert.doesNotThrow(() => insert('STUDY', 'MENMEN', 'ANALYSIS'));
  assert.doesNotThrow(() => insert('STUDY', 'GENERAL', null));
});

test('DB 제약: 옛 출결 표에는 멘멘/친바 줄을 저장할 수 없다', async () => {
  const db = await freshDb();
  db.run("DELETE FROM attendance_records WHERE team_id = 'adv_t1' AND week_id = 'w5'");
  const insertRecord = (subType: string) =>
    db.run(
      `INSERT INTO attendance_records (team_id, week_id, member_id, sub_type, status)
       VALUES ('adv_t1', 'w5', 'adv_1_1', ?, 'unmarked')`,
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
      "INSERT INTO attendance_sessions (team_id, week_id, submitted) VALUES ('adv_t1', 'w99', 0)",
    ),
  );
});

test('PDF 첨부가 저장되고 다시 읽히며, 지우면 NULL이 된다', async () => {
  const db = await freshDb();
  const before = loadTeamState(db);
  const key = 'w3|study|adv_t1';
  const withPdf = {
    ...before.attendance,
    [key]: {
      ...before.attendance[key],
      pdfUrl: 'blob:http://localhost/report',
      pdfName: '3주차_논문리뷰.pdf',
      pdfSize: '1.2 MB',
    },
  };
  persistAttendance(db, before.attendance, withPdf);

  const saved = loadTeamState(db).attendance[key];
  assert.equal(saved.pdfUrl, 'blob:http://localhost/report');
  assert.equal(saved.pdfName, '3주차_논문리뷰.pdf');
  assert.equal(saved.pdfSize, '1.2 MB');

  const removed = {
    ...withPdf,
    [key]: { ...withPdf[key], pdfUrl: null, pdfName: null, pdfSize: null },
  };
  persistAttendance(db, withPdf, removed);
  const cleared = loadTeamState(db).attendance[key];
  assert.equal(cleared.pdfUrl, null);
  assert.equal(cleared.pdfName, null);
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
  const before = loadTeamState(db);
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

  const analysis1 = (id: string, cohort: number) =>
    createStudyRecords({
      id,
      name: '분석 1팀',
      studyKind: 'GENERAL',
      track: 'ANALYSIS',
      isVacation: true,
      cohort,
      leaderName: null,
      members: [],
    }).team;
  assert.throws(
    () =>
      persistTeams(db, before.advTeams, [...before.advTeams, analysis1('adv_dup26', 26)], 'ADV'),
    /UNIQUE constraint failed/,
  );

  persistTeams(db, before.advTeams, [...before.advTeams, analysis1('adv_new28', 28)], 'ADV');
  assert.equal(loadTeamState(db).advTeams.find((t) => t.id === 'adv_new28')?.cohort, 28);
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

test('ADV 팀은 26기까지 만들어져 있고, 27기 ADV 팀은 아직 없다', async () => {
  const db = await freshDb();
  const { advTeams } = loadTeamState(db);
  assert.equal(advTeams.length, 9);
  assert.ok(advTeams.every((team) => team.cohort === 26));
});

test('ADV 1~2주차는 제출 완료, 진행 중인 3주차는 제출 전이다', async () => {
  const state = loadTeamState(await freshDb());
  state.advTeams.forEach((team) => {
    assert.equal(state.attendance[`w1|study|${team.id}`].submitted, true, team.id);
    assert.equal(state.attendance[`w2|study|${team.id}`].submitted, true, team.id);
    assert.equal(state.attendance[`w3|study|${team.id}`].submitted, false, team.id);
  });
});
