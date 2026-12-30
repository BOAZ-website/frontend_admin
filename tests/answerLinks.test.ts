import assert from 'node:assert/strict';
import test from 'node:test';

import { splitAnswerLinks } from '../src/pages/recruiting-evaluation/model/answerLinks';

// 서류 평가 앱 answerLinks.test.ts의 사례에 경로·쿼리의 한글과 중첩 주소를 더했다. 조각을 이으면 원문과 같고, http·https 주소만 링크가 된다.
const CASES: [string, string[]][] = [
  ['', []],
  ['일반 답변\n둘째 줄', []],
  ['https://example.com', ['https://example.com']],
  ['자료:https://example.com', ['https://example.com']],
  ['HTTP://example.com HTTPS://example.org', ['HTTP://example.com', 'HTTPS://example.org']],
  ['참고(https://example.com/a_(b)). 다음', ['https://example.com/a_(b)']],
  [
    '[https://example.com/a] {https://example.org/b}',
    ['https://example.com/a', 'https://example.org/b'],
  ],
  [
    '주소: https://example.com/a,\nhttps://example.org/b!',
    ['https://example.com/a', 'https://example.org/b'],
  ],
  ['https://example.com/?q=a%20b&lang=ko#work', ['https://example.com/?q=a%20b&lang=ko#work']],
  ['https://예시.한국', ['https://예시.한국']],
  ['블로그 https://example.com/blog에 회고를', ['https://example.com/blog']],
  ['깃허브(https://github.com/boaz)에 올렸습니다', ['https://github.com/boaz']],
  ['“https://example.org/quoted”', ['https://example.org/quoted']],
  ['https://example.com/path…', ['https://example.com/path']],
  ['https://example.com에 올렸습니다', ['https://example.com']],
  ['https://example.com/?q=경험', ['https://example.com/?q=경험']],
  ['https://example.com/#경험', ['https://example.com/#경험']],
  ['https://example.com/경험', ['https://example.com/경험']],
  ['https://example.com/%EA%B2%BD%ED%97%98', ['https://example.com/%EA%B2%BD%ED%97%98']],
  ['https://example.org/작품집/2024회고.pdf 참고', ['https://example.org/작품집/2024회고.pdf']],
  ['https://example.org/2024회고', ['https://example.org/2024회고']],
  ['https://example.com/blog에서도, 확인', ['https://example.com/blog']],
  ['https://example.com/blog입니다.', ['https://example.com/blog']],
  ['https://example.com/에 올림', ['https://example.com/']],
  [
    'https://example.com/go?url=https://b.com/a?q=경험&x=1',
    ['https://example.com/go?url=https://b.com/a?q=경험&x=1'],
  ],
  [
    'https://web.archive.org/web/2024/https://b.com',
    ['https://web.archive.org/web/2024/https://b.com'],
  ],
  ['https://a.com/x,https://b.com', ['https://a.com/x', 'https://b.com']],
  ['https://a.com/x，https://b.com', ['https://a.com/x', 'https://b.com']],
  ['https://example.com https://example.com', ['https://example.com', 'https://example.com']],
  ['ftp://example.com javascript:alert(1) data:text/plain,a www.example.com', []],
  ['https:// http://? https://[broken', []],
  ['ftp://https://example.com javascript:https://example.com', []],
  ['<script>alert(1)</script> "https://example.com"', ['https://example.com']],
];

for (const [answer, urls] of CASES) {
  test(`keeps the original text and URL boundaries: ${JSON.stringify(answer)}`, () => {
    const parts = splitAnswerLinks(answer);
    assert.equal(parts.map((part) => part.text).join(''), answer);
    assert.deepEqual(
      parts.flatMap((part) => (part.href ? [part.href] : [])),
      urls,
    );
  });
}
