import assert from 'node:assert/strict';
import test, { after, before, mock } from 'node:test';

import initSqlJs from 'sql.js';

import type {
  ArchiveReadiness,
  CreateSeasonRequest,
  CreateSeasonResult,
  EnrollmentList,
  SeasonDetail,
  SeasonListItem,
  SeasonPreview,
  SeasonWeek,
  WeekVoidResult,
} from '../src/entities/cohort/model/seasonDto';
import { ApiError } from '../src/shared/api/apiError';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql as schema, seedSql as seed } from './dbSql';
import { setGroupLeader } from './groupApi';

// 시드의 26-2 반기(학기 2026-08-31 ~ 12-13)가 아직 진행 중이라는 전제로 쓴 시험이라 기준 시각을 고정한다(#228).
// 고정하지 않으면 학기가 끝난 뒤 실행할 때 종료 가능 여부가 바뀌어 실패한다.
before(() => mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00+09:00') }));
after(() => mock.timers.reset());

const BASE = '/api/v1/admin/attendance';

// 시드의 진행 반기는 26-2(id 27, ADV 26), 종료 반기는 26-1(id 26). 새 반기는 27-1(BASE 28, ADV 27).
const NEW_SEASON: CreateSeasonRequest = {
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

function expectApiError(work: () => unknown, status: number, code: string) {
  assert.throws(
    work,
    (error: unknown) => error instanceof ApiError && error.status === status && error.code === code,
  );
}

async function setup(extraSeed = '') {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, `${seed}\n${extraSeed}`);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  function call(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown) {
    return router.dispatch(db, method, path, body);
  }
  /** 성공 응답의 data. 포장({ status, data })도 함께 확인한다. */
  const data = <T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown) => {
    const response = call(method, path, body) as { status: number; data: T };
    assert.ok(response.status === 200 || response.status === 201);
    return response.data;
  };
  const create = (patch: Partial<CreateSeasonRequest> = {}) =>
    data<CreateSeasonResult>('POST', `${BASE}/seasons`, { ...NEW_SEASON, ...patch });
  const weeksOf = (id: number) => data<SeasonWeek[]>('GET', `${BASE}/seasons/${id}/weeks`);
  const enrollmentsOf = (id: number) =>
    data<EnrollmentList>('GET', `${BASE}/seasons/${id}/enrollments`).enrollments;
  return { db, call, data, create, weeksOf, enrollmentsOf };
}

test('ATT-01: 반기 목록은 { status, data }로 감싸고 진행 예정 → 진행 → 종료 순이다', async () => {
  const { data, create } = await setup();
  create();
  const list = data<SeasonListItem[]>('GET', `${BASE}/seasons`);

  assert.deepEqual(
    list.map((item) => [item.name, item.status, item.is_editable]),
    [
      ['27-1', 'DRAFT', true],
      ['26-2', 'ACTIVE', false],
      ['26-1', 'ARCHIVED', false],
    ],
  );
  assert.equal(list[1].start_date, '2026-07-06');
});

test('ATT-02: 반기 상세는 백엔드 응답 예시(26-2)와 같은 값이다. 없는 반기는 404', async () => {
  const { data, call } = await setup();
  const detail = data<SeasonDetail>('GET', `${BASE}/seasons/27`);

  assert.equal(detail.score_rule_set.name, 'Version 3');
  assert.equal(detail.base_start_on, '2026-07-06');
  assert.deepEqual(detail.base_weekdays, [
    { track: 'VISUALIZATION', day_of_week: 'MONDAY' },
    { track: 'ENGINEERING', day_of_week: 'WEDNESDAY' },
    { track: 'ANALYSIS', day_of_week: 'THURSDAY' },
  ]);
  assert.deepEqual(detail.first_weeks, {
    base: { week_id: 101, week_no: 1 },
    adv: { week_id: 101, week_no: 1 },
    // 방학 스터디는 최소 7회라 방학 1주차부터 한다(백엔드 응답 예시는 3주차라 5회뿐이다).
    vacation_study: { week_id: 101, week_no: 1 },
    semester_study: { week_id: 109, week_no: 9 },
  });
  assert.equal(detail.adv_leader_entry_from_week_no, 4);
  assert.deepEqual(detail.adv_leader_entry_from_week, {
    week_id: 104,
    week_no: 4,
    start_date: '2026-07-27',
    end_date: '2026-08-02',
  });
  assert.deepEqual(detail.periods, [
    {
      id: 11,
      period_type: 'VACATION',
      start_date: '2026-07-06',
      end_date: '2026-08-23',
      week_count: 7,
    },
    {
      id: 12,
      period_type: 'SEMESTER',
      start_date: '2026-08-31',
      end_date: '2026-12-13',
      week_count: 15,
    },
  ]);
  assert.equal(detail.total_week_count, 22);
  assert.deepEqual(detail.void_weeks, [
    {
      week_id: 112,
      week_no: 12,
      period_type: 'SEMESTER',
      period_week_no: 5,
      start_date: '2026-09-28',
      end_date: '2026-10-04',
    },
  ]);
  expectApiError(() => call('GET', `${BASE}/seasons/99`), 404, 'SEASON_NOT_FOUND');
});

