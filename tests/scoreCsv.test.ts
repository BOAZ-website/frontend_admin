import assert from 'node:assert/strict';
import test, { after, before, mock } from 'node:test';

import initSqlJs from 'sql.js';

import type { AttendanceOverview } from '../src/entities/attendance/model/attendanceOverviewDto';
import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import { buildScoreCsv } from '../src/pages/attendance-scores/model/scoreCsv';
import { scoreRecords } from '../src/pages/attendance-scores/model/scoreRecords';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

// 26-2 반기(id 27)의 방학 주차가 모두 끝나고 학기가 진행 중인 날로 고정한다.
before(() => mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00+09:00') }));
after(() => mock.timers.reset());

test('점수 집계표 CSV는 숫자는 그대로, 사용자 입력은 수식을 막고, 빈 값 -는 그대로 적는다', () => {
  const csv = buildScoreCsv(
    ['1주차', '2주차'],
    [
      {
        term: 28,
        trackLabel: '분석',
        name: '홍길동',
        sessionWeeks: ['출석', '결석'],
        scores: {
          late: 0,
          earlyLeave: -1,
          absent: 0,
          attendance: -1,
          parallel: -20,
          study: -2.5,
          event: 3,
          total: -20.5,
        },
      },
      {
        term: 27,
        trackLabel: '',
        name: '=SUM(A1)',
        sessionWeeks: ['미정', '출석'],
        scores: {
          late: null,
          earlyLeave: null,
          absent: null,
          attendance: 3,
          parallel: null,
          study: 0,
          event: 0,
          total: 3,
        },
      },
    ],
  );
  assert.equal(
    csv,
    '\uFEFF"기수","부문","이름","1주차","2주차","지각","조퇴","결석","출석점수","병행 점수","스터디 점수","행사 점수","총 점수"\n' +
      '"28기","분석","홍길동","출석","결석",0,-1,0,-1,-20,-2.5,3,-20.5\n' +
      '"27기","","\'=SUM(A1)","미정","출석","-","-","-",3,"-",0,0,3\n',
  );
});

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, `${seedSql}\n${devSeedSql}`);
  const router = createRouter(MOCK_ROUTES);
  const BASE = '/api/v1/admin/attendance';
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const scoresOf = (unit: string) =>
    (
      router.dispatch(db, 'GET', `${BASE}/seasons/27/scores?unit=${unit}`) as {
        data: SeasonScores;
      }
    ).data;
  const readOverview = () =>
    (
      router.dispatch(db, 'GET', `${BASE}/seasons/27/overview?season_role=BASE,ADV`) as {
        data: AttendanceOverview;
      }
    ).data;
  // 개발 시드의 병행 회원 71의 병행을 중단해 병행 점수(감점)를 만든다.
  const quitParallel = () => {
    const [{ id, version }] = queryAll<{ id: number; version: number }>(
      db,
      'SELECT id, version FROM member_enrollment WHERE activity_season_id = 27 AND member_id = 71',
    );
    router.dispatch(db, 'PATCH', `${BASE}/enrollments/${id}`, {
      version,
      parallel_quit_on: '2026-10-05',
      parallel_quit_type: 'GIVE_UP',
      parallel_quit_reason: '병행 세션 참여가 어려움',
    });
  };
  /** 화면과 같은 방법으로 만든 점수표의 줄. 병행 점수는 학기에만 넣는다. */
  const recordsOf = (
    period: 'VACATION' | 'SEMESTER',
    hasScores = true,
    overview = readOverview(),
  ) => {
    const weeks = overview.columns.filter(
      (column) => column.activity_type === 'BASE' && column.period_type === period,
    );
    const seasonScores = period === 'SEMESTER' ? scoresOf('SEASON') : null;
    return scoreRecords(
      overview,
      hasScores ? scoresOf(period) : null,
      seasonScores,
      weeks,
      '',
      'ALL',
      'ALL',
    );
  };
  return { db, quitParallel, readOverview, recordsOf };
}

test('CSV 한 줄의 출석, 병행, 스터디, 행사 점수를 더하면 병행 회원도 총 점수와 같다', async () => {
  const { quitParallel, recordsOf } = await setup();
  quitParallel();
  for (const period of ['VACATION', 'SEMESTER'] as const) {
    const records = recordsOf(period);
    // 방학에는 병행 부문 몫이, 학기에는 병행 점수가 실제로 있어야 빠뜨린 값을 잡을 수 있다.
    assert.ok(
      records.some((m) =>
        period === 'VACATION' ? m.parallelScores?.attendance : m.scores.parallel,
      ),
    );

    // 이 데이터에는 쉼표가 든 값이 없어 쉼표로 나눠 읽는다.
    const [header, ...lines] = buildScoreCsv(
      [],
      records.map((m) => ({ ...m, trackLabel: m.track, sessionWeeks: [] })),
    )
      .trim()
      .split('\n')
      .map((line) => line.split(','));
    const valueOf = (line: string[], label: string) => {
      const cell = line[header.indexOf(`"${label}"`)];
      return cell === '"-"' ? 0 : Number(cell);
    };
    assert.equal(lines.length, records.length);
    for (const line of lines) {
      const sum = ['출석점수', '병행 점수', '스터디 점수', '행사 점수']
        .map((label) => valueOf(line, label))
        .reduce((total, value) => total + value, 0);
      assert.equal(sum, valueOf(line, '총 점수'), line.join(','));
    }
  }
});

