// One command for local development: env file -> infrastructure -> migrations -> all apps.
import { spawnSync } from 'node:child_process';

const run = (command, args) => {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run('node', ['scripts/ensure-env.mjs']);
if (process.env.ECOMDY_SKIP_INFRA === '1') {
  console.log('[dev] ECOMDY_SKIP_INFRA=1: MongoDB and Redis are provided by the dev container.');
} else {
  run('docker', ['compose', 'up', '-d', '--wait', 'mongo', 'redis']);
}
run('pnpm', ['run', 'db:migrate']);
run('pnpm', ['exec', 'turbo', 'run', 'dev']);
