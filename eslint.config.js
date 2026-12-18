import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// 층 경계(docs/04-code-style.md R2-2, docs/05-design-system.md D1-2). 걸리면 위치를 옮긴다.
const UPPER_FROM_SHARED = '(entities|features|widgets|pages|app)';
const BOUNDARY_FIX =
  '걸리면 코드를 옮기고 eslint-disable·eslint-suppressions.json으로 덮지 않는다(R0-6).';
const sharedUpperPatterns = [
  {
    regex: `^@/${UPPER_FROM_SHARED}(/|$)`,
    message: `src/shared는 상위 층(entities·features·widgets·pages·app)을 가져오지 못한다(R2-2). ${BOUNDARY_FIX}`,
  },
  {
    regex: `^(\\.\\./)+${UPPER_FROM_SHARED}(/|$)`,
    message: `src/shared는 상위 층을 상대 경로로도 가져오지 못한다(R2-2). ${BOUNDARY_FIX}`,
  },
];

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
    rules: { 'no-restricted-imports': ['error', { patterns: sharedUpperPatterns }] },
  },
  // 임시 API(shared/api/mock)는 임시 DB 함수 때문에 entities만 부를 수 있다. 나머지 상위 층은 그대로 막는다. (백엔드 연결 뒤 폴더째 지움)
  {
    files: ['src/shared/api/mock/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^@/(features|widgets|pages|app)(/|$)',
              message: `임시 API는 entities 말고 다른 상위 층을 가져오지 못한다(R2 예외 범위). ${BOUNDARY_FIX}`,
            },
          ],
        },
      ],
    },
  },
  // shared/ui는 앱 전용 shared/api·config·db도 모른다(D1-2). 필요한 값은 props로 받는다.
  {
    files: ['src/shared/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...sharedUpperPatterns,
            {
              regex: '^@/shared/(api|config|db)(/|$)',
              message: `shared/ui는 앱 전용 shared/api·config·db를 가져오지 못한다(D1-2). 값은 props로 받는다. ${BOUNDARY_FIX}`,
            },
            {
              regex: '^(\\.\\./)+(api|config|db)(/|$)',
              message: `shared/ui는 앱 전용 shared/api·config·db를 상대 경로로도 가져오지 못한다(D1-2). ${BOUNDARY_FIX}`,
            },
          ],
        },
      ],
    },
  },
  // entities는 shared 바로 위라 상위 층을 가져오지 못한다(R2-2).
  {
    files: ['src/entities/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^@/(features|widgets|pages|app)(/|$)',
              message: `entities는 상위 층을 가져오지 못한다(R2-2). ${BOUNDARY_FIX}`,
            },
            {
              regex: '^(\\.\\./)+(features|widgets|pages|app)(/|$)',
              message: `entities는 상위 층을 상대 경로로도 가져오지 못한다(R2-2). ${BOUNDARY_FIX}`,
            },
          ],
        },
      ],
    },
  },
  prettier,
);
