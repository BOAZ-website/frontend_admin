import assert from 'node:assert/strict';
import test from 'node:test';

import type { StudyScoreGroupDto, StudyScoreRowDto } from '../src/entities/attendance/model/dto';
import {
  buildStudyScoreCsv,
  generalTable,
  mentoringTable,
  overallTable,
  STUDY_TEAM_SCORE_NOTE,
  studyScoreTableCells,
} from '../src/pages/attendance-internal-category/model/studyScoreTable';

const group = (overrides: Partial<StudyScoreGroupDto>): StudyScoreGroupDto => ({
  groupId: '1',
  name: 'A조',
  study_kind: 'MENMEN',
  track: 'ANALYSIS',
  plannedSessions: 2,
  confirmedRoundCount: 2,
  presentCount: 1,
  absentCount: 1,
  attendanceRate: 50,
  studyResult: 'COMPLETED',
  points: 4.256,
  failPenalty: 0,
  chinbaPresentCount: null,
  chinbaPoints: null,
  isLeader: false,
  leaderBonus: 0,
  rounds: ['present', 'absent'],
  totalScore: -1.5,
  ...overrides,
});
const row = (overrides: Partial<StudyScoreRowDto>): StudyScoreRowDto =>
  ({
    userId: 1,
    name: '홍길동',
    term: 28,
    track: 'ANALYSIS',
    studyStatus: 'ASSIGNED',
    studyGroups: [],
    noneCompletedPenalty: 0,
    studyKindSubtotals: { MENMEN: 0, GENERAL: 0 },
    totalScore: 0,
    ...overrides,
  }) as StudyScoreRowDto;

const rows = [
  row({
    studyGroups: [group({})],
    studyKindSubtotals: { MENMEN: 3.456, GENERAL: 0 },
    totalScore: 3.456,
  }),
  row({
    userId: 2,
    name: '=김"철"수',
    studyGroups: [group({ points: null, chinbaPresentCount: 2, chinbaPoints: 1 })],
    totalScore: -2,
  }),
];

test('멘멘 점수 CSV는 합친 칸을 줄마다 반복하고 점수는 숫자 그대로, 빈 값은 -로 적는다', () => {
  const csv = buildStudyScoreCsv(studyScoreTableCells('MENTORING', rows, ['1'], '방학', 28));
  assert.equal(
    csv,
    '\uFEFF"부문","조","이름","1회차","2회차","3회차","4회차","5회차","6회차","7회차","친바 참여 횟수","친바 참여 점수","멘멘 참여 횟수","스터디 점수","미이수 감점","팀장 가점","총 점수"\n' +
      '"AI","A조","홍길동","출석","결석","-","-","-","-","-","-","-",1,4.26,0,0,-1.5\n' +
      `"AI","A조","'=김""철""수","출석","결석","-","-","-","-","-",2,1,1,"-","-",0,-1.5\n`,
  );
});

test('일반·전체 점수 CSV는 반올림한 숫자와 기수 글자를 적는다', () => {
  const general = rows.map((r) => ({
    ...r,
    studyGroups: r.studyGroups.map((g) => ({ ...g, study_kind: 'GENERAL' as const })),
  }));
  const text = buildStudyScoreCsv(studyScoreTableCells('GENERAL', general, ['1'], '학기', 28));
  assert.equal(
    text.split('\n')[1],
    '"A조","홍길동","28기","출석","결석","-","-","-","-","-","-",2,1,4.26,0,0,-1.5',
  );
  const all = buildStudyScoreCsv(studyScoreTableCells('ALL', general, ['1'], '학기', 28));
  assert.equal(
    all,
    '\uFEFF"기수","이름","A조","참여 스터디 수","최종 스터디 점수"\n' +
      '"28기","홍길동",-1.5,1,3.46\n' +
      `"28기","'=김""철""수",-1.5,1,-2\n`,
  );
});

