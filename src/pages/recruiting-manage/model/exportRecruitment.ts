import type { Recruitment } from '@/entities/recruitment/model/types';

/** 아직 접수를 시작하지 않은 다음 기수 공고를 자동으로 내보내지 않는다. */
export function selectExportRecruitment(
  recruitments: readonly Recruitment[],
  now: string,
): Recruitment | null {
  return (
    recruitments
      .filter((item) => item.start_date <= now)
      .sort((a, b) => b.start_date.localeCompare(a.start_date) || b.term - a.term)[0] ?? null
  );
}
