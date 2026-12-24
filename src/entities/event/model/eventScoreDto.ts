/** 행사 점수 집계 API(GET /api/v1/attendance/event-scores) 응답. 행사 출결 방식마다 표 하나다. */
import type { EventActivity, GeneralEventSummary } from '@/entities/score-rule/model/eventScore';

import type { AttendStatus } from './types';

interface EventScoreMember {
  /** 행 키. 회원이면 member.id, 회원 연결이 없으면 참가자 id다. */
  key: string;
  name: string;
  term: number | null;
  /** 부문 코드(회원 DB). 회원 연결이 없으면 null이다. */
  track: string | null;
  /** 화면에 보일 부문 이름. */
  trackLabel: string;
}

export interface GeneralEventScoreRow extends EventScoreMember, GeneralEventSummary {
  activity: EventActivity;
  /** sessionLabels 순서의 행사별 출결. 기록이 없으면 null이다. */
  statuses: (AttendStatus | null)[];
  /** ADV 이수 조건 행사 가운데 참석한 수. BASE 회원은 null이다. */
  attendedCount: number | null;
}

export interface NewcomerEventScoreRow extends EventScoreMember {
  /** events 순서의 행사별 출결과 감점. 명단에 없는 행사는 null, 감점이 null이면 제명 대상이다. */
  results: ({ status: AttendStatus; points: number | null } | null)[];
  /** 감점 합계. 제명 대상이면 null이다. */
  deduction: number | null;
}

export interface ConferenceEventScoreRow extends EventScoreMember {
  eventTitle: string;
  first: AttendStatus;
  second: AttendStatus;
  firstBonus: number;
  secondBonus: number;
  bonus: number;
  memo: string;
}

/** 한 사람의 행사 최종 집계: 출결 방식별 점수와 그 합. */
export interface EventTotalScoreRow extends EventScoreMember {
  /** 일반 행사형 감점. 그 방식 행사 명단에 없으면 null이다. */
  general: number | null;
  /** 신입 특칙형 감점. 명단에 없거나 제명 대상이면 null이다. */
  newcomer: number | null;
  /** 신입 특칙형 결석으로 제명 대상인지. */
  isExpelled: boolean;
  /** 컨퍼런스 가점(참석한 컨퍼런스 합). 명단에 없으면 null이다. */
  conference: number | null;
  /** 방식별 점수의 합. 명단에 없는 방식과 제명 대상의 신입 특칙형은 0으로 센다. */
  total: number;
}

export interface EventScoreSheetResponse {
  general: { sessionLabels: string[]; rows: GeneralEventScoreRow[] };
  newcomer: { events: { id: string; title: string }[]; rows: NewcomerEventScoreRow[] };
  conference: { rows: ConferenceEventScoreRow[] };
  total: { rows: EventTotalScoreRow[] };
}
