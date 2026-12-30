/**
 * FAQ API. 경로·응답 키(snake_case)·오류 코드는 백엔드 FaqController·FaqAdminController와 FaqService를 따른다.
 * FAQ는 하나씩 등록·수정·삭제하고, 카테고리 안에서 order_num이 겹치면 409 DUPLICATE_ORDER_NUM이다.
 */
import { positiveIntOf } from '@/shared/lib/inputFormat';
import {
  deleteFaqRow,
  findFaq,
  insertFaq,
  isOrderTaken,
  listFaqs,
  updateFaqRow,
} from '@/entities/faq/api/faqRepository';
import { FAQ_CATEGORIES, type Faq, type FaqCategory } from '@/entities/faq/model/types';

import { ApiError, type MockRequest, type MockRoute, type RouteAudit } from '../router';
import { readBody, type Body } from '../validate';
import { requireAny } from './adminAccountRoutes';

const PUBLIC_BASE = '/api/v1/archiving/faqs';
const ADMIN_BASE = '/api/v1/admin/faqs';

// 오류 코드와 문구는 백엔드 ErrorCode·요청 검증 문구와 같다.
const invalidInput = (message: string) => new ApiError(400, 'INVALID_INPUT_VALUE', message);
const invalidParameter = () =>
  new ApiError(400, 'INVALID_PARAMETER_TYPE', '파라미터 타입이 올바르지 않습니다.');
const missingParameter = () =>
  new ApiError(400, 'MISSING_PARAMETER', '요청 파라미터가 누락되었습니다.');
const notFound = () => new ApiError(404, 'FAQ_NOT_FOUND', '해당 FAQ를 찾을 수 없습니다.');
const duplicateOrder = () =>
  new ApiError(409, 'DUPLICATE_ORDER_NUM', '동일 카테고리에 같은 순서 번호가 이미 존재합니다.');

function categoryOf(value: unknown, onUnknown: () => ApiError): FaqCategory {
  const category = FAQ_CATEGORIES.find((item) => item === value);
  if (!category) throw onUnknown();
  return category;
}

/** @NotBlank 문자열. 백엔드는 앞뒤 공백을 지우지 않고 그대로 저장한다. */
function textOf(body: Body, key: 'question' | 'answer', label: string): string {
  const value = body[key];
  if (typeof value !== 'string' || !value.trim()) throw invalidInput(`${label}은 필수입니다.`);
  return value;
}

/** @Positive 정수. */
function orderNumOf(body: Body): number {
  const value = body.order_num;
  if (!Number.isInteger(value) || (value as number) < 1) {
    throw invalidInput('순서 번호는 양의 정수여야 합니다.');
  }
  return value as number;
}

function requireFaq(db: MockRequest['db'], value: string | undefined): Faq {
  const id = positiveIntOf(value);
  if (id === null) throw invalidParameter();
  const found = findFaq(db, id);
  if (!found) throw notFound();
  return found;
}

const ok = <T>(data: T) => ({ status: 200, data });
const idParam = ({ params }: MockRequest): string[] => (params.id ? [params.id] : []);
const contentAudit = (
  action: RouteAudit['action'],
  targets: RouteAudit['targets'],
): RouteAudit => ({ action, targetType: 'CONTENT', targets });

export const faqRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: PUBLIC_BASE,
    summary: '카테고리 하나의 FAQ(order_num 순). category가 없으면 400 MISSING_PARAMETER',
    handler: ({ db, query }) => {
      const text = query.get('category');
      if (!text) throw missingParameter();
      return ok(listFaqs(db, categoryOf(text, invalidParameter)));
    },
  },
  {
    method: 'POST',
    pattern: ADMIN_BASE,
    summary: 'FAQ 등록. 같은 카테고리에 같은 순서 번호가 있으면 409 DUPLICATE_ORDER_NUM',
    // 감사 기록은 처리 전(result undefined)에도 부르므로 그때는 빈 값이다.
    audit: contentAudit('CONTENT_CREATE', (_request, result) => {
      const id = (result as { data?: Faq } | undefined)?.data?.id;
      return id === undefined ? [] : [String(id)];
    }),
    handler: ({ db, body }) => {
      requireAny(db, 'CONTENT_WRITE');
      const data = readBody(body);
      const question = textOf(data, 'question', '질문');
      const answer = textOf(data, 'answer', '답변');
      if (data.category === undefined || data.category === null) {
        throw invalidInput('카테고리는 필수입니다.');
      }
      const category = categoryOf(data.category, () => invalidInput('입력값이 올바르지 않습니다.'));
      if (data.order_num === undefined || data.order_num === null) {
        throw invalidInput('순서 번호는 필수입니다.');
      }
      const orderNum = orderNumOf(data);
      if (isOrderTaken(db, category, orderNum)) throw duplicateOrder();
      return {
        status: 201,
        data: insertFaq(db, { question, answer, category, order_num: orderNum }),
      };
    },
  },
  {
    method: 'PATCH',
    pattern: `${ADMIN_BASE}/:id`,
    summary: 'FAQ 부분 수정(보낸 항목만). 옮길 자리가 차 있으면 409, 없으면 404',
    audit: contentAudit('CONTENT_UPDATE', idParam),
    handler: ({ db, params, body }) => {
      requireAny(db, 'CONTENT_WRITE');
      const current = requireFaq(db, params.id);
      const data = readBody(body);
      // 백엔드는 null인 항목을 바꾸지 않는다. 빈 글자는 검증하지 않고 그대로 저장한다.
      const next: Faq = {
        ...current,
        ...(typeof data.question === 'string' && { question: data.question }),
        ...(typeof data.answer === 'string' && { answer: data.answer }),
        ...(data.category != null && {
          category: categoryOf(data.category, () => invalidInput('입력값이 올바르지 않습니다.')),
        }),
        ...(data.order_num != null && { order_num: orderNumOf(data) }),
      };
      if (isOrderTaken(db, next.category, next.order_num, current.id)) throw duplicateOrder();
      updateFaqRow(db, next);
      return ok(next);
    },
  },
  {
    method: 'DELETE',
    pattern: `${ADMIN_BASE}/:id`,
    summary: 'FAQ 삭제. 없으면 404',
    audit: contentAudit('CONTENT_DELETE', idParam),
    handler: ({ db, params }) => {
      requireAny(db, 'CONTENT_WRITE');
      deleteFaqRow(db, requireFaq(db, params.id).id);
      return ok(null);
    },
  },
];
