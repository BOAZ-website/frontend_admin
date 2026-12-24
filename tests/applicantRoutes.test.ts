import assert from 'node:assert/strict';
import test from 'node:test';

import type { MemberListItem } from '../src/entities/club-member/model/memberDto';
import type {
  ApplicantAnswersResponse,
  ApplicantEvaluationSummaryDto,
  ApplicantEvaluatorsResponse,
  ApplicantSummaryDto,
  FinalDecisionResponse,
  InterviewQuestionsResponse,
  MyEvaluationDto,
  PromoteUsersResponse,
} from '../src/entities/recruitment/model/applicantDto';
import type { Recruitment } from '../src/entities/recruitment/model/types';
import { FINAL_DECISION_OPTIONS } from '../src/pages/recruiting-evaluation/model/finalDecision';
import { aggregateEvaluations } from '../src/pages/recruiting-evaluation/model/evaluationStatus';
import { ApiError } from '../src/shared/api/apiError';
import { clearSession } from '../src/shared/api/mock/session';
import { queryAll } from '../src/shared/db/createDatabase';
import { ALL_TRACK_ID, RECRUITMENT_28, setupApplicants } from './applicantFixtures';

// 지원자와 서류 평가(REC-ADMIN-13~20), 합격자 부원 등록(USER-ADMIN-01) 임시 API.

const BASE = '/api/v1/admin/recruitment';
const LIST = `${BASE}/${RECRUITMENT_28}/applicants`;
const at = (applicantId: number, path: string) => `${BASE}/applicants/${applicantId}/${path}`;
const PROMOTE = '/api/v1/admin/users/promote';

// 시드 계정: 서비스운영팀장(엔지니어링), 분석 부문 운영진, HOST.
const MASTER_ID = 1;
const ANALYSIS_ID = 4;
const HOST_ID = 101;
// 시드 지원자: 엔지니어링 합격·미정·답변 없음, 분석 합격, 임시저장.
const PASSED = 101;
const PENDING = 102;
const NO_ANSWER = 103;
const ANALYSIS = 104;
const DRAFT = 106;
const NOWHERE = 999;

const INPUT = {
  decision: 'FAIL',
  score: 3,
  memo: '근거 부족',
  interview_question: '프로젝트에서 맡은 역할은?',
};

function expectApiError(work: () => unknown, status: number, code: string) {
  assert.throws(
    work,
    (error: unknown) => error instanceof ApiError && error.status === status && error.code === code,
  );
}

// ── 목록(REC-02, 13, 14) ────────────────────────────────────────────

test('공고는 기수로 찾고 로그인하지 않아도 읽으며, 없는 기수는 404다', async () => {
  const { db, call } = await setupApplicants();
  clearSession(db);

  assert.equal(call<Recruitment>('GET', '/api/v1/recruitment/28').data.recruitment_id, 1);
  expectApiError(() => call('GET', '/api/v1/recruitment/99'), 404, 'RECRUITMENT_NOT_FOUND');
  expectApiError(() => call('GET', '/api/v1/recruitment/abc'), 400, 'INVALID_PARAMETER_TYPE');
  expectApiError(() => call('GET', LIST), 401, 'TOKEN_NOT_FOUND');
});

test('지원자 목록은 임시저장을 포함해 제출일 최신순이고, 평가 집계는 제출 완료만 준다', async () => {
  const { call } = await setupApplicants();

  const applicants = call<ApplicantSummaryDto[]>('GET', LIST).data;
  assert.deepEqual(
    applicants.map((item) => item.id),
    [105, 103, 104, 102, 101, 106],
  );
  assert.equal('final_decision' in applicants[0], false);
  assert.deepEqual(applicants[0].minor_double_major, ['시각디자인']);
  assert.equal(applicants[0].grad_school_plan, false);

  const evaluations = call<ApplicantEvaluationSummaryDto[]>('GET', `${LIST}/evaluations`).data;
  assert.deepEqual(
    evaluations.map((item) => item.id),
    [105, 103, 104, 102, 101],
  );
  assert.equal('status' in evaluations[0], false);
  const passed = evaluations.find((item) => item.id === PASSED);
  assert.deepEqual(
    [passed?.pass_count, passed?.hold_count, passed?.fail_count, passed?.total_score],
    [2, 1, 0, 23],
  );
  assert.equal(passed?.my_decision, 'PASS');
});

