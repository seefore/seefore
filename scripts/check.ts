// `npm run check`: the type checks, the package with the two pages in it, and the builds of the demo and
// of the live demo, at once, then the tests, then how long they took. All are made before the
// tests, since the tests in a browser open what was built, and one installs the package.
import { spawnSync } from 'node:child_process';
import { together } from './together.ts';

const start = performance.now();
const passed = (await together([['npm', 'run', 'types'], ['npm', 'run', 'package'], ['npm', 'run', 'build:demo'], ['npm', 'run', 'build:live']])) && spawnSync('npm', ['run', 'test'], { stdio: 'inherit' }).status === 0;
const seconds = ((performance.now() - start) / 1000).toFixed(1);
console.log(`\ncheck ${passed ? 'passed' : 'failed'} in ${seconds} seconds`);
process.exitCode = passed ? 0 : 1;
