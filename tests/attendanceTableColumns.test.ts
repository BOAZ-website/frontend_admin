import assert from 'node:assert/strict';
import test from 'node:test';

import {
  matrixColumns,
  studyTeamColumns,
  weekRosterColumns,
} from '../src/pages/attendance-internal-category/model/attendanceTableColumns';
import { roundRangeLabel } from '../src/pages/attendance-internal-category/model/studyRoundColumns';
import { ATTEND_STATUS_TEXT } from '../src/entities/attendance/ui/attendStatusTextClass';

const weeksOf = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ weekNum: i + 1, label: `${i + 1}주차` }));
const labelsOf = (columns: readonly { label: string }[]) => columns.map((column) => column.label);
const widthSumOf = (columns: readonly { width: number }[]) =>
  columns.reduce((sum, column) => sum + column.width, 0);

const summary = { weeks: weeksOf(2), isSummary: true, ruleNotes: null };

test('전체 주차 표의 열: 부문은 기수 뒤에 한 번만 나오고, 비대면 횟수는 ADV에만 있다', () => {
  const base = ['#', '기수', '부문', '이름', '1주차', '2주차', '결석', '무단결석', '지각조퇴'];
  const tail = ['병행 여부', '세션 출석 점수'];
  assert.deepEqual(labelsOf(matrixColumns({ ...summary, isAdv: false })), [...base, ...tail]);
  assert.deepEqual(labelsOf(matrixColumns({ ...summary, isAdv: true })), [
    ...base,
    '비대면 횟수',
    ...tail,
  ]);
  const team = matrixColumns({ ...summary, isAdv: true, isSummary: false });
  assert.deepEqual(labelsOf(team), [...base, '비대면 횟수']);
  assert.ok(team.every((column) => column.note === undefined));
});

test('지각과 조퇴 배점이 다르면 안내가 들어가게 지각조퇴 열을 넓힌다', () => {
  const lateWidth = (lateOrEarlyLeave: string) =>
    matrixColumns({
      ...summary,
      isAdv: false,
      ruleNotes: {
        late: '기본 -1',
        lateBundle: '',
        earlyLeave: '',
        lateOrEarlyLeave,
        absent: '',
        unexcusedAbsent: '',
      },
    }).find((column) => column.kind === 'late')?.width;
  assert.equal(lateWidth('기본 -1'), 68);
  assert.equal(lateWidth('지각 -1, 조퇴 -2'), 88);
});

test('주차 하나 표의 열: BASE는 비고 뒤에 병행 여부가 있고, ADV는 부문이 있다', () => {
  const rosterOf = (isAdv: boolean) => labelsOf(weekRosterColumns({ isAdv, statusButtonCount: 0 }));
  assert.deepEqual(rosterOf(false), ['이름', '기수', '출결', '비고', '병행 여부']);
  assert.deepEqual(rosterOf(true), ['이름', '기수', '부문', '출결', '비고']);
});

test('주차 하나 표의 출결 열 머리글은 고른 주차 이름이고 진행일이 붙는다', () => {
  const status = weekRosterColumns({
    isAdv: false,
    statusButtonCount: 0,
    week: { weekNum: 8, label: '8주차' },
  }).find((column) => column.kind === 'status');
  assert.deepEqual([status?.id, status?.label, status?.headingWeekNum], ['status', '8주차', 8]);
});

test('주차 하나 표의 출결 열은 버튼 수만큼 넓고(8개 556px, 9개 622px), 글자만 있으면 부문별 좁은 너비다', () => {
  const statusOf = (isAdv: boolean, statusButtonCount: number) => {
    const status = weekRosterColumns({
      isAdv,
      statusButtonCount,
    }).find((column) => column.kind === 'status');
    return [status?.width, status?.minWidth];
  };
  assert.deepEqual(statusOf(false, 8), [556, 556]);
  assert.deepEqual(statusOf(true, 9), [622, 622]);
  assert.deepEqual(statusOf(false, 0), [92, 92]);
  assert.deepEqual(statusOf(true, 0), [110, 92]);
});

test('스터디 팀 표의 같은 종류 열은 ADV 표와 기본 너비가 같다', () => {
  const study = studyTeamColumns({
    rounds: weeksOf(1),
    isMentoring: false,
    isSingleRound: false,
    isEditing: false,
  });
  const matrix = matrixColumns({ ...summary, isAdv: true });
  const widthOf = (columns: readonly { kind: string; width: number }[], kind: string) =>
    columns.find((column) => column.kind === kind)?.width;
  for (const kind of ['index', 'term', 'name', 'week'])
    assert.equal(widthOf(study, kind), widthOf(matrix, kind), kind);
  assert.equal(widthOf(study, 'attended'), widthOf(matrix, 'remote'));
});

test('스터디 팀 표의 열 너비: 전체 회차는 기본 너비의 합이고, 개별 회차는 버튼이 들어갈 폭이다', () => {
  const mentoring = studyTeamColumns({
    rounds: weeksOf(7),
    isMentoring: true,
    isSingleRound: false,
    isEditing: false,
  });
  assert.equal(widthSumOf(mentoring), 42 + 52 + 112 + 56 + 92 * 7 + 80 + 80 + 136);
  const single = studyTeamColumns({
    rounds: [{ weekNum: 3, label: '3회차' }],
    isMentoring: false,
    isSingleRound: true,
    isEditing: true,
  });
  assert.equal(widthSumOf(single), 42 + 52 + 112 + 222 + 120);
  // 회차를 옮겨도 끈 너비가 이어지게 회차 번호가 없는 id를 쓴다.
  assert.deepEqual(
    single.filter((column) => column.minWidth).map((column) => [column.id, column.minWidth]),
    [['study_single_round', 222]],
  );
});

test('회차 범위는 실제 회차의 처음과 끝이고, 회차가 없으면 비운다', () => {
  assert.equal(roundRangeLabel([1, 2, 3]), ' (1~3회차)');
  assert.equal(roundRangeLabel([1]), ' (1회차)');
  assert.equal(roundRangeLabel([]), '');
  assert.equal(roundRangeLabel([8, 22], '주차'), ' (8~22주차)');
});

test('출결 상태 글자는 미정만 보통 굵기이고 나머지는 semibold다', () => {
  for (const [status, className] of Object.entries(ATTEND_STATUS_TEXT)) {
    assert.match(className, status === 'unmarked' ? /font-normal/ : /font-semibold/);
  }
});
