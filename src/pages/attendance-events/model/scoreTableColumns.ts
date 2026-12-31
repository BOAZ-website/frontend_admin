/** 행사 점수 집계 표의 열. colgroup·머리글·본문이 모두 같은 배열에서 그려진다. */
import type {
  ConferenceEventScoreRow,
  EventTotalScoreRow,
  GeneralEventScoreRow,
  NewcomerEventScoreRow,
} from '@/entities/event/model/eventScoreDto';
import type { AttendStatus } from '@/entities/event/model/types';
import { INDEX_WIDTH, TERM_WIDTH, TRACK_WIDTH } from '@/shared/ui/table/columnWidths';
import { NAME_WIDTH } from '@/shared/ui/table/nameColumn';

/** 본문 칸 내용. 모양은 화면이 kind로 정한다. */
export type ScoreTableCell =
  /** isCut: 열보다 길면 끝을 흐리게 지운다. */
  | { kind: 'text'; text: string; isCut?: boolean; isLeft?: boolean }
  | { kind: 'name'; text: string }
  | { kind: 'number'; text: string }
  /** 점수. null은 '-'다. */
  | { kind: 'score'; value: number | null }
  | { kind: 'status'; status: AttendStatus | null; labels?: 'newcomer' | 'conference' }
  /** 제명 대상·불가처럼 눈에 띄어야 하는 글자. */
  | { kind: 'alert'; text: string };

export interface ScoreTableColumn<Row> {
  /** 끌어 정한 열 너비를 기억하는 이름. 데이터가 늘어도 같은 열은 같은 값이어야 한다. */
  id: string;
  label: string;
  /** 있으면 머리글이 두 줄이 되고, 같은 묶음의 이어진 열을 윗줄 한 칸이 덮는다. */
  group?: { id: string; label: string };
  /** 끌기 전 기본 너비(px). 없으면 내용에 맞춘다. */
  width?: number;
  /** 합계 열(바탕색). */
  isTotal?: boolean;
  /** index: 화면에 보이는 줄 순서(0부터). */
  cell: (row: Row, index: number) => ScoreTableCell;
}

type Column<Row> = ScoreTableColumn<Row>;

const column = <Row>(
  label: string,
  cell: Column<Row>['cell'],
  extra?: Pick<Column<Row>, 'width' | 'isTotal'>,
): Column<Row> => ({ id: label, label, cell, ...extra });

const score = (value: number | null): ScoreTableCell => ({ kind: 'score', value });
const count = (value: number): ScoreTableCell => ({ kind: 'number', text: String(value) });
const cutText = (text: string): ScoreTableCell => ({ kind: 'text', text, isCut: true });

/** 번호 열. 화면에 보이는 순서대로 1부터 매긴다. */
const INDEX_COLUMN: Column<unknown> = column(
  '#',
  (_row, index) => ({ kind: 'text', text: String(index + 1) }),
  { width: INDEX_WIDTH },
);

function memberColumns<
  Row extends { term: number | null; trackLabel: string; name: string },
>(): Column<Row>[] {
  return [
    column('기수', (row) => ({ kind: 'text', text: row.term === null ? '-' : `${row.term}기` }), {
      width: TERM_WIDTH,
    }),
    column('부문', (row) => cutText(row.trackLabel || '-'), { width: TRACK_WIDTH }),
    column('이름', (row) => ({ kind: 'name', text: row.name }), { width: NAME_WIDTH }),
  ];
}

export const TOTAL_COLUMNS: Column<EventTotalScoreRow>[] = [
  INDEX_COLUMN,
  ...memberColumns<EventTotalScoreRow>(),
  column('일반 행사', (row) => score(row.general)),
  column('신입 행사', (row) =>
    row.isExpelled ? { kind: 'alert', text: '제명 대상' } : score(row.newcomer),
  ),
  column('컨퍼런스', (row) => score(row.conference)),
  column('행사 최종 점수', (row) => score(row.total), { isTotal: true }),
];

export const CONFERENCE_COLUMNS: Column<ConferenceEventScoreRow>[] = [
  INDEX_COLUMN,
  column('행사', (row) => cutText(row.eventTitle)),
  ...memberColumns<ConferenceEventScoreRow>(),
  column('1차', (row) => ({ kind: 'status', status: row.first, labels: 'conference' })),
  column('2차', (row) => ({ kind: 'status', status: row.second, labels: 'conference' })),
  column('1차 가점', (row) => score(row.firstBonus)),
  column('2차 가점', (row) => score(row.secondBonus)),
  column('컨퍼런스 가점', (row) => score(row.bonus), { isTotal: true }),
  column('비고', (row) => ({ kind: 'text', text: row.memo, isCut: true, isLeft: true })),
];

export function generalColumns(sessionLabels: readonly string[]): Column<GeneralEventScoreRow>[] {
  return [
    INDEX_COLUMN,
    column('활동', (row) => cutText(row.activity)),
    ...memberColumns<GeneralEventScoreRow>(),
    // API가 이름만 준다. 같은 이름의 행사는 몇 번째인지로 가른다.
    ...sessionLabels.map((label, index): Column<GeneralEventScoreRow> => {
      const nth = sessionLabels.slice(0, index).filter((other) => other === label).length;
      return {
        id: `session:${label}:${nth}`,
        label,
        cell: (row) => ({ kind: 'status', status: row.statuses[index] ?? null }),
      };
    }),
    column('지각', (row) => count(row.lateCount)),
    column('조퇴', (row) => count(row.earlyLeaveCount)),
    column('사유결석', (row) => count(row.absentCount)),
    column('무단지각', (row) => count(row.unexcusedLateCount)),
    column('무단결석', (row) => count(row.unexcusedAbsentCount)),
    column('일반 행사 감점', (row) => score(row.deduction), { isTotal: true }),
    column('참석 행사 수', (row) => ({ kind: 'number', text: String(row.attendedCount ?? '') })),
    column('ADV 이수', (row) =>
      row.attendedCount === 0
        ? { kind: 'alert', text: '불가' }
        : { kind: 'text', text: row.attendedCount === null ? '' : '가능' },
    ),
  ];
}

export function newcomerColumns(
  events: readonly { id: string; title: string }[],
): Column<NewcomerEventScoreRow>[] {
  return [
    INDEX_COLUMN,
    ...memberColumns<NewcomerEventScoreRow>(),
    ...events.flatMap((event, index): Column<NewcomerEventScoreRow>[] => {
      const group = { id: `event:${event.id}`, label: event.title };
      return [
        {
          id: `${group.id}:status`,
          label: '출결',
          group,
          cell: (row) => ({
            kind: 'status',
            status: row.results[index]?.status ?? null,
            labels: 'newcomer',
          }),
        },
        {
          id: `${group.id}:points`,
          label: '감점',
          group,
          cell: (row) => score(row.results[index]?.points ?? null),
        },
      ];
    }),
    column('신입 특칙 감점', (row) => score(row.deduction), { isTotal: true }),
    column('판정', (row) => ({
      kind: 'alert',
      text: row.deduction === null ? '제명 대상' : '',
    })),
  ];
}
