/**
 * 출결 화면이 쓰는 옛 반기 주차 API. 반기 목록과 반기 관리는 명세 경로의 api/seasonApi.ts를 쓴다.
 * shortcut: 출결 기록이 옛 16주(weeks 표)에 묶여 있어 명세 주차(ATT-08)로 바꾸지 못한다. 출결 화면 전체를 반기 주차로 옮길 때 이 파일과 옛 경로를 지운다.
 */
import { api } from '@/shared/api/client';

import type { SemesterWeekDto } from '../model/dto';

const semesterPath = (semester: string) => `/api/v1/semesters/${encodeURIComponent(semester)}`;

/** 반기의 주차별 진행 상태(종료·진행 중·진행 예정)와 날짜. */
export function fetchSemesterWeeks(semester: string): Promise<SemesterWeekDto[]> {
  return api.get(`${semesterPath(semester)}/weeks`);
}
