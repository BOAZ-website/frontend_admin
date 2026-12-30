/**
 * 수정 화면의 주차별 입력값으로 서버에 보낼 주차 목록 전체를 만든다.
 * 백엔드는 부문의 주차 목록을 통째로 덮어쓰므로 화면이 저장할 때 목록 전체를 한 번에 보낸다.
 */
import type { Curriculum, CurriculumStep } from '@/entities/curriculum/model/types';

/** desc가 null이면 desc가 title을 따라간다(새 주차, 예전에 title을 복사해 둔 주차). */
export interface StepInput {
  title: string;
  desc: string | null;
}

/** 키는 주차 번호. 화면에서는 공식 사이트 주차 박스에 보이는 글자(title)만 고치고 desc는 그대로 들고 다닌다. */
export type StepDraft = Record<number, StepInput>;

/** 서버 주차 목록을 수정 화면 입력값으로 바꾼다. */
export function draftOf(steps: readonly CurriculumStep[]): StepDraft {
  return Object.fromEntries(
    steps.map(({ step, title, desc }) => [step, { title, desc: desc === title ? null : desc }]),
  );
}

/** 글자가 있는 주차만 주차 번호 순으로 돌려준다. 제목 칸이 비면 그 주차를 비운 것으로 본다. */
export function stepsFromDraft(draft: StepDraft): CurriculumStep[] {
  return Object.entries(draft)
    .map(([step, { title, desc }]) => ({ step: Number(step), title: title.trim(), desc }))
    .filter((item) => item.title)
    .sort((a, b) => a.step - b.step)
    .map(({ step, title, desc }) => ({ step, title, desc: desc ?? title }));
}

/** at 주차에 빈 칸을 끼워 넣고, at 이상인 주차 번호를 하나씩 뒤로 민다(방학세션 끝에 주차를 더할 때). */
export function draftWithInsertedWeek(draft: StepDraft, at: number): StepDraft {
  return Object.fromEntries([
    ...Object.entries(draft).map(([step, input]) => {
      const n = Number(step);
      return [n >= at ? n + 1 : n, input] as const;
    }),
    [at, { title: '', desc: null }] as const,
  ]);
}

/** at 주차를 빼고, 뒤 주차 번호를 하나씩 당긴다(실수로 더한 주차를 뺄 때). */
export function draftWithoutWeek(draft: StepDraft, at: number): StepDraft {
  return Object.fromEntries(
    Object.entries(draft)
      .filter(([step]) => Number(step) !== at)
      .map(([step, input]) => {
        const n = Number(step);
        return [n > at ? n - 1 : n, input] as const;
      }),
  );
}

/** 두 번 이상 나오는 주차 번호. 입력값은 주차 번호가 키라서 이런 목록을 고치면 하나만 남는다. */
export function duplicatedWeeks(steps: readonly CurriculumStep[]): number[] {
  const numbers = steps.map((item) => item.step);
  return [...new Set(numbers.filter((step, index) => numbers.indexOf(step) !== index))];
}

/** 순서와 상관없이 주차 번호·title·desc가 모두 같은지. */
export function isSameSteps(a: readonly CurriculumStep[], b: readonly CurriculumStep[]): boolean {
  const keyOf = (steps: readonly CurriculumStep[]) =>
    JSON.stringify(steps.map((item) => JSON.stringify([item.step, item.title, item.desc])).sort());
  return keyOf(a) === keyOf(b);
}

/** 같은 커리큘럼(없으면 둘 다 null)이고 주차 내용도 같은지. */
export function isSameCurriculum(a: Curriculum | null, b: Curriculum | null): boolean {
  return a?.id === b?.id && isSameSteps(a?.curriculum_steps ?? [], b?.curriculum_steps ?? []);
}

/** 보냈지만 결과를 알 수 없는 요청. id는 보낼 때의 커리큘럼(등록이면 null), 삭제는 steps가 비어 있다. */
export interface UnknownRequest {
  id: number | null;
  steps: readonly CurriculumStep[];
}

/** 서버 값이 이 요청이 반영된 결과인지. 같은 내용으로 다시 만들어진 다른 커리큘럼은 아니다. */
function isResultOf(latest: Curriculum | null, sent: UnknownRequest): boolean {
  if (sent.steps.length === 0 || latest === null) return sent.steps.length === 0 && latest === null;
  return (
    (sent.id === null || sent.id === latest.id) && isSameSteps(latest.curriculum_steps, sent.steps)
  );
}

/** 서버 값이 편집을 시작할 때 받은 값도, 앞서 내가 보낸 요청의 결과도 아니면 다른 관리자가 고친 것이다. */
export function isChangedByOthers(
  latest: Curriculum | null,
  base: Curriculum | null,
  unknown: readonly UnknownRequest[],
): boolean {
  return !isSameCurriculum(latest, base) && !unknown.some((sent) => isResultOf(latest, sent));
}

/**
 * 서버 값이 이미 보내려는 값과 같아 요청 없이 끝내도 되는지.
 * 내용이 다른 앞선 요청의 결과를 모르면, 늦게 반영돼 되돌아갈 수 있으므로 다시 보낸다.
 */
export function isAlreadySaved(
  latest: Curriculum | null,
  steps: readonly CurriculumStep[],
  unknown: readonly UnknownRequest[],
): boolean {
  return (
    isSameSteps(latest?.curriculum_steps ?? [], steps) &&
    unknown.every(
      (sent) =>
        isSameSteps(sent.steps, steps) ||
        // 이미 지워진 커리큘럼을 고치는 요청은 늦게 처리돼도 반영되지 않는다. 등록은 뒤늦게 반영될 수 있다.
        (latest === null && sent.id !== null),
    )
  );
}
