/** ADV 점수, 출결 현황, 반기 집계가 기준값(advScoreBaseline.ts)과 같은지, 공통 주차로 세는지 본다. */
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import initSqlJs from 'sql.js';

import type { AdvDashboard } from '../src/entities/attendance/api/advAttendanceApi';
import type { AttendanceOverview } from '../src/entities/attendance/model/attendanceOverviewDto';
import type { AttendanceScoresResponse } from '../src/entities/attendance/model/dto';
import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { seedArchivedSeasonScores } from '../src/shared/api/mock/routes/seasonScoreRoutes';
import { semesterRecordCounts, voidImpactOf } from '../src/shared/api/mock/semesterOps';
import { weekRowsOf } from '../src/shared/api/mock/seasonQueries';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { ADV_BASELINE } from './advScoreBaseline';
import { clearAdvLeaderWeeks, devSeedSql, schemaSql, seedSql } from './dbSql';

const SEASONS = { 25: '25-2', 26: '26-1', 27: '26-2' } as const;
type SeasonId = keyof typeof SEASONS;
const BASE = '/api/v1/admin/attendance';
const TEAM = 118;
/** 직접 입력 주차(1~3주차)가 끝난 뒤다. */
const TODAY = '2026-07-30';
/** 26-2의 마지막 주차가 끝난 다음 날. 시드의 기록과 미제출이 모두 보인다. */
const SEASON_ENDED = '2026-12-14';

const MARKS: Readonly<Record<string, string>> = {
  present: 'P',
  late: 'L',
  earlyLeave: 'E',
  absent: 'A',
  excusedAbsent: 'X',
  remote: 'R',
  unexcusedLate: 'l',
  unexcusedAbsent: 'U',
  PRESENT: 'P',
  LATE: 'L',
  EARLY_LEAVE: 'E',
  EXCUSED_ABSENCE: 'A',
  APPROVED_ABSENCE: 'X',
  REMOTE: 'R',
  UNEXCUSED_LATE: 'l',
  UNEXCUSED_ABSENCE: 'U',
};

/**
 * 팀원 한 명이 한 줄. `팀:회원 | 출결 관리 점수(첫 주차부터의 표시, 총점) | 반기 점수(전체, 방학, 학기) | 출결 현황`.
 * 반기 점수는 `출결 점수/센 주차/미제출`, 출결 현황은 주차 칸(M은 미제출, .은 빈칸)과 `출석/지각/결석/출석률`이다.
 * 반기 명단에서 ADV가 아닌 팀원(시드의 101~109번 팀)은 반기 점수와 출결 현황에 ADV 출결이 없어 앞의 둘만 적는다.
 */
function linesOf(
  scores: AttendanceScoresResponse,
  units: readonly SeasonScores[],
  overview: AttendanceOverview,
): string[] {
  return scores.teams.flatMap((team) =>
    team.members.map((member) => {
      const weeks = member.weeks.map((week) => MARKS[week.status] ?? '.').join('');
      const teamScore = [
        `${team.teamId}:${member.userId}`,
        `${member.weeks[0]?.weekNum}${weeks} ${member.totalScore}`,
      ];
      const row = overview.rows.find((item) => item.member_id === member.userId)!;
      if (row.season_role !== 'ADV') return teamScore.join(' | ');
      const unitText = units.map(({ rows }) => {
        const scored = rows.find((item) => item.member_id === member.userId)!;
        const session = scored.scores.find((score) => score.kind === 'SESSION')!;
        const { target_week_count, missing_submission_count } = scored.attendance;
        return `${session.subtotal}/${target_week_count}/${missing_submission_count}`;
      });
      const cells = row.cells
        .filter((cell) => cell.column_key.startsWith('ADV:'))
        .map((cell) => (cell.is_missing_submission ? 'M' : (MARKS[cell.status ?? ''] ?? '.')))
        .join('');
      const [summary] = row.summaries;
      const counts = `${summary?.present_count}/${summary?.late_count}/${summary?.absence_count}/${summary?.attendance_rate}`;
      return [...teamScore, unitText.join(' '), `${cells} ${counts}`].join(' | ');
    }),
  );
}

