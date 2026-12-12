/**
 * 브라우저 스크롤 막대가 표·패널 자리를 차지하는 문제가 다시 생기지 않게 소스를 검사한다.
 * 막대는 app/styles/tailwind.css에서 모두 숨기고 shared/ui/scrollbar/FloatingScrollbars가 겹쳐 그린다.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';

const ROOT = join(import.meta.dirname, '..');
const SRC = join(ROOT, 'src');

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(path);
    return /\.(tsx?|css)$/.test(entry.name) ? [path] : [];
  });
}

const sources = filesUnder(SRC).map((path) => ({
  file: relative(ROOT, path),
  text: readFileSync(path, 'utf8'),
}));

test('브라우저 막대는 tailwind.css 한 곳에서만 숨기고, 화면 코드에서 꾸미거나 자리를 잡지 않는다', () => {
  const pattern =
    /scrollbar-gutter|scrollbar-width|scrollbarWidth|::-webkit-scrollbar|msOverflowStyle/;
  const found = sources
    .filter(({ file }) => file !== join('src', 'app', 'styles', 'tailwind.css'))
    .filter(({ text }) => pattern.test(text))
    .map(({ file }) => file);
  assert.deepEqual(found, []);
});

test('직접 만든 표의 바로 바깥 상자는 overflow로 넘기지 않고 ScrollTableBox를 쓴다', () => {
  const found: string[] = [];
  for (const { file, text } of sources) {
    if (!file.endsWith('.tsx') || file.includes(join('shared', 'ui', 'table'))) continue;
    for (const match of text.matchAll(/<table\b/g)) {
      const before = text.slice(0, match.index);
      const opener = before.slice(before.lastIndexOf('<div'));
      const tag = opener.slice(0, opener.indexOf('>') + 1);
      if (/overflow-(?:x-|y-)?(?:auto|scroll)/.test(tag)) {
        const line = before.split('\n').length;
        found.push(`${file}:${line}`);
      }
    }
  }
  assert.deepEqual(found, []);
});
