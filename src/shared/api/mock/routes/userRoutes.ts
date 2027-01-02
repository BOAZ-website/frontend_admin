/**
 * 회원(member) API. 반기 출결 명단 기준으로 이름을 검증한다.
 */
import { listSelectableSemesterUsers } from '@/entities/user/api/usersRepository';

import { resolveSemester } from '../queries';
import type { MockRoute } from '../router';

export const userRoutes: MockRoute[] = [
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
