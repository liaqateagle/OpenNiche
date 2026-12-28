import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'reference', 'src-tauri'] },
  js.configs.recommended,
  tseslint.configs.strict,
  reactHooks.configs.flat.recommended,
  { files: ['scripts/**'], languageOptions: { globals: { process: 'readonly' } } },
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
