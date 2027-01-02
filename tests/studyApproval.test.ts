import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { StudySubmissionDetail } from '../src/entities/attendance/api/studySubmissionReviewApi';
import {
  changedRecordCountOf,
  directRecordCountOf,
  isSameApproval,
  needsApprovalReason,
  type SubmissionDetail,
} from '../src/pages/attendance-internal-category/model/studyApproval';

type ExistingRecord = StudySubmissionDetail['items'][number]['existing_record'];

const submissionOf = (
  records: readonly ExistingRecord[],
  overrides: Partial<StudySubmissionDetail> = {},
): StudySubmissionDetail => ({
  submission_id: 1,
  status: 'PENDING',
  is_reviewable: true,
  version: 1,
  group: { name: '스터디' },
  round_no: 1,
  held_on: '2026-07-06',
  submitted_by: null,
  submitted_at: '2026-07-06T00:00:00Z',
  is_late: false,
  direct_conflict_count: 0,
  items: records.map((existing_record, index) => ({
    item_id: index,
    enrollment_id: index,
    study_row: 'GENERAL',
    name: '홍길동',
    name_suffix: null,
    status: 'PRESENT',
    existing_record,
    has_direct_conflict: false,
  })),
  evidences: { photo: null, pdf: null },
  ...overrides,
});

const absent = { status: 'ABSENT_STUDY', source: 'SUBMISSION' } as const;
const shown = submissionOf([absent, null]);

test('증빙 주소만 새로 받았거나 항목 순서만 다르면 같은 승인이다', () => {
  const photo = {
    evidence_id: 1,
    content_type: 'image/png',
    file_size: 1,
    uploaded_at: '2026-07-06T09:00:00+09:00',
    url: 'https://example.com/new',
    url_expires_at: null,
    is_expired: false,
  };
  assert.equal(
    isSameApproval(shown, submissionOf([absent, null], { evidences: { photo, pdf: null } })),
    true,
  );
  assert.equal(isSameApproval(shown, { ...shown, items: shown.items.toReversed() }), true);
});

test('version이나 기존 기록의 유무, 상태, source가 바뀌면 다른 승인이다', () => {
  for (const latest of [
    submissionOf([absent, null], { version: 2 }),
    submissionOf([{ ...absent, status: 'PRESENT' }, null]),
    submissionOf([{ ...absent, source: 'DIRECT' }, null]),
    submissionOf([absent, absent]),
    submissionOf([null, null]),
  ])
    assert.equal(isSameApproval(shown, latest), false);
});

test('상태가 바뀌는 기존 기록만 세고 직접 입력 기록은 따로 센다', () => {
  const present = { status: 'PRESENT', source: 'DIRECT' } as const;
  const submission = submissionOf([absent, { ...absent, source: 'DIRECT' }, present, null]);
  assert.equal(changedRecordCountOf(submission), 2);
  assert.equal(directRecordCountOf(submission), 1);
  assert.equal(needsApprovalReason(submission), true);
  assert.equal(needsApprovalReason(submissionOf([present, null])), false);
});

test('지각 제출 사유는 스터디만 받는다', () => {
  const late = submissionOf([null], { is_late: true });
  const advLate: SubmissionDetail = {
    ...late,
    round_no: null,
    items: late.items.map((item) => ({
      ...item,
      study_row: null,
      status: 'PRESENT',
      existing_record: null,
    })),
    evidences: { photo: null, pdf: null },
  };
  assert.equal(needsApprovalReason(late), true);
  assert.equal(needsApprovalReason(advLate), false);
});
