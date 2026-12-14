import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { keepPlaceLinks } from './hash.ts';
import { PAGE_ROUTES } from './routes.tsx';
import { Shell } from './shell.tsx';

keepPlaceLinks();

const root = document.getElementById('root');
if (root !== null) {
  createRoot(root).render(
    <StrictMode>
      <BrowserRouter>
        <Routes>
          <Route element={<Shell />}>{PAGE_ROUTES}</Route>
        </Routes>
      </BrowserRouter>
    </StrictMode>,
  );
}
