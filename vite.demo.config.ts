import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// `npm run demo` and `npm run build:demo`: the demo, src/ui/demo, which shows the parts of the
// page with a sample model. It is built apart, into dist/demo, so that the page's build in
// dist/ui, which the command serves and the package ships, holds none of it. Its addresses are
// relative, so that it opens from any folder of a plain file server.
export default defineConfig({
  root: here('./src/ui/demo'),
  base: './',
  plugins: [react()],
  build: {
    outDir: here('./dist/demo'),
    emptyOutDir: true,
  },
});