/** 기본은 26-2의 팀장 입력 주차를 비운 DB다. SEASON_ENDED면 시드를 그대로 쓴다. */
async function setup(t: TestContext, today: string = TODAY) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(`${today}T12:00:00+09:00`) });
  const db = createDatabase(await initSqlJs(), schemaSql, `${seedSql}\n${devSeedSql}`);
  if (today === TODAY) clearAdvLeaderWeeks(db);
  seedArchivedSeasonScores(db);
  const router = createRouter(MOCK_ROUTES);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const get = <T>(path: string) => router.dispatch(db, 'GET', path, undefined) as T;
  const snapshotOf = (id: SeasonId) =>
    linesOf(
      get(`/api/v1/attendance/scores?group=ADV&semester=${SEASONS[id]}`),
      ['SEASON', 'VACATION', 'SEMESTER'].map(
        (unit) => get<{ data: SeasonScores }>(`${BASE}/seasons/${id}/scores?unit=${unit}`).data,
      ),
      get<{ data: AttendanceOverview }>(`${BASE}/seasons/${id}/overview`).data,
    );
  const sessionScoreOf = (memberId: number) =>
    get<{ data: SeasonScores }>(`${BASE}/seasons/27/scores`)
      .data.rows.find((row) => row.member_id === memberId)
      ?.scores.find((score) => score.kind === 'SESSION')?.subtotal;
  return { db, router, get, snapshotOf, sessionScoreOf };
}

test('ADV 점수와 출결 현황이 기준값과 같다', async (t) => {
  const { snapshotOf } = await setup(t, SEASON_ENDED);
  for (const id of [25, 26, 27] as const) assert.deepEqual(snapshotOf(id), ADV_BASELINE[id].lines);
});

test('출결 관리 점수는 반기 점수(ATT-72)처럼 미제출을 무단결석으로 세어 세션 점수가 같다', async (t) => {
  const { get } = await setup(t, SEASON_ENDED);
  for (const id of [25, 26, 27] as const)
    for (const [period, unit] of [
      ['', 'SEASON'],
      ['방학', 'VACATION'],
      ['학기', 'SEMESTER'],
    ]) {
      const { teams } = get<AttendanceScoresResponse>(
        `/api/v1/attendance/scores?group=ADV&semester=${SEASONS[id]}${period && `&period=${encodeURIComponent(period)}`}`,
      );
      const { rows } = get<{ data: SeasonScores }>(
        `${BASE}/seasons/${id}/scores?unit=${unit}`,
      ).data;
      const advRows = rows.filter((row) => row.season_role === 'ADV');
      const expected = teams.flatMap((team) =>
        team.members.flatMap((member) => {
          const row = advRows.find((item) => item.member_id === member.userId);
          const session = row?.scores.find((score) => score.kind === 'SESSION');
          return session ? [[member.userId, session.subtotal]] : [];
        }),
      );
      assert.ok(expected.length > 0);
      assert.deepEqual(
        teams.flatMap((team) =>
          team.members.flatMap((member) =>
            advRows.some((item) => item.member_id === member.userId)
              ? [[member.userId, member.totalScore]]
              : [],
          ),
        ),
        expected,
        `${id} ${unit}`,
      );
    }
});

test('반기의 출결 기록 수와 휴강 영향 기록 수가 기준값과 같다', async (t) => {
  const { db } = await setup(t, SEASON_ENDED);
  for (const id of [25, 26, 27] as const) {
    assert.equal(semesterRecordCounts(db, id).attendance, ADV_BASELINE[id].attendance);
    assert.deepEqual(
      weekRowsOf(db, id).map(
        (week) =>
          voidImpactOf(db, id, {
            weekNo: week.week_no,
            periodType: week.period_type,
            startDate: week.start_date,
            endDate: week.end_date,
          }).recordCount,
      ),
      ADV_BASELINE[id].voidRecords,
    );
  }
});

test('ADV 직접 입력은 바로 점수에 들어가고, 승인 대기 제출과 옛 표의 기록은 들어가지 않는다', async (t) => {
  const { db, router, get, sessionScoreOf } = await setup(t);
  const [member] = queryAll<{ enrollment_id: number; member_id: number }>(
    db,
    `SELECT gm.enrollment_id, e.member_id FROM group_membership gm JOIN member_enrollment e ON e.id = gm.enrollment_id
      WHERE gm.group_id = ? AND e.member_id = 25`,
    [TEAM],
  );
  assert.ok(member);
  assert.equal(sessionScoreOf(member.member_id), 0);
  execute(db, "UPDATE adv_attendance_records SET status = 'unexcusedAbsent' WHERE team_id = ?", [
    TEAM,
  ]);
  assert.equal(sessionScoreOf(member.member_id), 0);

  const save = (weekNo: number) => {
    const [week] = weekRowsOf(db, 27).filter((item) => item.week_no === weekNo);
    router.dispatch(db, 'PUT', `${BASE}/adv/records`, {
      week_id: week?.id,
      group_id: TEAM,
      cells: [
        { enrollment_id: member.enrollment_id, status: 'LATE', record_id: null, version: null },
      ],
    });
  };
  // 4주차와, 옛 주차 표(1~16주차)를 넘는 ADV 21주차(공통 22주차).
  save(4);
  save(22);
  assert.equal(sessionScoreOf(member.member_id), -2);
  const weeksOf = (period: string) =>
    get<AttendanceScoresResponse>(
      `/api/v1/attendance/scores?group=ADV&teamId=${TEAM}${period && `&period=${encodeURIComponent(period)}`}`,
    )
      .teams[0]?.members.find((item) => item.userId === member.member_id)
      ?.weeks.map((week) => week.weekNum);
  assert.deepEqual(weeksOf(''), [1, 2, 3, 4, 21]);
  assert.deepEqual(weeksOf('학기'), [21]);

  // 120번 팀의 4주차는 승인 대기라, 끝나도 무단결석으로 세지 않고 출석률의 대상 주차에도 넣지 않는다.
  t.mock.timers.setTime(new Date('2026-08-05T12:00:00+09:00').getTime());
  const pending = get<{ data: SeasonScores }>(`${BASE}/seasons/27/scores`).data.rows.find(
    (row) => row.member_id === 34,
  );
  assert.deepEqual(
    [pending?.attendance.target_week_count, pending?.attendance.missing_submission_count],
    [3, 0],
  );
});

