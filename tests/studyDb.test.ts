import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyAttendanceChange,
  createStudyRecords,
  getStudyCell,
  studyDisplayName,
} from '../src/entities/study-team/model/db';
import type { StudyTeamInfo } from '../src/entities/study-team/model/types';
import type { UserProfile } from '../src/entities/user/model/types';

const users: UserProfile[] = [
  { id: 'u1', name: '남민서', term: 26, track: 'ANALYSIS' },
  { id: 'u2', name: '문지훈', term: 27, track: 'VISUALIZATION' },
];

const team = (teamName: string, extra: Partial<StudyTeamInfo> = {}): StudyTeamInfo => ({
  id: teamName,
  teamName,
  studyName: teamName,
  leaderName: '',
  category: '',
  schedule: '',
  studyType: '방학 스터디',
  createdAt: '2026-01-01',
  ...extra,
});

test('만든 스터디의 팀 이름은 입력한 그대로다', () => {
  const { team: created } = createStudyRecords({
    id: 's0',
    name: '  입력 그대로 스터디 (2)',
    studyKind: 'GENERAL',
    track: 'ANALYSIS',
    isVacation: true,
    leaderName: null,
    members: [],
  });
  assert.equal(created.teamName, '  입력 그대로 스터디 (2)');
  assert.equal(created.studyName, created.teamName);
  assert.equal(created.track, 'ANALYSIS');
});

test('출결 기록은 이름이 아니라 팀 id로 만든다(같은 이름도 부문이 다르면 따로 기록된다)', () => {
  const make = (id: string, track: string) =>
    createStudyRecords({
      id,
      name: '테라폼 스터디',
      studyKind: 'GENERAL',
      track,
      isVacation: true,
      leaderName: null,
      members: users,
    });
  const a = make('s_analysis', 'ANALYSIS');
  const b = make('s_engineering', 'ENGINEERING');
  assert.ok('w1|study|s_analysis' in a.attendance);
  assert.ok('w1|study|s_engineering' in b.attendance);
  assert.equal('w1|study|테라폼 스터디' in a.attendance, false);
});

test('멘멘 스터디는 멤버마다 멘멘/친바 키를 1~8주차에 미정으로 만든다', () => {
  const {
    team: created,
    members,
    attendance,
  } = createStudyRecords(
    {
      id: 's1',
      name: '논문',
      studyKind: 'MENTORING',
      track: 'ANALYSIS',
      isVacation: true,
      leaderName: '남민서',
      members: users,
    },
    '2026-08-01',
  );
  assert.equal(created.studyType, '방학 스터디');
  assert.equal(members.length, 2);
  assert.equal(Object.keys(attendance).length, 8);
  assert.equal(getStudyCell(attendance, 's1', 8, `${members[0].id}:친바`)?.status, 'unmarked');
  assert.equal('w9|study|s1' in attendance, false);
});

test('일반 스터디는 멤버 키만 만든다', () => {
  const { members, attendance } = createStudyRecords({
    id: 's2',
    name: '일반',
    studyKind: 'GENERAL',
    track: 'VISUALIZATION',
    isVacation: false,
    leaderName: null,
    members: users,
  });
  assert.equal(getStudyCell(attendance, 's2', 1, `${members[0].id}:멘멘`), undefined);
  assert.equal(getStudyCell(attendance, 's2', 1, members[0].id)?.status, 'unmarked');
});

test('출결 변경은 새 객체를 돌려주고 원본은 바꾸지 않는다', () => {
  const { members, attendance } = createStudyRecords({
    id: 's3',
    name: '스터디',
    studyKind: 'GENERAL',
    track: 'ANALYSIS',
    isVacation: true,
    leaderName: null,
    members: users,
  });
  const next = applyAttendanceChange(attendance, {
    teamId: 's3',
    weekNum: 2,
    memberKey: members[0].id,
    status: 'present',
    memo: '정상',
  });
  assert.equal(getStudyCell(next, 's3', 2, members[0].id)?.status, 'present');
  assert.equal(getStudyCell(next, 's3', 2, members[0].id)?.memo, '정상');
  assert.equal(getStudyCell(attendance, 's3', 2, members[0].id)?.status, 'unmarked');
});

test('없는 주차 레코드에 대한 변경은 무시한다', () => {
  const next = applyAttendanceChange(
    {},
    { teamId: 'X', weekNum: 1, memberKey: 'm', status: 'present' },
  );
  assert.deepEqual(next, {});
});

test('팀 카드 제목은 설정한 스터디 이름이고, 없으면 팀 이름이다', () => {
  assert.equal(studyDisplayName(team('A팀', { studyName: '논문 리뷰' })), '논문 리뷰');
  assert.equal(studyDisplayName(team('A팀', { studyName: '' })), 'A팀');
});
