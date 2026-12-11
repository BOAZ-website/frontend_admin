import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { Faq } from '../src/entities/faq/model/types';
import { saveStepsOf } from '../src/pages/content-faq/model/faqOrder';
import { ApiError } from '../src/shared/api/apiError';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase } from '../src/shared/db/createDatabase';

// FAQ API. 경로·응답·오류 코드는 백엔드 FaqController·FaqAdminController·FaqService를 따른다.

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const schema = `${read('schema.sql')}\n${read('event-schema.sql')}`;
const seed = `${read('seed.sql')}\n${read('event-seed.sql')}`;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const MASTER_ID = 1;
const ADMIN = '/api/v1/admin/faqs';
const CATEGORIES = ['RECRUITMENT', 'ACTIVITY', 'ETC'] as const;

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T>(method: Method, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  call('PUT', '/api/v1/mock/admin-session', { accountId: MASTER_ID });
  const get = (category: string) =>
    call<{ data: Faq[] }>('GET', `/api/v1/archiving/faqs?category=${category}`).data;
  return { call, get };
}

function expectApiError(work: () => unknown, status: number, code: string) {
  assert.throws(
    work,
    (error: unknown) => error instanceof ApiError && error.status === status && error.code === code,
  );
}

test('GET returns one category in order_num order and needs category', async () => {
  const { call, get } = await setup();
  assert.deepEqual(
    get('RECRUITMENT').map((faq) => faq.order_num),
    [1, 2],
  );
  expectApiError(() => call('GET', '/api/v1/archiving/faqs'), 400, 'MISSING_PARAMETER');
  expectApiError(() => get('ALL'), 400, 'INVALID_PARAMETER_TYPE');
});

test('POST and PATCH reject a taken order_num in the same category', async () => {
  const { call, get } = await setup();
  const body = { question: '질문', answer: '답변', category: 'ETC', order_num: 1 };
  expectApiError(() => call('POST', ADMIN, body), 409, 'DUPLICATE_ORDER_NUM');
  const created = call<{ data: Faq }>('POST', ADMIN, { ...body, order_num: 2 }).data;
  assert.equal(created.order_num, 2);
  expectApiError(
    () => call('PATCH', `${ADMIN}/${created.id}`, { order_num: 1 }),
    409,
    'DUPLICATE_ORDER_NUM',
  );
  // 다른 카테고리의 같은 번호는 괜찮다.
  call('PATCH', `${ADMIN}/${created.id}`, { category: 'ACTIVITY', order_num: 3 });
  assert.equal(get('ACTIVITY').at(-1)?.id, created.id);
});

test('POST validates required fields and PATCH/DELETE return 404 for unknown id', async () => {
  const { call } = await setup();
  expectApiError(
    () => call('POST', ADMIN, { question: ' ', answer: '답', category: 'ETC', order_num: 5 }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(
    () => call('POST', ADMIN, { question: '질', answer: '답', category: 'ETC', order_num: 0 }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(() => call('PATCH', `${ADMIN}/999`, { answer: '답' }), 404, 'FAQ_NOT_FOUND');
  expectApiError(() => call('DELETE', `${ADMIN}/999`), 404, 'FAQ_NOT_FOUND');
});

// 화면이 보내는 요청 순서(saveStepsOf)를 실제 임시 API에 보내 409 없이 원하는 결과가 되는지 본다.
interface Item {
  id: string;
  category: string;
  question: string;
  answer: string;
  orderNum: number;
}

async function applyEdit(edit: (items: Item[]) => Item[]) {
  const { call, get } = await setup();
  const read = () =>
    CATEGORIES.flatMap((category) =>
      get(category).map((faq) => ({
        id: String(faq.id),
        category: faq.category,
        question: faq.question,
        answer: faq.answer,
        orderNum: faq.order_num,
      })),
    );
  const saved = read();
  const next = edit(saved);
  const steps = saveStepsOf(saved, next);
  for (const step of steps) {
    if (step.kind === 'delete') call('DELETE', `${ADMIN}/${step.id}`);
    else if (step.kind === 'create') {
      const { category, question, answer, orderNum } = step.item;
      call('POST', ADMIN, { category, question, answer, order_num: orderNum });
    } else {
      const { orderNum, ...rest } = step.changes;
      call('PATCH', `${ADMIN}/${step.id}`, {
        ...rest,
        ...(orderNum !== undefined && { order_num: orderNum }),
      });
    }
  }
  const shape = (items: Item[]) =>
    items.map(({ category, question, orderNum }) => `${category}#${orderNum} ${question}`).sort();
  assert.deepEqual(shape(read()), shape(next));
  return steps;
}

const renumber = (items: Item[]) =>
  CATEGORIES.flatMap((category) =>
    items
      .filter((item) => item.category === category)
      .map((item, index) => ({ ...item, orderNum: index + 1 })),
  );

test('saveStepsOf swaps two FAQs with one temporary move', async () => {
  const steps = await applyEdit((items) =>
    items.map((item) =>
      item.category !== 'RECRUITMENT' ? item : { ...item, orderNum: 3 - item.orderNum },
    ),
  );
  assert.equal(steps.length, 3);
});

test('saveStepsOf deletes the first FAQ and pulls the rest up without collisions', async () => {
  const steps = await applyEdit((items) =>
    renumber(items.filter((item) => !(item.category === 'ACTIVITY' && item.orderNum === 1))),
  );
  assert.deepEqual(
    steps.map((step) => step.kind),
    ['delete', 'update'],
  );
});

test('saveStepsOf moves a FAQ to another category, edits text and adds a new one', async () => {
  await applyEdit((items) =>
    renumber([
      ...items.map((item) =>
        item.category === 'ETC' ? { ...item, category: 'RECRUITMENT', orderNum: 0 } : item,
      ),
      { id: 'new_1', category: 'ETC', question: '새 질문', answer: '새 답변', orderNum: 1 },
    ])
      .sort((a, b) => a.orderNum - b.orderNum)
      .map((item) => (item.id === '1' ? { ...item, answer: '고친 답변' } : item)),
  );
});

test('saveStepsOf sends nothing when nothing changed', async () => {
  assert.deepEqual(await applyEdit((items) => items), []);
});
