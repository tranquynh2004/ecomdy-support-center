import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const FORBIDDEN_PACKAGES = [
  'mongodb',
  'ioredis',
  'redis',
  'bullmq',
  'pino',
  '@ecomdy/database',
  '@ecomdy/redis',
  '@ecomdy/core',
  'react-router',
  'react-router-dom',
];

// Web apps never touch infrastructure or each other (CLAUDE.md section 4), and carry no Vite leftovers.
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores(['.next/**', 'out/**', 'next-env.d.ts', 'dist/**']),
  {
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: FORBIDDEN_PACKAGES.map((name) => ({
            name,
            message:
              'Forbidden in web apps (CLAUDE.md sections 4 and 6). Data goes through apps/api.',
          })),
          patterns: [
            {
              group: ['**/apps/**', '@ecomdy/admin-web*', '@ecomdy/customer-web*'],
              message: 'Do not import across apps.',
            },
            {
              group: ['**/*.svg?raw', '*?raw'],
              message: 'Vite-only import. Use a component or next/image.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'MetaProperty[meta.name="import"][property.name="meta"]',
          message: 'import.meta.env is Vite-only. Use the validated env module.',
        },
        {
          selector: 'MemberExpression[object.name="window"][property.name=/^(api|activity)$/]',
          message: 'No dev hooks on window.',
        },
      ],
      'react/no-danger': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
]);
