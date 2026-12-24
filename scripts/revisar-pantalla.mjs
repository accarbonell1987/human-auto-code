#!/usr/bin/env node
// Abre pantallas en un navegador real, saca capturas y busca errores visibles y de accesibilidad.
//
//   node revisar-pantalla.mjs --url http://localhost:3000 --rutas /,/pedidos
//        [--sesion estado.json] [--temas light,dark] [--anchos 390,1440] [--salida .auto-code/pantallas]
//
// Deja informe.md, informe.json y las capturas en la carpeta de salida.
// Termina con 0 si no hay errores, 1 si los hay y 2 si no pudo revisar.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { revisarEnPagina } from './revisar-pantalla-pagina.mjs';

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('Uso: revisar-pantalla.mjs --url <url> --rutas </a,/b> [--sesion f.json] [--temas light,dark] [--anchos 390,1440] [--salida dir]');
  process.exit(0);
}
const opcion = (nombre, defecto) => {
  const i = args.indexOf(`--${nombre}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : defecto;
};
const lista = (v) => v.split(',').map((x) => x.trim()).filter(Boolean);

const BASE = opcion('url', 'http://localhost:3000').replace(/\/$/, '');
const RUTAS = lista(opcion('rutas', '/'));
const TEMAS = lista(opcion('temas', 'light'));
const ANCHOS = lista(opcion('anchos', '390,1440')).map(Number);
const SALIDA = path.resolve(opcion('salida', '.auto-code/pantallas'));
const SESION = opcion('sesion', undefined);
const APARTE = path.join(os.homedir(), '.human-auto-code', 'navegador');

const INSTALAR = `Falta Playwright. Instálalo fuera del repositorio con:
  npm install --prefix "${APARTE}" playwright @axe-core/playwright
  npx --prefix "${APARTE}" playwright install chromium`;

async function cargar(modulo) {
  for (const desde of [process.cwd(), APARTE]) {
    try {
      const ruta = createRequire(path.join(desde, 'x.js')).resolve(modulo);
      const m = await import(pathToFileURL(ruta).href);
      return m.default && typeof m.default === 'object' ? { ...m.default, ...m } : m;
    } catch { /* prueba el siguiente lugar */ }
  }
  return null;
}

async function abrirNavegador(chromium) {
  try { return await chromium.launch(); }
  catch (e) {
    try { return await chromium.launch({ channel: 'chrome' }); } // el Chrome ya instalado
    catch { throw e; }
  }
}

const nombreDe = (ruta) => ruta.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'inicio';

// Recorre con Tab y devuelve los elementos que no cambian de aspecto al recibir el foco.
async function sinFocoVisible(page) {
  const malos = [];
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(async () => {
      const el = document.activeElement;
      if (!el || el === document.body || el.tagName === 'IFRAME') return null;
      if (el.dataset.focoVisto) return { fin: true };
      el.dataset.focoVisto = '1';
      const quietos = document.createElement('style');
      quietos.textContent = '*,*::before,*::after{transition:none!important}';
      document.head.append(quietos);
      const zona = [el, el.parentElement, el.nextElementSibling].filter(Boolean);
      const aspecto = () => zona.map((z) => {
        const c = getComputedStyle(z);
        const contorno = c.outlineStyle === 'none' ? '' : c.outlineStyle + c.outlineWidth + c.outlineColor;
        return [contorno, c.boxShadow, c.borderColor, c.borderWidth, c.backgroundColor, c.color, c.textDecorationLine].join('|');
      }).join('#');
      const con = aspecto();
      el.blur();
      // React Aria y otras librerías quitan el foco con un atributo que se pinta después.
      await new Promise((listo) => setTimeout(listo, 60));
      const sin = aspecto();
      el.focus({ focusVisible: true });
      quietos.remove();
      return con === sin ? { malo: `<${el.tagName.toLowerCase()}> ${(el.innerText || el.getAttribute('aria-label') || el.getAttribute('name') || '').trim().slice(0, 40)}` } : {};
    });
    if (!r || r.fin) break;
    if (r.malo) malos.push(r.malo);
  }
  return malos;
}

async function revisar(navegador, Axe, ruta, ancho, tema) {
  const movil = ancho < 768;
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: movil ? 844 : 900 },
    isMobile: movil, hasTouch: movil, deviceScaleFactor: movil ? 2 : 1,
    colorScheme: tema, storageState: SESION,
  });
  try {
    const page = await contexto.newPage();
    const hallazgos = [];
    const agregar = (nivel, id, mensaje, donde) => hallazgos.push({ nivel, id, mensaje, donde });
    const consola = new Set();
    page.on('pageerror', (e) => agregar('error', 'excepcion', `Error de JavaScript: ${String(e.message).slice(0, 200)}`));
    page.on('console', (m) => m.type() === 'error' && consola.add(m.text().slice(0, 200)));
    page.on('response', (r) => {
      const tipo = r.request().resourceType();
      if (r.status() >= 400 && ['image', 'font', 'stylesheet', 'script', 'fetch', 'xhr'].includes(tipo))
        agregar(r.status() >= 500 || !['fetch', 'xhr'].includes(tipo) ? 'error' : 'aviso', 'respuesta-fallida', `${r.status()} en ${r.url().slice(0, 160)}`);
    });
    await page.addInitScript(() => {
      window.__salto = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__salto += e.value; })
        .observe({ type: 'layout-shift', buffered: true });
    });

    const respuesta = await page.goto(BASE + ruta, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.waitForTimeout(500);
    const final = new URL(page.url());
    if (respuesta && respuesta.status() >= 400) agregar('error', 'pagina-fallida', `La página respondió ${respuesta.status()}`);
    if (final.pathname !== new URL(BASE + ruta).pathname)
      agregar('aviso', 'redireccion', `Terminó en ${final.pathname}: comprueba que no sea el inicio de sesión`);

    const id = `${nombreDe(ruta)}-${ancho}-${tema}`;
    const capturas = [`${id}.png`, `${id}-completa.png`];
    await page.screenshot({ path: path.join(SALIDA, capturas[0]) });
    await page.screenshot({ path: path.join(SALIDA, capturas[1]), fullPage: true });

    hallazgos.push(...await page.evaluate(revisarEnPagina, { movil }));
    const salto = await page.evaluate(() => window.__salto);
    if (salto > 0.1) agregar('aviso', 'saltos', `El contenido se mueve al cargar (CLS ${salto.toFixed(2)}, máximo 0.1)`);
    for (const c of [...consola].filter((c) => !c.startsWith('Failed to load resource')).slice(0, 5)) agregar('aviso', 'consola', c);

    if (Axe) {
      const r = await new Axe({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      for (const v of r.violations)
        agregar(['critical', 'serious'].includes(v.impact) ? 'error' : 'aviso', `accesibilidad:${v.id}`, `${v.help} (${v.nodes.length})`, v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' ; '));
    }
    if (!movil) {
      const malos = await sinFocoVisible(page);
      if (malos.length) agregar('error', 'foco-invisible', `${malos.length} elemento(s) no muestran el foco del teclado`, malos.slice(0, 4).join(' ; '));
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(300);
    const siguen = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().duration > 100).length);
    if (siguen) agregar('aviso', 'movimiento-reducido', `${siguen} animación(es) siguen con prefers-reduced-motion`);

    return { ruta, ancho, tema, capturas, hallazgos };
  } finally { await contexto.close(); }
}

function redactar(paginas, conAxe) {
  const grupos = new Map();
  for (const p of paginas) for (const h of p.hallazgos) {
    const clave = [h.nivel, h.id, h.mensaje, h.donde].join('|');
    if (!grupos.has(clave)) grupos.set(clave, { ...h, en: new Set() });
    grupos.get(clave).en.add(`${p.ruta} a ${p.ancho}${TEMAS.length > 1 ? ` ${p.tema}` : ''}`);
  }
  const de = (nivel) => [...grupos.values()].filter((g) => g.nivel === nivel);
  const linea = (g) => `- **${g.id}**: ${g.mensaje}${g.donde ? `\n  - Dónde: \`${g.donde}\`` : ''}\n  - En: ${[...g.en].join(', ')}`;
  const [errores, avisos] = [de('error'), de('aviso')];
  const texto = [
    `# Revisión de pantallas: ${errores.length} error(es), ${avisos.length} aviso(s)`, '',
    ...(conAxe ? [] : ['> La accesibilidad **no se revisó**: falta @axe-core/playwright.', '']),
    '## Errores', errores.map(linea).join('\n') || '- Ninguno', '',
    '## Avisos', avisos.map(linea).join('\n') || '- Ninguno', '',
    `## Capturas en ${SALIDA}`, ...paginas.map((p) => `- ${p.ruta} a ${p.ancho} ${p.tema}: ${p.capturas.join(', ')}`), '',
  ].join('\n');
  return { texto, errores: errores.length };
}

let navegador;
try {
  const playwright = (await cargar('playwright')) ?? (await cargar('@playwright/test'));
  if (!playwright) throw new Error(INSTALAR);
  const axe = await cargar('@axe-core/playwright');
  const Axe = axe && (axe.AxeBuilder ?? axe.default);
  fs.mkdirSync(SALIDA, { recursive: true });
  fs.writeFileSync(path.join(SALIDA, '.gitignore'), '*\n');
  navegador = await abrirNavegador(playwright.chromium);
  const paginas = [];
  for (const ruta of RUTAS) for (const ancho of ANCHOS) for (const tema of TEMAS)
    paginas.push(await revisar(navegador, Axe, ruta, ancho, tema));
  const { texto, errores } = redactar(paginas, Boolean(Axe));
  fs.writeFileSync(path.join(SALIDA, 'informe.md'), texto);
  fs.writeFileSync(path.join(SALIDA, 'informe.json'), JSON.stringify(paginas, null, 2));
  console.log(texto);
  process.exitCode = errores ? 1 : 0;
} catch (e) {
  console.error(`No se pudo revisar: ${e.message}`);
  process.exitCode = 2;
} finally { await navegador?.close(); }
