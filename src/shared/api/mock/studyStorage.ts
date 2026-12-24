import type { Database } from 'sql.js';

import { PLANNED_SESSIONS_MIN } from '@/entities/study-team/model/groupDto';
import { execute, inTransaction, queryAll } from '@/shared/db/createDatabase';

export function studyGroupIdOf(db: Database, legacyTeamId: string): number | undefined {
  return queryAll<{ group_id: number }>(
    db,
    'SELECT group_id FROM study_legacy_group WHERE legacy_team_id = ?',
    [legacyTeamId],
  )[0]?.group_id;
}

export function legacyStudyTeamIdOf(db: Database, groupId: number): string | undefined {
  return queryAll<{ legacy_team_id: string }>(
    db,
    'SELECT legacy_team_id FROM study_legacy_group WHERE group_id = ?',
    [groupId],
  )[0]?.legacy_team_id;
}

function writeStudyGroup(db: Database, teamId: string, migrate: boolean): number | undefined {
  const group = queryAll<{
    season_id: number;
    period_id: number;
    name: string;
    track: string | null;
    kind: string;
    planned: number;
    version: number;
  }>(
    db,
    `SELECT t.semester_cohort AS season_id, p.id AS period_id, t.team_name AS name,
            CASE WHEN t.kind = 'MENTORING' THEN t.track END AS track,
            CASE WHEN t.kind = 'MENTORING' THEN 'MENMEN' ELSE 'GENERAL' END AS kind,
            COALESCE(t.planned_sessions, CASE WHEN t.period = '방학' THEN ? ELSE ? END) AS planned,
            t.version
       FROM teams t JOIN season_period p ON p.activity_season_id = t.semester_cohort
        AND p.period_type = CASE WHEN t.period = '방학' THEN 'VACATION' ELSE 'SEMESTER' END
      WHERE t.id = ? AND t.group_type = 'STUDY'`,
    [PLANNED_SESSIONS_MIN.VACATION, PLANNED_SESSIONS_MIN.SEMESTER, teamId],
  )[0];
  if (!group) return undefined;
  let groupId = studyGroupIdOf(db, teamId);
  if (groupId === undefined) {
    // ponytail: 기존 예시 DB의 부문별 중복 이름만 구분한다. 신규 그룹은 백엔드 유일 키를 따른다.
    const collision =
      migrate &&
      queryAll(
        db,
        `SELECT 1 FROM activity_group
          WHERE season_period_id = ? AND group_type = 'STUDY' AND live_name = ?`,
        [group.period_id, group.name],
      ).length > 0;
    const name = collision ? `${group.name} (${teamId})` : group.name;
    db.run(
      `INSERT INTO activity_group
        (activity_season_id, season_period_id, group_type, study_kind, name, track, planned_sessions, version)
       VALUES (?, ?, 'STUDY', ?, ?, ?, ?, ?)`,
      [
        group.season_id,
        group.period_id,
        group.kind,
        name,
        group.track,
        group.planned,
        group.version,
      ],
    );
    groupId = queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id')[0].id;
    execute(db, 'INSERT INTO study_legacy_group (legacy_team_id, group_id) VALUES (?, ?)', [
      teamId,
      groupId,
    ]);
  } else {
    execute(
      db,
      `UPDATE activity_group SET name = ?, track = ?, planned_sessions = ?, version = ?
        WHERE id = ?`,
      [group.name, group.track, group.planned, group.version, groupId],
    );
  }

  if (migrate) {
    execute(
      db,
      `INSERT OR IGNORE INTO member_enrollment (member_id, activity_season_id, season_role)
       SELECT m.user_id, s.id,
              CASE u.term WHEN s.base_term THEN 'BASE' WHEN s.adv_term THEN 'ADV' ELSE 'COMPLETED' END
         FROM team_members m JOIN member u ON u.id = m.user_id
         JOIN activity_season s ON s.id = ? WHERE m.team_id = ?`,
      [group.season_id, teamId],
    );
  }
  execute(
    db,
    `DELETE FROM group_membership WHERE group_id = ? AND enrollment_id NOT IN (
       SELECT e.id FROM team_members m JOIN member_enrollment e ON e.member_id = m.user_id
        WHERE m.team_id = ? AND e.activity_season_id = ? AND e.deleted_at IS NULL)`,
    [groupId, teamId, group.season_id],
  );
  execute(
    db,
    `INSERT OR IGNORE INTO group_membership (group_id, enrollment_id)
     SELECT ?, e.id FROM team_members m JOIN member_enrollment e ON e.member_id = m.user_id
      WHERE m.team_id = ? AND e.activity_season_id = ? AND e.deleted_at IS NULL`,
    [groupId, teamId, group.season_id],
  );
  return groupId;
}

