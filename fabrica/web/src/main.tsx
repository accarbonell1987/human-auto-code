import './estilo.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App.tsx';

const oscuro = matchMedia('(prefers-color-scheme: dark)');
const aplicarTema = () => {
  document.documentElement.classList.toggle('dark', oscuro.matches);
  document.documentElement.dataset.theme = oscuro.matches ? 'dark' : 'light';
};
aplicarTema();
oscuro.addEventListener('change', aplicarTema);

const raiz = document.getElementById('raiz');
if (!raiz) throw new Error('Falta #raiz.');
createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
