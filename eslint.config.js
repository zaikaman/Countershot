import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'receipts/**',
      'build/**',
      '**/*.min.js',
      'node_modules/**',
      'playwright-report/**',
      'test-results/**',
      'blob-report/**',
      'coverage/**',
      '.taste-skill/**',
      'fixtures/**',
      'infra/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['web/src/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-syntax': [
        'error',
        {
          selector: ':matches(JSXText, Literal)[value=/[·•]/], TemplateElement[value.cooked=/[·•]/]',
          message: 'Group interface labels and values with layout instead of dot separators.',
        },
      ],
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/server/**', '../server/**', '../../server/**'],
              message: 'Browser code must never import server modules.',
            },
            {
              group: ['node:*'],
              message: 'Browser code must never import Node built-ins.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['web/src/main.tsx','web/src/Sample.tsx'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    files: ['server/**/*.ts', 'shared/**/*.ts', 'scripts/**/*.ts', 'tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['server/media/compare.ts', 'server/http/comparison.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/scripts/baselines*', '../scripts/baselines*', '../../scripts/baselines*'],
              message: 'Deployed comparison code must never import the local proof baseline.',
            },
          ],
        },
      ],
    },
  },
);
