import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftOf,
  draftWithInsertedWeek,
  draftWithoutWeek,
  duplicatedWeeks,
  isAlreadySaved,
  isChangedByOthers,
  isSameCurriculum,
  isSameSteps,
  stepsFromDraft,
} from '../src/pages/content-curriculum/model/curriculumSteps';

const input = (title: string, desc: string | null = null) => ({ title, desc });
const week = (step: number, title: string, desc = title) => ({ step, title, desc });

test('draftOf keeps desc, and marks a copied desc as following the title', () => {
  assert.deepEqual(draftOf([week(2, '둘', '설명'), week(9, '아홉')]), {
    2: input('둘', '설명'),
    9: input('아홉'),
  });
});

test('editing a title keeps its own desc and updates a copied desc', () => {
  const draft = draftOf([week(1, '하나', '설명'), week(2, '둘')]);
  assert.deepEqual(
    stepsFromDraft({
      1: { ...draft[1]!, title: '새 하나' },
      2: { ...draft[2]!, title: '새 둘' },
    }),
    [week(1, '새 하나', '설명'), week(2, '새 둘')],
  );
});

test('stepsFromDraft keeps filled weeks in step order and copies title to a new week', () => {
  assert.deepEqual(
    stepsFromDraft({ 9: input(' 아홉 '), 1: input('하나'), 3: input('  ', '설명'), 2: input('') }),
    [week(1, '하나'), week(9, '아홉')],
  );
});

test('draftWithInsertedWeek opens a blank week and moves desc with later weeks', () => {
  assert.deepEqual(draftWithInsertedWeek({ 7: input('칠'), 8: input('팔', '설명') }, 8), {
    7: input('칠'),
    8: input(''),
    9: input('팔', '설명'),
  });
});

test('draftWithoutWeek drops a week and pulls later weeks forward with desc', () => {
  assert.deepEqual(
    draftWithoutWeek({ 7: input('칠'), 8: input('', '버림'), 9: input('팔', '설명') }, 8),
    { 7: input('칠'), 8: input('팔', '설명') },
  );
});

test('duplicatedWeeks lists each repeated week once', () => {
  assert.deepEqual(duplicatedWeeks([week(1, 'a'), week(2, 'b')]), []);
  assert.deepEqual(duplicatedWeeks([week(3, 'a'), week(3, 'b'), week(3, 'c'), week(4, 'd')]), [3]);
});

test('isSameSteps ignores order but not title or desc', () => {
  assert.equal(isSameSteps([week(1, 'a'), week(2, 'b')], [week(2, 'b'), week(1, 'a')]), true);
  assert.equal(isSameSteps([week(1, 'a', '설명')], [week(1, 'a')]), false);
  assert.equal(isSameSteps([week(1, 'a')], []), false);
});

test('isSameCurriculum also compares id and existence', () => {
  const curriculum = { id: 1, track: 'ANALYSIS' as const, curriculum_steps: [week(1, 'a')] };
  assert.equal(isSameCurriculum(curriculum, { ...curriculum }), true);
  assert.equal(isSameCurriculum(curriculum, { ...curriculum, id: 2 }), false);
  assert.equal(isSameCurriculum(curriculum, null), false);
  assert.equal(isSameCurriculum(null, null), true);
});

const curriculumOf = (id: number, ...steps: ReturnType<typeof week>[]) => ({
  id,
  track: 'ANALYSIS' as const,
  curriculum_steps: steps,
});

test('isChangedByOthers accepts the opened value and the result of an unknown request', () => {
  const base = curriculumOf(1, week(1, 'a'));
  const sent = [week(1, 'b')];
  assert.equal(isChangedByOthers(base, base, []), false);
  assert.equal(isChangedByOthers(curriculumOf(1, ...sent), base, []), true);
  assert.equal(isChangedByOthers(curriculumOf(1, ...sent), base, [{ id: 1, steps: sent }]), false);
  // 등록은 보낼 때 id를 모르고, 삭제는 커리큘럼이 없어야 반영된 것이다.
  assert.equal(
    isChangedByOthers(curriculumOf(9, ...sent), null, [{ id: null, steps: sent }]),
    false,
  );
  assert.equal(isChangedByOthers(null, base, [{ id: 1, steps: [] }]), false);
  assert.equal(isChangedByOthers(null, base, [{ id: 1, steps: sent }]), true);
});

test('isChangedByOthers rejects a recreated curriculum with the same steps', () => {
  const sent = [week(1, 'b')];
  assert.equal(
    isChangedByOthers(curriculumOf(2, ...sent), curriculumOf(1, week(1, 'a')), [
      { id: 1, steps: sent },
    ]),
    true,
  );
});

test('isAlreadySaved does not skip the request while a different one is unresolved', () => {
  const latest = curriculumOf(1, week(1, 'a'));
  assert.equal(isAlreadySaved(latest, [week(1, 'a')], []), true);
  assert.equal(isAlreadySaved(latest, [week(1, 'b')], []), false);
  assert.equal(isAlreadySaved(latest, [week(1, 'a')], [{ id: 1, steps: [week(1, 'a')] }]), true);
  assert.equal(isAlreadySaved(latest, [week(1, 'a')], [{ id: 1, steps: [week(1, 'b')] }]), false);
  assert.equal(isAlreadySaved(null, [], []), true);
  assert.equal(isAlreadySaved(null, [], [{ id: 1, steps: [week(1, 'b')] }]), true);
  // 결과를 모르는 등록은 늦게 반영될 수 있어, 지울 것이 없어도 끝난 것으로 보지 않는다.
  assert.equal(isAlreadySaved(null, [], [{ id: null, steps: [week(1, 'b')] }]), false);
});
