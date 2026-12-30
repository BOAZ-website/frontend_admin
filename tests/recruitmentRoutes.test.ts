import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { Question, Recruitment, Subscription } from '../src/entities/recruitment/model/types';
import { periodUpdateOf } from '../src/pages/recruiting-manage/model/recruitmentView';
import { ApiError } from '../src/shared/api/apiError';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { responseData } from '../src/shared/api/responseData';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { schemaSql as schema, seedSql as seed } from './dbSql';

// 리크루팅 관리 API. 경로, 응답, 오류 코드는 backend-docs의 REC-ADMIN-02~09, 11, 12를 따른다.

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

// 시드: 공고 1번(28기, 문항 9개·지원자 있음), 2번(27기, 문항·지원자 없음), 3번(29기, 지금 모집 중, 문항 6개·지원자 없음).
// 3번은 오늘 -10일 ~ +20일이라, 새로 만드는 공고는 이 기간과 겹치지 않게 2099년을 쓴다.
// 28기 문항(1번 등)은 답변이 있고, 29기 문항(44번 분석2 등)은 지원자가 없어 답변도 없다. 문항을 고치고 지우는 테스트는 29기로 한다.
const BASE = '/api/v1/admin/recruitment';
const MASTER_ID = 1;
const HOST_ID = 101;
const TERM_28 = 1;
const TERM_27 = 2;
const TERM_29 = 3;
const QUESTION_WITH_ANSWER = 1;
const QUESTION_WITHOUT_ANSWER = 44;

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES);
  const send = (method: Method, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body);
  /** { status, data }로 감싼 응답의 data. 감싸지 않은 응답이면 실패한다. */
  const call = <T>(method: Method, path: string, body?: unknown) =>
    responseData<T>(send(method, path, body));
  const actAs = (accountId: number) => send('PUT', '/api/v1/mock/admin-session', { accountId });
  actAs(MASTER_ID);
  const recruitments = () => call<Recruitment[]>('GET', BASE);
  const questions = (recruitmentId: number) =>
    call<Question[]>('GET', `${BASE}/${recruitmentId}/questions`);
  return { send, call, actAs, recruitments, questions };
}

function expectApiError(work: () => unknown, status: number, code: string) {
  assert.throws(
    work,
    (error: unknown) => error instanceof ApiError && error.status === status && error.code === code,
  );
}

const newRecruitment = {
  term: 30,
  start_date: '2099-01-04T00:00:00',
  end_date: '2099-01-27T23:59:59',
  schedule: [{ step: '서류 모집', start: '2099-01-04', end: '2099-01-27', sequence: 1 }],
};

const textQuestion = {
  label: '공통3',
  category: 'COMMON',
  type: 'TEXT',
  content: '가장 몰입했던 경험을 적어 주세요.',
  limit_length: 500,
  order_num: 3,
  is_required: true,
};

// ── 모집 공고 ───────────────────────────────────────────────────────

test('공고 목록은 기수가 큰 순서이고, 접수 기간이 지난 공고는 is_active가 false다', async () => {
  const { recruitments } = await setup();

  const list = recruitments();

  assert.deepEqual(
    list.map((item) => item.term),
    [29, 28, 27],
  );
  assert.equal(list[0].recruitment_id, TERM_29);
  assert.equal(list[0].is_active, true);
  const term28 = list.find((item) => item.recruitment_id === TERM_28);
  assert.equal(term28?.is_active, false);
  assert.equal(term28?.start_date, '2026-08-01T00:00:00');
  assert.equal(Array.isArray(term28?.schedule), true);
});

test('공고를 등록하면 새 ID를 돌려주고 목록에 보인다. 홍보 책자 주소가 없으면 키가 빠진다', async () => {
  const { call, recruitments } = await setup();

  const created = call<{ recruitment_id: number }>('POST', BASE, newRecruitment);

  const found = recruitments().find((item) => item.recruitment_id === created.recruitment_id);
  assert.equal(found?.term, 30);
  assert.deepEqual(found?.schedule, newRecruitment.schedule);
  assert.equal(found && 'brochure_url' in found, false);
});

