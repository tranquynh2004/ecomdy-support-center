import node from '@ecomdy/config/eslint/node';

export default [
  ...node,
  {
    // NestJS dependency injection needs runtime class references that look "type-only" to this rule
    // (emitDecoratorMetadata). Autofixing it would silently break injection.
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },
];
