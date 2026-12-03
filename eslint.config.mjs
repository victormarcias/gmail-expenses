// Lints the tests only: the sources are Apps Script and run in its runtime.
import vitest from '@vitest/eslint-plugin';

export default [
  {
    files: ['tests/**/*.test.js'],
    plugins: { vitest },
    rules: {
      ...vitest.configs.recommended.rules,
      'vitest/no-focused-tests': 'error',
      'vitest/no-disabled-tests': 'error',
      'vitest/expect-expect': 'error',
    },
  },
];
