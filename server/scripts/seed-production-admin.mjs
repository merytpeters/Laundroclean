import { spawnSync } from 'node:child_process';

const isProduction = process.env.NODE_ENV === 'production';
const isNpmStart = process.env.npm_lifecycle_event === 'start';

if (!isProduction || !isNpmStart) {
  process.exit(0);
}

console.log('Production detected: seeding admin user');

const result = spawnSync('npm', ['run', 'db:seed:admin'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (result.error) {
  console.error('Failed to seed production admin:', result.error);
  process.exit(1);
}

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
