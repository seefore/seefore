#!/usr/bin/env node
// Node keeps what it compiled of the command between runs, which takes about a fifth off each
// start. It keeps it only for what is loaded after this line, so the command is loaded below.
import module from 'node:module';

module.enableCompileCache?.();
await import('../src/server/main.ts');
