import assert from 'node:assert/strict';
import test from 'node:test';

import {
  stepsFromTitles,
  titlesOf,
  titlesWithInsertedWeek,
  titlesWithoutWeek,
} from '../src/pages/content-curriculum/model/curriculumSteps';

test('titlesOf keys titles by step', () => {
  assert.deepEqual(
    titlesOf([
      { step: 2, title: '둘', desc: '2' },
      { step: 9, title: '아홉', desc: '9' },
    ]),
    { 2: '둘', 9: '아홉' },
  );
});

test('stepsFromTitles keeps filled weeks in step order and copies title to desc', () => {
  assert.deepEqual(stepsFromTitles({ 9: ' 아홉 ', 1: '하나', 3: '  ', 2: '' }), [
    { step: 1, title: '하나', desc: '하나' },
    { step: 9, title: '아홉', desc: '아홉' },
  ]);
});

test('stepsFromTitles returns an empty list when every week is blank', () => {
  assert.deepEqual(stepsFromTitles({ 1: ' ', 8: '' }), []);
});

test('titlesWithInsertedWeek opens a blank week and pushes later weeks back', () => {
  assert.deepEqual(titlesWithInsertedWeek({ 7: '칠', 8: '팔', 9: '구' }, 8), {
    7: '칠',
    8: '',
    9: '팔',
    10: '구',
  });
});

test('titlesWithoutWeek drops a week and pulls later weeks forward', () => {
  assert.deepEqual(titlesWithoutWeek({ 7: '칠', 8: '', 9: '팔', 10: '구' }, 8), {
    7: '칠',
    8: '팔',
    9: '구',
  });
});
