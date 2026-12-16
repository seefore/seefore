import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { EMPTY_SLOT } from './src/model/exported.ts';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const OUT = here('./dist/export');
/** The one file of the build. */
const TEMPLATE = 'template.html';

/**
 * What the page may do, said in the page itself: run its one script, known by its hash, and no
 * other; style itself; show the fonts and pictures it holds; start the layout engine from a Blob
 * of its own code. It may load nothing and send nothing, so a model stays in the file.
 */
const policy = (hash: string): string =>
  ["default-src 'none'", `script-src 'sha256-${hash}'`, "style-src 'unsafe-inline'", 'img-src data:', 'font-src data:', 'worker-src blob:', "base-uri 'none'", "form-action 'none'"].join('; ');

/** A text as an element of the page that a browser shows nowhere and runs never, and a person finds in its source. */
function held(id: string, file: string): string {
  const text = readFileSync(here(`./${file}`), 'utf8');
  if (/<\/script|<!--/i.test(text)) throw new Error(`${file} holds "</script" or "<!--", and cannot stand in the page as it is.`);
  return `<script type="text/plain" id="${id}">\n${text}</script>`;
}

/**
 * Finishes the one file once it is written: it gives the page its policy, with the hash of its
 * script, and the licence and the notices of what it holds, since the file travels without the
 * package. Then it holds the file to what an export needs, and fails the build where it does not:
 * nothing beside it, nothing in it that names another file, one empty slot for a model, and none
 * of the example.
 */
function finish(): Plugin {
  return {
    name: 'seefore-export-template',
    writeBundle() {
      const beside = readdirSync(OUT, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && entry.name !== TEMPLATE).map((entry) => entry.name);
      if (beside.length > 0) throw new Error(`The export template needs files beside it: ${beside.join(', ')}.`);
      const built = readFileSync(join(OUT, TEMPLATE), 'utf8');
      const scripts = [...built.matchAll(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g)];
      if (scripts.length !== 1) throw new Error(`The export template holds ${scripts.length} scripts of its own, not one.`);
      const hash = createHash('sha256').update((scripts[0] as RegExpMatchArray)[1] as string).digest('base64');
      const charset = '<meta charset="utf-8" />';
      if (built.split(charset).length !== 2 || built.split('</body>').length !== 2) throw new Error('The export template has no one place for its policy and its notices.');
      const page = built
        .replace(charset, () => `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy(hash)}" />`)
        .replace('</body>', () => `${held('seefore-licence', 'LICENSE')}\n${held('seefore-notices', 'THIRD_PARTY_NOTICES.md')}\n  </body>`);
      // The styles stand before the script, so the first such element is theirs, whatever the script's own text holds.
      const styles = /<style\b[^>]*>([\s\S]*?)<\/style>/.exec(page)?.[1] ?? '';
      if (styles === '') throw new Error('The export template holds no styles of its own.');
      const outside = [...page.matchAll(/<(?:script|link|img|iframe|source)\b[^>]*\s(?:src|href)=/g), ...styles.matchAll(/url\((?!["']?data:)[^)]*\)/g)].map((found) => found[0].slice(0, 80));
      if (outside.length > 0) throw new Error(`The export template names what is not in it: ${outside.join(' ')}`);
      if (page.split(EMPTY_SLOT).length !== 2) throw new Error(`The export template has ${page.split(EMPTY_SLOT).length - 1} empty slots for a model, not one.`);
      for (const word of ['City rides', 'scenario-cancel-a-ride']) if (page.includes(word)) throw new Error(`The export template holds the example model: "${word}" is in it.`);
      writeFileSync(join(OUT, TEMPLATE), page);
    },
  };
}

// `npm run build:export`: the page `seefore export` writes a model into, src/ui/export, as the
// one file dist/export/template.html, which the package ships. Its script, its styles, its fonts
// and the layout engine are inside it, so that it opens from a disk with no file beside it and no
// network. The engine's worker is started from the page's own code: export/elk-worker.ts stands
// in for the file that starts it from an address.
export default defineConfig({
  root: here('./src/ui/export'),
  base: './',
  resolve: { alias: [{ find: /^\.\/elk-worker\.ts$/, replacement: here('./src/ui/export/elk-worker.ts') }] },
  plugins: [react(), viteSingleFile({ outputFileName: TEMPLATE }), finish()],
  build: {
    outDir: OUT,
    emptyOutDir: true,
    // The page loads no module by address, so it needs nothing that would fetch one.
    modulePreload: { polyfill: false },
  },
});
