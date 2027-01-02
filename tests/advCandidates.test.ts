import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { RosterEntryDto } from '@/entities/cohort/model/dto';
import { advMemberCandidates } from '@/pages/attendance-internal-category/model/advCandidates';

test('advMemberCandidates keeps only members enrolled as ADV', () => {
  const roster = (['BASE', 'ADV', 'EXTRA'] as const).map(
    (kind, userId) =>
      ({ userId, name: kind, term: 26, track: 'ANALYSIS', kind }) as unknown as RosterEntryDto,
  );
  assert.deepEqual(advMemberCandidates(roster), [
    { id: 1, name: 'ADV', term: 26, track: 'ANALYSIS' },
  ]);
});