test('평가 기록이 없는 지원자는 0건, 0점이고 내 판정이 null이다', async () => {
  const { applicants } = await setupApplicants();
  for (const id of [102, 103, 105]) {
    const row = applicants().find((item) => item.id === id);
    assert.ok(row);
    assert.deepEqual(
      [row.pass_count, row.hold_count, row.fail_count, row.total_score, row.my_decision],
      [0, 0, 0, 0, null],
    );
  }
});

test('전체 부문 권한이 없으면 목록은 본인 부문만 오고, 다른 부문 지원서는 403이다', async () => {
  const { call, actAs, applicants } = await setupApplicants();
  actAs(ANALYSIS_ID);

  assert.deepEqual(
    applicants().map((item) => item.id),
    [ANALYSIS],
  );
  for (const path of ['evaluations', 'evaluations/me', 'interview-questions', 'answers']) {
    assert.equal(call('GET', at(ANALYSIS, path)).status, 200);
    expectApiError(() => call('GET', at(PASSED, path)), 403, 'ACCESS_DENIED');
  }
  expectApiError(() => call('PUT', at(PASSED, 'evaluations/me'), INPUT), 403, 'ACCESS_DENIED');
});

test('평가 권한이 없는 계정은 모든 요청이 403이고, 없는 공고나 지원서는 404다', async () => {
  const { call, actAs } = await setupApplicants();
  for (const path of ['evaluations', 'evaluations/me', 'interview-questions', 'answers']) {
    expectApiError(() => call('GET', at(NOWHERE, path)), 404, 'APPLICATION_NOT_FOUND');
  }
  expectApiError(
    () => call('PUT', at(NOWHERE, 'evaluations/me'), INPUT),
    404,
    'APPLICATION_NOT_FOUND',
  );
  for (const path of ['applicants', 'applicants/evaluations']) {
    expectApiError(() => call('GET', `${BASE}/999/${path}`), 404, 'RECRUITMENT_NOT_FOUND');
  }

  actAs(HOST_ID);
  expectApiError(() => call('GET', LIST), 403, 'ACCESS_DENIED');
  expectApiError(() => call('GET', `${LIST}/evaluations`), 403, 'ACCESS_DENIED');
  expectApiError(() => call('GET', at(PASSED, 'answers')), 403, 'ACCESS_DENIED');
  expectApiError(() => call('PUT', at(PASSED, 'evaluations/me'), INPUT), 403, 'ACCESS_DENIED');
  expectApiError(() => call('PATCH', PROMOTE, { user_ids: [1] }), 403, 'ACCESS_DENIED');
});

// ── 평가(REC-ADMIN-15, 16, 17, 19) ──────────────────────────────────

test('평가자 목록은 그 부문을 평가할 수 있는 운영진 전원이고, 평가하지 않았으면 값이 null이다', async () => {
  const { call } = await setupApplicants();
  const { evaluations } = call<ApplicantEvaluatorsResponse>('GET', at(PASSED, 'evaluations')).data;

  assert.deepEqual(
    evaluations.filter((row) => row.decision !== null).map((row) => [row.admin_id, row.score]),
    [
      [34, 9],
      [5, 6],
      [9, 8],
    ],
  );
  assert.ok(evaluations.some((row) => row.decision === null && row.score === null));
  // 다른 부문 운영진은 전체 부문 권한이 있는 차기대표진만 들어간다. 분석 부문 운영진(4번)은 없다.
  assert.ok(evaluations.some((row) => row.track !== 'ENGINEERING'));
  assert.equal(
    evaluations.some((row) => row.admin_id === ANALYSIS_ID),
    false,
  );
  const names = evaluations.map((row) => row.name);
  assert.deepEqual(names, [...names].sort());

  const { interview_questions } = call<InterviewQuestionsResponse>(
    'GET',
    at(PASSED, 'interview-questions'),
  ).data;
  assert.deepEqual(
    interview_questions.map((row) => row.admin_id),
    evaluations.map((row) => row.admin_id),
  );
  assert.equal(interview_questions.filter((row) => row.interview_question !== null).length, 2);
});

