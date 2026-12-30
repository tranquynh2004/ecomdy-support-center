import next from '@ecomdy/config/eslint/next';

export default [
  ...next,
  {
    files: ['src/kelly/**/*.{ts,tsx}'],
    rules: {
      'react/no-unescaped-entities': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/purity': 'warn',
      'react/no-danger': 'warn',
    },
  },
];
