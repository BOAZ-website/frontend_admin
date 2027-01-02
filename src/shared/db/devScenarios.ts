/**
 * 개발 모드(임시 API)의 시점 시나리오. 개발용 패널(DevClockPanel)이 고르고, devDatabase.ts가 시드로 새로 만들 때 적용한다.
 * 시나리오마다 업무상 오늘(date, null이면 실제 오늘)과 임시 DB 모양(반기 종료·활성화, 모집 기간)을 함께 정한다.
 * 저장본도 시나리오마다 따로 둔다(devSnapshot.ts). 배포 빌드에는 들어가지 않는다.
 * 시나리오 처리(steps)는 감사 로그에 남기지 않는다. DB를 만드는 때라 로그인한 사람이 없고 시각도 실제 시각이기 때문이다.
 *
 * 시드 반기(db/season-seed.sql, db/season-seed-dev.sql): 26-2(id 27, 27기 BASE·26기 ADV) 진행, 방학 2026-07-06~08-23·학기 08-31~12-13,
 *   방학 스터디 시작 07-06·학기 스터디 시작 09-07.
 * 27-1(id 28, 28기 BASE·27기 ADV) 진행 예정, 방학 2027-01-04~02-21·학기 03-01~06-13, 방학 스터디 시작 01-04.
 * 26-2 방학 스터디 시작일(07-06)은 시드에 방학 7회차 제출이 모두 들어 있어 두지 않는다(27-1의 '새 반기 시작'이 방학 스터디 시작일).
 */
import type { Database } from 'sql.js';

import type { ActivePage } from '@/shared/config/activePage';

import { execute } from './createDatabase';
import { alignSeedDatesToToday } from './devSeedDates';

/** 시드에 이어 임시 API로 보내는 요청. 화면에서 하는 처리와 같은 검사를 거친다. */
export interface DevScenarioStep {
  method: 'POST' | 'PATCH';
  path: string;
  body: unknown;
}

export interface DevScenario {
  id: string;
  label: string;
  /** 이 시점에서 확인할 것. 패널에 보인다. */
  description: string;
  /** 업무상 오늘. null이면 실제 오늘. */
  date: string | null;
  /** 29기 공고 접수 시작이 업무상 오늘로부터 며칠 전후인지. 접수 기간은 30일이다. */
  recruitmentStartOffsetDays: number;
  /** 이 시나리오를 고르면 열 화면. null이면 보던 화면에 머문다. */
  page: ActivePage | null;
  steps: readonly DevScenarioStep[];
  /** 임시 API로 만들 수 없는 상태를 DB에 직접 넣는다. steps보다 먼저 돈다. */
  seed?: (db: Database) => void;
}

/**
 * 정정 제출 예시(ATT-71): 승인된 분석 부문 A조 방학 2회차를 결석 → 출석으로 다시 내 승인 대기로 둔다.
 * 승인하면 기존 기록이 바뀌어 정정 사유를 받는다(ATT-46). HOST 제출은 로그인이 필요해 DB에 직접 넣는다.
 */
function seedStudyCorrection(db: Database): void {
  const correction = `(SELECT sub.id FROM attendance_submission sub
    JOIN activity_group g ON g.id = sub.group_id
    JOIN activity_season s ON s.id = g.activity_season_id
    JOIN season_period p ON p.id = g.season_period_id
    WHERE s.status = 'ACTIVE' AND p.period_type = 'VACATION' AND g.name = 'A조' AND g.track = 'ANALYSIS'
      AND sub.round_no = 2 AND sub.status = 'CONFIRMED')`;
  execute(
    db,
    `UPDATE submission_item SET status = 'PRESENT'
    WHERE status = 'ABSENT_STUDY' AND submission_id IN ${correction}`,
  );
  execute(
    db,
    `UPDATE attendance_submission SET status = 'PENDING', version = version + 1
    WHERE id IN ${correction}`,
  );
}

