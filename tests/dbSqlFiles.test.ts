import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';
import type { Database } from 'sql.js';

import { createDatabase } from '../src/shared/db/createDatabase';
import { DEV_SEED_FILES, SCHEMA_FILES, SEED_FILES } from '../src/shared/db/sqlFiles';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

// 영역별 SQL 파일(db/)을 sqlFiles.ts의 순서로 읽어 만든 DB가 파일을 나누기 전(#368)과 같은지 본다.
// 시드를 일부러 바꿨으면 아래 행 수를 함께 고친다. 파일 순서만 바꿨는데 숫자가 달라지면 순서가 틀린 것이다.

const count = (db: Database, table: string) =>
  db.exec(`SELECT COUNT(*) FROM ${table}`)[0].values[0][0];

const countsOf = (db: Database, tables: string[]) =>
  Object.fromEntries(tables.map((table) => [table, count(db, table)]));

const TABLES = [
  'activity_season',
  'season_week',
  'users',
  'member',
  'member_history',
  'member_enrollment',
  'score_rules',
  'teams',
  'team_members',
  'admin',
  'admin_group_leader',
  'activity_group',
  'group_membership',
  'study_round',
  'attendance_session',
  'attendance_record',
  'attendance_submission',
  'submission_item',
  'submission_evidence',
  'attendance_sessions',
  'attendance_records',
  'recruitment',
  'application_question',
  'applicants',
  'applicant_answer',
  'applicant_eval',
  'archive',
  'audit_log',
  'events',
  'event_attendees',
];

// 나누기 전 원본(schema.sql, seed.sql, seed-dev.sql)으로 만든 DB에서 잰 값이다.
// index는 users.id가 정수 기본 키가 되어 자동 색인 하나가 빠지고(#294), 회원을 users와 member로 나누며
// users(provider, provider_id)와 member.source_user_id의 UNIQUE 색인 두 개가 늘어난 수다(#370). table은 member 하나가 늘었다.
// 서류 평가를 임시 DB로 옮기며 applicant_eval 표 하나와 지원서, 평가의 UNIQUE 자동 색인 둘이 늘었다(#378).
// 스터디를 ERD 표에만 두며 study_legacy_group(표 하나, 자동 색인 둘)이 빠지고 admin_group_leader의 색인이 하나 늘었다.
// 그룹장을 맞추던 트리거 넷이 빠졌다. 뷰는 스터디 종류별 둘이 빠지고 두 그룹 표를 합쳐 읽는 둘이 늘어 수가 같다(#390).
// 모집 표를 ERD에 맞추며 문항의 UNIQUE 자동 색인 둘이 빠지고 사전 알림 이메일의 UNIQUE 자동 색인 하나가 늘었다(#379).
const EXPECTED_OBJECTS = [
  ['index', 69],
  ['table', 46],
  ['trigger', 5],
  ['view', 5],
];
const EXPECTED_SEED = {
  activity_season: 2,
  season_week: 48,
  // 승격 원본 계정은 28기부터 있어 기본 시드(27기까지)에는 없고(#370), 28기 지원자 6명의 계정만 있다(#378).
  users: 6,
  member: 97,
  member_history: 79,
  // 탈동 회원 둘을 현재 팀, 스터디에서 빼서 자동으로 생기던 등록 2건이 없다(#393).
  member_enrollment: 84,
  score_rules: 2,
  // 스터디 9개와 구성원 35명이 activity_group, group_membership으로 옮겨 갔다(#390).
  teams: 15,
  team_members: 62,
  admin: 45,
  // 계정과 상관없이 스터디마다 현재 그룹장 한 명이다. ADV 팀장은 teams.leader_id에만 있다(#390).
  admin_group_leader: 9,
  activity_group: 9,
  group_membership: 35,
  study_round: 25,
  attendance_session: 37,
  attendance_record: 131,
  attendance_submission: 0,
  submission_item: 0,
  submission_evidence: 0,
  // 스터디 출결이 위 회차 표로 옮겨 가고 ADV, BASE만 남았다(#390).
  attendance_sessions: 120,
  attendance_records: 496,
  recruitment: 3,
  application_question: 15,
  applicants: 6,
  applicant_answer: 17,
  applicant_eval: 6,
  archive: 13,
  audit_log: 28,
  events: 3,
  event_attendees: 21,
};
const EXPECTED_DEV = {
  ...EXPECTED_SEED,
  activity_season: 4,
  season_week: 92,
  // 지원자 6명과 28기 회원 22명의 계정.
  users: 28,
  member: 192,
  member_history: 173,
  member_enrollment: 250,
  score_rules: 4,
  teams: 19,
  // 병행 회원 3명을 병행 부문 BASE 트랙에도 넣고 1, 2주차 출결을 넣는다(#422).
  team_members: 78,
  attendance_records: 502,
  admin: 46,
  admin_group_leader: 38,
  activity_group: 38,
  group_membership: 165,
  study_round: 227,
  attendance_session: 360,
  attendance_record: 1603,
  attendance_submission: 227,
  submission_item: 1603,
  submission_evidence: 341,
};
const EXPECTED_DEV_RULE_SETS = [
  [25, 4],
  [26, 2],
  [27, 1],
  [28, 3],
];

test('db/의 모든 SQL 파일이 읽는 목록(sqlFiles.ts)에 한 번씩 들어 있다', () => {
  const listed = [...SCHEMA_FILES, ...SEED_FILES, ...DEV_SEED_FILES];
  const onDisk = readdirSync(new URL('../db/', import.meta.url)).filter((name) =>
    name.endsWith('.sql'),
  );
  assert.deepEqual([...listed].sort(), onDisk.sort());
});

test('기본 시드로 만든 DB의 표 개수와 주요 표 행 수가 기대값과 같다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, seedSql);

  assert.deepEqual(
    db.exec('SELECT type, COUNT(*) FROM sqlite_master GROUP BY type ORDER BY type')[0].values,
    EXPECTED_OBJECTS,
  );
  assert.deepEqual(countsOf(db, TABLES), EXPECTED_SEED);
  assert.deepEqual(db.exec('PRAGMA foreign_key_check'), []);
});

test('개발용 시드를 더한 DB의 주요 표 행 수가 기대값과 같다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, seedSql);
  db.run(devSeedSql);

  assert.deepEqual(countsOf(db, TABLES), EXPECTED_DEV);
  assert.deepEqual(db.exec('PRAGMA foreign_key_check'), []);
  // 맡은 그룹은 계정, 그룹, 점수 규칙 시드의 순서에 따라 달라져 위 행 수에서 잡힌다. 아래는 반기별 점수 규칙 버전 값을 고정한다.
  assert.deepEqual(
    db.exec('SELECT id, score_rule_set_id FROM activity_season ORDER BY id')[0].values,
    EXPECTED_DEV_RULE_SETS,
  );
});