test('휴강 뒤 주차의 ADV 기록은 그 공통 주차 칸에 나오고, 그 주차의 기간 점수에 들어간다', async (t) => {
  const { db, router, get } = await setup(t);
  const [member] = queryAll<{ enrollment_id: number }>(
    db,
    `SELECT gm.enrollment_id FROM group_membership gm JOIN member_enrollment e ON e.id = gm.enrollment_id
      WHERE gm.group_id = ? AND e.member_id = 25`,
    [TEAM],
  );
  assert.ok(member);
  const weeks = weekRowsOf(db, 27);
  // 12주차가 휴강이라 공통 13주차는 ADV 12주차다. 공통 8주차는 학기의 첫 주차다.
  assert.equal(weeks.find((week) => week.week_no === 12)?.is_void, 1);
  for (const [weekNo, status] of [
    [8, 'LATE'],
    [13, 'EXCUSED_ABSENCE'],
  ] as const)
    router.dispatch(db, 'PUT', `${BASE}/adv/records`, {
      week_id: weeks.find((week) => week.week_no === weekNo)?.id,
      group_id: TEAM,
      cells: [{ enrollment_id: member.enrollment_id, status, record_id: null, version: null }],
    });

  const { data: overview } = get<{ data: AttendanceOverview }>(`${BASE}/seasons/27/overview`);
  const row = overview.rows.find((item) => item.enrollment_id === member.enrollment_id);
  const recorded = overview.columns.flatMap((column, index) => {
    const status = row?.cells[index]?.status;
    return column.activity_type === 'ADV' && status ? [[column.week_no, status]] : [];
  });
  assert.deepEqual(recorded, [
    [1, 'PRESENT'],
    [2, 'PRESENT'],
    [3, 'PRESENT'],
    [8, 'LATE'],
    [13, 'EXCUSED_ABSENCE'],
  ]);
  const [summary] = row?.summaries ?? [];
  assert.deepEqual(
    [summary?.present_count, summary?.late_count, summary?.absence_count, summary?.attendance_rate],
    [3, 1, 1, 80],
  );

  const scoreOf = (unit: string) => {
    const scored = get<{ data: SeasonScores }>(
      `${BASE}/seasons/27/scores?unit=${unit}`,
    ).data.rows.find((item) => item.enrollment_id === member.enrollment_id);
    return [
      scored?.scores.find((score) => score.kind === 'SESSION')?.subtotal,
      scored?.attendance.target_week_count,
    ];
  };
  assert.deepEqual(scoreOf('VACATION'), [0, 3]);
  assert.deepEqual(scoreOf('SEMESTER'), [-4, 2]);

  const semester = get<AttendanceScoresResponse>(
    `/api/v1/attendance/scores?group=ADV&teamId=${TEAM}&period=${encodeURIComponent('학기')}`,
  ).teams[0]?.members.find((item) => item.userId === 25);
  assert.deepEqual(
    semester?.weeks.map((week) => [week.weekNum, week.status]),
    [
      [8, 'late'],
      [12, 'absent'],
    ],
  );
  assert.equal(semester?.totalScore, -4);
});