test('부문이 달라 지금은 평가할 수 없어도 이미 평가한 계정은 평가자 목록에 남는다', async () => {
  const { call } = await setupApplicants();
  const { evaluations } = call<ApplicantEvaluatorsResponse>(
    'GET',
    at(ANALYSIS, 'evaluations'),
  ).data;
  // 9번은 엔지니어링 부문 대표진이라 분석 지원서의 평가 권한이 없지만 평가 기록이 있다.
  const other = evaluations.find((row) => row.admin_id === 9);
  assert.deepEqual([other?.track, other?.decision, other?.score], ['ENGINEERING', 'PASS', 9]);
});

test('개인 평가를 저장하면 내 평가, 평가자별 결과, 집계, 면접 질문이 함께 바뀌고 다른 지원자는 그대로다', async () => {
  const { call, applicants } = await setupApplicants();
  const before = applicants();
  assert.equal(call('GET', at(PENDING, 'evaluations/me')).data, null);

  const saved = call<MyEvaluationDto>('PUT', at(PENDING, 'evaluations/me'), INPUT).data;

  assert.deepEqual(
    { ...saved, evaluation_id: 0 },
    { ...INPUT, evaluation_id: 0, applicant_id: PENDING },
  );
  assert.deepEqual(call('GET', at(PENDING, 'evaluations/me')).data, saved);
  const row = applicants().find((item) => item.id === PENDING);
  assert.deepEqual([row?.my_decision, row?.fail_count, row?.total_score], ['FAIL', 1, 3]);
  const { interview_questions } = call<InterviewQuestionsResponse>(
    'GET',
    at(PENDING, 'interview-questions'),
  ).data;
  assert.equal(
    interview_questions.find((item) => item.admin_id === ALL_TRACK_ID)?.interview_question,
    INPUT.interview_question,
  );
  assert.deepEqual(
    applicants().filter((item) => item.id !== PENDING),
    before.filter((item) => item.id !== PENDING),
  );
});

test('다시 저장하면 같은 평가를 고치고, 보내지 않은 값은 null로 덮어쓴다', async () => {
  const { call, applicants } = await setupApplicants();
  const first = call<MyEvaluationDto>('GET', at(PASSED, 'evaluations/me')).data;

  const second = call<MyEvaluationDto>('PUT', at(PASSED, 'evaluations/me'), {
    decision: 'HOLD',
  }).data;

  assert.deepEqual(second, {
    evaluation_id: first.evaluation_id,
    applicant_id: PASSED,
    decision: 'HOLD',
    score: null,
    memo: null,
    interview_question: null,
  });
  // 총점은 점수가 있는 평가만 더한다.
  const row = applicants().find((item) => item.id === PASSED);
  assert.deepEqual([row?.pass_count, row?.hold_count, row?.total_score], [1, 2, 14]);
});

test('목록 집계는 저장 전과 후 모두 평가자별 기록으로 계산한 값과 같다', async () => {
  const { call, applicants } = await setupApplicants();
  const assertMatches = () => {
    for (const { id, pass_count, hold_count, fail_count, total_score } of applicants()) {
      const { evaluations } = call<ApplicantEvaluatorsResponse>('GET', at(id, 'evaluations')).data;
      assert.deepEqual(
        { pass_count, hold_count, fail_count, total_score },
        aggregateEvaluations(evaluations),
        `지원자 ${id}`,
      );
    }
  };
  assertMatches();
  call('PUT', at(105, 'evaluations/me'), { decision: 'PASS', score: 9 });
  call('PUT', at(PASSED, 'evaluations/me'), { decision: 'PASS', score: null });
  assertMatches();
});

