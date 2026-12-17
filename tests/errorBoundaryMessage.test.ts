import assert from 'node:assert/strict';
import test from 'node:test';

import { boundaryAlertText } from '../src/app/errorBoundaryMessage';

test('처음 알림과 되풀이 알림 모두 오류 이름을 보이고 오류 메시지는 넣지 않는다', () => {
  const error = new TypeError('secret-detail');
  for (const isRepeated of [false, true]) {
    const text = boundaryAlertText(error, isRepeated);
    assert.ok(text.endsWith('\n\n오류: TypeError'));
    assert.ok(!text.includes('secret-detail'));
  }
});

test('되풀이 알림은 확인을 누르면 새로고침한다고 알린다', () => {
  assert.ok(boundaryAlertText(new Error('x'), true).includes('확인을 누르면 새로고침합니다'));
  assert.ok(!boundaryAlertText(new Error('x'), false).includes('확인을 누르면 새로고침합니다'));
});

test('Error가 아닌 값이 던져져도 이름만 보인다', () => {
  assert.equal(boundaryAlertText('문자열 오류', false).split('\n\n').pop(), '오류: Error');
});
