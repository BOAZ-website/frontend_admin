/**
 * 개발용 패널 위치(#290): 끌어 놓은 곳에서 가장 가까운 화면 모서리로 붙는다.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { nearestCorner, nextCorner, panelCornerOf } from '../src/shared/api/mock/devPanelCorner';

test('놓은 점이 있는 화면 4분면의 모서리로 붙는다', () => {
  assert.equal(nearestCorner(10, 10, 1000, 800), 'top-left');
  assert.equal(nearestCorner(990, 10, 1000, 800), 'top-right');
  assert.equal(nearestCorner(10, 790, 1000, 800), 'bottom-left');
  assert.equal(nearestCorner(990, 790, 1000, 800), 'bottom-right');
  // 정가운데는 오른쪽 아래(기본 위치)로 본다.
  assert.equal(nearestCorner(500, 400, 1000, 800), 'bottom-right');
});

test('저장값이 모르는 값이면 오른쪽 아래, 키보드 옮기기는 시계 방향으로 돈다', () => {
  assert.equal(panelCornerOf(null), 'bottom-right');
  assert.equal(panelCornerOf('middle'), 'bottom-right');
  assert.equal(panelCornerOf('top-left'), 'top-left');
  assert.equal(nextCorner('top-left'), 'top-right');
  assert.equal(nextCorner('bottom-left'), 'top-left');
});
