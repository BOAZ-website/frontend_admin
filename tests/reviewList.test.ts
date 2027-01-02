import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_REVIEW_QUERY,
  filterReviewList,
} from '../src/pages/recruiting-evaluation/model/applicantList';
import {
  aggregateEvaluations,
  mergeEvaluatorRecords,
  orderForViewer,
} from '../src/pages/recruiting-evaluation/model/evaluationStatus';
import { setupApplicants } from './applicantFixtures';

const applicants = (await setupApplicants()).applicants();

test('서류 평가 목록은 제출 완료 지원자만 기본 제출일 최신순으로 둔다', () => {
  const rows = filterReviewList(applicants, DEFAULT_REVIEW_QUERY);

  assert.equal(rows.length, applicants.filter((a) => a.status === 'SUBMITTED').length);
  assert.ok(rows.every((row) => row.status === 'SUBMITTED'));
  const dates = rows.map((row) => row.submitted_at ?? '');
  assert.deepEqual(dates, [...dates].sort().reverse());
});

test('최종 판정·내 평가 상태 필터를 함께 걸러낸다', () => {
  for (const finalDecision of ['PASS', 'HOLD', 'FAIL', 'PENDING'] as const) {
    const rows = filterReviewList(applicants, { ...DEFAULT_REVIEW_QUERY, finalDecision });
    assert.ok(rows.every((row) => row.final_decision === finalDecision));
  }
  const unevaluated = filterReviewList(applicants, {
    ...DEFAULT_REVIEW_QUERY,
    myFilter: 'PENDING',
  });
  assert.ok(unevaluated.every((row) => (row.my_decision ?? 'PENDING') === 'PENDING'));
});

test('합격 평가 많은순은 합격 수, 같으면 총점이 큰 순이고 총점 높은순은 그 반대 순서로 비교한다', () => {
  const byPass = filterReviewList(applicants, { ...DEFAULT_REVIEW_QUERY, sort: 'PASS_COUNT_DESC' });
  for (let i = 1; i < byPass.length; i++) {
    const [a, b] = [byPass[i - 1], byPass[i]];
    assert.ok(
      a.pass_count > b.pass_count ||
        (a.pass_count === b.pass_count && a.total_score >= b.total_score),
    );
  }
  const byScore = filterReviewList(applicants, {
    ...DEFAULT_REVIEW_QUERY,
    sort: 'TOTAL_SCORE_DESC',
  });
  for (let i = 1; i < byScore.length; i++) {
    const [a, b] = [byScore[i - 1], byScore[i]];
    assert.ok(
      a.total_score > b.total_score ||
        (a.total_score === b.total_score && a.pass_count >= b.pass_count),
    );
  }
});

test('로그인한 평가자는 id로 찾아 맨 위에 두고 나머지는 원래 순서를 지킨다', () => {
  const rows = [
    { admin_id: 2, name: '강민석' },
    { admin_id: 1, name: '문혁준 (나)' },
    { admin_id: 3, name: '김대현' },
  ];

  const asOne = orderForViewer(rows, 1);
  assert.deepEqual(
    asOne.map((row) => [row.admin_id, row.isMe, row.displayName]),
    [
      [1, true, '문혁준'],
      [2, false, '강민석'],
      [3, false, '김대현'],
    ],
  );
  // 다른 계정으로 보면 그 계정이 맨 위이고, 이름에 '(나)'가 있어도 표시하지 않는다.
  const asThree = orderForViewer(rows, 3);
  assert.deepEqual(
    asThree.map((row) => row.admin_id),
    [3, 2, 1],
  );
  assert.deepEqual(
    asThree.map((row) => row.isMe),
    [true, false, false],
  );
  // 내 행이 없어도 다른 평가자는 그대로 보인다.
  assert.deepEqual(
    orderForViewer(rows, 99).map((row) => row.admin_id),
    [2, 1, 3],
  );
});

test('평가 현황은 평가자별 평가에 같은 평가자의 면접 추천 질문을 붙이고 질문만 있는 평가자도 남긴다', () => {
  const evaluation = (admin_id: number, name: string) => ({
    admin_id,
    name,
    track: 'ENGINEERING' as const,
    decision: 'PASS' as const,
    score: 8,
    memo: '메모',
  });
  const question = (admin_id: number, name: string, interview_question: string | null) => ({
    admin_id,
    name,
    track: 'ENGINEERING' as const,
    interview_question,
  });

  const rows = mergeEvaluatorRecords(
    [evaluation(2, '강민석'), evaluation(1, '문혁준')],
    [
      question(1, '문혁준', '역할은?'),
      question(9, '외부', '배운 점은?'),
      question(2, '강민석', null),
    ],
  );
  assert.deepEqual(
    rows.map((row) => [row.admin_id, row.memo, row.interview_question, row.decision]),
    [
      [2, '메모', null, 'PASS'],
      [1, '메모', '역할은?', 'PASS'],
      [9, null, '배운 점은?', null],
    ],
  );
  assert.deepEqual(mergeEvaluatorRecords([], []), []);
});

test('집계는 판정별 평가자 수와 점수 합계이고 null 점수는 더하지 않는다', () => {
  const base = { name: 'x', track: 'ENGINEERING' as const, memo: null };
  assert.deepEqual(
    aggregateEvaluations([
      { ...base, admin_id: 1, decision: 'PASS', score: 9 },
      { ...base, admin_id: 2, decision: 'PASS', score: null },
      { ...base, admin_id: 3, decision: 'HOLD', score: 6 },
      { ...base, admin_id: 4, decision: 'PENDING', score: 4 },
      { ...base, admin_id: 5, decision: null, score: null },
    ]),
    { pass_count: 2, hold_count: 1, fail_count: 0, total_score: 19 },
  );
});

test('지원자 목록에 집계를 id로 합치고, 집계가 없는 임시저장 지원자는 0건, 0점, 미정으로 둔다', () => {
  const draft = applicants.filter((row) => row.status === 'DRAFT');
  assert.equal(draft.length, 1);
  assert.deepEqual(
    [draft[0].pass_count, draft[0].total_score, draft[0].final_decision, draft[0].my_decision],
    [0, 0, 'PENDING', null],
  );
  const evaluated = applicants.find((row) => row.id === 101);
  assert.deepEqual(
    [evaluated?.status, evaluated?.pass_count, evaluated?.total_score, evaluated?.final_decision],
    ['SUBMITTED', 2, 23, 'PASS'],
  );
});