test('개인 평가 저장은 판정 누락, 모르는 판정, 점수 범위 밖, 임시저장 지원서를 400으로 거절한다', async () => {
  const { call } = await setupApplicants();
  const put = (id: number, body: unknown) => () => call('PUT', at(id, 'evaluations/me'), body);
  for (const patch of [
    { decision: undefined },
    { decision: 'MAYBE' },
    { score: 0 },
    { score: 11 },
    { score: 5.5 },
    { score: '5' },
    { memo: 1 },
    { interview_question: ['x'] },
  ]) {
    expectApiError(put(PENDING, { ...INPUT, ...patch }), 400, 'INVALID_INPUT_VALUE');
  }
  expectApiError(put(DRAFT, INPUT), 400, 'INVALID_INPUT_VALUE');
  // 본문 검사가 지원서 확인보다 먼저다(명세 REC-ADMIN-17).
  expectApiError(put(NOWHERE, {}), 400, 'INVALID_INPUT_VALUE');
  assert.equal(call('GET', at(PENDING, 'evaluations/me')).data, null);
});

test('운영진 계정을 지우면 그 계정의 평가도 지워져 계정 삭제가 막히지 않는다', async () => {
  const { db, call } = await setupApplicants();
  db.run('DELETE FROM admin WHERE id = 5');
  const { evaluations } = call<ApplicantEvaluatorsResponse>('GET', at(PASSED, 'evaluations')).data;
  assert.equal(
    evaluations.some((row) => row.admin_id === 5),
    false,
  );
});

// ── 최종 판정(REC-ADMIN-18) ─────────────────────────────────────────

test('최종 판정은 정해진 네 값으로 바뀌고 개인 평가 집계는 그대로이며, 감사 기록이 남는다', async () => {
  const { db, call, applicants } = await setupApplicants();
  const before = applicants().find((item) => item.id === PASSED);
  for (const decision of FINAL_DECISION_OPTIONS) {
    assert.deepEqual(
      call<FinalDecisionResponse>('PATCH', at(PASSED, 'final-decision'), {
        final_decision: decision,
      }).data,
      { applicant_id: PASSED, final_decision: decision },
    );
    assert.deepEqual(
      applicants().find((item) => item.id === PASSED),
      { ...before, final_decision: decision },
    );
  }
  const log = queryAll<{ action: string; target_type: string; target_ids: string }>(
    db,
    'SELECT action, target_type, target_ids FROM audit_log ORDER BY id DESC LIMIT 1',
  )[0];
  assert.deepEqual(
    [log.action, log.target_type, log.target_ids],
    ['DECISION_CONFIRM', 'APPLICATION', `["${PASSED}"]`],
  );
});

test('최종 판정을 바꾼 뒤 개인 평가를 저장해도 최종 판정은 그대로다', async () => {
  const { call, applicants } = await setupApplicants();
  call('PATCH', at(PENDING, 'final-decision'), { final_decision: 'HOLD' });
  call('PUT', at(PENDING, 'evaluations/me'), INPUT);
  const row = applicants().find((item) => item.id === PENDING);
  assert.deepEqual([row?.final_decision, row?.my_decision], ['HOLD', 'FAIL']);
});

test('최종 판정은 권한 없음 403, 모르는 값 400, 없는 지원서 404, 임시저장 지원서 400이다', async () => {
  const { call, actAs } = await setupApplicants();
  const patch = (id: number, final_decision: string) => () =>
    call('PATCH', at(id, 'final-decision'), { final_decision });

  expectApiError(patch(NOWHERE, 'MAYBE'), 400, 'INVALID_INPUT_VALUE');
  expectApiError(patch(NOWHERE, 'PASS'), 404, 'APPLICATION_NOT_FOUND');
  expectApiError(patch(DRAFT, 'PASS'), 400, 'INVALID_INPUT_VALUE');
  actAs(MASTER_ID);
  expectApiError(patch(PASSED, 'PASS'), 403, 'ACCESS_DENIED');
});

// ── 답변(REC-ADMIN-20) ──────────────────────────────────────────────

