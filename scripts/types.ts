// `npm run types`: the type checks of the model, the server and the page, at once.
import { together } from './together.ts';

const passed = await together(['src/model', 'src/server', 'src/ui'].map((folder) => ['tsc', '--noEmit', '-p', folder]));
process.exitCode = passed ? 0 : 1;
