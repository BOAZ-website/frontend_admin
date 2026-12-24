import assert from 'node:assert/strict';
import test from 'node:test';

import type { StudyScoreGroupDto, StudyScoreRowDto } from '../src/entities/attendance/model/dto';
import {
  buildStudyScoreCsv,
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

test('멘멘 점수 CSV는 합친 칸을 줄마다 반복하고 빈 값은 -로 적는다', () => {
  const csv = buildStudyScoreCsv(studyScoreTableCells('MENTORING', rows, '방학', 28));
  const head =
    '"부문","조","이름","1회차","2회차","3회차","4회차","5회차","6회차","7회차","친바 참여 횟수","친바 참여 점수","멘멘 참여 횟수","스터디 점수","미이수 감점","팀장 가점","총 점수"';
  assert.equal(csv.split('\r\n')[0], '\uFEFF' + head);
  assert.equal(
    csv.split('\r\n').slice(1).join('\r\n'),
    '"AI","A조","홍길동","출석","결석","-","-","-","-","-","-","-","1","4.26","0","0","-1.5"\r\n' +
      `"AI","A조","'=김""철""수","출석","결석","-","-","-","-","-","2","1","1","-","-","0","-1.5"`,
  );
});

test('일반·전체 점수 CSV는 반올림한 값과 기수 글자를 적는다', () => {
  const general = rows.map((r) => ({
    ...r,
    studyGroups: r.studyGroups.map((g) => ({ ...g, study_kind: 'GENERAL' as const })),
  }));
  const text = buildStudyScoreCsv(studyScoreTableCells('GENERAL', general, '학기', 28));
  assert.equal(
    text.split('\r\n')[1],
    '"A조","홍길동","28기","출석","결석","-","-","-","-","-","-","2","1","4.26","0","0","-1.5"',
  );
  const all = buildStudyScoreCsv(studyScoreTableCells('ALL', general, '학기', 28));
  assert.equal(
    all,
    '\uFEFF"기수","이름","A조","참여 스터디 수","최종 스터디 점수"\r\n' +
      '"28기","홍길동","-1.5","1","3.46"\r\n' +
      `"28기","'=김""철""수","-1.5","1","-2"`,
  );
});
