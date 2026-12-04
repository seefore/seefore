// Runs commands at once and says what each printed when all are done, one after another, so that
// their lines do not mix. Gives whether every one of them passed.
import { spawn } from 'node:child_process';

export async function together(commands: readonly (readonly string[])[]): Promise<boolean> {
  const runs = commands.map(
    ([name = '', ...rest]) =>
      new Promise<{ passed: boolean; said: string }>((done) => {
        const child = spawn(name, rest, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...(process.stdout.isTTY ? { FORCE_COLOR: '1' } : {}) } });
        let said = '';
        child.stdout.on('data', (text) => (said += text));
        child.stderr.on('data', (text) => (said += text));
        child.on('error', (error) => done({ passed: false, said: `${said}${String(error)}\n` }));
        child.on('close', (code) => done({ passed: code === 0, said }));
      }),
  );
  let passed = true;
  for (const run of runs) {
    const each = await run;
    process.stdout.write(each.said);
    passed &&= each.passed;
  }
  return passed;
}
