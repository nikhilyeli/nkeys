import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['**/node_modules/**', '**/out/**', '**/dist/**', '**/release/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // `const { a: _a, ...rest } = obj` is the idiomatic way to drop a field.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true, argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['packages/core/**', 'packages/catalog/**', 'packages/importers/**'],
    rules: {
      // These packages must stay pure: no Electron, no native modules, no Node I/O.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '^(node:)?(fs|fs/promises|path|os|child_process|net|http|https|dgram|worker_threads)$', message: 'Pure package: no Node I/O. Pass data in from packages/desktop.' },
            { regex: '^(electron|uiohook-napi|get-windows)$', message: 'Pure package: no Electron or native modules.' },
          ],
        },
      ],
    },
  },
);
