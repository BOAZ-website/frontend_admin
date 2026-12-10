/**
 * 수정 화면의 주차별 입력값으로 서버에 보낼 주차 목록 전체를 만든다.
 * 백엔드는 부문의 주차 목록을 통째로 덮어쓰므로 화면이 저장할 때 목록 전체를 한 번에 보낸다.
 */
import type { CurriculumStep } from '@/entities/curriculum/model/types';

/** 키는 주차 번호, 값은 공식 사이트 주차 박스에 보이는 글자(title)다. */
export type StepTitles = Record<number, string>;

/** 서버 주차 목록을 수정 화면 입력값으로 바꾼다. */
export function titlesOf(steps: readonly CurriculumStep[]): StepTitles {
  return Object.fromEntries(steps.map((item) => [item.step, item.title]));
}

/** 글자가 있는 주차만 주차 번호 순으로 돌려준다. 빈 칸은 그 주차를 비운 것으로 본다. */
export function stepsFromTitles(titles: StepTitles): CurriculumStep[] {
  return Object.entries(titles)
    .map(([step, raw]) => ({ step: Number(step), title: raw.trim() }))
    .filter((item) => item.title)
    .sort((a, b) => a.step - b.step)
    .map(({ step, title }) => ({
      step,
      title,
      // shortcut: 백엔드가 desc를 빈 글자로 받지 않아(@NotBlank) 제목을 복사한다. desc가 선택 항목이 되면 지운다.
      desc: title,
    }));
}

/** at 주차에 빈 칸을 끼워 넣고, at 이상인 주차 번호를 하나씩 뒤로 민다(방학세션 끝에 주차를 더할 때). */
export function titlesWithInsertedWeek(titles: StepTitles, at: number): StepTitles {
  return Object.fromEntries([
    ...Object.entries(titles).map(([step, title]) => {
      const n = Number(step);
      return [n >= at ? n + 1 : n, title] as const;
    }),
    [at, ''] as const,
  ]);
}

/** at 주차를 빼고, 뒤 주차 번호를 하나씩 당긴다(실수로 더한 주차를 뺄 때). */
export function titlesWithoutWeek(titles: StepTitles, at: number): StepTitles {
  return Object.fromEntries(
    Object.entries(titles)
      .filter(([step]) => Number(step) !== at)
      .map(([step, title]) => {
        const n = Number(step);
        return [n > at ? n - 1 : n, title] as const;
      }),
  );
}
