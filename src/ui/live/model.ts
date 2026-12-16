import type { ModelAnswer } from '../../model/answer.ts';
import { readModel } from '../../model/read.ts';
import { exampleFiles } from '../example.ts';

const files = exampleFiles(import.meta.glob<string>('./**/*.yaml', { base: '../../../examples/studio-pro', query: '?raw', import: 'default', eager: true }));

/** The live demo reads Studio Pro from the YAML bundled at build time. */
export const liveModel = (): ModelAnswer => ({ ...readModel(files), folder: 'studio-pro' });
