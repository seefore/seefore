// `npm run check`: the type checks and the builds of the page, of the demo and of the live demo,
// at once, then the tests, then how long they took. All three are built before the tests, since
// the tests in a browser open what was built.
import { spawnSync } from 'node:child_process';
import { together } from './together.ts';

const start = performance.now();
const passed = (await together([['npm', 'run', 'types'], ['npm', 'run', 'build'], ['npm', 'run', 'build:demo'], ['npm', 'run', 'build:live']])) && spawnSync('npm', ['run', 'test'], { stdio: 'inherit' }).status === 0;
const seconds = ((performance.now() - start) / 1000).toFixed(1);
console.log(`\ncheck ${passed ? 'passed' : 'failed'} in ${seconds} seconds`);
process.exitCode = passed ? 0 : 1;
