import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'site-dist', 'reference', 'src-tauri'] },
  js.configs.recommended,
  tseslint.configs.strict,
  reactHooks.configs.flat.recommended,
  {
    files: ['extension/**'],
    languageOptions: { globals: { chrome: 'readonly', URL: 'readonly' } },
  },
  // `void` marks actions without input, as in TanStack Query.
  { rules: { '@typescript-eslint/no-invalid-void-type': 'off' } },
  { files: ['scripts/**'], languageOptions: { globals: { process: 'readonly', URL: 'readonly' } } },
  {
    files: ['src/core/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', '**/features/**', '**/components/**'],
              message: 'core/ must not depend on the UI.',
            },
          ],
        },
      ],
    },
  },
)