export function refreshStudyGroup(db: Database, legacyTeamId: string): number | undefined {
  return inTransaction(db, () => writeStudyGroup(db, legacyTeamId, false));
}

export function syncStudyStorage(db: Database): void {
  inTransaction(db, () => {
    const missing = queryAll<{ id: string }>(
      db,
      `SELECT t.id FROM teams t JOIN season_period p ON p.activity_season_id = t.semester_cohort
        AND p.period_type = CASE WHEN t.period = '방학' THEN 'VACATION' ELSE 'SEMESTER' END
       WHERE t.group_type = 'STUDY'
         AND NOT EXISTS (SELECT 1 FROM study_legacy_group x WHERE x.legacy_team_id = t.id)
       ORDER BY t.rowid`,
    );
    for (const { id } of missing) {
      const groupId = writeStudyGroup(db, id, true);
      if (groupId === undefined) continue;
      migrateStudyRounds(db, id, groupId);
    }
  });
}

function migrateStudyRounds(db: Database, teamId: string, groupId: number): void {
  // ponytail: 구형 시드는 주차당 하나의 회차만 보관한다. 저장된 날짜를 우선하고 없으면 공통 주차 시작일을 쓴다.
  execute(
    db,
    `INSERT INTO study_round (group_id, round_no, held_on)
     SELECT g.id, w.week_num - CASE WHEN p.period_type = 'SEMESTER' THEN 8 ELSE 0 END,
            COALESCE(
              CASE WHEN EXISTS (SELECT 1 FROM season_week valid
                WHERE valid.activity_season_id = g.activity_season_id
                  AND d.date BETWEEN valid.start_date AND valid.end_date) THEN d.date END,
              sw.start_date, date(p.start_date, '+' ||
              ((w.week_num - CASE WHEN p.period_type = 'SEMESTER' THEN 9 ELSE 1 END) * 7) || ' days'))
       FROM attendance_sessions old JOIN weeks w ON w.id = old.week_id
       JOIN activity_group g ON g.id = ?
       JOIN season_period p ON p.id = g.season_period_id
       LEFT JOIN season_week sw ON sw.id = (
         SELECT candidate.id FROM season_week candidate
         WHERE candidate.period_id = p.id AND (
           SELECT COUNT(*) FROM season_week earlier
           WHERE earlier.period_id = p.id AND earlier.week_no <= candidate.week_no
         ) = w.week_num - CASE WHEN p.period_type = 'SEMESTER' THEN 8 ELSE 0 END
       )
       LEFT JOIN cohort_week_dates d ON d.cohort = g.activity_season_id AND d.week_num = w.week_num
      WHERE old.team_id = ?
        AND w.period = CASE WHEN p.period_type = 'SEMESTER' THEN '학기' ELSE '방학' END
        AND w.week_num - CASE WHEN p.period_type = 'SEMESTER' THEN 8 ELSE 0 END <= g.planned_sessions
        AND (old.submitted = 1 OR EXISTS (
          SELECT 1 FROM attendance_records r WHERE r.team_id = old.team_id
            AND r.week_id = old.week_id AND r.status IN ('present', 'absent')))`,
    [groupId, teamId],
  );
  execute(
    db,
    `INSERT INTO attendance_session (activity_season_id, activity_type, study_round_id, study_row)
     SELECT g.activity_season_id, 'STUDY', r.id, x.study_row
       FROM study_round r JOIN activity_group g ON g.id = r.group_id
       CROSS JOIN (
         SELECT 'MENMEN' AS study_row UNION ALL SELECT 'CHINBA' UNION ALL SELECT 'GENERAL'
       ) x
      WHERE r.group_id = ?
        AND ((g.study_kind = 'MENMEN' AND x.study_row <> 'GENERAL') OR g.study_kind = x.study_row)`,
    [groupId],
  );
  execute(
    db,
    `INSERT INTO attendance_record (session_id, enrollment_id, status, source)
     SELECT s.id, e.id, CASE old.status WHEN 'present' THEN 'PRESENT' ELSE 'ABSENT_STUDY' END, 'DIRECT'
       FROM attendance_records old JOIN team_members m ON m.id = old.member_id
       JOIN study_round r ON r.group_id = ?
       JOIN activity_group g ON g.id = r.group_id
       JOIN season_period p ON p.id = g.season_period_id
       JOIN attendance_session s ON s.study_round_id = r.id AND s.study_row =
          CASE old.sub_type WHEN '멘멘' THEN 'MENMEN' WHEN '친바' THEN 'CHINBA' ELSE 'GENERAL' END
       JOIN member_enrollment e ON e.member_id = m.user_id AND e.activity_season_id = g.activity_season_id
      WHERE old.team_id = ? AND old.week_id =
            'w' || (r.round_no + CASE WHEN p.period_type = 'SEMESTER' THEN 8 ELSE 0 END)
        AND old.status IN ('present', 'absent')`,
    [groupId, teamId],
  );
}

