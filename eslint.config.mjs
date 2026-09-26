import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/.next/**', 'backend/**', '**/next-env.d.ts', 'docs/**',
    // Untracked leftovers from pre-rework branches in old checkouts.
    'frontend/**', 'pascal-experiment/**', '.agents/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['app/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Only app/viewer may touch Pascal, and nothing may use the editor package.
      'no-restricted-imports': ['error', { patterns: [
        { group: ['@pascal-app/*'], message: 'Import Pascal only inside app/viewer/.' },
      ] }],
    },
  },
  {
    files: ['app/viewer/**/*.{ts,tsx}', 'app/app/bake/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['@pascal-app/editor', '@pascal-app/editor/*'], message: 'The Pascal editor is not part of Wright.' },
      ] }],
    },
  },
  {
    files: ['engine/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['react', 'react-dom', '@pascal-app/*', 'three', 'next', 'next/*'], message: 'engine/ is pure TS.' },
      ] }],
    },
  },
  { files: ['scripts/**/*.mjs', 'e2e/**/*.mjs', 'engine/scripts/**/*.ts'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] } },
)
