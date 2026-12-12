/**
 * 임시 DB의 archive 테이블을 읽고 쓰는 함수. 임시 API(shared/api/mock/routes/archiveRoutes.ts)만 부른다.
 */
import type { Database } from 'sql.js';

import { execute, queryAll } from '@/shared/db/createDatabase';

import type {
  ArchiveCategory,
  ArchiveItem,
  ArchivePage,
  ArchiveTerm,
  ArchiveTrack,
} from '../model/types';

/** 경로의 종류 이름과 DB의 category 값. 백엔드 Archive.Category와 같다. */
export const CATEGORY_OF: Record<ArchiveCategory, 'PROJECT' | 'BLOG' | 'ACTIVITY'> = {
  projects: 'PROJECT',
  blogs: 'BLOG',
  activities: 'ACTIVITY',
};

/** 저장하는 값. links는 JSON 문자열 그대로 둔다(백엔드 json 열). */
export interface ArchiveValues {
  term: number;
  title: string;
  team_name: string | null;
  track: ArchiveTrack;
  image_url: string;
  links: string;
  content_date: string | null;
}

interface ArchiveFilter {
  track?: ArchiveTrack;
  term?: number;
  keyword?: string;
  page: number;
  size: number;
}

interface ArchiveRow extends Record<string, unknown>, ArchiveValues {
  id: number;
  category: string;
}

const valuesOf = (row: ArchiveRow): ArchiveValues => ({
  term: row.term,
  title: row.title,
  team_name: row.team_name,
  track: row.track,
  image_url: row.image_url,
  links: row.links,
  content_date: row.content_date,
});

const toItem = (row: ArchiveRow): ArchiveItem => ({
  id: row.id,
  ...valuesOf(row),
  links: JSON.parse(row.links) as Record<string, string>,
});

/**
 * 백엔드 ArchiveRepository.searchArchives와 같은 조건·정렬: 제목은 공백·대소문자를 무시하고 찾고,
 * 날짜 없는 항목은 맨 뒤, 날짜가 늦은 순, 같으면 제목 순이다.
 */
export function listArchives(
  db: Database,
  category: ArchiveCategory,
  filter: ArchiveFilter,
): ArchivePage {
  const conditions = ['category = ?'];
  const params: (string | number)[] = [CATEGORY_OF[category]];
  if (filter.track && filter.track !== 'ALL') {
    conditions.push('track = ?');
    params.push(filter.track);
  }
  if (filter.term !== undefined) {
    conditions.push('term = ?');
    params.push(filter.term);
  }
  if (filter.keyword) {
    conditions.push("INSTR(LOWER(REPLACE(title, ' ', '')), ?) > 0");
    params.push(filter.keyword.replaceAll(' ', '').toLowerCase());
  }
  const where = conditions.join(' AND ');
  const total = queryAll<{ count: number }>(
    db,
    `SELECT COUNT(*) AS count FROM archive WHERE ${where}`,
    params,
  )[0].count;
  const rows = queryAll<ArchiveRow>(
    db,
    `SELECT * FROM archive WHERE ${where}
     ORDER BY content_date IS NULL, content_date DESC, title ASC
     LIMIT ? OFFSET ?`,
    [...params, filter.size, (filter.page - 1) * filter.size],
  );
  const totalPages = Math.ceil(total / filter.size);
  return {
    current_page: filter.page,
    total_pages: totalPages,
    size: filter.size,
    current_size: rows.length,
    total_size: total,
    has_previous: filter.page > 1,
    has_next: filter.page < totalPages,
    posts: rows.map(toItem),
  };
}

/** 자료가 있는 기수. 큰 기수부터, 0(7기 이전)은 맨 뒤다. */
export function listArchiveTerms(db: Database): ArchiveTerm[] {
  return queryAll<{ term: number }>(
    db,
    'SELECT DISTINCT term FROM archive ORDER BY term = 0, term DESC',
  ).map(({ term }) => ({ value: term, label: term === 0 ? '7기 이전' : `${term}기` }));
}

/** 항목 하나와 그 종류. 없으면 undefined. */
export function findArchive(
  db: Database,
  id: number,
): { category: string; values: ArchiveValues } | undefined {
  const row = queryAll<ArchiveRow>(db, 'SELECT * FROM archive WHERE id = ?', [id])[0];
  if (!row) return undefined;
  return { category: row.category, values: valuesOf(row) };
}

const COLUMNS = [
  'term',
  'title',
  'team_name',
  'track',
  'image_url',
  'links',
  'content_date',
] as const;

export function insertArchive(
  db: Database,
  category: ArchiveCategory,
  values: ArchiveValues,
): number {
  execute(
    db,
    `INSERT INTO archive (category, ${COLUMNS.join(', ')}) VALUES (?, ${COLUMNS.map(() => '?').join(', ')})`,
    [CATEGORY_OF[category], ...COLUMNS.map((column) => values[column])],
  );
  return queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id')[0].id;
}

export function updateArchive(db: Database, id: number, values: ArchiveValues): void {
  execute(
    db,
    `UPDATE archive SET ${COLUMNS.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`,
    [...COLUMNS.map((column) => values[column]), id],
  );
}

export function deleteArchive(db: Database, id: number): void {
  execute(db, 'DELETE FROM archive WHERE id = ?', [id]);
}