test('답변은 공통과 자기 부문 문항만 순서 번호 순으로 주고 {Track}을 부문 이름으로 바꾼다', async () => {
  const { call } = await setupApplicants();
  const answersOf = (id: number) =>
    call<ApplicantAnswersResponse>('GET', at(id, 'answers')).data.answers;
  const engineering = answersOf(PASSED);
  const analysis = answersOf(ANALYSIS);

  assert.notDeepEqual(engineering, analysis);
  assert.ok(engineering.every((a) => a.category === 'COMMON' || a.category === 'ENGINEERING'));
  assert.ok(analysis.every((a) => a.category === 'COMMON' || a.category === 'ANALYSIS'));
  assert.deepEqual(
    engineering.map((a) => a.label),
    ['공통0', '공통1', '공통2', '엔지니어링1', '엔지니어링2'],
  );
  assert.ok(engineering[2].content.includes('BOAZ 엔지니어링 부문'));
  assert.ok(analysis[2].content.includes('BOAZ AI 부문'));
  const table = engineering.find((a) => a.type === 'TABLE');
  assert.equal(typeof table?.answer === 'object' && Object.keys(table.answer ?? {}).length, 3);
  // 답하지 않은 문항은 빠지고, 답변이 없으면 빈 배열이다. 임시저장 지원서도 읽는다.
  assert.equal(answersOf(PENDING).length, 2);
  assert.deepEqual(answersOf(NO_ANSWER), []);
  assert.equal(answersOf(DRAFT).length, 1);
});

// ── 부원 등록(USER-ADMIN-01) ────────────────────────────────────────

test('부원 등록은 합격자만 회원으로 만들고, 이미 회원·미합격·지원서 없음·계정 없음은 실패 목록에 담는다', async () => {
  const { db, call, actAs, applicants } = await setupApplicants();
  const all = applicants();
  const userIdOf = (id: number) => all.find((item) => item.id === id)?.user_id ?? 0;
  const failedOf = (user_ids: number[]) =>
    call<PromoteUsersResponse>('PATCH', PROMOTE, { user_ids }).data.failed_user_ids;
  assert.ok(all.every((item) => !item.is_promoted_to_member));
  actAs(MASTER_ID);

  assert.deepEqual(failedOf([userIdOf(PASSED), userIdOf(PENDING), userIdOf(DRAFT), 9999]), [
    { user_id: userIdOf(PENDING), error_code: 'APPLICANT_NOT_PASSED' },
    { user_id: userIdOf(DRAFT), error_code: 'APPLICATION_NOT_FOUND' },
    { user_id: 9999, error_code: 'USER_NOT_FOUND' },
  ]);

  const { id: memberId, ...member } = queryAll<Record<string, unknown> & { id: number }>(
    db,
    `SELECT m.id, m.name, m.term, m.track, u.member_type, m.status, u.military_status
       FROM member m JOIN users u ON u.id = m.source_user_id WHERE u.id = ?`,
    [userIdOf(PASSED)],
  )[0];
  assert.deepEqual(member, {
    name: all.find((item) => item.id === PASSED)?.name,
    term: 28,
    track: 'ENGINEERING',
    member_type: 'MEMBER',
    status: 'ACTIVE',
    military_status: 'COMPLETED_OR_EXEMPT',
  });
  const log = queryAll<{ action: string; target_ids: string; detail: string }>(
    db,
    'SELECT action, target_ids, detail FROM audit_log ORDER BY id DESC LIMIT 1',
  )[0];
  // 감사 기록의 동아리원 대상은 계정 id가 아니라 회원 id다(기록 화면이 member에서 이름을 찾는다).
  assert.notEqual(memberId, userIdOf(PASSED));
  assert.deepEqual([log.action, log.target_ids], ['PROMOTION', `["${memberId}"]`]);
  const detail = JSON.parse(log.detail) as { applicationIds: number[]; term: number };
  assert.deepEqual([detail.applicationIds, detail.term], [[PASSED], 28]);

  assert.deepEqual(failedOf([userIdOf(PASSED)]), [
    { user_id: userIdOf(PASSED), error_code: 'ALREADY_MEMBER' },
  ]);
  // 지원서는 지우지 않고, 등록한 사람만 부원으로 표시된다.
  actAs(ALL_TRACK_ID);
  assert.deepEqual(
    applicants()
      .filter((item) => item.is_promoted_to_member)
      .map((item) => item.id),
    [PASSED],
  );
  assert.equal(applicants().length, all.length);
});

