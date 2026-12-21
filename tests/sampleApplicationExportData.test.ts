import assert from 'node:assert/strict';
import test from 'node:test';
import { createSampleApplicationExportData } from '../src/entities/recruitment/model/sampleApplicationExportData';
import { applicationCsvSource } from '../src/entities/recruitment/api/applicationCsvSource';
import { buildApplicationCsv } from '../src/pages/recruiting-manage/model/applicationCsv';
import { common, table } from './applicationExportFixtures';

test('운영 빌드(DEV 아님)에서는 예시 공급자가 데이터를 주지 않는다', async () => {
  await assert.rejects(applicationCsvSource.load(1), /개발 환경/);
});

test('현재 공급자는 예시이며 실제 API와 동일한 CSV 생성기를 사용한다', () => {
  const source = createSampleApplicationExportData('ANALYSIS', [common, table]);
  const csv = buildApplicationCsv('ANALYSIS', source);
  assert.equal(source.applicants.length, 2);
  assert.ok(
    source.applicants.every(
      (applicant) => applicant.track === 'ANALYSIS' && applicant.final_decision === 'PASS',
    ),
  );
  assert.ok(csv.includes('"예시 지원자 1"'));
  assert.ok(csv.includes('"공통 질문 예시 답변 1"'));
  assert.ok(csv.includes('"경험: 통계, 분석"'));
  assert.ok(csv.startsWith('\uFEFF"user_id","지원 부문","성명"'));
});

test('각 부문의 예시와 답변은 서로 섞이지 않고 매번 독립적으로 생성된다', () => {
  const originalQuestions = [common, table];
  const analysis = createSampleApplicationExportData('ANALYSIS', originalQuestions);
  const engineering = createSampleApplicationExportData('ENGINEERING', originalQuestions);
  assert.deepEqual(
    engineering.questions.map((question) => question.question_id),
    [1],
  );
  assert.equal(originalQuestions.length, 2);
  analysis.applicants[0].name = '변경';
  assert.equal(engineering.applicants[0].name, '예시 지원자 1');
  assert.ok(!buildApplicationCsv('ENGINEERING', engineering).includes('"경험"'));
});
