import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// `npm run live` and `npm run build:live`: the live demo, src/ui/live, which is seefore on the
// example model with no command behind it, for a website. It is built apart, into dist/live. Its
// addresses are relative, so that it opens from any folder of a plain file server. It carries the
// layout engine and the fonts as the page does, so the licence and the notices of what is shipped
// go into the folder with it.
export default defineConfig({
  root: here('./src/ui/live'),
  base: './',
  plugins: [
    react(),
    {
      name: 'notices',
      generateBundle() {
        for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) this.emitFile({ type: 'asset', fileName: file, source: readFileSync(here(`./${file}`)) });
      },
    },
  ],
  build: {
    outDir: here('./dist/live'),
    emptyOutDir: true,
  },
});
