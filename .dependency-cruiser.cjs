/** Enforces the import matrix in CLAUDE.md section 4. Run: pnpm boundaries */
const WEB = '^apps/(admin-web|customer-web)/';
const INFRA_NPM = 'node_modules/(\\.pnpm/)?(mongodb|ioredis|redis|bullmq)[@/]';

module.exports = {
  forbidden: [
    {
      name: 'web-no-infrastructure',
      comment: 'Web apps never touch MongoDB, Redis, queues, core or database packages (INV-4).',
      severity: 'error',
      from: { path: WEB },
      // Also match bare specifiers, because a package that is not installed cannot be resolved to a path.
      to: {
        path: [
          '^packages/(database|redis|core)/',
          INFRA_NPM,
          '^(mongodb|ioredis|redis|bullmq)(/|$)',
          '^@ecomdy/(database|redis|core)(/|$)',
        ],
      },
    },
    {
      name: 'no-cross-app-imports',
      comment: 'Apps never import each other. Share through packages/contracts or packages/ui.',
      severity: 'error',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },
    {
      name: 'backend-infra-only-in-bootstrap',
      comment:
        'api and worker may import database/redis (and their drivers) only inside src/bootstrap/.',
      severity: 'error',
      from: { path: '^apps/(api|worker)/src/', pathNot: '^apps/(api|worker)/src/bootstrap/' },
      to: { path: ['^packages/(database|redis)/', INFRA_NPM] },
    },
    {
      name: 'backend-not-ui',
      severity: 'error',
      from: { path: '^apps/(api|worker)/' },
      to: { path: '^packages/ui/' },
    },
    {
      name: 'packages-never-import-apps',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'contracts-is-a-leaf',
      comment: 'contracts depends on zod only.',
      severity: 'error',
      from: { path: '^packages/contracts/' },
      to: { path: '^packages/', pathNot: '^packages/contracts/' },
    },
    {
      name: 'config-is-a-leaf',
      severity: 'error',
      from: { path: '^packages/config/' },
      to: { path: '^packages/', pathNot: '^packages/config/' },
    },
    {
      name: 'ui-is-a-leaf',
      severity: 'error',
      from: { path: '^packages/ui/' },
      to: { path: '^packages/', pathNot: '^packages/ui/' },
    },
    {
      name: 'redis-depends-on-config-only',
      severity: 'error',
      from: { path: '^packages/redis/' },
      to: { path: '^packages/', pathNot: '^packages/(redis|config)/' },
    },
    {
      name: 'database-depends-on-contracts-and-config-only',
      severity: 'error',
      from: { path: '^packages/database/' },
      to: { path: '^packages/', pathNot: '^packages/(database|contracts|config)/' },
    },
    {
      name: 'core-not-ui',
      severity: 'error',
      from: { path: '^packages/core/' },
      to: { path: '^packages/ui/' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    doNotFollow: { path: ['node_modules', '(^|/)dist/'] },
    // Tooling configs may import the shared presets from @ecomdy/config; they are not runtime code.
    exclude: {
      path: ['(^|/)\\.next/', '(^|/)\\.turbo/', '(^|/)coverage/', '(^|/)eslint\\.config\\.mjs$'],
    },
    tsPreCompilationDeps: true,
    includeOnly: undefined,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
