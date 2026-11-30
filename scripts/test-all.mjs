import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const shell = process.platform === 'win32';
const hasQrTests = () => existsSync('packages/qr/tsconfig.json') && existsSync('tests/qr/qr.test.mjs');
const suites = [
  { name: 'TV5 (Vitest)', when: true, steps: [['npx', ['vitest', 'run']]] },
  { name: 'TV3 (node --test)', when: true, steps: [['node', ['--test', 'tests/core/*.test.ts', 'tests/security/*.test.ts', 'tests/performance/*.test.ts']]] },
  { name: 'TV1 (node --test)', when: existsSync('tests/attendance'), steps: [['node', ['--test', 'tests/attendance/*.test.ts']]] },
  {
    name: 'TV4 (node --test)',
    when: hasQrTests(),
    steps: [['node', ['--test', 'tests/qr/qr.test.mjs']]],
  },
];

const hasQr = existsSync('packages/qr/tsconfig.json');
if (hasQr) {
  console.log('=== Build packages/qr (TV4) cho test tương thích ===');
  const b = spawnSync('npx', ['tsc', '-p', 'packages/qr/tsconfig.json'], { stdio: 'inherit', shell });
  if (b.status !== 0) process.exit(1);
}

const results = [];
for (const s of suites) {
  if (!s.when) {
    results.push([s.name, 'SKIP (chưa có mã trong repo)']);
    continue;
  }
  console.log(`\n=== ${s.name} ===`);
  let ok = true;
  for (const [cmd, args] of s.steps) {
    const r = spawnSync(cmd, args, { stdio: 'inherit', shell });
    if (r.status !== 0) {
      ok = false;
      break;
    }
  }
  results.push([s.name, ok ? 'PASS' : 'FAIL']);
}

console.log('\n=== Tổng hợp ===');
for (const [n, r] of results) console.log(`${r.padEnd(28)} ${n}`);
process.exit(results.some(([, r]) => r === 'FAIL') ? 1 : 0);