test('스터디는 서버가 준 스터디 목록 순서로, 묶음 안의 회원은 받은 순서로 둔다. 목록에 없는 스터디는 뒤에 둔다', () => {
  const ordered = [
    row({
      userId: 1,
      studyGroups: [group({ groupId: '9', name: '나조', track: 'VISUALIZATION' })],
    }),
    row({ userId: 2, studyGroups: [group({ groupId: '3', name: '가조' })] }),
    row({
      userId: 3,
      studyGroups: [group({ groupId: '9', name: '나조', track: 'VISUALIZATION' })],
    }),
    row({
      userId: 4,
      studyGroups: [group({ groupId: '5', name: '다조', track: 'VISUALIZATION' })],
    }),
  ];
  // 회원 순서로는 9가 먼저 나온다. 5는 목록에 없다.
  const groupIds = ['3', '9'];
  const idsOf = (lines: readonly { row: StudyScoreRowDto }[]) =>
    lines.map((line) => line.row.userId);
  assert.deepEqual(idsOf(mentoringTable(ordered, groupIds, 28).lines), [2, 1, 3, 4]);
  const general = ordered.map((item) => ({
    ...item,
    studyGroups: item.studyGroups.map((g) => ({ ...g, study_kind: 'GENERAL' as const })),
  }));
  assert.deepEqual(idsOf(generalTable(general, groupIds).lines), [2, 1, 3, 4]);
  // 부문은 목록 순서와 상관없이 분석이 앞이고, 부문 안의 조는 목록 순서다.
  assert.deepEqual(idsOf(mentoringTable(ordered, ['5', '3', '9'], 28).lines), [2, 4, 1, 3]);
  // 전체 표의 스터디 열도 같은 순서다.
  assert.deepEqual(studyScoreTableCells('ALL', general, groupIds, '학기', 28)[0], [
    '기수',
    '이름',
    '가조',
    '나조',
    '다조',
    '참여 스터디 수',
    '최종 스터디 점수',
  ]);
});

test('분석에 A조가 없어도 멘멘 표와 CSV에 분석이 먼저 나온다', () => {
  const byName = [
    row({ userId: 1, studyGroups: [group({ groupId: '1', track: 'ENGINEERING' })] }),
    row({ userId: 2, studyGroups: [group({ groupId: '2', track: 'VISUALIZATION' })] }),
    row({ userId: 3, studyGroups: [group({ groupId: '3', name: 'B조' })] }),
  ];
  const cells = studyScoreTableCells('MENTORING', byName, ['1', '2', '3'], '방학', 27);
  assert.deepEqual(
    cells.slice(1).map(([track, team]) => [track, team]),
    [
      ['분석', 'B조'],
      ['시각화', 'A조'],
      ['엔지니어링', 'A조'],
    ],
  );
});

test('모든 표에서 줄의 칸 수가 머리글과 같다', () => {
  const both = rows.map((item) => ({
    ...item,
    studyGroups: [
      ...item.studyGroups,
      group({ groupId: '2', name: 'B조', study_kind: 'GENERAL', plannedSessions: 10 }),
    ],
  }));
  for (const view of ['MENTORING', 'GENERAL', 'ALL'] as const)
    for (const period of ['방학', '학기'] as const) {
      const [head, ...lines] = studyScoreTableCells(view, both, ['1', '2'], period, 28);
      assert.equal(lines.length, 2);
      for (const line of lines) assert.equal(line.length, head.length, `${view} ${period}`);
    }
});

test('총점 머리글의 포함 항목 안내', () => {
  const noteOf = (columns: readonly { id: string; note?: readonly string[] }[]) =>
    columns.find((column) => column.id === 'total')?.note;
  assert.deepEqual(noteOf(mentoringTable(rows, ['1'], 28).columns), [
    '친바 가점 + 스터디 점수',
    '+ 미이수 감점 + 팀장 가점',
  ]);
  assert.deepEqual(noteOf(generalTable(rows, ['1']).columns), [
    '스터디 점수 + 미이수 감점',
    '+ 팀장 가점',
  ]);
  // 스터디 팀 표의 점수 열도 집계 표와 같은 안내를 쓴다.
  assert.equal(noteOf(mentoringTable(rows, ['1'], 28).columns), STUDY_TEAM_SCORE_NOTE.MENTORING);
  assert.equal(noteOf(generalTable(rows, ['1']).columns), STUDY_TEAM_SCORE_NOTE.GENERAL);
});

test('번호 열은 화면 표 맨 앞에만 있고 CSV에는 없다', () => {
  const tables = {
    MENTORING: mentoringTable(rows, ['1'], 28),
    GENERAL: generalTable(rows, ['1']),
    ALL: overallTable(rows, ['1'], '방학', 28),
  };
  for (const view of ['MENTORING', 'GENERAL', 'ALL'] as const) {
    const labels = tables[view].columns.map((column) => column.label);
    assert.equal(labels[0], '#');
    assert.deepEqual(studyScoreTableCells(view, rows, ['1'], '방학', 28)[0], labels.slice(1));
  }
});
