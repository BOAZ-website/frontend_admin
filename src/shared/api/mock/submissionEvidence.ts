/** 그룹장 제출의 시각과 증빙 파일. 스터디(ATT-44~46·70·71)와 ADV(ATT-44~46·68·69)가 같이 쓴다. */
import type { Database } from 'sql.js';

import { execute, queryAll } from '@/shared/db/createDatabase';
import { nowKst, todayKst } from '@/shared/lib/clock';

import { ApiError } from './router';
import type { Body } from './validate';

/** 제출 주차가 끝난 다음 날부터 낸 제출인지(한국 시간, ATT-44). */
export const isLateSubmission = (submittedAt: string, weekEnd: string): boolean =>
  new Date(new Date(submittedAt).getTime() + 9 * 3600000).toISOString().slice(0, 10) > weekEnd;

/** 한국 시각 ISO 문자열(`+09:00`). 명세의 일시 칸 형식이다. */
export const kstIso = (time: number) =>
  `${new Date(time + 9 * 3_600_000).toISOString().slice(0, 19)}+09:00`;

/** 제출 시각. 마감 판정(todayKst)과 같은 시계를 써야 개발용 기준 날짜에서도 지각 판정이 맞는다. */
export const submittedAtNow = (): string => `${nowKst()}+09:00`;

/** 증빙 보관 기간(ATT-45 설계요약 기본안 6개월). 지나면 파일이 없는 것으로 본다. */
const EVIDENCE_RETENTION_MONTHS = 6;
export const EVIDENCE_URL_TTL_MS = 300_000;

export function isEvidenceExpired(createdAt: string): boolean {
  const limit = new Date(`${todayKst()}T00:00:00Z`);
  const day = limit.getUTCDate();
  // 6개월 전 달에 같은 날짜가 없으면(8월 31일 → 2월) 그 달 말일로 맞춘다. 0일은 전달 말일이다.
  limit.setUTCMonth(limit.getUTCMonth() - EVIDENCE_RETENTION_MONTHS, 1);
  const lastDay = new Date(Date.UTC(limit.getUTCFullYear(), limit.getUTCMonth() + 1, 0));
  limit.setUTCDate(Math.min(day, lastDay.getUTCDate()));
  // created_at은 UTC(SQLite CURRENT_TIMESTAMP)라 한국 날짜로 바꿔 비교한다.
  const createdKst = new Date(Date.parse(`${createdAt.replace(' ', 'T')}Z`) + 9 * 3600000);
  return createdKst.toISOString().slice(0, 10) < limit.toISOString().slice(0, 10);
}

export function evidenceOf(db: Database, submissionId: number | null) {
  const evidence = submissionId
    ? queryAll<{
        evidence_id: number;
        evidence_type: 'PHOTO' | 'PDF';
        content_type: string;
        file_size: number;
        url: string;
        created_at: string;
      }>(
        db,
        `SELECT id AS evidence_id,evidence_type,content_type,file_size,s3_key AS url,created_at
    FROM submission_evidence WHERE submission_id = ? AND replaced_at IS NULL`,
        [submissionId],
      )
    : [];
  const of = (type: 'PHOTO' | 'PDF') => {
    const item = evidence.find((e) => e.evidence_type === type);
    if (!item) return null;
    // 보관 기간이 지나면 오류 없이 url을 비우고 is_expired로 알린다(ATT-44).
    const is_expired = isEvidenceExpired(item.created_at);
    return {
      evidence_id: item.evidence_id,
      content_type: item.content_type,
      file_size: item.file_size,
      uploaded_at: kstIso(Date.parse(`${item.created_at.replace(' ', 'T')}Z`)),
      url: is_expired ? null : item.url,
      url_expires_at: is_expired ? null : kstIso(Date.now() + EVIDENCE_URL_TTL_MS),
      is_expired,
    };
  };
  return { photo: of('PHOTO'), pdf: of('PDF') };
}

type EvidenceType = 'PHOTO' | 'PDF';
type EvidenceFile = readonly [EvidenceType, Body];

const FILE_TYPES: Readonly<Record<EvidenceType, readonly string[]>> = {
  PHOTO: ['image/jpeg', 'image/png', 'image/webp'],
  PDF: ['application/pdf'],
};
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 6 * 1024 * 1024;

/** 보낸 파일의 형식과 크기를 확인한다. 보내지 않은 파일(null)은 뺀다. */
export function evidenceFilesOf(photo: Body | null, pdf: Body | null): EvidenceFile[] {
  const files: EvidenceFile[] = [];
  if (photo) files.push(['PHOTO', photo]);
  if (pdf) files.push(['PDF', pdf]);
  const message = '증빙 파일 형식이나 크기가 올바르지 않습니다.';
  let bytes = 0;
  for (const [kind, file] of files) {
    // 크기를 형식보다 먼저 본다(ATT-69).
    if (typeof file.size === 'number' && file.size > MAX_FILE_BYTES)
      throw new ApiError(400, 'FILE_SIZE_EXCEEDED', message);
    if (
      typeof file.type !== 'string' ||
      !FILE_TYPES[kind].includes(file.type) ||
      typeof file.dataUrl !== 'string'
    )
      throw new ApiError(400, 'INVALID_FILE_TYPE', message);
    if (typeof file.size !== 'number' || file.size < 0)
      throw new ApiError(400, 'INVALID_INPUT_VALUE', message);
    bytes += file.size;
  }
  if (bytes > MAX_TOTAL_BYTES)
    throw new ApiError(400, 'FILE_SIZE_EXCEEDED', '요청 파일 합계는 6MB 이하여야 합니다.');
  return files;
}

/** 보낸 종류의 파일만 바꾼다. 예전 파일은 replaced_at을 채워 남긴다. */
export function saveEvidences(
  db: Database,
  submissionId: number,
  files: readonly EvidenceFile[],
  now: string,
): void {
  for (const [kind, file] of files) {
    execute(
      db,
      'UPDATE submission_evidence SET replaced_at=? WHERE submission_id=? AND evidence_type=? AND replaced_at IS NULL',
      [now, submissionId, kind],
    );
    execute(
      db,
      'INSERT INTO submission_evidence(submission_id,evidence_type,s3_key,content_type,file_size) VALUES (?,?,?,?,?)',
      [submissionId, kind, String(file.dataUrl), String(file.type), Number(file.size)],
    );
  }
}

export function submissionActor(
  snapshot: string | null,
): { admin_id: number; name: string } | null {
  return snapshot === null ? null : (JSON.parse(snapshot) as { admin_id: number; name: string });
}
