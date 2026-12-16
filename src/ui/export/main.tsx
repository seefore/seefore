// The exported page: seefore with a model inside it and no command behind it, as one file that
// opens from a disk. `seefore export` writes the files of a model into the slot of this page as
// it was built, and the page reads them here with the reader the command has, so it says of the
// model what the command says. `npm run build:export` builds it into dist/export/template.html.
//
// It differs from the page the command serves in three things: the model is inside it; the page
// stands after the `#` of the address, since a file has the one address; and at the foot of the
// navigation it says when and from what it was made, since it is a copy and does not change.
//
// The first import keeps zod from making code out of text, which the page's own policy refuses.
// It stands before every import that builds a schema, and must stay first.
import '../../model/jitless.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { SLOT_ID, answerOf, readSlot } from '../../model/exported.ts';
import type { Exported } from '../../model/exported.ts';
import { keepPlaceLinks } from '../hash.ts';
import { PAGE_ROUTES } from '../routes.tsx';
import { Shell } from '../shell.tsx';

/** What the command wrote into the page; none in the page as it is built, before a model is in it. */
function held(): Exported | undefined {
  const text = document.getElementById(SLOT_ID)?.textContent ?? '';
  return text.trim() === '' ? undefined : readSlot(text);
}

let exported: Exported | undefined;
let failed: unknown;
try {
  exported = held();
} catch (cause) {
  failed = cause;
}

/** The model, read here from the files the page holds. */
const load = async () => {
  if (failed !== undefined) throw failed;
  if (exported === undefined) throw new Error('This page holds no model. Run "seefore export" to make one that does.');
  return answerOf(exported.folder, exported.files, exported.skipped);
};

keepPlaceLinks();

const root = document.getElementById('root');
if (root !== null) {
  createRoot(root).render(
    <StrictMode>
      <HashRouter>
        <Routes>
          <Route element={<Shell load={load} snapshot={exported?.snapshot} />}>{PAGE_ROUTES}</Route>
        </Routes>
      </HashRouter>
    </StrictMode>,
  );
}