test('등록한 부원은 동아리원 명단 API에 28기로 나오고, 원본 계정은 지원자의 계정이다', async () => {
  const { db, call, actAs, applicants } = await setupApplicants();
  const applicant = applicants().find((item) => item.id === PASSED);
  assert.ok(applicant);
  const listed = () =>
    call<MemberListItem[]>('GET', '/api/v1/admin/members?status=ACTIVE&term=28').data.map(
      (item) => ({
        member_id: item.member_id,
        name: item.name,
        term: item.term,
        track: item.track,
        status: item.status,
        email: item.email,
        birth_date: item.birth_date,
      }),
    );
  actAs(MASTER_ID);
  assert.deepEqual(listed(), []);

  call('PATCH', PROMOTE, { user_ids: [applicant.user_id] });

  const linked = queryAll<{ id: number; source_user_id: number }>(
    db,
    'SELECT id, source_user_id FROM member WHERE source_user_id IS NOT NULL',
  );
  assert.deepEqual(
    linked.map((row) => row.source_user_id),
    [applicant.user_id],
  );
  assert.deepEqual(listed(), [
    {
      member_id: linked[0].id,
      name: applicant.name,
      term: 28,
      track: applicant.track,
      status: 'ACTIVE',
      email: applicant.email,
      birth_date: applicant.birth_date,
    },
  ]);
});

test('부원 등록 중 한 사람의 이름이 겹쳐 구분할 수 없으면 그 사람만 실패하고 나머지는 등록된다', async () => {
  const { db, call, actAs } = await setupApplicants();
  actAs(MASTER_ID);
  const passed = queryAll<{ user_id: number; track: string; name: string; birth_date: string }>(
    db,
    "SELECT user_id, track, name, birth_date FROM applicants WHERE final_decision = 'PASS' AND status = 'SUBMITTED' ORDER BY id",
  );
  assert.ok(passed.length >= 2);
  const [blocked, other] = passed;
  // 같은 기수, 부문, 이름에 생년월일까지 같은 회원이 있으면 구분값을 정할 수 없다.
  db.run('INSERT INTO member (term, track, name, birth_date) VALUES (28, ?, ?, ?)', [
    blocked.track,
    blocked.name,
    blocked.birth_date,
  ]);
  const memberCount = () => queryAll(db, 'SELECT id FROM member').length;
  const before = memberCount();

  const { failed_user_ids } = call<PromoteUsersResponse>('PATCH', PROMOTE, {
    user_ids: [blocked.user_id, other.user_id],
  }).data;

  assert.deepEqual(failed_user_ids, [
    { user_id: blocked.user_id, error_code: 'MEMBER_NAME_CONFLICT' },
  ]);
  assert.equal(memberCount(), before + 1);
  assert.deepEqual(
    queryAll<{ id: number; member_type: string }>(
      db,
      'SELECT id, member_type FROM users WHERE id IN (?, ?) ORDER BY id',
      [blocked.user_id, other.user_id],
    ).map((row) => [row.id, row.member_type]),
    [blocked.user_id, other.user_id]
      .sort((a, b) => a - b)
      .map((id) => [id, id === blocked.user_id ? 'OUTSIDER' : 'MEMBER']),
  );
});

test('부원 등록은 빈 목록과 숫자가 아닌 id를 400으로 거절한다', async () => {
  const { call, actAs } = await setupApplicants();
  actAs(MASTER_ID);
  for (const body of [{}, { user_ids: [] }, { user_ids: ['955'] }]) {
    expectApiError(() => call('PATCH', PROMOTE, body), 400, 'INVALID_INPUT_VALUE');
  }
});