test('접수 기간 안에 있는 공고는 is_active가 true다', async () => {
  const { call, recruitments } = await setup();
  // 시드 29기는 오늘을 포함하는 기간이라, 새 공고와 겹치지 않게 지난 기간으로 옮긴다.
  call('PATCH', `${BASE}/${TERM_29}`, {
    start_date: '2026-03-01T00:00:00',
    end_date: '2026-03-10T23:59:59',
  });

  call('POST', BASE, {
    ...newRecruitment,
    start_date: '2026-08-26T00:00:00',
    end_date: '2999-12-31T23:59:59',
  });

  assert.equal(recruitments()[0].is_active, true);
});

test('이미 있는 기수로 공고를 등록하거나 수정하면 409 DUPLICATE_TERM이다', async () => {
  const { call } = await setup();

  expectApiError(() => call('POST', BASE, { ...newRecruitment, term: 28 }), 409, 'DUPLICATE_TERM');
  expectApiError(() => call('PATCH', `${BASE}/${TERM_27}`, { term: 28 }), 409, 'DUPLICATE_TERM');
});

test('마감 일시가 시작 일시보다 늦지 않으면 400 INVALID_INPUT_VALUE다', async () => {
  const { call } = await setup();

  expectApiError(
    () => call('POST', BASE, { ...newRecruitment, end_date: newRecruitment.start_date }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(
    () => call('PATCH', `${BASE}/${TERM_27}`, { end_date: '2025-01-01T00:00:00' }),
    400,
    'INVALID_INPUT_VALUE',
  );
});

test('달력에 없는 날짜나 범위를 벗어난 시각은 400 INVALID_INPUT_VALUE다', async () => {
  const { call } = await setup();

  const invalid = [
    { start_date: '2026-02-30T00:00:00' },
    { end_date: '2099-13-01T23:59:59' },
    { end_date: '2099-01-27T24:00:00' },
    { end_date: '2099-01-27T23:60:00' },
    { end_date: '2099-01-27T23:59:60' },
  ];
  for (const override of invalid) {
    expectApiError(
      () => call('POST', BASE, { ...newRecruitment, ...override }),
      400,
      'INVALID_INPUT_VALUE',
    );
  }
  expectApiError(
    () => call('PATCH', `${BASE}/${TERM_27}`, { end_date: '2026-02-31T23:59:59' }),
    400,
    'INVALID_INPUT_VALUE',
  );
  call('POST', BASE, {
    ...newRecruitment,
    term: 31,
    start_date: '2096-02-29T00:00:00',
    end_date: '2096-03-10T23:59:59',
  });
});

test('공고 수정은 보낸 값만 바꾸고, 홍보 책자 주소는 null을 보내면 지운다', async () => {
  const { call, recruitments } = await setup();
  const before = recruitments().find((item) => item.recruitment_id === TERM_27);

  call('PATCH', `${BASE}/${TERM_27}`, { end_date: '2026-01-30T23:59:59', brochure_url: null });

  const after = recruitments().find((item) => item.recruitment_id === TERM_27);
  assert.equal(after?.end_date, '2026-01-30T23:59:59');
  assert.equal(after?.start_date, before?.start_date);
  assert.equal(after?.term, 27);
  assert.equal(after && 'brochure_url' in after, false);
});

test('공고 수정에서 schedule을 보내면 통째로 교체되고, 안 보내면 기존 일정이 유지된다', async () => {
  const { call, recruitments } = await setup();
  const scheduleOf = () => recruitments().find((item) => item.recruitment_id === TERM_27)?.schedule;
  const before = scheduleOf();

  call('PATCH', `${BASE}/${TERM_27}`, { brochure_url: null });
  assert.deepEqual(scheduleOf(), before);

  const next = [{ step: '서류 모집', start: '2026-01-05', end: '2026-01-29', sequence: 1 }];
  call('PATCH', `${BASE}/${TERM_27}`, { schedule: next });
  assert.deepEqual(scheduleOf(), next);
});

test('두 사람이 같은 목록에서 시작일과 마감일을 따로 고쳐도 접수 기간과 서류 접수 일정이 어긋나지 않는다', async () => {
  const { call, recruitments } = await setup();
  const termOf = () => recruitments().find((item) => item.recruitment_id === TERM_27);
  const stale = termOf();
  assert.ok(stale);

  // 시드 27기: 접수 2026-01-05 ~ 01-28. A는 시작일을, B는 같은 목록 상태에서 마감일을 고친다.
  call('PATCH', `${BASE}/${TERM_27}`, periodUpdateOf(stale, '2026-01-06', '2026-01-28'));
  call('PATCH', `${BASE}/${TERM_27}`, periodUpdateOf(stale, '2026-01-05', '2026-01-29'));

  const after = termOf();
  const documentStep = after?.schedule.find(
    (item) =>
      typeof item === 'object' && item !== null && Reflect.get(item, 'step') === '서류 모집',
  );
  assert.deepEqual(documentStep, {
    step: '서류 모집',
    start: after?.start_date.slice(0, 10),
    end: after?.end_date.slice(0, 10),
    sequence: 1,
  });
  assert.equal(after?.schedule.length, stale.schedule.length);
});

test('문항이나 지원자가 있는 공고는 삭제가 400 RECRUITMENT_HAS_REFERENCES로 막히고, 없으면 지워진다', async () => {
  const { call, recruitments } = await setup();

  expectApiError(() => call('DELETE', `${BASE}/${TERM_28}`), 400, 'RECRUITMENT_HAS_REFERENCES');
  call('DELETE', `${BASE}/${TERM_27}`);

  assert.deepEqual(
    recruitments().map((item) => item.term),
    [29, 28],
  );
});

test('없는 공고를 고치거나 지우거나 문항을 읽으면 404 RECRUITMENT_NOT_FOUND다', async () => {
  const { call } = await setup();

  expectApiError(() => call('PATCH', `${BASE}/999`, { term: 30 }), 404, 'RECRUITMENT_NOT_FOUND');
  expectApiError(() => call('DELETE', `${BASE}/999`), 404, 'RECRUITMENT_NOT_FOUND');
  expectApiError(() => call('GET', `${BASE}/999/questions`), 404, 'RECRUITMENT_NOT_FOUND');
});

test('공고 관리 권한이 없는 계정은 403이다', async () => {
  const { call, actAs } = await setup();
  actAs(HOST_ID);

  expectApiError(() => call('GET', BASE), 403, 'ACCESS_DENIED');
  expectApiError(() => call('POST', BASE, newRecruitment), 403, 'ACCESS_DENIED');
});

// ── 지원서 문항 ─────────────────────────────────────────────────────

test('문항 목록은 순서 번호 순이고, TEXT 문항은 limit_length만, TABLE 문항은 metadata만 준다', async () => {
  const { questions } = await setup();

  const list = questions(TERM_29);

  assert.equal(list.length, 6);
  assert.deepEqual(
    list.map((item) => item.order_num),
    [...list.map((item) => item.order_num)].sort((a, b) => a - b),
  );
  const text = list.find((item) => item.label === '공통1');
  const table = list.find((item) => item.label === '분석1');
  assert.equal(text?.type === 'TEXT' && text.limit_length, 800);
  assert.equal(text && 'metadata' in text, false);
  assert.equal(table?.type === 'TABLE' && table.metadata.multiple, true);
  assert.equal(table && 'limit_length' in table, false);
});

test('문항을 여러 개 등록하면 ID 목록을 돌려주고 목록에 보인다', async () => {
  const { call, questions } = await setup();

  const created = call<{ ids: number[] }>('POST', `${BASE}/questions`, {
    recruitment_id: TERM_27,
    questions: [
      textQuestion,
      {
        label: '분석1',
        category: 'ANALYSIS',
        type: 'TABLE',
        content: '다뤄 본 도구를 적어 주세요.',
        metadata: { multiple: true, columns: ['도구', '숙련도'], rows: ['1', '2'] },
        order_num: 1,
        is_required: false,
      },
    ],
  });

  assert.equal(created.ids.length, 2);
  assert.deepEqual(
    questions(TERM_27).map((item) => item.label),
    ['분석1', '공통3'],
  );
});

test('같은 공고에 같은 라벨이나 같은 분류·순서 번호가 있으면 409이고, 함께 보낸 문항도 등록되지 않는다', async () => {
  const { call, questions } = await setup();

  expectApiError(
    () =>
      call('POST', `${BASE}/questions`, {
        recruitment_id: TERM_29,
        questions: [textQuestion, { ...textQuestion, label: '공통1', order_num: 4 }],
      }),
    409,
    'DUPLICATE_QUESTION_LABEL',
  );
  expectApiError(
    () =>
      call('POST', `${BASE}/questions`, {
        recruitment_id: TERM_29,
        questions: [{ ...textQuestion, order_num: 1 }],
      }),
    409,
    'DUPLICATE_QUESTION_ORDER',
  );
  assert.equal(questions(TERM_29).length, 6);
});

test('TEXT 문항에 글자 수 제한이 없거나 TABLE 문항에 metadata가 없으면 400 MISSING_PARAMETER다', async () => {
  const { call } = await setup();
  const post = (question: Record<string, unknown>) => () =>
    call('POST', `${BASE}/questions`, { recruitment_id: TERM_27, questions: [question] });

  expectApiError(post({ ...textQuestion, limit_length: undefined }), 400, 'MISSING_PARAMETER');
  expectApiError(post({ ...textQuestion, type: 'TABLE' }), 400, 'MISSING_PARAMETER');
  expectApiError(
    post({ ...textQuestion, type: 'TABLE', metadata: { multiple: 'yes' } }),
    400,
    'INVALID_INPUT_VALUE',
  );
});

test('문항 수정은 보낸 값만 바꾸고, 유형을 TABLE로 바꾸면 글자 수 제한이 지워진다', async () => {
  const { call, questions } = await setup();
  const find = () =>
    questions(TERM_29).find((item) => item.question_id === QUESTION_WITHOUT_ANSWER);

  call('PATCH', `${BASE}/questions/${QUESTION_WITHOUT_ANSWER}`, { content: '바꾼 질문' });
  assert.equal(find()?.content, '바꾼 질문');
  assert.equal(find()?.label, '분석2');

  call('PATCH', `${BASE}/questions/${QUESTION_WITHOUT_ANSWER}`, {
    type: 'TABLE',
    metadata: { columns: ['항목'], rows: ['1'] },
  });
  const changed = find();
  assert.equal(changed?.type, 'TABLE');
  assert.equal(changed && 'limit_length' in changed, false);
});

test('문항 수정에서 다른 문항과 라벨이나 순서 번호가 겹치면 409다', async () => {
  const { call } = await setup();
  const path = `${BASE}/questions/${QUESTION_WITHOUT_ANSWER}`;

  expectApiError(() => call('PATCH', path, { label: '분석1' }), 409, 'DUPLICATE_QUESTION_LABEL');
  expectApiError(() => call('PATCH', path, { order_num: 1 }), 409, 'DUPLICATE_QUESTION_ORDER');
  // 자기 자신과 같은 값은 겹침이 아니다.
  call('PATCH', path, { label: '분석2', order_num: 2 });
});

test('답변이 있는 문항은 삭제가 400 QUESTION_HAS_ANSWERS로 막히고, 없으면 지워진다', async () => {
  const { call, questions } = await setup();

  expectApiError(
    () => call('DELETE', `${BASE}/questions/${QUESTION_WITH_ANSWER}`),
    400,
    'QUESTION_HAS_ANSWERS',
  );
  call('DELETE', `${BASE}/questions/${QUESTION_WITHOUT_ANSWER}`);

  assert.equal(questions(TERM_29).length, 5);
  expectApiError(() => call('DELETE', `${BASE}/questions/999`), 404, 'QUESTIONS_NOT_FOUND');
});

test('쓰기 응답은 명세의 상태 값과 data로 감싼다(등록 201, 수정 200, 삭제 data null)', async () => {
  const { send } = await setup();

  assert.deepEqual(send('POST', BASE, newRecruitment), {
    status: 201,
    data: { recruitment_id: 4 },
  });
  assert.deepEqual(send('PATCH', `${BASE}/4`, { term: 31 }), {
    status: 200,
    data: { recruitment_id: 4 },
  });
  assert.deepEqual(send('DELETE', `${BASE}/4`), { status: 200, data: null });
  assert.deepEqual(
    send('POST', `${BASE}/questions`, { recruitment_id: TERM_29, questions: [textQuestion] }),
    { status: 201, data: { ids: [47] } },
  );
  assert.deepEqual(send('PATCH', `${BASE}/questions/47`, { content: '바꾼 질문' }), {
    status: 200,
    data: { question_id: 47 },
  });
  assert.deepEqual(send('DELETE', `${BASE}/questions/47`), { status: 200, data: null });
  assert.deepEqual(send('DELETE', `${BASE}/subscriptions`), { status: 200, data: null });
});

test('경로의 id가 양의 정수가 아니면 400 INVALID_PARAMETER_TYPE이다', async () => {
  const { call } = await setup();

  expectApiError(() => call('PATCH', `${BASE}/abc`, {}), 400, 'INVALID_PARAMETER_TYPE');
  expectApiError(() => call('DELETE', `${BASE}/abc`), 400, 'INVALID_PARAMETER_TYPE');
  expectApiError(() => call('GET', `${BASE}/abc/questions`), 400, 'INVALID_PARAMETER_TYPE');
  expectApiError(() => call('PATCH', `${BASE}/questions/abc`, {}), 400, 'INVALID_PARAMETER_TYPE');
  expectApiError(() => call('DELETE', `${BASE}/questions/abc`), 400, 'INVALID_PARAMETER_TYPE');
  for (const id of ['0', '1e2', '0x10', '1.0']) {
    expectApiError(() => call('DELETE', `${BASE}/${id}`), 400, 'INVALID_PARAMETER_TYPE');
    expectApiError(() => call('DELETE', `${BASE}/questions/${id}`), 400, 'INVALID_PARAMETER_TYPE');
  }
});

test('문항 등록은 필수 값, 공고, 요청 안의 겹침, 유형별 값 순서로 검사한다(REC-ADMIN-06)', async () => {
  const { call, questions } = await setup();
  const post = (recruitment_id: number, items: Record<string, unknown>[]) => () =>
    call('POST', `${BASE}/questions`, { recruitment_id, questions: items });
  const noLimit = { ...textQuestion, limit_length: undefined };

  expectApiError(post(999, [{}]), 400, 'INVALID_INPUT_VALUE');
  expectApiError(post(999, [noLimit]), 404, 'RECRUITMENT_NOT_FOUND');
  expectApiError(
    post(TERM_27, [noLimit, { ...noLimit, order_num: 4 }]),
    409,
    'DUPLICATE_QUESTION_LABEL',
  );
  expectApiError(
    post(TERM_27, [noLimit, { ...noLimit, label: '공통4' }]),
    409,
    'DUPLICATE_QUESTION_ORDER',
  );
  assert.deepEqual(questions(TERM_27), []);
  // 분류가 다르면 같은 순서 번호를 쓸 수 있다.
  post(TERM_27, [textQuestion, { ...textQuestion, label: '분석1', category: 'ANALYSIS' }])();
  assert.equal(questions(TERM_27).length, 2);
});

test('문항 수정은 겹침을 유형별 값보다 먼저 보고, 순서 번호 겹침은 번호를 보냈을 때만 본다(REC-ADMIN-08)', async () => {
  const { call, questions } = await setup();
  const path = `${BASE}/questions/${QUESTION_WITHOUT_ANSWER}`;

  expectApiError(
    () => call('PATCH', path, { label: '분석1', limit_length: null }),
    409,
    'DUPLICATE_QUESTION_LABEL',
  );
  expectApiError(() => call('PATCH', path, { limit_length: null }), 400, 'MISSING_PARAMETER');
  // 공통에도 2번 문항이 있다.
  expectApiError(
    () => call('PATCH', path, { category: 'COMMON', order_num: 2 }),
    409,
    'DUPLICATE_QUESTION_ORDER',
  );
  call('PATCH', path, { category: 'COMMON' });
  const moved = questions(TERM_29).find((item) => item.question_id === QUESTION_WITHOUT_ANSWER);
  assert.deepEqual([moved?.category, moved?.order_num], ['COMMON', 2]);
});

test('공고와 문항을 고치면 updated_at이 바뀌고 created_at은 그대로다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: MASTER_ID });
  const old = '2020-01-01 00:00:00';
  for (const [table, id, path] of [
    ['recruitment', TERM_27, `${BASE}/${TERM_27}`],
    [
      'application_question',
      QUESTION_WITHOUT_ANSWER,
      `${BASE}/questions/${QUESTION_WITHOUT_ANSWER}`,
    ],
  ] as const) {
    db.run(`UPDATE ${table} SET created_at = ?, updated_at = ? WHERE id = ?`, [old, old, id]);
    router.dispatch(db, 'PATCH', path, {});
    const row = queryAll<{ created_at: string; updated_at: string }>(
      db,
      `SELECT created_at, updated_at FROM ${table} WHERE id = ?`,
      [id],
    )[0];
    assert.equal(row.created_at, old);
    assert.notEqual(row.updated_at, old);
  }
});

// ── 사전 알림 명단 ──────────────────────────────────────────────────

test('사전 알림 명단은 최근 신청 순으로 이메일과 신청 시각을 주고, 전체 삭제하면 비워진다', async () => {
  const { call } = await setup();

  const list = call<Subscription[]>('GET', `${BASE}/subscriptions`);
  assert.equal(list.length, 5);
  assert.deepEqual(Object.keys(list[0]).sort(), ['created_at', 'email', 'id']);
  assert.equal(list[0].created_at > list[1].created_at, true);

  call('DELETE', `${BASE}/subscriptions`);

  assert.deepEqual(call<Subscription[]>('GET', `${BASE}/subscriptions`), []);
});

test('공고 수정에서 기수, 일시, 일정에 null을 보내면 보내지 않은 것처럼 지금 값을 둔다(백엔드 Recruitment.update)', async () => {
  const { call } = await setup();
  const before = call<Recruitment[]>('GET', BASE).find((r) => r.recruitment_id === TERM_27);
  call('PATCH', `${BASE}/${TERM_27}`, {
    term: null,
    start_date: null,
    end_date: null,
    schedule: null,
  });
  const after = call<Recruitment[]>('GET', BASE).find((r) => r.recruitment_id === TERM_27);
  assert.deepEqual(after, before);
});

test('공고 등록에서 필수 값에 null을 보내면 400이다', async () => {
  const { call } = await setup();
  expectApiError(
    () =>
      call('POST', BASE, {
        term: 90,
        start_date: '2099-01-01T00:00:00',
        end_date: '2099-01-31T23:59:59',
        schedule: null,
      }),
    400,
    'INVALID_INPUT_VALUE',
  );
});

test('홍보 책자 주소는 형식을 보지 않고 보낸 글자를 그대로 저장한다(빈 글자 포함)', async () => {
  const { call } = await setup();
  call('PATCH', `${BASE}/${TERM_27}`, { brochure_url: '' });
  const after = call<Recruitment[]>('GET', BASE).find((r) => r.recruitment_id === TERM_27);
  assert.equal(after?.brochure_url, '');
});

test('문항 수정에서 필수 필드에 null을 보내면 지금 값을 두고, 등록에서는 400이다. 안전하지 않은 큰 정수는 400이다', async () => {
  const { call, questions } = await setup();
  const before = questions(TERM_29);

  call('PATCH', `${BASE}/questions/${QUESTION_WITHOUT_ANSWER}`, {
    label: null,
    category: null,
    type: null,
    content: null,
    order_num: null,
    is_required: null,
  });
  assert.deepEqual(questions(TERM_29), before);
  expectApiError(
    () =>
      call('POST', `${BASE}/questions`, {
        recruitment_id: TERM_29,
        questions: [{ ...textQuestion, is_required: null }],
      }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(
    () =>
      call('PATCH', `${BASE}/questions/${QUESTION_WITHOUT_ANSWER}`, {
        order_num: 9007199254740992,
      }),
    400,
    'INVALID_INPUT_VALUE',
  );
});

// ── 감사 기록 ───────────────────────────────────────────────────────

test('리크루팅 쓰기는 대상 공고와 함께 감사 기록에 남고, 거절된 요청은 남지 않는다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T>(method: Method, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  call('PUT', '/api/v1/mock/admin-session', { accountId: MASTER_ID });
  const count = () => queryAll<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM audit_log')[0].n;
  const latest = () => {
    const row = queryAll<{ action: string; target_ids: string; detail: string | null }>(
      db,
      'SELECT action, target_ids, detail FROM audit_log ORDER BY id DESC LIMIT 1',
    )[0];
    return { action: row.action, targetIds: row.target_ids, detail: row.detail ?? '' };
  };

  const created = call<{ data: { recruitment_id: number } }>('POST', BASE, newRecruitment).data;
  assert.deepEqual(
    [latest().action, latest().targetIds],
    ['RECRUITMENT_CREATE', `["${created.recruitment_id}"]`],
  );

  // 문항을 지우면 그 문항이 속했던 공고의 수정으로 남는다.
  call('DELETE', `${BASE}/questions/${QUESTION_WITHOUT_ANSWER}`);
  assert.deepEqual([latest().action, latest().targetIds], ['RECRUITMENT_UPDATE', `["${TERM_29}"]`]);

  // 지워진 공고도 알아볼 수 있게 이름을 남긴다.
  call('DELETE', `${BASE}/${TERM_27}`);
  assert.equal(latest().action, 'RECRUITMENT_DELETE');
  assert.match(latest().detail, /27기 모집 공고/);

  const before = count();
  expectApiError(() => call('DELETE', `${BASE}/${TERM_28}`), 400, 'RECRUITMENT_HAS_REFERENCES');
  assert.equal(count(), before);
});

test('감사 대상 추출은 권한 검사를 앞지르지 않고, 경로의 공고 번호를 대상으로 남긴다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T>(method: Method, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  const targetIds = () =>
    queryAll<{ target_ids: string }>(
      db,
      'SELECT target_ids FROM audit_log ORDER BY id DESC LIMIT 1',
    )[0].target_ids;

  call('PUT', '/api/v1/mock/admin-session', { accountId: HOST_ID });
  expectApiError(() => call('POST', `${BASE}/questions`, []), 403, 'ACCESS_DENIED');
  expectApiError(() => call('POST', `${BASE}/questions`, {}), 403, 'ACCESS_DENIED');

  call('PUT', '/api/v1/mock/admin-session', { accountId: MASTER_ID });
  call('DELETE', `${BASE}/${TERM_27}`);
  assert.equal(targetIds(), `["${TERM_27}"]`);
});

// 기간 겹침: 백엔드 RecruitmentService(#277)와 같다. 시드 28기 2026-08-01~08-25, 27기 2026-01-05~01-28.
test('다른 공고와 기간이 겹치면 400 RECRUITMENT_PERIOD_OVERLAP이고 저장하지 않는다', async () => {
  const { call, recruitments } = await setup();
  const count = recruitments().length;

  expectApiError(
    () =>
      call('POST', BASE, {
        ...newRecruitment,
        start_date: '2026-08-10T00:00:00',
        end_date: '2026-09-10T23:59:59',
      }),
    400,
    'RECRUITMENT_PERIOD_OVERLAP',
  );
  expectApiError(
    () => call('PATCH', `${BASE}/${TERM_27}`, { end_date: '2026-08-02T00:00:00' }),
    400,
    'RECRUITMENT_PERIOD_OVERLAP',
  );
  assert.equal(recruitments().length, count);
});

test('경계가 맞닿는 기간은 겹침이고, 1초라도 떨어지면 통과한다', async () => {
  const { call } = await setup();
  const period = (start_date: string, end_date: string) => ({
    ...newRecruitment,
    start_date,
    end_date,
  });

  expectApiError(
    () => call('POST', BASE, period('2026-08-25T23:59:59', '2026-09-30T00:00:00')),
    400,
    'RECRUITMENT_PERIOD_OVERLAP',
  );
  expectApiError(
    () => call('POST', BASE, period('2026-07-01T00:00:00', '2026-08-01T00:00:00')),
    400,
    'RECRUITMENT_PERIOD_OVERLAP',
  );
  call('POST', BASE, period('2026-08-26T00:00:00', '2026-09-30T00:00:00'));
});

test('공고 수정은 자기 자신과의 겹침은 보지 않는다', async () => {
  const { call, recruitments } = await setup();

  call('PATCH', `${BASE}/${TERM_28}`, {
    start_date: '2026-08-02T00:00:00',
    end_date: '2026-08-20T00:00:00',
  });

  const after = recruitments().find((item) => item.recruitment_id === TERM_28);
  assert.equal(after?.start_date, '2026-08-02T00:00:00');
});

test('날짜 하나만 보낸 수정은 나머지를 지금 값으로 채워 겹침을 본다', async () => {
  const { call } = await setup();

  // 27기 시작일만 28기 안으로 옮기면 지금 마감(2026-01-28)보다 늦어져 400 INVALID_INPUT_VALUE다.
  expectApiError(
    () => call('PATCH', `${BASE}/${TERM_27}`, { start_date: '2026-08-10T00:00:00' }),
    400,
    'INVALID_INPUT_VALUE',
  );
  // 마감일만 28기 안으로 옮기면 지금 시작(2026-01-05)과 이어진 기간이 28기와 겹친다.
  expectApiError(
    () => call('PATCH', `${BASE}/${TERM_27}`, { end_date: '2026-08-10T00:00:00' }),
    400,
    'RECRUITMENT_PERIOD_OVERLAP',
  );
  // 겹치지 않으면 통과한다.
  call('PATCH', `${BASE}/${TERM_27}`, { end_date: '2026-02-10T00:00:00' });
});