test('병행 점수가 없는 회원은 0이고, 점수를 못 읽은 회원은 병행 점수도 비운다', async () => {
  const { recordsOf } = await setup();
  const scored = recordsOf('VACATION').filter((m) => m.scores.total !== null);
  assert.ok(scored.some((m) => m.parallelTrack === null));
  assert.ok(scored.some((m) => m.parallelTrack !== null));
  assert.ok(scored.every((m) => m.scores.parallel === 0));

  const unread = recordsOf('VACATION', false);
  assert.ok(unread.length > 0);
  assert.ok(unread.every((m) => Object.values(m.scores).every((score) => score === null)));
});

test('병행 회원의 출결 감점을 본래 부문 줄과 병행 부문 줄에 나눠 적는다', async () => {
  const { db, recordsOf } = await setup();
  const mark = (track: 'analysis' | 'eng', userId: number, statuses: Record<string, string>) => {
    for (const [week, status] of Object.entries(statuses))
      execute(
        db,
        `INSERT OR REPLACE INTO attendance_records (team_id, week_id, member_id, sub_type, status)
         VALUES (?, ?, ?, '', ?)`,
        [`base_27_${track}`, week, `base_27_${track}_${userId}`, status],
      );
  };
  // 71: 시드의 병행 부문 2주차 지각에 더한다. 무단지각이 1회라 묶음으로 환산되지 않는다.
  mark('analysis', 71, { w3: 'late' });
  mark('eng', 71, { w3: 'unexcusedLate', w4: 'unexcusedAbsent' });
  // 72: 무단지각이 두 부문을 합쳐 4회라 3회가 묶음 하나로 환산된다.
  mark('analysis', 72, { w3: 'unexcusedLate', w4: 'unexcusedLate', w5: 'absent' });
  mark('eng', 72, { w1: 'earlyLeave', w2: 'unexcusedLate', w3: 'unexcusedLate' });

  const records = recordsOf('VACATION');
  const linesOf = (userId: number) => {
    const [{ id }] = queryAll<{ id: number }>(
      db,
      'SELECT id FROM member_enrollment WHERE activity_season_id = 27 AND member_id = ?',
      [userId],
    );
    const record = records.find((m) => m.id === id);
    assert.ok(record);
    const { late, earlyLeave, absent, attendance } = record.trackScores;
    return [{ late, earlyLeave, absent, attendance }, record.parallelScores];
  };

  // 27기 규칙: 지각 -1, 조퇴 -1, 결석 -3, 무단결석 -4, 무단지각 1회 -1, 무단지각 3회 묶음 -4.
  assert.deepEqual(linesOf(71), [
    { late: -1, earlyLeave: 0, absent: 0, attendance: -1 },
    // 지각 -1과 무단지각 -1, 무단결석 -4.
    { late: -2, earlyLeave: 0, absent: -4, attendance: -6 },
  ]);
  // 78은 시드 그대로다. 병행 부문 2주차 결석만 있다.
  assert.deepEqual(linesOf(78), [
    { late: 0, earlyLeave: 0, absent: 0, attendance: 0 },
    { late: 0, earlyLeave: 0, absent: -3, attendance: -3 },
  ]);
  // 묶음으로 환산되면 무단지각 감점은 모두 본래 부문 줄에 남는다: 묶음 -4와 남은 1회 -1.
  assert.deepEqual(linesOf(72), [
    { late: -5, earlyLeave: 0, absent: -3, attendance: -8 },
    { late: 0, earlyLeave: -1, absent: 0, attendance: -1 },
  ]);
});

test('병행 부문이 비어 있어도 점수 응답의 병행 점수는 총 점수에 들어가고, 병행 부문 줄은 만들지 않는다', async () => {
  const { quitParallel, readOverview, recordsOf } = await setup();
  quitParallel();
  const before = recordsOf('SEMESTER').filter((record) => record.scores.parallel);
  assert.ok(before.length > 0);
  const overview = readOverview();
  const after = recordsOf('SEMESTER', true, {
    ...overview,
    rows: overview.rows.map((row) => ({ ...row, parallel_track: null })),
  });
  for (const { id, scores } of before) {
    const record = after.find((item) => item.id === id);
    assert.deepEqual(record?.scores, scores);
    assert.deepEqual(record?.trackScores, scores);
    assert.equal(record?.parallelScores, null);
    assert.equal(record?.parallelWeeks, null);
  }
});
