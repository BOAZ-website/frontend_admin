/**
 * 임시 DB의 curriculum 테이블을 읽고 쓰는 함수. 임시 API(shared/api/mock/routes/curriculumRoutes.ts)만 부른다.
 */
import type { Database } from 'sql.js';

import { execute, queryAll } from '@/shared/db/createDatabase';

import type { Curriculum, CurriculumStep, CurriculumTrack } from '../model/types';

interface CurriculumRow extends Record<string, unknown> {
  id: number;
  track: CurriculumTrack;
  curriculum_steps: string;
}

const toCurriculum = (row: CurriculumRow): Curriculum => ({
  id: row.id,
  track: row.track,
  curriculum_steps: JSON.parse(row.curriculum_steps) as CurriculumStep[],
});

/** track이 없으면 전체(id 순)다. */
export function listCurriculums(db: Database, track?: CurriculumTrack): Curriculum[] {
  const rows = track
    ? queryAll<CurriculumRow>(db, 'SELECT * FROM curriculum WHERE track = ?', [track])
    : queryAll<CurriculumRow>(db, 'SELECT * FROM curriculum ORDER BY id');
  return rows.map(toCurriculum);
}

export function findCurriculum(db: Database, id: number): Curriculum | null {
  const [row] = queryAll<CurriculumRow>(db, 'SELECT * FROM curriculum WHERE id = ?', [id]);
  return row ? toCurriculum(row) : null;
}

export function insertCurriculum(
  db: Database,
  track: CurriculumTrack,
  steps: CurriculumStep[],
): Curriculum {
  execute(db, 'INSERT INTO curriculum (track, curriculum_steps) VALUES (?, ?)', [
    track,
    JSON.stringify(steps),
  ]);
  const [row] = queryAll<CurriculumRow>(db, 'SELECT * FROM curriculum WHERE track = ?', [track]);
  return toCurriculum(row);
}

export function updateCurriculumSteps(db: Database, id: number, steps: CurriculumStep[]): void {
  execute(db, 'UPDATE curriculum SET curriculum_steps = ? WHERE id = ?', [
    JSON.stringify(steps),
    id,
  ]);
}

export function deleteCurriculum(db: Database, id: number): void {
  execute(db, 'DELETE FROM curriculum WHERE id = ?', [id]);
}
