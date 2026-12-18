import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import { dirname, posix, relative, resolve as resolvePath, sep } from 'node:path';
import tseslint from 'typescript-eslint';

// 층 경계(docs/04-code-style.md R2-2, docs/05-design-system.md D1-2). 걸리면 위치를 옮긴다.
const BOUNDARY_FIX =
  '걸리면 코드를 옮기고 eslint-disable·eslint-suppressions.json으로 덮지 않는다(R0-6).';
// import 경로를 파일 위치 기준으로 풀어 프로젝트 루트 상대 경로(src/...)로 만든 뒤 금지 층인지 판별한다.
// 별칭(@/)·상대 경로 표기와 무관하다. 정적·export from·동적 import('...' 또는 치환식 없는 템플릿)를 모두 본다.
const boundaryPlugin = {
  rules: {
    'no-path': {
      meta: { schema: false },
      create(context) {
        const resolve = (spec) =>
          spec.startsWith('@/')
            ? posix.normalize(`src/${spec.slice(2)}`)
            : spec.startsWith('.')
              ? relative(context.cwd, resolvePath(dirname(context.filename), spec)).replaceAll(
                  sep,
                  '/',
                )
              : null;
        const check = (node, spec) => {
          const target = typeof spec === 'string' ? resolve(spec) : null;
          if (target === null) return;
          for (const { regex, message } of context.options) {
            if (new RegExp(regex).test(target)) context.report({ node, message });
          }
        };
        const fromSource = (node) => check(node.source, node.source?.value);
        return {
          ImportDeclaration: fromSource,
          ExportNamedDeclaration: fromSource,
          ExportAllDeclaration: fromSource,
          ImportExpression(node) {
            const { source } = node;
            if (source.type === 'Literal') check(source, source.value);
            else if (source.type === 'TemplateLiteral' && source.expressions.length === 0)
              check(source, source.quasis[0].value.cooked);
          },
        };
      },
    },
  },
};
const upperPatterns = (layers, subject, rule) => [
  {
    regex: `^src/${layers}(/|$)`,
    message: `${subject}는 상위 층을 가져오지 못한다(${rule}). ${BOUNDARY_FIX}`,
  },
];
const boundary = (patterns) => ({ 'boundary/no-path': ['error', ...patterns] });
const sharedUpperPatterns = upperPatterns(
  '(entities|features|widgets|pages|app)',
  'src/shared',
  'R2-2',
);

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'build/**',
      'node_modules/**',
      'docs/**',
      '.codex/**',
      '.agents/**',
      '.claude/**',
    ],
  },
  { plugins: { boundary: boundaryPlugin } },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['*.{js,mjs,ts}', 'scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
    },
  },
  // 층 경계: shared는 상위 층을 모른다. 임시 API(shared/api/mock)만 임시 DB 함수 때문에 entities를 부른다(R2 예외).
  {
    files: ['src/shared/**/*.{ts,tsx}'],
    rules: boundary(sharedUpperPatterns),
  },
  // 임시 API(shared/api/mock)는 임시 DB 함수 때문에 entities만 부를 수 있다. 나머지 상위 층은 그대로 막는다. (백엔드 연결 뒤 폴더째 지움)
  {
    files: ['src/shared/api/mock/**/*.{ts,tsx}'],
    rules: boundary(
      upperPatterns('(features|widgets|pages|app)', '임시 API(entities 외)', 'R2 예외 범위'),
    ),
  },
  // shared/ui는 앱 전용 shared/api·config·db도 모른다(D1-2). 필요한 값은 props로 받는다.
  {
    files: ['src/shared/ui/**/*.{ts,tsx}'],
    rules: boundary([
      ...sharedUpperPatterns,
      {
        regex: '^src/shared/(api|config|db)(/|$)',
        message: `shared/ui는 앱 전용 shared/api·config·db를 가져오지 못한다(D1-2). 값은 props로 받는다. ${BOUNDARY_FIX}`,
      },
    ]),
  },
  // entities는 shared 바로 위라 상위 층을 가져오지 못한다(R2-2).
  {
    files: ['src/entities/**/*.{ts,tsx}'],
    rules: boundary(upperPatterns('(features|widgets|pages|app)', 'entities', 'R2-2')),
  },
  prettier,
);
