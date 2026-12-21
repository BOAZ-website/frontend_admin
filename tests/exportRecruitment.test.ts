import assert from 'node:assert/strict';
import test from 'node:test';
import { selectExportRecruitment } from '../src/pages/recruiting-manage/model/exportRecruitment';
import type { Recruitment } from '../src/entities/recruitment/model/types';

const current: Recruitment = {
  recruitment_id: 28,
  term: 28,
  start_date: '2026-11-01T00:00:00',
  end_date: '2026-11-30T23:59:59',
  schedule: [],
  is_active: false,
};
const future: Recruitment = {
  ...current,
  recruitment_id: 29,
  term: 29,
  start_date: '2027-01-01T00:00:00',
  end_date: '2027-01-31T23:59:59',
};

test('다음 기수 공고가 목록 첫 번째여도 이미 모집한 기수를 내보낸다', () => {
  const list = [future, current];
  assert.equal(selectExportRecruitment(list, '2026-12-21T00:00:00')?.recruitment_id, 28);
  assert.deepEqual(
    list.map((item) => item.term),
    [29, 28],
  );
});

test('선택한 공고 ID와 기수가 함께 유지되고 접수 시작 전에는 대상을 만들지 않는다', () => {
  assert.equal(selectExportRecruitment([future], '2026-12-21T00:00:00'), null);
  assert.equal(selectExportRecruitment([], '2026-12-21T00:00:00'), null);
  assert.equal(
    selectExportRecruitment([future, current], '2027-01-01T00:00:00')?.recruitment_id,
    29,
  );
});
