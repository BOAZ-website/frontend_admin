import assert from 'node:assert/strict';
import { test } from 'node:test';

import initSqlJs from 'sql.js';

import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

test('스터디 시드는 옛 표 없이 ERD 표에만 있고, 구성원과 그룹장이 반기 명단과 맞는다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, `${seedSql}\n${devSeedSql}`);

  assert.deepEqual(
    queryAll(db, "SELECT id FROM teams WHERE group_type NOT IN ('ADV', 'BASE')"),
    [],
  );
  assert.deepEqual(
    queryAll(db, "SELECT member_id FROM attendance_records WHERE sub_type <> ''"),
    [],
  );
  const countsOf = (table: string) =>
    queryAll<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${table}`)[0].n;
  assert.equal(countsOf('activity_group'), 49);
  assert.equal(countsOf('group_membership'), 207);
  // 구성원은 그 그룹의 반기에 등록된(취소하지 않은) 회원이다.
  assert.deepEqual(
    queryAll(
      db,
      `SELECT m.id FROM group_membership m JOIN activity_group g ON g.id = m.group_id
         JOIN member_enrollment e ON e.id = m.enrollment_id
        WHERE e.activity_season_id <> g.activity_season_id OR e.deleted_at IS NOT NULL`,
    ),
    [],
  );
  // 그룹마다 현재 그룹장이 한 명 있고, 그 그룹의 구성원이다.
  assert.deepEqual(
    queryAll(
      db,
      `SELECT g.id FROM activity_group g LEFT JOIN admin_group_leader l ON l.current_group_id = g.id
         LEFT JOIN group_membership m ON m.group_id = g.id AND m.enrollment_id = l.enrollment_id
        WHERE m.id IS NULL`,
    ),
    [],
  );
  // 출결 기록은 그 그룹 구성원의 것만 있다.
  assert.deepEqual(
    queryAll(
      db,
      `SELECT a.id FROM attendance_record a JOIN attendance_session s ON s.id = a.session_id
         JOIN study_round r ON r.id = s.study_round_id
         LEFT JOIN group_membership m ON m.group_id = r.group_id AND m.enrollment_id = a.enrollment_id
        WHERE m.id IS NULL`,
    ),
    [],
  );
  // 제출자는 그 그룹의 그룹장 계정이고, 계정이 없으면 1번이다.
  assert.deepEqual(
    queryAll(
      db,
      `SELECT sub.id FROM attendance_submission sub
         JOIN admin_group_leader l ON l.current_group_id = sub.group_id
         JOIN member_enrollment e ON e.id = l.enrollment_id LEFT JOIN admin a ON a.member_id = e.member_id
        WHERE sub.submitted_by <> COALESCE(a.id, 1)`,
    ),
    [],
  );
  const generatedGroups = queryAll<{ name: string; track: string }>(
    db,
    `SELECT name, track FROM activity_group
     WHERE activity_season_id = 27 AND study_kind = 'MENMEN' ORDER BY track, name`,
  );
  assert.deepEqual(
    generatedGroups,
    ['ANALYSIS', 'ENGINEERING', 'VISUALIZATION'].flatMap((track) =>
      ['A', 'B', 'C', 'D'].map((letter) => ({ name: `${letter}조`, track })),
    ),
  );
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
    94,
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
  for (const groupId of [1, 2]) {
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
  assert.deepEqual(queryAll(db, 'PRAGMA foreign_key_check'), []);
});