test('ATT-82: 미리보기는 저장하지 않고 자동 명단과 중복 여부만 돌려준다', async () => {
  const { data } = await setup();
  // 미리보기는 점수 규칙 버전을 받지 않는다.
  const input = Object.fromEntries(
    Object.entries(NEW_SEASON).filter(([key]) => key !== 'score_rule_set_id'),
  );
  const preview = data<SeasonPreview>('POST', `${BASE}/seasons/preview`, input);

  assert.equal(preview.conflicts.duplicate_year_half, false);
  assert.ok(preview.roster_members.length > 0);
  assert.ok(preview.roster_members.every((member) => [28, 27].includes(member.term)));
  // ADV 활동 주차가 4주 이상이라 기본값 4다(ATT-03).
  assert.equal(preview.adv_leader_entry_from_week_no, 4);
  assert.equal(data<SeasonListItem[]>('GET', `${BASE}/seasons`).length, 2);
  const duplicate = data<SeasonPreview>('POST', `${BASE}/seasons/preview`, {
    ...input,
    name: '26-2',
    half: 'H2',
  });
  assert.equal(duplicate.conflicts.duplicate_year_half, true);
});

test('ATT-03: 확정하면 DRAFT 반기와 BASE·ADV 기수 활동 회원 명단이 생긴다(탈동 회원은 빠진다)', async () => {
  const { create, enrollmentsOf, db } = await setup();
  const created = create();

  assert.equal(created.status, 'DRAFT');
  assert.equal(created.void_weeks[0].week_no, 7);
  assert.equal(created.adv_leader_entry_from_week?.week_no, created.first_weeks.adv.week_no + 3);
  assert.equal(created.adv_leader_entry_from_week_no, 4);
  const roster = enrollmentsOf(created.id);
  const activeCount = queryAll<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM member WHERE term IN (28, 27) AND status = 'ACTIVE' AND deleted_at IS NULL",
  )[0].n;
  assert.equal(roster.length, activeCount);
  assert.ok(roster.every((row) => row.season_role === (row.term === 28 ? 'BASE' : 'ADV')));
  assert.ok(!roster.some((row) => row.member_id === 84));
});

