/**
 * 임시 DB의 review 테이블을 읽고 쓰는 함수. 임시 API(shared/api/mock/routes/reviewRoutes.ts)만 부른다.
 */
import type { Database } from 'sql.js';

import { execute, queryAll } from '@/shared/db/createDatabase';

import type { ReviewListQuery } from '../model/dto';
import type { Review } from '../model/types';

type ReviewRow = Review & Record<string, unknown>;

/** 기수 내림차순. 같은 기수 안의 순서는 백엔드가 정하지 않아 id 순으로 둔다. */
export function listReviews(db: Database, { track, term }: ReviewListQuery): Review[] {
  return queryAll<ReviewRow>(
    db,
    `SELECT * FROM review
     WHERE (? IS NULL OR track = ?) AND (? IS NULL OR term = ?)
     ORDER BY term DESC, id`,
    [track ?? null, track ?? null, term ?? null, term ?? null],
  );
}

export function findReview(db: Database, id: number): Review | null {
  return queryAll<ReviewRow>(db, 'SELECT * FROM review WHERE id = ?', [id])[0] ?? null;
}

export function insertReview(db: Database, review: Omit<Review, 'id'>): Review {
  execute(db, 'INSERT INTO review (name, track, term, content, image_url) VALUES (?, ?, ?, ?, ?)', [
    review.name,
    review.track,
    review.term,
    review.content,
    review.image_url,
  ]);
  const [{ id }] = queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id');
  return { id, ...review };
}

export function updateReviewRow(db: Database, review: Review): void {
  execute(
    db,
    'UPDATE review SET name = ?, track = ?, term = ?, content = ?, image_url = ? WHERE id = ?',
    [review.name, review.track, review.term, review.content, review.image_url, review.id],
  );
}

export function deleteReviewRow(db: Database, id: number): void {
  execute(db, 'DELETE FROM review WHERE id = ?', [id]);
}
