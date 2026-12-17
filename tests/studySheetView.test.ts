import assert from 'node:assert/strict';
import test from 'node:test';

import type { StudySheet } from '../src/entities/attendance/api/studyAttendanceApi';
import { getStudyCell } from '../src/entities/study-team/model/db';
import { buildStudyAttendance } from '../src/pages/attendance-internal-category/model/studyView';

test('회차·회원·멘멘/친바별 사유를 비고로 구분하고 빈 사유는 빈칸으로 둔다', () => {
  const round = (round_no: number): StudySheet['rounds'][number] => ({
    round_no,
    held_on: null,
    can_direct_edit: false,
    is_closed: false,
    display_status: 'CONFIRMED',
    submission: { submission_id: null },
    cells: [
      {
        enrollment_id: 11,
        study_row: 'MENMEN',
        record: null,
        effective_status: 'PRESENT',
        reason: `${round_no}회차 멘멘 정정 사유`,
      },
      {
        enrollment_id: 11,
        study_row: 'CHINBA',
        record: null,
        effective_status: 'ABSENT_STUDY',
        reason: '친바 정정 사유',
      },
      {
        enrollment_id: 12,
        study_row: 'GENERAL',
        record: null,
        effective_status: null,
        reason: null,
      },
    ],
  });
  const attendance = buildStudyAttendance({ rounds: [round(1), round(2)] }, 5);
  assert.deepEqual(getStudyCell(attendance, '5', 1, '11:멘멘'), {
    status: 'present',
    memo: '1회차 멘멘 정정 사유',
  });
  assert.deepEqual(getStudyCell(attendance, '5', 2, '11:멘멘'), {
    status: 'present',
    memo: '2회차 멘멘 정정 사유',
  });
  assert.deepEqual(getStudyCell(attendance, '5', 1, '11:친바'), {
    status: 'absent',
    memo: '친바 정정 사유',
  });
  assert.deepEqual(getStudyCell(attendance, '5', 1, '12'), { status: 'unmarked', memo: '' });
});