test('ATT-03 실패: 이름·반기 불일치, 월~일이 아닌 기간, 겹침, 휴강 3주, 중복, 없는 점수 규칙, 모르는 필드', async () => {
  const { call, create } = await setup();
  const post = (patch: Record<string, unknown>) =>
    call('POST', `${BASE}/seasons`, { ...NEW_SEASON, ...patch });

  expectApiError(() => post({ half: 'H2' }), 400, 'INVALID_INPUT_VALUE');
  expectApiError(
    () =>
      post({
        periods: [
          { period_type: 'VACATION', start_date: '2026-12-29', end_date: '2027-02-28' },
          NEW_SEASON.periods[1],
        ],
      }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(
    () =>
      post({
        periods: [
          { period_type: 'VACATION', start_date: '2026-12-28', end_date: '2027-03-07' },
          NEW_SEASON.periods[1],
        ],
      }),
    400,
    'SEASON_PERIOD_OVERLAP',
  );
  expectApiError(
    () => post({ void_week_nos: [3, 4, 5, 6, 8] }),
    400,
    'SEASON_VOID_WEEK_LIMIT_EXCEEDED',
  );
  // 방학 ~02-21, 학기 03-08~ 사이 쉬는 주(03-01 주)는 1주차 시작일이 될 수 없다.
  expectApiError(
    () =>
      post({
        periods: [
          { period_type: 'VACATION', start_date: '2026-12-28', end_date: '2027-02-21' },
          { period_type: 'SEMESTER', start_date: '2027-03-08', end_date: '2027-06-27' },
        ],
        base_start_on: '2027-03-02',
        semester_study_start_on: '2027-03-08',
      }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(() => post({ score_rule_set_id: 99 }), 404, 'SCORE_RULE_SET_NOT_FOUND');
  // base_weekdays는 세 부문을 한 번씩(ATT-03).
  expectApiError(() => post({ base_weekdays: undefined }), 400, 'INVALID_INPUT_VALUE');
  expectApiError(
    () =>
      post({
        base_weekdays: [
          { track: 'ANALYSIS', day_of_week: 'MONDAY' },
          { track: 'ANALYSIS', day_of_week: 'TUESDAY' },
          { track: 'ENGINEERING', day_of_week: 'FRIDAY' },
        ],
      }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(() => post({ extra: true }), 400, 'INVALID_INPUT_VALUE');
  expectApiError(() => post({ base_start_on: undefined }), 400, 'INVALID_INPUT_VALUE');
  create();
  expectApiError(() => post({}), 409, 'DUPLICATE_ACTIVITY_SEASON');
});

test('ATT-04: 진행 예정 반기는 이름·반기·기간을 고치고, 같은 달력 주의 주차 id·휴강은 그대로다', async () => {
  const { data, create, weeksOf, call } = await setup();
  const { id } = create();
  const before = weeksOf(id);
  const voidWeek = before.find((week) => week.is_void);

  // 방학을 한 주 앞당기면 주차 번호는 하나씩 밀리지만 같은 주의 id·휴강은 남는다.
  const entryBefore = data<SeasonDetail>('GET', `${BASE}/seasons/${id}`).adv_leader_entry_from_week;
  data('PATCH', `${BASE}/seasons/${id}`, {
    name: '27-2',
    half: 'H2',
    periods: [{ period_type: 'VACATION', start_date: '2026-12-21', end_date: '2027-02-28' }],
  });
  const after = weeksOf(id);
  const moved = after.find((week) => week.week_id === voidWeek?.week_id);
  assert.equal(moved?.week_no, (voidWeek?.week_no ?? 0) + 1);
  assert.equal(moved?.is_void, true);
  assert.equal(after.length, before.length + 1);
  const detail = data<SeasonDetail>('GET', `${BASE}/seasons/${id}`);
  assert.equal(detail.name, '27-2');
  // ADV 리더 입력 시작은 ADV 활동 주차 번호로 저장해 번호(4)는 그대로이고, ADV 시작일이 그대로라 같은 날짜 주를 가리킨다.
  assert.equal(detail.adv_leader_entry_from_week_no, 4);
  assert.equal(detail.adv_leader_entry_from_week?.week_id, entryBefore?.week_id);
  assert.equal(detail.adv_leader_entry_from_week?.week_no, (entryBefore?.week_no ?? 0) + 1);
  // null을 보내면 팀장 입력을 닫는다.
  data('PATCH', `${BASE}/seasons/${id}`, { adv_leader_entry_from_week_no: null });
  assert.equal(data<SeasonDetail>('GET', `${BASE}/seasons/${id}`).adv_leader_entry_from_week, null);
  expectApiError(
    () => call('PATCH', `${BASE}/seasons/${id}`, { base_term: 29 }),
    400,
    'INVALID_INPUT_VALUE',
  );
});

test('ATT-04 실패: 진행 반기는 409 SEASON_NOT_DRAFT, 팀장 입력 시작 번호가 1 미만이거나 ADV 주차 수보다 크면 400', async () => {
  const { call, create, data } = await setup();
  expectApiError(
    () => call('PATCH', `${BASE}/seasons/27`, { name: '26-2' }),
    409,
    'SEASON_NOT_DRAFT',
  );
  const { id } = create();
  const patch = (body: Record<string, unknown>) => call('PATCH', `${BASE}/seasons/${id}`, body);
  expectApiError(() => patch({ adv_leader_entry_from_week_no: 0 }), 400, 'INVALID_INPUT_VALUE');
  expectApiError(() => patch({ adv_leader_entry_from_week_no: 99 }), 400, 'INVALID_INPUT_VALUE');
  // 실패한 요청은 아무것도 바꾸지 않는다.
  assert.equal(data<SeasonDetail>('GET', `${BASE}/seasons/${id}`).adv_leader_entry_from_week_no, 4);
});

test('ATT-04: 진행 예정 반기의 BASE 부문별 활동 요일은 세 부문을 통째로 바꾸고, 빠지거나 겹치면 400', async () => {
  const { call, create, data } = await setup();
  const { id } = create();
  const patch = (body: Record<string, unknown>) => call('PATCH', `${BASE}/seasons/${id}`, body);
  const weekdays = [
    { track: 'VISUALIZATION', day_of_week: 'TUESDAY' },
    { track: 'ENGINEERING', day_of_week: 'WEDNESDAY' },
    { track: 'ANALYSIS', day_of_week: 'FRIDAY' },
  ];
  patch({ base_weekdays: weekdays });
  const saved = data<SeasonDetail>('GET', `${BASE}/seasons/${id}`).base_weekdays;
  assert.deepEqual(
    [...saved].sort((a, b) => a.track.localeCompare(b.track)),
    [...weekdays].sort((a, b) => a.track.localeCompare(b.track)),
  );
  expectApiError(() => patch({ base_weekdays: weekdays.slice(0, 2) }), 400, 'INVALID_INPUT_VALUE');
  expectApiError(
    () => patch({ base_weekdays: [...weekdays.slice(0, 2), { ...weekdays[0] }] }),
    400,
    'INVALID_INPUT_VALUE',
  );
  // 실패한 요청은 저장된 요일을 바꾸지 않는다.
  assert.equal(data<SeasonDetail>('GET', `${BASE}/seasons/${id}`).base_weekdays.length, 3);
});

test('ATT-09: 휴강은 반기 전체 4주까지이고, dry_run은 저장하지 않으며 감사 기록도 남기지 않는다', async () => {
  const { data, call, weeksOf, db } = await setup();
  const weeks = weeksOf(27);
  const auditCount = () => queryAll<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM audit_log')[0].n;
  const logsBefore = auditCount();

  const dry = data<WeekVoidResult>('PATCH', `${BASE}/weeks/${weeks[3].week_id}/void?dry_run=true`, {
    is_void: true,
  });
  assert.equal(dry.changed, true);
  assert.equal(weeksOf(27)[3].is_void, false);
  assert.equal(auditCount(), logsBefore);

  data('PATCH', `${BASE}/weeks/${weeks[3].week_id}/void`, { is_void: true });
  data('PATCH', `${BASE}/weeks/${weeks[4].week_id}/void`, { is_void: true });
  data('PATCH', `${BASE}/weeks/${weeks[5].week_id}/void`, { is_void: true });
  // 시드의 26-2는 공통 12주차가 이미 휴강이라 3주를 더하면 4주다.
  assert.equal(auditCount(), logsBefore + 3);
  expectApiError(
    () => call('PATCH', `${BASE}/weeks/${weeks[6].week_id}/void`, { is_void: true }),
    400,
    'SEASON_VOID_WEEK_LIMIT_EXCEEDED',
  );
  const again = data<WeekVoidResult>('PATCH', `${BASE}/weeks/${weeks[3].week_id}/void`, {
    is_void: true,
  });
  assert.equal(again.changed, false);
  const archivedWeek = weeksOf(26)[0];
  expectApiError(
    () => call('PATCH', `${BASE}/weeks/${archivedWeek.week_id}/void`, { is_void: true }),
    409,
    'SEASON_ARCHIVED',
  );
});

test('ATT-09: 방학 스터디 기간 주차는 그 주 이후에 멘멘 제출이 있으면 휴강을 바꿀 수 없다(409 SEASON_WEEK_IN_USE)', async () => {
  const { data, call, weeksOf, db } = await setup();
  const [studyStart] = queryAll<{ vacation_study_start_on: string }>(
    db,
    'SELECT vacation_study_start_on FROM activity_season WHERE id = 27',
  ).map((row) => row.vacation_study_start_on);
  const vacation = weeksOf(27).filter(
    (week) => week.period_type === 'VACATION' && !week.is_void && week.end_date >= studyStart,
  );
  assert.ok(vacation.length >= 3);
  // 시드의 멘멘 회차도 휴강을 막으므로 비우고, 아래에서 넣는 제출만 남긴다.
  const seeded =
    "SELECT r.id FROM study_round r JOIN activity_group g ON g.id = r.group_id WHERE g.activity_season_id = 27 AND g.study_kind = 'MENMEN'";
  execute(
    db,
    `DELETE FROM attendance_record WHERE session_id IN (SELECT id FROM attendance_session WHERE study_round_id IN (${seeded}))`,
  );
  execute(db, `DELETE FROM attendance_session WHERE study_round_id IN (${seeded})`);
  execute(db, `DELETE FROM study_round WHERE id IN (${seeded})`);
  const [early, submitted, late] = vacation;
  const [period] = queryAll<{ id: number }>(
    db,
    "SELECT id FROM season_period WHERE activity_season_id = 27 AND period_type = 'VACATION'",
  );
  execute(
    db,
    `INSERT INTO activity_group (id, activity_season_id, season_period_id, group_type, study_kind, name, track)
     VALUES (9002, 27, ?, 'STUDY', 'MENMEN', '시험용 멘멘', 'ANALYSIS')`,
    [period.id],
  );
  execute(
    db,
    "INSERT INTO attendance_submission (group_id, week_id, round_no, status, submitted_at) VALUES (9002, ?, 1, 'PENDING', '2026-08-01')",
    [submitted.week_id],
  );

  // 제출이 있는 주와 그 앞 주는 막고, 미리보기(dry_run)도 같이 막는다.
  for (const week of [early, submitted]) {
    expectApiError(
      () => call('PATCH', `${BASE}/weeks/${week.week_id}/void`, { is_void: true }),
      409,
      'SEASON_WEEK_IN_USE',
    );
  }
  expectApiError(
    () => call('PATCH', `${BASE}/weeks/${early.week_id}/void?dry_run=true`, { is_void: true }),
    409,
    'SEASON_WEEK_IN_USE',
  );
  // 제출보다 뒤 주와 학기 주는 바꿀 수 있다.
  data('PATCH', `${BASE}/weeks/${late.week_id}/void`, { is_void: true });
  const semester = weeksOf(27).find((week) => week.period_type === 'SEMESTER' && !week.is_void);
  assert.ok(semester);
  data('PATCH', `${BASE}/weeks/${semester.week_id}/void?dry_run=true`, { is_void: true });
});

test('ATT-08: BASE·ADV 주차 번호는 휴강 주를 건너뛰고, 스터디는 휴강 없이 그 주도 센다', async () => {
  const { weeksOf } = await setup();
  const weeks = weeksOf(27);
  const byNo = (no: number) => weeks.find((w) => w.week_no === no)!;
  // 27기 시드: BASE·ADV 1주차가 공통 1주차, 공통 12주차가 휴강.
  assert.equal(byNo(12).is_void, true);
  assert.equal(byNo(12).activity_week_nos.base, null);
  assert.equal(byNo(12).activity_week_nos.adv, null);
  // 스터디는 휴강이 없어(운영 결정 2026-12-12, 명세 ATT-08과 다름) 휴강 주에도 번호가 있고 하나씩 이어진다.
  const study11 = byNo(11).activity_week_nos.semester_study;
  assert.ok(study11 !== null);
  assert.equal(byNo(12).activity_week_nos.semester_study, study11 + 1);
  assert.equal(byNo(13).activity_week_nos.semester_study, study11 + 2);
  assert.equal(byNo(11).activity_week_nos.base, 11);
  assert.equal(byNo(13).activity_week_nos.base, 12);
  // 방학 스터디는 학기 주에 번호가 없다.
  assert.equal(byNo(13).activity_week_nos.vacation_study, null);
});

interface CurrentSeason {
  season: { season_id: number; name: string; status: string } | null;
  state: string;
  period_type: string | null;
  current_week: { week_no: number; start_date: string; activity_week_nos: object } | null;
  next_week: { week_no: number; start_date: string } | null;
}

test('ATT-06: 오늘이 든 주차, 기간 사이면 다음 주차, 진행 반기가 없으면 NO_ACTIVE_SEASON', async () => {
  const { db, data } = await setup();
  const current = () => data<CurrentSeason>('GET', `${BASE}/seasons/current`);

  // 2026-12-01(고정 시각)은 26-2 학기 주차 안이다.
  const inWeek = current();
  assert.equal(inWeek.state, 'IN_WEEK');
  assert.deepEqual(inWeek.season, { season_id: 27, name: '26-2', status: 'ACTIVE' });
  assert.equal(inWeek.period_type, 'SEMESTER');
  assert.equal(inWeek.current_week?.start_date, '2026-11-30');
  assert.equal(inWeek.next_week, null);
  assert.ok(!('activity_week_no' in (inWeek.current_week ?? {})));

  // 방학(~08-23)과 학기(08-31~) 사이 주는 지금 주차 없이 다음 주차(학기 첫 주)를 준다.
  mock.timers.setTime(new Date('2026-08-26T12:00:00+09:00').getTime());
  const between = current();
  assert.equal(between.state, 'BETWEEN_PERIODS');
  assert.equal(between.current_week, null);
  assert.equal(between.next_week?.start_date, '2026-08-31');

  mock.timers.setTime(new Date('2027-01-10T12:00:00+09:00').getTime());
  assert.equal(current().state, 'AFTER_SEASON');
  mock.timers.setTime(new Date('2026-12-01T12:00:00+09:00').getTime());

  execute(db, "UPDATE activity_season SET status = 'ARCHIVED' WHERE id = 27");
  assert.deepEqual(current(), {
    season: null,
    state: 'NO_ACTIVE_SEASON',
    period_type: null,
    current_week: null,
    next_week: null,
  });
});

test('ATT-07: 반기 명단의 기수별 인원은 기수 내림차순이고 취소한 등록은 빼고 센다. 없는 반기는 404', async () => {
  const { call, data, enrollmentsOf } = await setup();
  type TermOption = {
    term: number;
    count: number;
    season_roles: string[];
    role_counts: { season_role: string; count: number }[];
  };
  const optionsOf = () => data<TermOption[]>('GET', `${BASE}/seasons/27/term-options`);

  const options = optionsOf();
  const terms = options.map((option) => option.term);
  assert.deepEqual(
    terms,
    [...terms].sort((a, b) => b - a),
  );
  const rows = enrollmentsOf(27);
  assert.equal(
    options.reduce((sum, option) => sum + option.count, 0),
    rows.length,
  );
  const top = options[0];
  assert.deepEqual(
    top.season_roles,
    top.role_counts.map((item) => item.season_role),
  );

  const target = rows.find((row) => row.term === top.term)!;
  data('DELETE', `${BASE}/enrollments/${target.enrollment_id}`, { version: target.version });
  assert.equal(optionsOf().find((option) => option.term === top.term)?.count ?? 0, top.count - 1);

  expectApiError(() => call('GET', `${BASE}/seasons/999/term-options`), 404, 'SEASON_NOT_FOUND');
});

test('ATT-10: 방학 스터디에 하나도 속하지 않은 신입(BASE)을 경고로 주고, 종료 가능 여부에는 영향이 없다', async () => {
  const { db, data, create } = await setup();
  const readiness = () => data<ArchiveReadiness>('GET', `${BASE}/seasons/27/archive-readiness`);
  const before = readiness();
  assert.ok(!('warnings' in before));
  const missing = before.newbie_study_missing;
  assert.ok(missing.every((member) => typeof member.menmen_joined === 'boolean'));
  // 기대값은 DB에서 직접 센다: 26-2 BASE 등록 중 방학 스터디 소속이 없는 사람.
  const expected = queryAll<{ id: number }>(
    db,
    `SELECT e.id FROM member_enrollment e JOIN member u ON u.id = e.member_id
      WHERE e.activity_season_id = 27 AND e.deleted_at IS NULL AND e.season_role = 'BASE'
        AND u.status NOT IN ('WITHDRAWN', 'EXPELLED')
        AND e.id NOT IN (SELECT m.enrollment_id FROM group_membership m
                           JOIN activity_group g ON g.id = m.group_id
                           JOIN season_period p ON p.id = g.season_period_id
                          WHERE g.group_type = 'STUDY' AND g.deleted_at IS NULL
                            AND p.period_type = 'VACATION')`,
  ).map((row) => row.id);
  assert.deepEqual(missing.map((m) => m.enrollment_id).sort(), expected.sort());

  assert.ok(missing.length > 0);

  // 한 명을 방학 일반 스터디에 넣으면 경고에서 빠지고, 종료 가능 여부는 그대로다.
  const vacation = queryAll<{ id: number }>(
    db,
    "SELECT id FROM season_period WHERE activity_season_id = 27 AND period_type = 'VACATION'",
  )[0];
  execute(
    db,
    `INSERT INTO activity_group (id, activity_season_id, season_period_id, group_type, study_kind, name)
     VALUES (9001, 27, ?, 'STUDY', 'GENERAL', '시험용 방학 스터디')`,
    [vacation.id],
  );
  execute(db, 'INSERT INTO group_membership (group_id, enrollment_id) VALUES (9001, ?)', [
    missing[0].enrollment_id,
  ]);
  const after = readiness();
  assert.equal(after.newbie_study_missing.length, missing.length - 1);
  assert.equal(after.can_archive, before.can_archive);

  // 기간 점검: 방학이면 같은 목록, 학기면 비운다.
  const periodOf = (type: string) =>
    queryAll<{ id: number }>(
      db,
      'SELECT id FROM season_period WHERE activity_season_id = 27 AND period_type = ?',
      [type],
    )[0].id;
  const byPeriod = (type: string) =>
    data<ArchiveReadiness>(
      'GET',
      `${BASE}/seasons/27/archive-readiness?period_id=${periodOf(type)}`,
    ).newbie_study_missing.length;
  assert.equal(byPeriod('VACATION'), after.newbie_study_missing.length);
  assert.equal(byPeriod('SEMESTER'), 0);

  // 진행 예정 반기는 방학 스터디가 없어도 목록을 비운다(DRAFT·ARCHIVED는 목록 비움).
  const { id: draftId } = create();
  const draft = data<ArchiveReadiness>('GET', `${BASE}/seasons/${draftId}/archive-readiness`);
  assert.equal(draft.season_block_reason, 'SEASON_NOT_ACTIVE');
  assert.deepEqual(draft.newbie_study_missing, []);
});

test('ATT-10·11·05: 마지막 주차가 끝나야 종료할 수 있고, 진행 반기가 없어야 활성화된다', async () => {
  const { data, call, create, db } = await setup();
  const { id } = create();
  expectApiError(
    () => call('PATCH', `${BASE}/seasons/${id}/activate`),
    409,
    'ACTIVE_SEASON_EXISTS',
  );
  const readiness = data<ArchiveReadiness>('GET', `${BASE}/seasons/27/archive-readiness`);
  assert.equal(readiness.can_archive, false);
  expectApiError(
    () => call('PATCH', `${BASE}/seasons/27/archive`, { confirm: true }),
    409,
    'SEASON_NOT_FINISHED',
  );

  // 26-2의 마지막 주차가 지난 것으로 만든다.
  execute(
    db,
    "UPDATE season_week SET end_date = '2026-01-04' WHERE activity_season_id = 27 AND week_no = (SELECT MAX(week_no) FROM season_week WHERE activity_season_id = 27)",
  );
  assert.equal(
    data<ArchiveReadiness>('GET', `${BASE}/seasons/27/archive-readiness`).can_archive,
    true,
  );
  data('PATCH', `${BASE}/seasons/27/archive`, { confirm: true });
  data('PATCH', `${BASE}/seasons/${id}/activate`);
  const statuses = data<SeasonListItem[]>('GET', `${BASE}/seasons`).map((s) => [s.name, s.status]);
  assert.deepEqual(statuses, [
    ['27-1', 'ACTIVE'],
    ['26-2', 'ARCHIVED'],
    ['26-1', 'ARCHIVED'],
  ]);
  expectApiError(
    () => call('PATCH', `${BASE}/seasons/27/archive`, { confirm: true }),
    409,
    'SEASON_ARCHIVED',
  );
});

test('ATT-83: 진행 예정 반기는 지울 수 있고 같은 이름으로 다시 만들 수 있다. 진행 반기는 409', async () => {
  const { data, call, create } = await setup();
  const { id } = create();
  data('DELETE', `${BASE}/seasons/${id}`);
  expectApiError(() => call('GET', `${BASE}/seasons/${id}`), 404, 'SEASON_NOT_FOUND');
  create();
  expectApiError(() => call('DELETE', `${BASE}/seasons/27`), 409, 'SEASON_NOT_DELETABLE');
});

test('ATT-83: 점수 규칙이 term으로 가리키는 진행 예정 반기도 지우고, 점수 규칙 버전은 남긴다', async () => {
  const { data, db, create } = await setup();
  const { id } = create();
  // 개발용 시드(score-rule-seed-dev.sql)의 rule-28처럼 예정 반기를 term으로 가리키는 점수 규칙 버전.
  execute(
    db,
    `INSERT INTO score_rules (id, version, term, name, start_date, status, created_by)
     VALUES ('rule-next', 99, ?, 'Version 99', '2027-01-01', 'SCHEDULED', '28기 대표진')`,
    [id],
  );
  data('DELETE', `${BASE}/seasons/${id}`);
  assert.equal(queryAll(db, "SELECT 1 FROM score_rules WHERE id = 'rule-next'").length, 1);
});

test('ATT-18·19·21·22: 명단 추가는 여러 명을 한 번에(하나라도 실패하면 아무도 안 넣음), 병행 수정·취소는 행마다 하고 version이 다르면 409', async () => {
  const { data, call, enrollmentsOf, db } = await setup();
  const roster = enrollmentsOf(27);
  // 26-2 명단에 없는 탈동 회원.
  const withdrawn = queryAll<{ id: number }>(
    db,
    `SELECT id FROM member WHERE status = 'WITHDRAWN'
        AND id NOT IN (SELECT member_id FROM member_enrollment
                        WHERE activity_season_id = 27 AND deleted_at IS NULL)
      LIMIT 1`,
  )[0].id;
  // 26-2 명단에 없는 수료 회원을 하나 둔다(이름은 가짜 값).
  const completed = 9001;
  execute(
    db,
    "INSERT INTO member (id, name, term, track, status) VALUES (?, '김수료', 24, 'ANALYSIS', 'COMPLETED')",
    [completed],
  );
  const target = roster.find((row) => row.season_role === 'BASE' && row.groups.length === 0);
  assert.ok(target);

  // 수료 회원을 스터디 참여로 더한다.
  type Added = { enrollment_id: number; season_role: string; is_rejoined: boolean };
  const enroll = (...enrollments: { member_id: number; season_role: string }[]) =>
    call('POST', `${BASE}/seasons/27/enrollments`, { enrollments });
  const {
    enrollments: [added],
  } = data<{ enrollments: Added[] }>('POST', `${BASE}/seasons/27/enrollments`, {
    enrollments: [{ member_id: completed, season_role: 'COMPLETED' }],
  });
  assert.equal(added.season_role, 'COMPLETED');
  assert.equal(added.is_rejoined, false);
  expectApiError(
    () => enroll({ member_id: completed, season_role: 'COMPLETED' }),
    409,
    'DUPLICATE_ENROLLMENT',
  );
  expectApiError(
    () => enroll({ member_id: withdrawn, season_role: 'ADV' }),
    409,
    'MEMBER_WITHDRAWN',
  );
  expectApiError(
    () => call('POST', `${BASE}/seasons/27/enrollments`, { enrollments: [] }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(
    () =>
      enroll(
        { member_id: completed, season_role: 'COMPLETED' },
        { member_id: completed, season_role: 'COMPLETED' },
      ),
    400,
    'INVALID_INPUT_VALUE',
  );

  // 한 명이라도 걸리면 아무도 넣지 않고, 먼저 걸린 오류(없는 회원)와 그 회원들을 data.member_ids로 준다.
  const fresh = 9002;
  execute(
    db,
    "INSERT INTO member (id, name, term, track, status) VALUES (?, '이신규', 24, 'ANALYSIS', 'COMPLETED')",
    [fresh],
  );
  const sizeBefore = enrollmentsOf(27).length;
  try {
    enroll(
      { member_id: fresh, season_role: 'COMPLETED' },
      { member_id: 9992, season_role: 'COMPLETED' },
      { member_id: withdrawn, season_role: 'COMPLETED' },
      { member_id: 9991, season_role: 'COMPLETED' },
    );
    assert.fail('실패해야 한다');
  } catch (error) {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, 'MEMBER_NOT_FOUND');
    assert.deepEqual(error.data, { member_ids: [9991, 9992] });
  }
  assert.equal(enrollmentsOf(27).length, sizeBefore);

  const parallel = target.track === 'ANALYSIS' ? 'ENGINEERING' : 'ANALYSIS';
  data('PATCH', `${BASE}/enrollments/${target.enrollment_id}`, {
    version: target.version,
    parallel_track: parallel,
  });
  const updated = enrollmentsOf(27).find((row) => row.enrollment_id === target.enrollment_id);
  assert.equal(updated?.parallel_track, parallel);
  assert.equal(updated?.version, target.version + 1);
  expectApiError(
    () =>
      call('PATCH', `${BASE}/enrollments/${target.enrollment_id}`, {
        version: target.version,
        parallel_track: null,
      }),
    409,
    'OPTIMISTIC_LOCK_CONFLICT',
  );

  expectApiError(
    () => call('DELETE', `${BASE}/enrollments/${added.enrollment_id}`),
    400,
    'INVALID_INPUT_VALUE',
  );
  data('DELETE', `${BASE}/enrollments/${added.enrollment_id}`, { version: 0 });
  assert.ok(!enrollmentsOf(27).some((row) => row.enrollment_id === added.enrollment_id));
  const rejoined = data<{ enrollments: Added[] }>('POST', `${BASE}/seasons/27/enrollments`, {
    enrollments: [
      { member_id: completed, season_role: 'COMPLETED' },
      { member_id: fresh, season_role: 'COMPLETED' },
    ],
  });
  assert.deepEqual(
    rejoined.enrollments.map((row) => row.is_rejoined),
    [true, false],
  );
});

test('ATT-22: 출결 기록이 있는 회원은 명단에서 뺄 수 없다(409 ENROLLMENT_IN_USE)', async () => {
  const { db, call, enrollmentsOf } = await setup();
  const userId = queryAll<{ user_id: number }>(
    db,
    `SELECT tm.user_id FROM attendance_records r
       JOIN base_track_members tm ON tm.id = r.member_id JOIN base_tracks t ON t.id = r.team_id
      WHERE t.semester_cohort = 27 AND r.status <> 'unmarked' LIMIT 1`,
  )[0]?.user_id;
  const rows = enrollmentsOf(27);
  const row = rows.find((item) => item.member_id === userId);
  assert.ok(row);
  // 명단 응답의 has_attendance로 화면이 제외 버튼을 미리 막는다.
  assert.equal(row.has_attendance, true);
  assert.ok(rows.some((item) => !item.has_attendance));
  expectApiError(
    () => call('DELETE', `${BASE}/enrollments/${row.enrollment_id}`, { version: row.version }),
    409,
    'ENROLLMENT_IN_USE',
  );
});

test('ATT-22: 그룹장 이력이 있으면 물러난 뒤에도 명단에서 뺄 수 없다(409 ENROLLMENT_IN_USE)', async () => {
  const { db, call, enrollmentsOf } = await setup();
  const leaders = new Set(
    queryAll<{ id: number }>(db, 'SELECT enrollment_id AS id FROM admin_group_leader').map(
      (row) => row.id,
    ),
  );
  // 출결 기록 검사도 같은 코드라, 출결 기록도 그룹장 이력도 없는 등록 둘을 고른다.
  const [target, successor] = enrollmentsOf(27).filter(
    (item) => !item.has_attendance && !leaders.has(item.enrollment_id),
  );
  const assertBlocked = () => {
    assert.throws(
      () =>
        call('DELETE', `${BASE}/enrollments/${target.enrollment_id}`, { version: target.version }),
      {
        status: 409,
        code: 'ENROLLMENT_IN_USE',
        message: '그룹장 이력이 있어 명단에서 뺄 수 없습니다.',
      },
    );
    const kept = enrollmentsOf(27).find((item) => item.enrollment_id === target.enrollment_id);
    assert.equal(kept?.version, target.version);
  };

  setGroupLeader(db, 1, target.member_id);
  assertBlocked();
  setGroupLeader(db, 1, successor.member_id);
  assertBlocked();
});

test('반기 쓰기는 반기 이름을 대상으로 감사 기록에 남는다', async () => {
  const { db, create } = await setup();
  create();
  const last = queryAll<{ action: string; target_ids: string }>(
    db,
    'SELECT action, target_ids FROM audit_log ORDER BY id DESC LIMIT 1',
  )[0];
  assert.equal(last.action, 'SEMESTER_CREATE');
  assert.deepEqual(JSON.parse(last.target_ids), ['27-1']);
});

test('ATT-19: 명단 추가는 넣은 회원 이름을 감사 기록에 남긴다', async () => {
  const { db, call, create } = await setup();
  const created = create();
  const members = queryAll<{ id: number; name: string }>(
    db,
    'SELECT id, name FROM member ORDER BY id LIMIT 2',
  );
  const lastDetail = () =>
    JSON.parse(
      queryAll<{ detail: string }>(db, 'SELECT detail FROM audit_log ORDER BY id DESC LIMIT 1')[0]
        .detail,
    );
  const enroll = (rows: typeof members) =>
    call('POST', `${BASE}/seasons/${created.id}/enrollments`, {
      enrollments: rows.map(({ id }) => ({ member_id: id, season_role: 'ADV' })),
    });

  enroll(members.slice(0, 1));
  assert.equal(JSON.stringify(lastDetail()).includes(members[0].name), true);
});

test('ATT-21: 스터디 그룹 소속만으로는 구분 변경을 막지 않고, ADV 팀 소속을 ADV가 아닌 구분으로 바꾸면 409다', async () => {
  const { db, call, data, enrollmentsOf } = await setup();
  const studyId = queryAll<{ id: number }>(
    db,
    "SELECT id FROM activity_group WHERE activity_season_id = 27 AND group_type = 'STUDY' LIMIT 1",
  )[0]?.id;
  const advTeam = queryAll<{ id: number }>(
    db,
    "SELECT id FROM activity_group WHERE activity_season_id = 27 AND group_type = 'ADV_TEAM' LIMIT 1",
  )[0]?.id;
  assert.ok(studyId && advTeam);
  // 출결 기록이 없는 BASE 회원 둘.
  const [studyOnly, inAdv] = enrollmentsOf(27).filter(
    (row) => row.season_role === 'BASE' && !row.has_attendance,
  );
  assert.ok(studyOnly && inAdv);
  db.run('INSERT INTO group_membership (group_id, enrollment_id) VALUES (?, ?)', [
    studyId,
    studyOnly.enrollment_id,
  ]);
  db.run('INSERT INTO group_membership (group_id, enrollment_id) VALUES (?, ?)', [
    advTeam,
    inAdv.enrollment_id,
  ]);

  data('PATCH', `${BASE}/enrollments/${studyOnly.enrollment_id}`, {
    version: studyOnly.version,
    season_role: 'COMPLETED',
  });
  expectApiError(
    () =>
      call('PATCH', `${BASE}/enrollments/${inAdv.enrollment_id}`, {
        version: inAdv.version,
        season_role: 'COMPLETED',
      }),
    409,
    'ENROLLMENT_IN_USE',
  );
});

test('ATT-12: 점수 규칙 버전 목록은 만든 날짜 내림차순(최신 먼저)이다', async () => {
  const { data } = await setup();
  const { rule_sets: ruleSets } = data<{ rule_sets: { name: string; created_at: string }[] }>(
    'GET',
    `${BASE}/score-rule-sets`,
  );
  const createdAts = ruleSets.map((rule) => rule.created_at);
  assert.deepEqual(createdAts, [...createdAts].sort().reverse());
});

test('ATT-83: 스터디가 있는 진행 예정 반기를 지우면 그룹, 구성원, 그룹장도 함께 지운다', async () => {
  const { db, data } = await setup(devSeedSql);
  const countOf = (table: string) =>
    queryAll<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${table} WHERE group_id IN (10, 11)`)[0]
      .n;
  assert.equal(countOf('group_membership') > 0 && countOf('admin_group_leader') === 2, true);

  data('DELETE', `${BASE}/seasons/28`);

  assert.equal(countOf('group_membership') + countOf('admin_group_leader'), 0);
  assert.deepEqual(queryAll(db, 'SELECT id FROM activity_group WHERE activity_season_id = 28'), []);
  assert.deepEqual(queryAll(db, 'PRAGMA foreign_key_check'), []);
});
