import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APPLICATION_CSV_HEADERS,
  buildApplicationCsv,
  escapeApplicationCsvCell,
  applicationCsvFilename,
} from '../src/pages/recruiting-manage/model/applicationCsv';
import { data, applicant, common } from './applicationExportFixtures';

test('실제 응답의 15개 기본 열과 문항별 답변을 백엔드 형식으로 내보낸다', () => {
  const csv = buildApplicationCsv('ANALYSIS', data());
  const headers = [...APPLICATION_CSV_HEADERS, '경험', '공통 질문']
    .map(escapeApplicationCsvCell)
    .join(',');
  assert.ok(csv.startsWith('\uFEFF' + headers + '\n'));
  assert.ok(csv.includes('"100","ANALYSIS","테스트 지원자"'));
  assert.ok(csv.includes('"전공 A, 전공 B","6","COMPLETED_OR_EXEMPT","2002-01-01","2027-02","N"'));
  assert.ok(csv.includes('"경험: 통계, 분석\n프로젝트: 데이터 분석","실제 조회된 답변 형식"'));
  assert.ok(csv.endsWith('\n'));
});

test('해당 부문 최종 합격자만 제출일 오름차순으로 내보낸다', () => {
  const source = data();
  source.applicants.push(
    { ...applicant, id: 11, user_id: 101, submitted_at: '2026-08-14T10:00:00' },
    { ...applicant, id: 12, final_decision: 'FAIL' },
    { ...applicant, id: 13, track: 'ENGINEERING' },
  );
  source.answers = new Map([...source.answers, [11, []]]);
  const csv = buildApplicationCsv('ANALYSIS', source);
  assert.equal((csv.match(/"합격"/g) ?? []).length, 2);
  assert.ok(csv.indexOf('"101","ANALYSIS"') < csv.indexOf('"100","ANALYSIS"'));
  assert.equal(source.applicants[0].id, 10);
});

test('합격자 0명이면 헤더만 만들고 다른 부문 문항은 제외한다', () => {
  const source = data();
  source.applicants = [];
  source.questions.push({ ...common, question_id: 3, category: 'ENGINEERING', label: '다른 부문' });
  const csv = buildApplicationCsv('ANALYSIS', source);
  assert.equal(csv.split('\n').length, 2);
  assert.ok(!csv.includes('다른 부문'));
});

test('답변 조회 실패와 미응답 문항을 구분한다', () => {
  const source = data();
  source.answers = new Map();
  assert.throws(() => buildApplicationCsv('ANALYSIS', source), /답변 조회/);
  source.answers = new Map([[10, []]]);
  assert.ok(buildApplicationCsv('ANALYSIS', source).endsWith(',"",""\n'));
});

test('수식·큰따옴표·쉼표·줄바꿈 및 원문 공백을 처리한다', () => {
  for (const prefix of ['=', '+', '-', '@'])
    assert.equal(escapeApplicationCsvCell(`  ${prefix}1`), `"'  ${prefix}1"`);
  assert.equal(escapeApplicationCsvCell('  일반 답변  '), '"  일반 답변  "');
  assert.equal(escapeApplicationCsvCell('"답변",\n두 번째 줄'), '"""답변"",\n두 번째 줄"');
});

test('백엔드 형식의 PASS 파일명과 한국 시각을 사용한다', () => {
  assert.equal(
    applicationCsvFilename('ENGINEERING', new Date('2026-12-20T16:02:03Z')),
    'applicants_ENGINEERING_PASS_20261221_010203.csv',
  );
});
