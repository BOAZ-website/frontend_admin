import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APPLICATION_CSV_HEADERS,
  EmptyApplicationExportError,
  buildApplicationCsv,
  applicationCsvFilename,
} from '../src/pages/recruiting-manage/model/applicationCsv';
import { encodeCsvCell } from '../src/shared/lib/csv';
import { data, applicant, common } from './applicationExportFixtures';

test('실제 응답의 15개 기본 열과 문항별 답변을 백엔드 형식으로 내보낸다', () => {
  const csv = buildApplicationCsv('ANALYSIS', data());
  const headers =
    '"user_id","지원 부문","성명","이메일 주소","전화번호","최종 평가","대학교","본전공","복수/부전공",' +
    '"마지막 재학 학기","병역 이수 여부","생년월일","졸업 예정 시점","대학원 진학 여부","지원서 제출 일시",' +
    '"공통 질문","경험"';
  assert.ok(csv.startsWith('\uFEFF' + headers + '\n'));
  assert.ok(csv.includes('"100","ANALYSIS","테스트 지원자"'));
  assert.ok(csv.includes('"전공 A, 전공 B","6","COMPLETED_OR_EXEMPT","2002-01-01","2027-02","N"'));
  assert.ok(csv.includes('"실제 조회된 답변 형식","경험: 통계, 분석\n프로젝트: 데이터 분석"'));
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

test('합격자 0명이면 파일을 생성하지 않는다', () => {
  const source = data();
  // 불합격자만 있는 부문: 필터 전 목록이 비어 있지 않아도 파일을 만들지 않아야 한다.
  source.applicants = source.applicants.map((applicant) => ({
    ...applicant,
    final_decision: 'FAIL' as const,
  }));
  assert.ok(source.applicants.length > 0);
  source.questions.push({ ...common, question_id: 3, category: 'ENGINEERING', label: '다른 부문' });
  assert.throws(() => buildApplicationCsv('ANALYSIS', source), EmptyApplicationExportError);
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
    assert.equal(encodeCsvCell(`  ${prefix}1`), `"'  ${prefix}1"`);
  assert.equal(encodeCsvCell('  일반 답변  '), '"  일반 답변  "');
  assert.equal(encodeCsvCell('"답변",\n두 번째 줄'), '"""답변"",\n두 번째 줄"');
});

test('한글 파일명에 기수·부문·SAMPLE과 한국 시각을 포함한다', () => {
  assert.equal(
    applicationCsvFilename('ENGINEERING', 28, new Date('2026-12-20T16:02:03Z')),
    'BOAZ_28기_엔지니어링_서류합격자명단_SAMPLE_20261221_010203.csv',
  );
});

test('앞 공백과 탭 뒤 수식 시작 문자도 원문을 보존한 채 막는다', () => {
  for (const whitespace of ['', ' ', '\t', '\t ']) {
    for (const symbol of ['=', '+', '-', '@']) {
      const value = `${whitespace}${symbol}1`;
      assert.equal(encodeCsvCell(value), `"'${value}"`);
    }
  }
});

test('서류 합격자 CSV 전체가 백엔드 CsvService와 같은 리터럴 결과다', () => {
  const header = [...APPLICATION_CSV_HEADERS, '공통 질문', '경험'].map((h) => `"${h}"`).join(',');
  const row =
    '"100","ANALYSIS","테스트 지원자","test@example.com","01000000000","합격","테스트대학교","테스트학과",' +
    '"전공 A, 전공 B","6","COMPLETED_OR_EXEMPT","2002-01-01","2027-02","N","2026-08-15T19:20:01",' +
    '"실제 조회된 답변 형식","경험: 통계, 분석\n프로젝트: 데이터 분석"';
  assert.equal(buildApplicationCsv('ANALYSIS', data()), `\uFEFF${header}\n${row}\n`);
});

test('서류 합격자 CSV는 답변 -를 사용자 입력으로 보고 막으며 숫자 열도 모두 인용한다', () => {
  const source = data();
  source.answers = new Map([[10, [{ question_id: 1, answer: '-' }]]]);
  const csv = buildApplicationCsv('ANALYSIS', source);
  assert.ok(
    csv.endsWith(
      `"6","COMPLETED_OR_EXEMPT","2002-01-01","2027-02","N","2026-08-15T19:20:01","'-",""\n`,
    ),
  );
  assert.ok(csv.includes('\n"100","ANALYSIS",'));
});

test('서류 합격자 CSV는 백엔드와 같이 탭·CR로만 시작하는 답변은 막지 않고 앞 공백 뒤 수식 문자는 막는다', () => {
  const source = data();
  source.answers = new Map([
    [
      10,
      [
        { question_id: 1, answer: '\t일반' },
        { question_id: 2, answer: '\t=1' },
      ],
    ],
  ]);
  const csv = buildApplicationCsv('ANALYSIS', source);
  assert.ok(csv.endsWith(`"2026-08-15T19:20:01","\t일반","'\t=1"\n`));
  assert.ok(
    buildApplicationCsv('ANALYSIS', {
      ...source,
      answers: new Map([[10, [{ question_id: 1, answer: '\r' }]]]),
    }).endsWith(`"\r",""\n`),
  );
});
