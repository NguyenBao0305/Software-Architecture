import { spawn } from 'node:child_process';

const procs = [
  ['sim', 'node', ['apps/turnstile-simulator/src/main.ts']],
  ['mock', 'node', ['apps/dev-mock-api/src/main.ts']],
  ['portal', 'npm', ['run', 'dev', '-w', '@tmc/portal']],
  ['kiosk', 'npm', ['run', 'dev', '-w', '@tmc/kiosk']],
];

const children = procs.map(([name, cmd, args]) => {
  const child = spawn(cmd, args, { shell: process.platform === 'win32', env: process.env });
  const tag = `[${name}]`.padEnd(9);
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (d) => {
      for (const line of String(d).split(/\r?\n/)) if (line.trim()) console.log(tag, line);
    });
  }
  child.on('exit', (code) => console.log(tag, `đã dừng (code ${code})`));
  return child;
});

console.log(`
  Simulator : http://127.0.0.1:7070
  Mock API  : http://127.0.0.1:7080
  Portal    : http://127.0.0.1:5173        (nv.an / demo123)
  Kiosk     : http://127.0.0.1:5174/?station=BD-IN-01
`);

const stop = () => {
  for (const c of children) c.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