test('휴강 주차의 ADV 공식 기록은 점수(ATT-72)와 출결 종합(ATT-79)이 똑같이 세고, BASE 기록은 둘 다 뺀다', async (t) => {
  const { db, get } = await setup(t);
  const countsOf = () => {
    const { data: scores } = get<{ data: SeasonScores }>(`${BASE}/seasons/27/scores`);
    const { data: overview } = get<{ data: AttendanceOverview }>(`${BASE}/seasons/27/overview`);
    return new Map(
      scores.rows.map(({ enrollment_id, member_id, season_role, attendance }) => {
        const summary = overview.rows.find((row) => row.enrollment_id === enrollment_id)
          ?.summaries[0];
        // BASE 출석률은 두 조회의 대상 주차가 달라(미기록 주차) 출석 수만 비교한다.
        const isAdv = season_role === 'ADV';
        assert.deepEqual(
          [summary?.present_count, isAdv && summary?.attendance_rate],
          [attendance.present_count, isAdv && attendance.attendance_rate],
        );
        return [member_id, attendance.present_count];
      }),
    );
  };
  const before = countsOf();
  execute(db, 'UPDATE season_week SET is_void = 1 WHERE activity_season_id = 27 AND week_no = 1');
  const after = countsOf();
  // 회원 25(ADV)와 89(BASE)은 1주차에 출석했다.
  assert.equal(after.get(25), before.get(25));
  assert.equal(after.get(89), before.get(89)! - 1);
});

test('미제출 수는 출석부(ATT-41), 점수(ATT-72), 출결 종합(ATT-79)이 같고 직접 입력 주차는 세지 않는다', async (t) => {
  const { db, get } = await setup(t);
  // 회원 25(118번 팀, 분석)를 엔지니어링 병행으로 바꿔 120번 팀에도 넣는다. 두 팀을 모두 세야 한다.
  execute(
    db,
    "UPDATE member_enrollment SET parallel_track = 'ENGINEERING' WHERE activity_season_id = 27 AND member_id = 25",
  );
  execute(
    db,
    `INSERT INTO group_membership (group_id, enrollment_id)
     SELECT 120, id FROM member_enrollment WHERE activity_season_id = 27 AND member_id = 25`,
  );
  const missingOf = () => {
    const { data: scores } = get<{ data: SeasonScores }>(`${BASE}/seasons/27/scores`);
    const { data: overview } = get<{ data: AttendanceOverview }>(`${BASE}/seasons/27/overview`);
    const { data: sheet } = get<{ data: AdvDashboard }>(`${BASE}/adv/sheet?season_id=27`);
    const members = scores.rows.filter((row) => row.season_role === 'ADV');
    assert.ok(members.length > 0);
    return members.map(({ enrollment_id, attendance }) => [
      sheet.rows
        .filter((row) => row.enrollment_id === enrollment_id)
        .flatMap((row) => row.cells.filter((cell) => cell.is_missing_submission)).length,
      attendance.missing_submission_count,
      overview.rows
        .find((row) => row.enrollment_id === enrollment_id)
        ?.cells.flatMap((cell) => [cell, cell.parallel])
        .filter((cell) => cell?.is_missing_submission).length,
    ]);
  };
  // 3주차까지 끝난 날. 119번 팀은 2, 3주차 기록이 없지만 운영지원팀이 직접 입력하는 주차다.
  assert.ok(missingOf().every((counts) => counts.every((count) => count === 0)));
  // 휴강(12주차)을 지나 15주차까지 끝난 날.
  t.mock.timers.setTime(new Date('2026-10-26T12:00:00+09:00').getTime());
  const counts = missingOf();
  assert.ok(counts.some(([sheet]) => sheet! > 0));
  for (const [sheet, score, overview] of counts)
    assert.deepEqual([score, overview], [sheet, sheet]);

  // 118번 팀은 4~11, 13~15주차, 120번 팀은 승인 대기인 4주차를 뺀 5~11, 13~15주차가 미제출이다.
  const missingOfParallel = () => {
    const { data } = get<{ data: SeasonScores }>(`${BASE}/seasons/27/scores`);
    const { data: overview } = get<{ data: AttendanceOverview }>(`${BASE}/seasons/27/overview`);
    const { attendance } = data.rows.find((row) => row.member_id === 25)!;
    const row = overview.rows.find((item) => item.member_id === 25);
    assert.equal(row?.summaries[0]?.attendance_rate, attendance.attendance_rate);
    assert.equal(row?.summaries[0]?.absence_count, attendance.missing_submission_count);
    return attendance.missing_submission_count;
  };
  assert.equal(missingOfParallel(), 21);
  // 6주차(8월 10일~16일)에 병행을 포기하면 120번 팀은 5주차만 센다.
  execute(
    db,
    "UPDATE member_enrollment SET parallel_quit_on = '2026-08-12', parallel_quit_type = 'GIVE_UP', parallel_quit_reason = '시험' WHERE activity_season_id = 27 AND member_id = 25",
  );
  assert.equal(missingOfParallel(), 12);
});
