import type { SemesterDto } from '@/entities/cohort/model/dto';
import type { TeamGroup } from '@/entities/study-team/model/dto';

/** 화면이 쓰는 기수(ADV는 ADV 기수) → 반기. 팀 만들기는 이 표의 반기에 만든다. */
export function semestersByViewCohort(
  semesters: readonly SemesterDto[],
  group: TeamGroup,
): Record<number, SemesterDto> {
  return Object.fromEntries(
    semesters.flatMap((semester) => {
      const key = group === 'ADV' ? semester.advTerm : semester.cohort;
      return key === null ? [] : [[key, semester]];
    }),
  );
}
