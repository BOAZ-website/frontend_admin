/**
 * 행사 점수 집계 API. 반기의 행사 출결을 읽어 적용 중인 점수 규칙으로 계산한다(eventScore.ts).
 * 행사 출결 방식(일반 행사형·신입 특칙형·컨퍼런스 1차·2차형)마다 표 하나와 사람별 최종 집계를 돌려주고, 외부 참석자와 기타 방식 행사는 뺀다.
 */
import type { Database } from 'sql.js';

import { loadEventState } from '@/entities/event/api/eventRepository';
import type {
  ConferenceEventScoreRow,
  EventScoreSheetResponse,
  EventTotalScoreRow,
  GeneralEventScoreRow,
  NewcomerEventScoreRow,
} from '@/entities/event/model/eventScoreDto';
import { isEventInSemester } from '@/entities/event/model/eventSemester';
import { MEMBER_TRACK_LABEL } from '@/entities/event/model/memberIdentity';
import type { AttendanceEvent, AttendeeRecord, AttendStatus } from '@/entities/event/model/types';
import {
  ADV_COMPLETION_SESSIONS,
  conferenceBonus,
  type EventActivity,
  generalEventSummary,
  isAttended,
  newcomerEventPoints,
} from '@/entities/score-rule/model/eventScore';
import { getActiveRule } from '@/entities/score-rule/model/lib';
import { trackLabelOf } from '@/entities/track/model/track';
import { queryAll } from '@/shared/db/createDatabase';

import { resolveSemester } from '../queries';
import { ApiError, type MockRoute } from '../router';
import { listScoreRules } from './scoreRuleRoutes';

/** 명단 파일의 활동 열. 값이 ADV·BASE면 기수보다 먼저 쓴다. */
const ACTIVITY_LABEL = '활동 TERM';

const recorded = (status: AttendStatus | undefined): AttendStatus | null =>
  status && status !== 'unmarked' ? status : null;

