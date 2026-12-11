import assert from 'node:assert/strict';
import test from 'node:test';

import type { AttendeeRecord } from '../src/entities/event/model/types';
import {
  trackAnswerOf,
  trackFieldText,
  trackWordIn,
} from '../src/pages/attendance-events/model/eventTrack';

const attendee = (
  term: number | undefined,
  customAnswers: Record<string, string>,
): AttendeeRecord => ({
  id: 'a1',
  eventId: 'e1',
  isExternal: true,
  name: '홍길동',
  affiliation: '',
  term,
  email: '',
  phone: '',
  status: 'present',
  checkedInAt: '',
  customAnswers,
});

test('finds AI in an affiliation only right after a cohort', () => {
  assert.equal(trackWordIn('BOAZ 28기 AI'), 'AI');
  assert.equal(trackWordIn('LG AI연구원'), '');
  assert.equal(trackWordIn('업스테이지 AI Lab'), '');
  assert.equal(trackWordIn('KAIST'), '');
  assert.equal(trackWordIn('27기 시각화'), '시각화');
});

test('shows a track code in a track column by the cohort name', () => {
  assert.equal(trackFieldText('ANALYSIS', 28), 'AI');
  assert.equal(trackFieldText('analysis', 27), '분석');
  assert.equal(trackFieldText('ENGINEERING', 27), '엔지니어링');
  assert.equal(trackFieldText('머신러닝', 28), '머신러닝');
});

test('reads a track answer from 부문, then 트랙·분야 columns, as a cohort name', () => {
  assert.equal(trackAnswerOf(attendee(28, { 부문: 'ANALYSIS' })), 'AI');
  assert.equal(trackAnswerOf(attendee(27, { 트랙: '엔지니어링' })), '엔지니어링');
  assert.equal(trackAnswerOf(attendee(undefined, { 부문: 'AI' })), 'AI');
});

test('skips 분야 answers that are not a track so the affiliation is used instead', () => {
  assert.equal(trackAnswerOf(attendee(27, { '관심 분야': '머신러닝' })), '');
  assert.equal(trackAnswerOf(attendee(27, { '관심 분야': '머신러닝', 트랙: '시각화' })), '시각화');
});

test('reads 부문·트랙 columns before 분야 columns whatever the column order', () => {
  const visual = { '관심 분야': '웹 개발', 트랙: 'VISUALIZATION' };
  assert.equal(trackAnswerOf(attendee(28, visual)), '시각화');
  assert.equal(
    trackAnswerOf(attendee(28, { 트랙: 'VISUALIZATION', '관심 분야': '웹 개발' })),
    '시각화',
  );
});

test('takes a 분야 answer only when the whole value is a track', () => {
  assert.equal(trackAnswerOf(attendee(28, { '관심 분야': 'AI 반도체' })), '');
  assert.equal(trackAnswerOf(attendee(28, { '관심 분야': '생성형 AI 개발' })), '');
  assert.equal(trackAnswerOf(attendee(27, { 분야: '시각화' })), '시각화');
  assert.equal(trackAnswerOf(attendee(28, { 분야: 'ANALYSIS' })), 'AI');
});
