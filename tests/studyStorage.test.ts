import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import initSqlJs from 'sql.js';

import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import {
  seedStudySubmissions,
  studyGroupIdOf,
  syncStudyStorage,
} from '../src/shared/api/mock/studyStorage';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');

test('기존 스터디 시드를 회차 ERD로 옮기고 재동기화할 때 수정한 출결을 보존한다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(
    SQL,
    `${read('schema.sql')}\n${read('event-schema.sql')}`,
    `${read('seed.sql')}\n${read('event-seed.sql')}\n${read('seed-dev.sql')}`,
  );

  syncStudyStorage(db);
  assert.ok(studyGroupIdOf(db, 'study_26a'));
  const generatedGroups = queryAll<{ name: string }>(
    db,
    `SELECT name FROM activity_group
     WHERE activity_season_id = 27 AND study_kind = 'MENMEN' ORDER BY name`,
  );
  assert.deepEqual(
    generatedGroups.map(({ name }) => name),
    ['분석', '시각화', '엔지니어링'].flatMap((track) =>
      ['A', 'B', 'C', 'D'].map((letter) => `${track} ${letter}조`),
    ),
  );
  seedStudySubmissions(db);
  const submissions = queryAll<{
    study_kind: string;
    round_no: number;
    planned_sessions: number;
    photo: number;
    pdf: number;
  }>(
    db,
    `SELECT g.study_kind, sub.round_no, g.planned_sessions,
            SUM(e.evidence_type = 'PHOTO') AS photo, SUM(e.evidence_type = 'PDF') AS pdf
     FROM attendance_submission sub JOIN activity_group g ON g.id = sub.group_id
     LEFT JOIN submission_evidence e ON e.submission_id = sub.id
     GROUP BY sub.id`,
  );
  assert.ok(submissions.some((row) => row.study_kind === 'GENERAL'));
  assert.equal(
    queryAll<{ count: number }>(
      db,
      `SELECT COUNT(*) AS count FROM attendance_submission sub
       JOIN activity_group g ON g.id = sub.group_id WHERE g.activity_season_id = 26`,
    )[0].count,
    87,
  );

  assert.ok(
    submissions.some((row) => row.study_kind === 'MENMEN' && row.round_no === row.planned_sessions),
  );
  for (const row of submissions) {
    assert.equal(row.photo, 1);
    assert.equal(
      row.pdf,
      Number(row.study_kind === 'MENMEN' && row.round_no < row.planned_sessions),
    );
  }
  assert.deepEqual(
    queryAll(
      db,
      `SELECT g.id FROM activity_group g JOIN season_period p ON p.id = g.season_period_id
       LEFT JOIN attendance_submission sub ON sub.group_id = g.id AND sub.status = 'CONFIRMED'
       WHERE g.activity_season_id = 27 AND g.group_type = 'STUDY' AND p.period_type = 'VACATION'
       GROUP BY g.id HAVING COUNT(sub.id) <> g.planned_sessions`,
    ),
    [],
  );
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  for (const teamId of ['study_a', 'study_m2']) {
    const groupId = studyGroupIdOf(db, teamId);
    const { data: sheet } = dispatch(
      db,
      'GET',
      `/api/v1/admin/attendance/study/groups/${groupId}/sheet`,
    ) as {
      data: { rounds: { round_no: number; submission: { submission_id: number | null } }[] };
    };
    for (const roundNo of [5, 7]) {
      const submissionId = sheet.rounds.find((round) => round.round_no === roundNo)?.submission
        .submission_id;
      assert.ok(submissionId);
      const { data: submission } = dispatch(
        db,
        'GET',
        `/api/v1/admin/attendance/submissions/${submissionId}`,
      ) as {
        data: { evidences: { photo: { url: string }; pdf: { url: string } | null } };
      };
      assert.equal(submission.evidences.photo.url, '/images/study/sample-study-photo.jpg');
      assert.equal(
        submission.evidences.pdf?.url ?? null,
        roundNo === 5 ? '/files/study/sample-mentoring-report.pdf' : null,
      );
    }
  }
  const [{ id }] = queryAll<{ id: number }>(
    db,
    "SELECT id FROM attendance_record WHERE status = 'PRESENT' LIMIT 1",
  );
  execute(db, "UPDATE attendance_record SET status = 'ABSENT_STUDY' WHERE id = ?", [id]);

  syncStudyStorage(db);
  assert.equal(
    queryAll<{ status: string }>(db, 'SELECT status FROM attendance_record WHERE id = ?', [id])[0]
      .status,
    'ABSENT_STUDY',
  );
  assert.deepEqual(queryAll(db, 'PRAGMA foreign_key_check'), []);
});
