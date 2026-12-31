import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getCurrentTrackLabel,
  getTrackFilterLabel,
  getTrackEditLabel,
  getTrackFullLabel,
  getTrackLabel,
  groupByTrack,
  toTrackCode,
  trackLabelOf,
} from '../src/entities/track/model/track';

test('calls the analysis track AI from term 28 and 분석 before it', () => {
  assert.equal(getTrackLabel('ANALYSIS', 27), '분석');
  assert.equal(getTrackLabel('ANALYSIS', 28), 'AI');
  assert.equal(getTrackLabel('ANALYSIS', 0), '분석');
  assert.equal(getTrackLabel('ANALYSIS', null), '분석');
  assert.equal(getTrackLabel('VISUALIZATION', 28), '시각화');
  assert.equal(getTrackFullLabel('ANALYSIS', 27), '데이터 분석');
  assert.equal(getTrackFullLabel('ANALYSIS', 28), 'AI');
  assert.equal(getTrackFullLabel('ENGINEERING', 28), '데이터 엔지니어링');
});

test('names edit dropdown tracks by the typed term and uses AI before a term is typed', () => {
  assert.equal(getTrackEditLabel('ANALYSIS', null), 'AI');
  assert.equal(getTrackEditLabel('ANALYSIS', 27), '분석');
  assert.equal(getTrackEditLabel('ANALYSIS', 0), '분석');
  assert.equal(getTrackEditLabel('ANALYSIS', 28), 'AI');
  assert.equal(getTrackEditLabel('ENGINEERING', null), '엔지니어링');
});

test('uses AI on current screens and on mixed-term filters', () => {
  assert.equal(getCurrentTrackLabel('ANALYSIS'), 'AI');
  assert.equal(getTrackFilterLabel('ANALYSIS'), 'AI');
  assert.equal(getTrackFilterLabel('ENGINEERING'), '엔지니어링');
});

test('reads track codes and rejects Korean names', () => {
  assert.equal(toTrackCode('ANALYSIS'), 'ANALYSIS');
  assert.equal(toTrackCode('시각화'), null);
  assert.equal(toTrackCode('ALL'), null);
  assert.equal(toTrackCode('constructor'), null);
  assert.equal(toTrackCode(''), null);
});

test('labels a member track by the member term', () => {
  assert.equal(trackLabelOf('ANALYSIS', 28), 'AI');
  assert.equal(trackLabelOf('ANALYSIS', 27), '분석');
  assert.equal(trackLabelOf('ALL', 28), '전부문');
  assert.equal(trackLabelOf('NEW_TRACK', 28), 'NEW_TRACK');
  assert.equal(trackLabelOf(null, 28), null);
});

test('shows a value that is not a track code as it is, whatever the term', () => {
  assert.equal(trackLabelOf('분석', 28), '분석');
});

test('groups items in track order, keeps empty tracks and drops items without a track', () => {
  const items = [
    { name: 'A조', track: 'ENGINEERING' },
    { name: 'B조', track: 'ANALYSIS' },
    { name: 'A조', track: 'ANALYSIS' },
    { name: 'SQL', track: null },
  ];
  assert.deepEqual(groupByTrack(items), [
    { track: 'ANALYSIS', items: [items[1], items[2]] },
    { track: 'VISUALIZATION', items: [] },
    { track: 'ENGINEERING', items: [items[0]] },
  ]);
});