const SEASONS = '/api/v1/admin/attendance/seasons';
/** 모집 전: 접수 시작이 60일 뒤. 26-2 진행 중에는 29기 공고가 아직 열리지 않는다(28기 공고와 겹치지 않게). */
const RECRUITMENT_NOT_YET = 60;
/** 모집 중: 접수 시작 10일 뒤(마감 20일 전). */
const RECRUITING = -10;
/** 모집 마감일: 접수 시작 30일 뒤(오늘 23:59:59 마감). */
const RECRUITMENT_LAST_DAY = -30;
/** 모집 마감 다음 날: 접수 시작 31일 뒤(30일 접수가 어제 끝남). */
const RECRUITMENT_CLOSED = -31;

export const DEV_SCENARIOS: readonly DevScenario[] = [
  {
    id: 'today',
    page: null,
    label: '실제 오늘',
    description: '시드 그대로(26-2 진행, 27-1 진행 예정), 29기 모집 중',
    date: null,
    recruitmentStartOffsetDays: RECRUITING,
    steps: [],
  },
  {
    id: 'study-correction',
    page: 'att-study',
    label: '정정 제출 승인 대기',
    description:
      '승인된 분석 부문 A조 방학 2회차에 결석을 출석으로 고친 정정 제출이 올라옴. 승인할 때 정정 사유 입력',
    date: null,
    recruitmentStartOffsetDays: RECRUITING,
    steps: [],
    seed: seedStudyCorrection,
  },
  {
    id: '26-2-vacation-study-end',
    page: 'att-study',
    label: '방학 스터디 종료일',
    description: '26-2 방학 스터디 마지막 날. 방학 회차가 모두 승인된 상태, 학기 스터디 시작 전',
    date: '2026-08-23',
    recruitmentStartOffsetDays: RECRUITMENT_NOT_YET,
    steps: [],
  },
  {
    id: '26-2-semester-study-start',
    page: 'att-study',
    label: '학기 스터디 시작일',
    description: '26-2 학기 스터디 첫날. 학기 그룹 설정과 첫 회차 입력',
    date: '2026-09-07',
    recruitmentStartOffsetDays: RECRUITMENT_NOT_YET,
    steps: [],
  },
  {
    id: '26-2-void-week',
    page: 'att-session',
    label: '휴동 주',
    description: '26-2 학기 휴동 주(공통 12주차). 쉬는 주 표시와 그 주 출결 화면',
    date: '2026-09-30',
    recruitmentStartOffsetDays: RECRUITMENT_NOT_YET,
    steps: [],
  },
  {
    id: '26-2-semester',
    page: 'att-session',
    label: '반기 진행 중',
    description: '26-2 학기 중. 출결 입력, 13회차 스터디 진행 중',
    date: '2026-11-02',
    recruitmentStartOffsetDays: RECRUITMENT_NOT_YET,
    steps: [],
  },
  {
    id: '26-2-last-week',
    page: 'system-semesters',
    label: '반기 마지막 주',
    description: '26-2 마지막 주차 진행 중. 아직 반기를 끝낼 수 없음',
    date: '2026-12-10',
    recruitmentStartOffsetDays: RECRUITMENT_NOT_YET,
    steps: [],
  },
  {
    id: '26-2-ended',
    page: 'system-semesters',
    label: '반기 종료 직후',
    description: '26-2 마지막 주차가 끝남. 반기 종료와 27-1 확정 전',
    date: '2026-12-14',
    recruitmentStartOffsetDays: RECRUITMENT_NOT_YET,
    steps: [],
  },
  {
    id: '27-1-start',
    page: 'system-semesters',
    label: '새 반기 시작',
    description:
      '26-2 종료, 27-1(28기 BASE, 27기 ADV) 방학 1주차이자 방학 스터디 시작일. 기수가 바뀐 명단, 그룹, 첫 출결',
    date: '2027-01-04',
    recruitmentStartOffsetDays: RECRUITING,
    steps: [
      { method: 'PATCH', path: `${SEASONS}/27/archive`, body: { confirm: true } },
      { method: 'PATCH', path: `${SEASONS}/28/activate`, body: {} },
    ],
  },
  {
    id: 'recruitment-last-day',
    page: 'recruiting-posts',
    label: '모집 마감일',
    description: '29기 서류 접수 마지막 날(23:59:59 마감). 아직 모집 중으로 보임',
    date: null,
    recruitmentStartOffsetDays: RECRUITMENT_LAST_DAY,
    steps: [],
  },
  {
    id: 'recruitment-closed',
    page: 'recruiting-posts',
    label: '모집 마감 다음 날',
    description: '29기 서류 접수가 어제 끝남. 공고 상태, 서류 평가',
    date: null,
    recruitmentStartOffsetDays: RECRUITMENT_CLOSED,
    steps: [],
  },
];

