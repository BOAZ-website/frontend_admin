/**
 * 회원(member) API. 반기 출결 명단 기준의 회원 검색·이름 검증(팀원·팀장 선택)을 내려준다.
 */
import { listSelectableSemesterUsers } from '@/entities/user/api/usersRepository';

import { resolveSemester } from '../queries';
import type { MockRoute } from '../router';
import { parsePositiveInt } from '../validate';

export const userRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: '/api/v1/users',
    summary:
      '회원 목록·검색(팀장·팀원·트랙원 선택). 반기 명단 중 활동 중인 회원만 준다. name은 정확히, keyword는 이름 일부로 찾는다',
    handler: ({ db, query }) => {
      const semester = resolveSemester(db, query.get('semester'));
      const name = query.get('name')?.trim();
      const keyword = query.get('keyword')?.trim();
      const term = parsePositiveInt(query.get('term'), 'term');
      const track = query.get('track')?.trim();
      return listSelectableSemesterUsers(db, semester.cohort).filter(
        (user) =>
          (!name || user.name === name) &&
          (!keyword || user.name.includes(keyword)) &&
          (term === undefined || user.term === term) &&
          (!track || user.track === track),
      );
    },
  },
  {
    method: 'GET',
    pattern: '/api/v1/users/verify',
    summary: '등록된 회원인지 이름으로 검증(동명이인이면 후보를 모두 돌려준다)',
    handler: ({ db, query }) => {
      const semester = resolveSemester(db, query.get('semester'));
      const name = query.get('name')?.trim() ?? '';
      const matches = name
        ? listSelectableSemesterUsers(db, semester.cohort).filter((user) => user.name === name)
        : [];
      return { name, registered: matches.length > 0, matches };
    },
  },
];
