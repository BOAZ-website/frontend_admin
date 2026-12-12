/**
 * 임시 DB의 faq 테이블을 읽고 쓰는 함수. 임시 API(shared/api/mock/routes/faqRoutes.ts)만 부른다.
 */
import type { Database } from 'sql.js';

import { execute, queryAll } from '@/shared/db/createDatabase';

import type { Faq, FaqCategory, FaqCreateRequest } from '../model/types';

type FaqRow = Faq & Record<string, unknown>;

export function listFaqs(db: Database, category: FaqCategory): Faq[] {
  return queryAll<FaqRow>(db, 'SELECT * FROM faq WHERE category = ? ORDER BY order_num', [
    category,
  ]);
}

export function findFaq(db: Database, id: number): Faq | null {
  return queryAll<FaqRow>(db, 'SELECT * FROM faq WHERE id = ?', [id])[0] ?? null;
}

/** id가 아닌 FAQ가 category·orderNum 자리를 쓰고 있는지. */
export function isOrderTaken(
  db: Database,
  category: FaqCategory,
  orderNum: number,
  exceptId = 0,
): boolean {
  return (
    queryAll(db, 'SELECT 1 FROM faq WHERE category = ? AND order_num = ? AND id <> ?', [
      category,
      orderNum,
      exceptId,
    ]).length > 0
  );
}

export function insertFaq(db: Database, faq: FaqCreateRequest): Faq {
  execute(db, 'INSERT INTO faq (category, question, answer, order_num) VALUES (?, ?, ?, ?)', [
    faq.category,
    faq.question,
    faq.answer,
    faq.order_num,
  ]);
  const [{ id }] = queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id');
  return { id, ...faq };
}

export function updateFaqRow(db: Database, faq: Faq): void {
  execute(db, 'UPDATE faq SET category = ?, question = ?, answer = ?, order_num = ? WHERE id = ?', [
    faq.category,
    faq.question,
    faq.answer,
    faq.order_num,
    faq.id,
  ]);
}

export function deleteFaqRow(db: Database, id: number): void {
  execute(db, 'DELETE FROM faq WHERE id = ?', [id]);
}