export const DEFAULT_DEV_SCENARIO = DEV_SCENARIOS[0];

/** 저장된 ID의 시나리오. 없는 ID면 실제 오늘. */
export function devScenarioOf(id: string | null): DevScenario {
  return DEV_SCENARIOS.find((scenario) => scenario.id === id) ?? DEFAULT_DEV_SCENARIO;
}

/**
 * 시드로 새로 만든 DB에 시나리오를 적용한다. today는 그 시나리오의 업무상 오늘이다.
 * dispatch는 임시 API 라우터(테스트와 같은 것)로, 실패하면 오류를 그대로 던진다.
 */
export function applyDevScenario(
  db: Database,
  scenario: DevScenario,
  today: string,
  dispatch: (
    db: Database,
    method: DevScenarioStep['method'],
    path: string,
    body: unknown,
  ) => unknown,
): void {
  alignSeedDatesToToday(db, today, scenario.recruitmentStartOffsetDays);
  if (scenario.date) hideFutureSeedRows(db, scenario.date);
  scenario.seed?.(db);
  for (const step of scenario.steps) dispatch(db, step.method, step.path, step.body);
}

/**
 * 시드의 고정 날짜 기록 가운데 시나리오 날짜보다 뒤의 것을 그 날짜에 맞춘다(개발용 DB만).
 * 그 뒤에 남긴 감사 로그와 스터디 회차, 출결, 제출은 지우고, 그 뒤에 열리는 행사는 예정으로 둔다.
 */
function hideFutureSeedRows(db: Database, date: string): void {
  execute(db, 'DELETE FROM audit_log WHERE occurred_at > ?', [`${date} 23:59:59`]);
  execute(db, "UPDATE events SET status = 'UPCOMING' WHERE event_date > ?", [date]);
  // 외래 키 순서대로 출결, 세션, 회차를 지우고, 제출은 항목과 증빙을 먼저 지운다.
  const rounds = 'SELECT id FROM study_round WHERE held_on > ?';
  const sessions = `SELECT id FROM attendance_session WHERE study_round_id IN (${rounds})`;
  execute(db, `DELETE FROM attendance_record WHERE session_id IN (${sessions})`, [date]);
  execute(db, `DELETE FROM attendance_session WHERE study_round_id IN (${rounds})`, [date]);
  execute(db, 'DELETE FROM study_round WHERE held_on > ?', [date]);
  // submitted_at은 UTC라 한국 날짜로 바꿔 견준다.
  const late = "date(submitted_at, '+9 hours') > ?";
  const submissions = `SELECT id FROM attendance_submission WHERE ${late}`;
  // ADV 제출을 지우면 그 제출을 승인한 팀 주차의 기록과 정정 이력도 지운다. 스터디 기록은 회차로 이미 지웠다.
  const advSessions = `SELECT a.id FROM attendance_session a JOIN attendance_submission s
      ON s.group_id = a.group_id AND s.week_id = a.week_id AND s.round_no IS NULL
   WHERE a.activity_type = 'ADV' AND ${late}`;
  for (const table of ['attendance_record_history', 'attendance_record'])
    execute(db, `DELETE FROM ${table} WHERE session_id IN (${advSessions})`, [date]);
  execute(db, `DELETE FROM attendance_session WHERE id IN (${advSessions})`, [date]);
  execute(db, `DELETE FROM submission_item WHERE submission_id IN (${submissions})`, [date]);
  execute(db, `DELETE FROM submission_evidence WHERE submission_id IN (${submissions})`, [date]);
  execute(db, `DELETE FROM attendance_submission WHERE ${late}`, [date]);
}
