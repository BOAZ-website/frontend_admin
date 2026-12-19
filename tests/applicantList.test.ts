import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applicantInfoFields,
  DEFAULT_APPLICANT_QUERY,
  displayValue,
  filterApplicants,
  filterByMyEvaluation,
  isAnswerEmpty,
  minorDoubleMajorText,
  phoneText,
  summarizeApplicants,
  visibleTracksOf,
} from '../src/pages/recruiting-evaluation/model/applicantList';
import { INITIAL_DATA } from '../src/pages/recruiting-evaluation/model/evaluationMock';
import { dateTimeTextOf } from '../src/shared/lib/date';

const applicants = INITIAL_DATA.applicants;

test('기본 조건은 DRAFT를 포함한 전체를 제출일 최신순으로 두고 DRAFT는 맨 뒤에 둔다', () => {
  const rows = filterApplicants(applicants, DEFAULT_APPLICANT_QUERY);

  assert.equal(rows.length, applicants.length);
  const submittedAts = rows.map((row) => row.submitted_at);
  const firstNull = submittedAts.indexOf(null);
  assert.ok(firstNull === -1 || submittedAts.slice(firstNull).every((value) => value === null));
  const dated = submittedAts.filter((value): value is string => value !== null);
  assert.deepEqual(dated, [...dated].sort().reverse());
});

test('오래된순으로 바꿔도 제출일이 없는 DRAFT는 뒤에 남는다', () => {
  const rows = filterApplicants(applicants, { ...DEFAULT_APPLICANT_QUERY, sort: 'SUBMITTED_ASC' });

  const dated = rows.map((row) => row.submitted_at).filter((value) => value !== null);
  assert.deepEqual(dated, [...dated].sort());
  assert.equal(rows.at(-1)?.status, 'DRAFT');
});

test('제출 상태·트랙·검색어를 함께 거른다', () => {
  const drafts = filterApplicants(applicants, { ...DEFAULT_APPLICANT_QUERY, status: 'DRAFT' });
  assert.ok(drafts.length > 0 && drafts.every((row) => row.status === 'DRAFT'));

  const target = applicants.find((row) => row.status === 'SUBMITTED');
  assert.ok(target);
  const searched = filterApplicants(applicants, {
    ...DEFAULT_APPLICANT_QUERY,
    track: target.track,
    search: target.email.toUpperCase(),
  });
  assert.deepEqual(
    searched.map((row) => row.id),
    [target.id],
  );
});

test('통계는 지원 현황은 전체를, 평가 현황은 제출 완료만 센다', () => {
  const summary = summarizeApplicants(applicants);
  const submitted = applicants.filter((row) => row.status === 'SUBMITTED');

  assert.equal(summary.total, applicants.length);
  assert.equal(summary.submitted + summary.draft, summary.total);
  assert.equal(
    summary.finalPass + summary.finalHold + summary.finalFail + summary.finalPending,
    submitted.length,
  );
  assert.equal(summary.myEvaluated, submitted.filter((row) => row.my_decision !== null).length);
});

test('비어 있는 값은 -로, 목록은 쉼표로, 참거짓은 예·아니오로 보여 준다', () => {
  assert.equal(displayValue(null), '-');
  assert.equal(displayValue(''), '-');
  assert.equal(displayValue([]), '-');
  assert.equal(displayValue(['통계학', '경영학']), '통계학, 경영학');
  assert.equal(displayValue(false), '아니오');
  assert.equal(displayValue(true), '예');
  assert.equal(displayValue(7), '7');
});

test('전화번호는 하이픈을 넣어 보여 주고, 다른 모양은 그대로 둔다', () => {
  assert.equal(phoneText('01012345678'), '010-1234-5678');
  assert.equal(phoneText('0101234567'), '010-123-4567');
  assert.equal(phoneText('02-123-4567'), '02-123-4567');
  assert.equal(phoneText(null), '-');
  assert.equal(phoneText(' 01012345678 '), '010-1234-5678');
  assert.equal(phoneText('   '), '-');
});

