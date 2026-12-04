// The live demo: seefore as it is installed, on the example model of the repository as it is on
// disk, with no command behind it. It is for a website, under a folder of it, so that a person
// tries seefore in a browser before installing anything. `npm run build:live` builds it into
// dist/live, as plain files that open from any folder of a plain file server.
//
// It differs from the page the command serves in three things, and in nothing one sees but the
// last: the model is built in, where the page asks the command for it; the page stands after the
// `#` of the address, since a plain file server has the one file; and at the foot of the
// navigation a way leads out to the website, one folder up.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { EXAMPLE_FILES, answerOf } from '../example.ts';
import { keepPlaceLinks } from '../hash.ts';
import { PAGE_ROUTES } from '../routes.tsx';
import { Shell } from '../shell.tsx';

/** The website the demo stands on: one folder up, whatever its address is. */
const SITE = { to: '../', title: 'seefore.dev' };

/** The example, as the command would answer it. */
const load = () => Promise.resolve(answerOf(EXAMPLE_FILES));

keepPlaceLinks();

const root = document.getElementById('root');
if (root !== null) {
  createRoot(root).render(
    <StrictMode>
      <HashRouter>
        <Routes>
          <Route element={<Shell load={load} site={SITE} />}>{PAGE_ROUTES}</Route>
        </Routes>
      </HashRouter>
    </StrictMode>,
  );
}