/** 개발 시드의 제출 완료 회차에만 예시 HOST 제출과 증빙을 붙인다. */
export function seedStudySubmissions(db: Database): void {
  syncStudyStorage(db);
  inTransaction(db, () => {
    execute(
      db,
      `
      INSERT INTO attendance_submission
        (group_id, week_id, round_no, status, submitted_by, submitted_at, reviewed_by, reviewed_at)
      SELECT r.group_id, w.id, r.round_no, 'CONFIRMED', COALESCE(a.id, 1),
             COALESCE(old.submitted_at, r.held_on || 'T12:00:00+09:00'), 1,
             COALESCE(old.submitted_at, r.held_on || 'T12:00:00+09:00')
      FROM study_round r
      JOIN activity_group g ON g.id = r.group_id
      JOIN season_period p ON p.id = g.season_period_id
      JOIN study_legacy_group bridge ON bridge.group_id = g.id
      JOIN teams t ON t.id = bridge.legacy_team_id
      JOIN attendance_sessions old ON old.team_id = t.id
        AND old.week_id = 'w' || (r.round_no + CASE WHEN p.period_type = 'SEMESTER' THEN 8 ELSE 0 END)
      JOIN season_week w ON w.activity_season_id = g.activity_season_id
        AND r.held_on BETWEEN w.start_date AND w.end_date
      LEFT JOIN admin a ON a.member_id = t.leader_id
      WHERE old.submitted = 1 AND NOT EXISTS (
        SELECT 1 FROM attendance_submission s WHERE s.group_id = r.group_id AND s.round_no = r.round_no
      )
    `,
    );
    execute(
      db,
      `
      INSERT OR IGNORE INTO submission_item (submission_id, slot_key, round_no, held_on, study_row, enrollment_id, status)
      SELECT sub.id, 'R' || r.round_no || ':' || s.study_row, r.round_no,
             CASE WHEN s.study_row = 'GENERAL' THEN r.held_on END, s.study_row, rec.enrollment_id, rec.status
      FROM attendance_submission sub JOIN study_round r ON r.group_id = sub.group_id AND r.round_no = sub.round_no
      JOIN attendance_session s ON s.study_round_id = r.id JOIN attendance_record rec ON rec.session_id = s.id
      WHERE sub.status = 'CONFIRMED'
    `,
    );
    execute(
      db,
      `
      INSERT OR IGNORE INTO submission_evidence (submission_id, evidence_type, s3_key, content_type, file_size)
      SELECT sub.id, 'PHOTO', '/images/study/sample-study-photo.jpg', 'image/jpeg', 386338
      FROM attendance_submission sub WHERE sub.status = 'CONFIRMED'
      UNION ALL
      SELECT sub.id, 'PDF', '/files/study/sample-mentoring-report.pdf', 'application/pdf', 2562212
      FROM attendance_submission sub JOIN activity_group g ON g.id = sub.group_id
      WHERE sub.status = 'CONFIRMED' AND g.study_kind = 'MENMEN' AND sub.round_no < g.planned_sessions
    `,
    );
    execute(
      db,
      `
      UPDATE attendance_record SET source = 'SUBMISSION'
      WHERE EXISTS (
        SELECT 1 FROM attendance_session s JOIN study_round r ON r.id = s.study_round_id
        JOIN attendance_submission sub ON sub.group_id = r.group_id AND sub.round_no = r.round_no
        WHERE s.id = attendance_record.session_id AND sub.status = 'CONFIRMED'
      )
    `,
    );
  });
}