test('복수/부전공은 비어 있으면 제출 완료는 없음, 임시저장은 -로 보여 준다', () => {
  assert.equal(
    minorDoubleMajorText({ minor_double_major: ['통계학', ' '], status: 'SUBMITTED' }),
    '통계학',
  );
  assert.equal(minorDoubleMajorText({ minor_double_major: [], status: 'SUBMITTED' }), '없음');
  assert.equal(minorDoubleMajorText({ minor_double_major: [], status: 'DRAFT' }), '-');
});

test('답변은 공백뿐인 글과 모든 칸이 빈 표를 빈 것으로 본다', () => {
  assert.equal(isAnswerEmpty(null), true);
  assert.equal(isAnswerEmpty('  \n'), true);
  assert.equal(isAnswerEmpty('답'), false);
  assert.equal(isAnswerEmpty({ 경험: '', 기간: ' ' }), true);
  assert.equal(isAnswerEmpty({ 경험: '있음', 기간: '' }), false);
});

test('서버 일시는 분까지 공백으로 이어 보여 준다', () => {
  assert.equal(dateTimeTextOf('2026-08-15T19:20:00'), '2026-08-15 19:20');
});

test('개인 평가 필터는 판정으로 거르고, 미정은 평가하지 않은 것(null)과 PENDING을 함께 거른다', () => {
  const pending = { ...applicants[0], my_decision: 'PENDING' as const };
  const none = { ...applicants[0], id: -1, my_decision: null };
  const pass = { ...applicants[0], id: -2, my_decision: 'PASS' as const };
  const list = [pending, none, pass];

  assert.deepEqual(filterByMyEvaluation(list, 'PENDING'), [pending, none]);
  assert.deepEqual(filterByMyEvaluation(list, 'PASS'), [pass]);
  assert.deepEqual(filterByMyEvaluation(list, 'FAIL'), []);
  assert.equal(filterByMyEvaluation(list, 'ALL').length, 3);
});

test('부문 지표는 다른 부문 평가 권한이 있으면 세 부문, 없으면 팀과 관계없이 자기 부문만 보여 준다', () => {
  const account = (teamName: string, track: string, effective_permissions: string[] = []) => ({
    teamName,
    track,
    effective_permissions,
  });
  const all = ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'];
  assert.deepEqual(
    visibleTracksOf(account('차기대표진', 'VISUALIZATION', ['EVALUATION_ALL_TRACK_WRITE'])),
    all,
  );
  assert.deepEqual(
    visibleTracksOf(account('기획팀', 'ANALYSIS', ['EVALUATION_ALL_TRACK_WRITE'])),
    all,
  );
  assert.deepEqual(visibleTracksOf(account('대표진', 'ANALYSIS')), ['ANALYSIS']);
  assert.deepEqual(visibleTracksOf(account('기획팀', 'ENGINEERING')), ['ENGINEERING']);
  assert.deepEqual(visibleTracksOf(account('기획팀', '')), []);
  // 본인 상세를 못 읽어 부문이 없어도 전체 부문 권한이면 세 부문을 모두 본다.
  assert.deepEqual(visibleTracksOf(account('기획팀', '', ['EVALUATION_ALL_TRACK_WRITE'])), all);
  assert.deepEqual(visibleTracksOf(null), []);
});

test('계정 부문은 백엔드의 영어 코드와 임시 API의 한글 이름을 모두 받는다', () => {
  const account = (track: string) => ({ teamName: '기획팀', track, effective_permissions: [] });
  assert.deepEqual(visibleTracksOf(account('VISUALIZATION')), ['VISUALIZATION']);
  assert.deepEqual(visibleTracksOf(account('VISUALIZATION')), ['VISUALIZATION']);
});

test('인적사항은 기본으로 제출일을 빼고, withSubmittedAt이면 끝에 붙인다', () => {
  const applicant = INITIAL_DATA.applicants.find((row) => row.submitted_at !== null)!;
  const labels = applicantInfoFields(applicant).map(([label]) => label);
  assert.equal(labels.includes('제출일'), false);
  const withDate = applicantInfoFields(applicant, { withSubmittedAt: true });
  assert.deepEqual(withDate.at(-1), ['제출일', dateTimeTextOf(applicant.submitted_at!)]);
});
