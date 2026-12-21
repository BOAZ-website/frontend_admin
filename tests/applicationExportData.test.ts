import assert from 'node:assert/strict';
import test from 'node:test';
import { loadApplicationExportData } from '../src/entities/recruitment/model/applicationExportData';
import { applicant, reader } from './applicationExportFixtures';

test('선택한 부문 합격자만 답변을 조회하고 모든 응답을 모은다', async () => {
  const source = reader();
  const calls: number[] = [];
  source.applicants = async (id) => {
    assert.equal(id, 28);
    return [
      applicant,
      { ...applicant, id: 11, final_decision: 'FAIL' },
      { ...applicant, id: 12, track: 'ENGINEERING' },
    ];
  };
  source.answers = async (id) => {
    calls.push(id);
    return { applicant_id: id, answers: [] };
  };
  const result = await loadApplicationExportData(source, 28, 'ANALYSIS');
  assert.deepEqual(calls, [10]);
  assert.equal(result.applicants.length, 1);
  assert.ok(result.answers.has(10));
});

test('CSV 권한이나 평가·최종 결과 조회 권한이 없으면 다운로드하지 않는다', async () => {
  for (const permissions of [
    [],
    ['APPLICANT_CSV_READ'],
    ['APPLICANT_CSV_READ', 'EVALUATION_ALL_TRACK_WRITE'],
  ]) {
    const source = reader();
    source.account = async () => ({ effective_permissions: permissions });
    source.applicants = async () => {
      assert.fail('권한이 없으면 지원자 조회하지 않음');
    };
    await assert.rejects(loadApplicationExportData(source, 28, 'ANALYSIS'));
  }
});

test('본인 부문 조회 결과를 다른 부문 0명인 파일로 만들지 않는다', async () => {
  const source = reader();
  source.account = async () => ({
    effective_permissions: [
      'APPLICANT_CSV_READ',
      'EVALUATION_OWN_TRACK_WRITE',
      'FINAL_DECISION_READ',
    ],
  });
  await assert.rejects(loadApplicationExportData(source, 28, 'ENGINEERING'), /조회 범위/);
  assert.equal((await loadApplicationExportData(source, 28, 'ANALYSIS')).applicants.length, 1);
});

test('답변 요청 하나라도 실패하거나 지원서 ID가 다르면 부분 파일을 만들지 않는다', async () => {
  const source = reader();
  source.answers = async () => {
    throw new Error('403');
  };
  await assert.rejects(loadApplicationExportData(source, 28, 'ANALYSIS'), /403/);
  source.answers = async () => ({ applicant_id: 999, answers: [] });
  await assert.rejects(loadApplicationExportData(source, 28, 'ANALYSIS'), /올바르지/);
});

test('전 부문 조회 권한으로 확인한 합격자 0명은 정상 빈 목록이다', async () => {
  const source = reader();
  source.applicants = async () => [];
  source.answers = async () => {
    assert.fail('답변을 요청할 지원자가 없음');
  };
  assert.equal((await loadApplicationExportData(source, 28, 'ANALYSIS')).applicants.length, 0);
});
