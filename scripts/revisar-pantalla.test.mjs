// node --test scripts/revisar-pantalla.test.mjs   (se omite si no hay Playwright)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'revisar-pantalla.mjs');
const pagina = (css, cuerpo) => `<!doctype html><html lang="es"><head><title>Prueba</title><meta name="viewport" content="width=device-width"><style>body{margin:16px;font:16px sans-serif}button,input{min-height:44px;min-width:44px;font-size:16px}${css}</style></head><body><main>${cuerpo}</main></body></html>`;
const PAGINAS = {
  '/bien': pagina('', '<h1>Pedidos</h1><label>Buscar <input name="q"></label> <button>Guardar precio</button><p>Hay <a href="/bien">tres pedidos</a> por preparar.</p>'),
  '/mal': pagina('.ancha{width:1800px;height:20px;background:#ddd}.gris{color:#ccc}.corte{width:60px;overflow:hidden;white-space:nowrap}button{outline:none!important;min-width:0;min-height:0}.mini{font-size:9px}.gira{width:20px;height:20px;background:red;animation:g 1s infinite}@keyframes g{to{transform:rotate(1turn)}}',
    '<div class="ancha"></div><p class="gris">Texto casi invisible</p><div class="corte">Un nombre de producto muy largo</div><button>Ok</button><p class="mini">Letra chica</p><img src="/no-existe.png" width="50" height="50"><div class="gira"></div><script>throw new Error("fallo a propósito")</script>'),
  '/tabla': pagina('.caja{overflow-x:auto}table{width:1500px}', '<h1>Ventas</h1><div class="caja" tabindex="0" role="region" aria-label="Ventas"><table><tr><th>Producto</th><th>Total</th></tr><tr><td>Yerba</td><td>20.000</td></tr></table></div>'),
};
const servidor = http.createServer((q, r) => {
  if (q.url === '/privada') return r.writeHead(302, { location: '/bien' }).end();
  const p = PAGINAS[q.url];
  r.writeHead(p ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(p ?? 'no');
});
const salida = fs.mkdtempSync(path.join(os.tmpdir(), 'pantallas-'));
const correr = (ruta, ...mas) => new Promise((ok) => {
  const h = spawn(process.execPath, [SCRIPT, '--url', `http://127.0.0.1:${servidor.address().port}`, '--rutas', ruta, '--salida', salida, ...mas]);
  let t = '';
  h.stdout.on('data', (d) => (t += d)); h.stderr.on('data', (d) => (t += d));
  h.on('close', (codigo) => ok({ codigo, texto: t }));
});

test('revisar-pantalla', async (t) => {
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  try {
    const bien = await correr('/bien');
    if (bien.texto.includes('Falta Playwright')) return t.skip('sin Playwright');
    const axe = !bien.texto.includes('no se revisó');
    await t.test('una pantalla correcta pasa sin hallazgos', () => {
      assert.equal(bien.codigo, 0, bien.texto);
      assert.match(bien.texto, /0 error\(es\), 0 aviso\(s\)/);
      assert.ok(fs.existsSync(path.join(salida, 'bien-390-light-completa.png')));
    });
    await t.test('detecta los errores puestos a propósito', async () => {
      const mal = await correr('/mal');
      assert.equal(mal.codigo, 1, mal.texto);
      for (const id of ['desborde-horizontal', 'texto-cortado', 'imagen-rota', 'excepcion', 'foco-invisible', 'texto-chico', 'titulo', 'toque-chico', 'movimiento-reducido', ...(axe ? ['accesibilidad:color-contrast', 'accesibilidad:image-alt'] : [])])
        assert.ok(mal.texto.includes(`**${id}**`), `falta ${id}\n${mal.texto}`);
    });
    await t.test('una tabla con desplazamiento propio no es desborde', async () => {
      const r = await correr('/tabla');
      assert.equal(r.codigo, 0, r.texto);
    });
    await t.test('avisa si la ruta redirige', async () => assert.match((await correr('/privada')).texto, /redireccion/));
    await t.test('una página que no existe es error', async () => assert.equal((await correr('/nada')).codigo, 1));
  } finally { servidor.close(); fs.rmSync(salida, { recursive: true, force: true }); }
});
