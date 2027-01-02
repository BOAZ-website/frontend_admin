import assert from 'node:assert/strict';
import test from 'node:test';

import { baseTeamId, studyDisplayName } from '../src/entities/study-team/model/db';

test('팀 카드 제목은 설정한 스터디 이름이고, 없으면 팀 이름이다', () => {
  assert.equal(studyDisplayName({ teamName: 'A팀', studyName: '논문 리뷰' }), '논문 리뷰');
  assert.equal(studyDisplayName({ teamName: 'A팀', studyName: '' }), 'A팀');
});

test('BASE 트랙 id는 기수와 트랙으로 정해진다', () => {
  assert.equal(baseTeamId(27, 'ANALYSIS'), 'base_27_analysis');
  assert.equal(baseTeamId(26, 'ENGINEERING'), 'base_26_eng');
});
