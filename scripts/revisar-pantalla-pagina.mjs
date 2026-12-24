// Esta función corre dentro de la página: no puede usar nada de fuera.
export function revisarEnPagina({ movil }) {
  const hallazgos = [];
  const agregar = (nivel, id, mensaje, donde) => hallazgos.push({ nivel, id, mensaje, donde });
  const texto = (el) => (el.innerText || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    const c = getComputedStyle(el), r = el.getBoundingClientRect();
    return c.display !== 'none' && c.visibility !== 'hidden' && +c.opacity !== 0 && r.width > 1 && r.height > 1;
  };
  const camino = (el) => {
    const partes = [];
    for (let n = el; n && n !== document.body && partes.length < 4; n = n.parentElement) {
      if (n.id) { partes.unshift(`#${n.id}`); break; }
      partes.unshift(n.tagName.toLowerCase() + [...n.classList].slice(0, 2).map((c) => `.${c}`).join(''));
    }
    return partes.join(' > ');
  };
  const donde = (els) => els.slice(0, 3).map(camino).join(' ; ');
  const todos = [...document.body.querySelectorAll('*')].filter(visible);
  const hojas = todos.filter((el) => !el.children.length && texto(el).length > 1);
  const ancho = document.documentElement.clientWidth;

  if (document.documentElement.scrollWidth > ancho + 1) {
    const seDesplaza = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
    const culpables = todos.filter((el) => el.getBoundingClientRect().right > ancho + 1 && !seDesplaza(el));
    agregar('error', 'desborde-horizontal', `La página se desplaza hacia el costado: mide ${document.documentElement.scrollWidth}px en ${ancho}px`, donde(culpables));
  }

  const rotas = [...document.images].filter((i) => visible(i) && i.complete && !i.naturalWidth);
  if (rotas.length) agregar('error', 'imagen-rota', `${rotas.length} imagen(es) no cargan`, donde(rotas));

  const cortados = hojas.filter((el) => {
    const c = getComputedStyle(el);
    if (c.textOverflow === 'ellipsis' || c.webkitLineClamp !== 'none') return false;
    return (c.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 2) || (c.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 4);
  });
  if (cortados.length) agregar('error', 'texto-cortado', `${cortados.length} texto(s) quedan cortados: "${texto(cortados[0]).slice(0, 50)}"`, donde(cortados));

  const chicos = hojas.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12 && !el.closest('sup, sub'));
  if (chicos.length) agregar('aviso', 'texto-chico', `${chicos.length} texto(s) por debajo de 12px`, donde(chicos));

  const largos = todos.filter((el) => el.tagName === 'P' && texto(el).length > 160 && el.getBoundingClientRect().width / (parseFloat(getComputedStyle(el).fontSize) * 0.5) > 95);
  if (largos.length) agregar('aviso', 'linea-larga', `${largos.length} párrafo(s) con líneas demasiado largas para leer`, donde(largos));

  const h1 = todos.filter((el) => el.tagName === 'H1');
  if (h1.length !== 1) agregar('aviso', 'titulo', h1.length ? `Hay ${h1.length} títulos principales (h1)` : 'La pantalla no tiene título principal (h1)', donde(h1));

  if (movil) {
    const tocables = todos.filter((el) => el.matches('a[href], button, [role="button"], select, input:not([type="hidden"]), summary'));
    const dificiles = tocables.filter((el) => {
      if (getComputedStyle(el).display === 'inline') return false; // enlace dentro de un texto
      const zonas = [el, el.matches('input') && el.closest('label')].filter(Boolean).map((z) => z.getBoundingClientRect());
      return !zonas.some((r) => r.height >= 40 && r.width >= 40); // la etiqueta también se puede tocar
    });
    if (dificiles.length) agregar('aviso', 'toque-chico', `${dificiles.length} control(es) miden menos de 40px en móvil`, donde(dificiles));
  }
  return hallazgos;
}
