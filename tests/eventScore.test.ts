import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { EventScoreSheetResponse } from '../src/entities/event/model/eventScoreDto';
import {
  conferenceBonus,
  generalEventSummary,
  newcomerEventPoints,
} from '../src/entities/score-rule/model/eventScore';
import type { ScoreRule } from '../src/entities/score-rule/model/types';
import { createDatabase } from '../src/shared/db/createDatabase';
import { createRouter } from '../src/shared/api/mock/router';
import { eventRoutes } from '../src/shared/api/mock/routes/eventRoutes';
import { eventScoreRoutes } from '../src/shared/api/mock/routes/eventScoreRoutes';
import { schemaSql, seedSql } from './dbSql';

// 배점을 비워 문서의 기본 배점으로 계산한다.
const rule = {} as ScoreRule;

test('일반 행사형: BASE 회원은 정규 세션과 같은 감점을 받는다', () => {
  const summary = generalEventSummary(rule, ['late', 'absent', 'excusedAbsent', null], 'BASE');
  assert.equal(summary.deduction, -4);
  assert.equal(summary.lateCount, 1);
  assert.equal(summary.absentCount, 1);
});

test('일반 행사형: 무단지각 3회는 무단결석 1회로 바꿔 계산한다', () => {
  const statuses = ['unexcusedLate', 'unexcusedLate', 'unexcusedLate', 'present'] as const;
  assert.equal(generalEventSummary(rule, statuses, 'BASE').deduction, -4);
});

test('일반 행사형: ADV 회원의 불참은 횟수만 세고 감점하지 않는다', () => {
  const summary = generalEventSummary(rule, ['late', 'absent', 'unexcusedAbsent'], 'ADV');
  assert.equal(summary.deduction, -1);
  assert.equal(summary.absentCount, 1);
  assert.equal(summary.unexcusedAbsentCount, 1);
});

test('신입 특칙형: 지각과 조퇴는 감점, 인정결석은 인정 사유 감점, 결석은 제명 대상이다', () => {
  assert.equal(newcomerEventPoints(rule, 'present'), 0);
  assert.equal(newcomerEventPoints(rule, 'late'), -15);
  assert.equal(newcomerEventPoints(rule, 'earlyLeave'), -15);
  assert.equal(newcomerEventPoints(rule, 'excusedAbsent'), -10);
  assert.equal(newcomerEventPoints(rule, 'absent'), null);
  assert.equal(newcomerEventPoints(rule, 'unexcusedAbsent'), null);
});

test('컨퍼런스: 참석한 차수만 가점을 받는다', () => {
  assert.equal(conferenceBonus(rule, 'present', 'first'), 1);
  assert.equal(conferenceBonus(rule, 'late', 'second'), 0);
  assert.equal(conferenceBonus(rule, 'absent', 'first'), 0);
});

test('행사 점수 집계 API: 기록한 출결이 방식별 표의 점수로 나온다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, seedSql);
  const router = createRouter([...eventRoutes, ...eventScoreRoutes]);
  const patch = (eventId: string, attendeeId: string, body: unknown) =>
    router.dispatch(db, 'PATCH', `/api/v1/events/${eventId}/attendees/${attendeeId}`, body);
  // ADV 회원: MT만 지각으로 참석, 해커톤은 무단결석
  patch('evt_ex_general', 'att_ex_gn4', {
    sessionStatuses: { MT: 'late', 해커톤: 'unexcusedAbsent' },
  });
  // BASE 회원: 해커톤 사유결석
  patch('evt_ex_general', 'att_ex_gn1', { sessionStatuses: { MT: 'present', 해커톤: 'absent' } });
  patch('evt_ex_newcomer', 'att_ex_nc1', { status: 'late' });
  patch('evt_ex_newcomer', 'att_ex_nc2', { status: 'absent' });
  // 컨퍼런스는 세 기수가 같은 방식으로 출결을 적는다. 가장 최근 기수(27기)는 신입 행사 점수로, 나머지는 컨퍼런스 가점으로 센다.
  patch('evt_ex_conference', 'att_ex_cf1', { status: 'late', secondStatus: 'present' });
  patch('evt_ex_conference', 'att_ex_cf2', { status: 'present', secondStatus: 'absent' });
  patch('evt_ex_conference', 'att_ex_cf6', { status: 'present', secondStatus: 'absent' });

  const sheet = router.dispatch(
    db,
    'GET',
    '/api/v1/attendance/event-scores',
  ) as EventScoreSheetResponse;

  assert.deepEqual(sheet.general.sessionLabels, ['MT', '해커톤', '컨퍼톡', '홈커밍데이']);
  const adv = sheet.general.rows.find((row) => row.key === '47');
  assert.equal(adv?.activity, 'ADV');
  assert.equal(adv?.deduction, -1);
  assert.equal(adv?.attendedCount, 1);
  const base = sheet.general.rows.find((row) => row.key === '71');
  assert.equal(base?.deduction, -3);
  assert.equal(base?.attendedCount, null);
  // 출결이 없는 ADV 회원은 참석 0개라 이수 불가로 보인다
  assert.equal(sheet.general.rows.find((row) => row.key === '48')?.attendedCount, 0);

  // 신입 행사 표: OT 뒤에 컨퍼런스 1차, 2차가 행사로 붙는다
  assert.deepEqual(
    sheet.newcomer.events.map((event) => event.title),
    ['OT', 'BOAZ 24회 컨퍼런스 1차', 'BOAZ 24회 컨퍼런스 2차'],
  );
  // OT 지각(-15) + 컨퍼런스 1차 지각(-15) + 2차 참석(0)
  assert.equal(sheet.newcomer.rows.find((row) => row.key === '71')?.deduction, -30);
  assert.equal(sheet.newcomer.rows.find((row) => row.key === '72')?.deduction, null);
  // OT 명단에 없어도 신입 기수면 컨퍼런스 출결로 줄이 생기고, 2차 결석은 제명 대상이다
  assert.equal(sheet.newcomer.rows.find((row) => row.key === '73')?.deduction, null);

  // 컨퍼런스 표에는 신입 기수가 없고, 26기만 가점을 받는다
  assert.deepEqual(
    sheet.conference.rows.map((row) => [row.key, row.bonus]),
    [['evt_ex_conference:15', 1]],
  );
  // 최종 집계: 방식별 점수와 합(일반 -3, 신입 -30, 컨퍼런스 없음)
  const total = sheet.total.rows.find((row) => row.key === '71');
  assert.deepEqual(
    [total?.general, total?.newcomer, total?.conference, total?.total],
    [-3, -30, null, -33],
  );
  const expelled = sheet.total.rows.find((row) => row.key === '72');
  assert.equal(expelled?.isExpelled, true);
  assert.equal(expelled?.newcomer, null);
});