function buildEventScoreSheet(db: Database, semesterLabel: string | null): EventScoreSheetResponse {
  const semester = resolveSemester(db, semesterLabel);
  const rule = getActiveRule(listScoreRules(db));
  if (!rule) {
    throw new ApiError(
      409,
      'SCORE_RULE_NOT_FOUND',
      `${semester.semester} 반기에 적용할 점수 규칙이 없습니다.`,
    );
  }
  const tracks = new Map(
    queryAll<{ id: number; track: string }>(db, 'SELECT id, track FROM member').map((user) => [
      user.id,
      user.track,
    ]),
  );
  const state = loadEventState(db);
  const eventsOf = (format: AttendanceEvent['attendanceFormat']) =>
    state.events.filter(
      // 행사 목록 화면과 같은 기준으로 거른다.
      (event) =>
        isEventInSemester(event, semester.cohort) &&
        (event.attendanceFormat ?? 'GENERAL') === format,
    );
  const attendeesOf = (event: AttendanceEvent) =>
    state.attendees.filter((attendee) => attendee.eventId === event.id && !attendee.isExternal);
  // 회원 id(정수)와 참가자 id(문자열)를 한 가지 행 키로 쓴다.
  const rowKeyOf = (attendee: AttendeeRecord) => String(attendee.userId ?? attendee.id);
  const memberOf = (attendee: AttendeeRecord) => {
    const term = attendee.term ?? null;
    const track = (attendee.userId && tracks.get(attendee.userId)) || null;
    return {
      key: rowKeyOf(attendee),
      name: attendee.name,
      term,
      track,
      trackLabel:
        (term !== null && trackLabelOf(track, term)) ||
        attendee.customAnswers?.[MEMBER_TRACK_LABEL] ||
        '',
    };
  };
  const activityOf = (attendee: AttendeeRecord): EventActivity => {
    const answer = attendee.customAnswers?.[ACTIVITY_LABEL];
    if (answer === 'ADV' || answer === 'BASE') return answer;
    return attendee.term != null && attendee.term === semester.advTerm ? 'ADV' : 'BASE';
  };

  // 일반 행사형: 한 사람이 한 줄, 행사 이름마다 열 하나. 행사 이름이 없는 행사는 행사 제목이 열이다.
  const generalEvents = eventsOf('GENERAL');
  const labelsOf = (event: AttendanceEvent) =>
    event.sessionLabels?.length ? event.sessionLabels : [event.title];
  // 여러 행사 묶음에 같은 이름이 있으면 한 열로 합친다(반기 중에 묶음을 나눠 만든 경우).
  // 묶음이 아닌 행사는 제목이 같아도 서로 다른 행사라 열을 따로 둔다.
  const columnKeyOf = (event: AttendanceEvent, label: string) =>
    event.sessionLabels?.length ? label : `${event.id}:${label}`;
  const columns = new Map<string, string>();
  generalEvents.forEach((event) =>
    labelsOf(event).forEach((label) => columns.set(columnKeyOf(event, label), label)),
  );
  const generalByKey = new Map<
    string,
    { attendee: AttendeeRecord; statuses: Map<string, AttendStatus> }
  >();
  generalEvents.forEach((event) => {
    attendeesOf(event).forEach((attendee) => {
      const key = rowKeyOf(attendee);
      const entry = generalByKey.get(key) ?? { attendee, statuses: new Map() };
      labelsOf(event).forEach((label) => {
        const status = recorded(
          event.sessionLabels?.length ? attendee.sessionStatuses?.[label] : attendee.status,
        );
        if (status) entry.statuses.set(columnKeyOf(event, label), status);
      });
      generalByKey.set(key, entry);
    });
  });
  const general: GeneralEventScoreRow[] = [...generalByKey.values()].map(
    ({ attendee, statuses }) => {
      const activity = activityOf(attendee);
      const ordered = [...columns.keys()].map((key) => statuses.get(key) ?? null);
      return {
        ...memberOf(attendee),
        activity,
        statuses: ordered,
        ...generalEventSummary(rule, ordered, activity),
        attendedCount:
          activity === 'ADV'
            ? ADV_COMPLETION_SESSIONS.filter((label) => isAttended(statuses.get(label))).length
            : null,
      };
    },
  );

  // 컨퍼런스는 세 기수가 같은 방식(1차, 2차)으로 출결을 적고 점수 계산만 다르다.
  // 그 행사 대상 기수 중 가장 최근 기수가 신입이다. 신입은 1차와 2차를 각각 신입 행사로 세고, 나머지는 가점으로 센다.
  const conferenceEvents = eventsOf('CONFERENCE');
  const newcomerTermOf = (event: AttendanceEvent): number | null => {
    const terms = event.targetTerms.length
      ? event.targetTerms
      : attendeesOf(event).flatMap(({ term }) => (term == null ? [] : [term]));
    return terms.length ? Math.max(...terms) : null;
  };
  const isNewcomerIn = (event: AttendanceEvent, attendee: AttendeeRecord) =>
    attendee.term != null && attendee.term === newcomerTermOf(event);

  // 신입 행사: 한 사람이 한 줄, 행사마다 출결과 감점. 신입 특칙형 행사 뒤에 컨퍼런스 1차, 2차가 붙는다.
  const newcomerEvents = eventsOf('NEWCOMER');
  const newcomerColumns = [
    ...newcomerEvents.map(({ id, title }) => ({ id, title })),
    ...conferenceEvents.flatMap(({ id, title }) => [
      { id: `${id}:1`, title: `${title} 1차` },
      { id: `${id}:2`, title: `${title} 2차` },
    ]),
  ];
  const newcomerByKey = new Map<
    string,
    { attendee: AttendeeRecord; statuses: Map<string, AttendStatus> }
  >();
  const newcomerEntryOf = (attendee: AttendeeRecord) => {
    const key = rowKeyOf(attendee);
    const entry = newcomerByKey.get(key) ?? { attendee, statuses: new Map() };
    newcomerByKey.set(key, entry);
    return entry;
  };
  newcomerEvents.forEach((event) => {
    attendeesOf(event).forEach((attendee) => {
      newcomerEntryOf(attendee).statuses.set(event.id, attendee.status);
    });
  });
  conferenceEvents.forEach((event) => {
    attendeesOf(event)
      .filter((attendee) => isNewcomerIn(event, attendee))
      .forEach((attendee) => {
        const { statuses } = newcomerEntryOf(attendee);
        statuses.set(`${event.id}:1`, attendee.status);
        statuses.set(`${event.id}:2`, attendee.secondStatus ?? 'unmarked');
      });
  });
  const newcomer: NewcomerEventScoreRow[] = [...newcomerByKey.values()].map(
    ({ attendee, statuses }) => {
      const results = newcomerColumns.map((event) => {
        const status = statuses.get(event.id);
        return status ? { status, points: newcomerEventPoints(rule, status) } : null;
      });
      const points = results.flatMap((result) => (result ? [result.points] : []));
      return {
        ...memberOf(attendee),
        results,
        deduction: points.includes(null) ? null : points.reduce<number>((a, b) => a + (b ?? 0), 0),
      };
    },
  );

  // 컨퍼런스: 행사마다 한 사람이 한 줄. 신입 기수는 위 신입 행사 표에서 센다.
  const conference: ConferenceEventScoreRow[] = conferenceEvents.flatMap((event) =>
    attendeesOf(event)
      .filter((attendee) => !isNewcomerIn(event, attendee))
      .map((attendee) => {
        const second = attendee.secondStatus ?? 'unmarked';
        const firstBonus = conferenceBonus(rule, attendee.status, 'first');
        const secondBonus = conferenceBonus(rule, second, 'second');
        return {
          ...memberOf(attendee),
          key: `${event.id}:${attendee.userId ?? attendee.id}`,
          eventTitle: event.title,
          first: attendee.status,
          second,
          firstBonus,
          secondBonus,
          bonus: firstBonus + secondBonus,
          memo: attendee.memo ?? '',
        };
      }),
  );

  // 행사 최종 집계: 한 사람이 한 줄, 방식별 점수와 그 합.
  const totals = new Map<string, EventTotalScoreRow>();
  const totalOf = (
    {
      name,
      term,
      track,
      trackLabel,
    }: Omit<EventTotalScoreRow, 'general' | 'newcomer' | 'isExpelled' | 'conference' | 'total'>,
    key: string,
  ) => {
    const row: EventTotalScoreRow = totals.get(key) ?? {
      key,
      name,
      term,
      track,
      trackLabel,
      general: null,
      newcomer: null,
      isExpelled: false,
      conference: null,
      total: 0,
    };
    totals.set(key, row);
    return row;
  };
  general.forEach((row) => {
    totalOf(row, row.key).general = row.deduction;
  });
  newcomer.forEach((row) => {
    const total = totalOf(row, row.key);
    total.newcomer = row.deduction;
    total.isExpelled = row.deduction === null;
  });
  conference.forEach((row) => {
    // 컨퍼런스 행 키는 '행사 id:사람 키'다.
    const total = totalOf(row, row.key.slice(row.key.indexOf(':') + 1));
    total.conference = (total.conference ?? 0) + row.bonus;
  });
  totals.forEach((row) => {
    row.total = (row.general ?? 0) + (row.newcomer ?? 0) + (row.conference ?? 0);
  });

  return {
    total: { rows: [...totals.values()] },
    general: { sessionLabels: [...columns.values()], rows: general },
    newcomer: { events: newcomerColumns, rows: newcomer },
    conference: { rows: conference },
  };
}

export const eventScoreRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: '/api/v1/attendance/event-scores',
    summary:
      '행사 점수 집계(semester 생략 시 현재 반기). 일반 행사형·신입 특칙형·컨퍼런스 1차·2차형 표를 점수 규칙으로 계산해 돌려준다',
    handler: ({ db, query }) => buildEventScoreSheet(db, query.get('semester')),
  },
];
