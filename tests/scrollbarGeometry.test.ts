/**
 * 떠 있는 스크롤 막대(FloatingScrollbars)의 막대 길이·위치 계산을 검사한다.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { thumbMetrics, thumbOffset } from '../src/shared/ui/scrollbar/scrollbarGeometry';
import {
  SCROLLBAR_EDGE_PX,
  SCROLLBAR_MIN_THUMB_PX,
  SCROLLBAR_THUMB_PX,
} from '../src/shared/ui/scrollbar/scrollbarStyles';

test('넘칠 내용이 없으면 막대를 숨긴다(null)', () => {
  assert.equal(thumbOffset(thumbMetrics(500, 500, 0, 0)), null);
});

test('맨 위에서는 길 시작, 맨 아래에서는 길 끝에 막대가 닿는다', () => {
  const top = thumbMetrics(500, 1000, 0, 49);
  assert.equal(thumbOffset(top), 49 + SCROLLBAR_EDGE_PX);
  const bottom = thumbMetrics(500, 1000, 500, 49);
  assert.equal(thumbOffset(bottom), 49 + SCROLLBAR_EDGE_PX + bottom.track - bottom.thumb);
  // 길은 머리 줄(49px)과 양 끝 여백, 다른 막대 두께만큼 짧다.
  assert.equal(top.track, 500 - 49 - 2 * SCROLLBAR_EDGE_PX - SCROLLBAR_THUMB_PX);
});

test('내용이 아주 길어도 막대는 가장 작은 길이보다 짧아지지 않는다', () => {
  assert.equal(thumbMetrics(300, 1_000_000, 0, 0).thumb, SCROLLBAR_MIN_THUMB_PX);
});