test('행사 점수 집계 API: 제목이 같은 일반 행사는 열을 따로 두고, 다른 반기 행사는 세지 않는다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, seedSql);
  const router = createRouter([...eventRoutes, ...eventScoreRoutes]);
  const addEvent = (id: string, semester: string, status: string) => {
    router.dispatch(db, 'POST', '/api/v1/events', {
      id,
      semester,
      title: '번개',
      status: 'FINISHED',
      date: '2026-11-01',
      startTime: '14:00',
      endTime: '18:00',
      location: '',
      description: '',
      allowExternal: false,
      checkinMethod: 'MANUAL',
      checkinCode: '0000',
      customFields: [],
      attendanceFormat: 'GENERAL',
      targetTerms: [26, 27],
      targetTracks: [],
      totalTargetCount: 0,
      internalAttendedCount: 0,
      externalAttendedCount: 0,
      createdAt: '2026-10-10',
    });
    router.dispatch(db, 'PUT', `/api/v1/events/${id}/attendees`, [
      {
        id: `att_${id}`,
        eventId: id,
        userId: 71,
        isExternal: false,
        name: '김서하',
        affiliation: '',
        term: 27,
        email: '',
        phone: '',
        status,
        checkedInAt: '-',
      },
    ]);
  };
  addEvent('evt_a', '26-2', 'absent');
  addEvent('evt_b', '26-2', 'present');
  addEvent('evt_other', '26-1', 'unexcusedAbsent');

  const sheet = router.dispatch(
    db,
    'GET',
    '/api/v1/attendance/event-scores',
  ) as EventScoreSheetResponse;

  // 시드의 묶음 행사 4개 뒤에 '번개' 열이 둘이고, 대상 기수가 같아도 26-1 소속 행사는 없다
  assert.deepEqual(sheet.general.sessionLabels.slice(4), ['번개', '번개']);
  const row = sheet.general.rows.find(({ key }) => key === '71');
  assert.deepEqual(row?.statuses.slice(4), ['absent', 'present']);
  assert.equal(row?.absentCount, 1);
  assert.equal(row?.unexcusedAbsentCount, 0);

  const previous = router.dispatch(
    db,
    'GET',
    '/api/v1/attendance/event-scores?semester=26-1',
  ) as EventScoreSheetResponse;
  assert.deepEqual(previous.general.sessionLabels, ['번개']);
  assert.equal(previous.general.rows[0].unexcusedAbsentCount, 1);
});

test('행사 점수 집계 API: 대상 기수가 두 반기에 걸친 행사는 소속 반기에서만 센다', async () => {
  const SQL = await initSqlJs();
  const router = createRouter([...eventRoutes, ...eventScoreRoutes]);
  const db = createDatabase(SQL, schemaSql, seedSql);
  const sheetOf = (semester: string) =>
    router.dispatch(
      db,
      'GET',
      `/api/v1/attendance/event-scores?semester=${semester}`,
    ) as EventScoreSheetResponse;

  // 시드 행사 3개는 모두 대상 기수가 [26, 27]이고, 일반 행사 묶음에는 날짜가 없다.
  const current = sheetOf('26-2');
  assert.deepEqual(current.general.sessionLabels, ['MT', '해커톤', '컨퍼톡', '홈커밍데이']);
  assert.equal(current.newcomer.events.length, 3);
  assert.equal(current.conference.rows.length, 1);

  const previous = sheetOf('26-1');
  assert.deepEqual(previous.general, { sessionLabels: [], rows: [] });
  assert.deepEqual(previous.newcomer, { events: [], rows: [] });
  assert.deepEqual(previous.conference.rows, []);
  assert.deepEqual(previous.total.rows, []);
});
