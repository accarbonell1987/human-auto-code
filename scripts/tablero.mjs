#!/usr/bin/env node
/**
 * Tablero de avance de Human-Auto-Code
 *
 * Builds one self-contained HTML page that shows how far the product is, from
 * the files every Human-Auto-Code project keeps in `docs/auto-code/`:
 *   - `features.json`   state of each feature and the review stops (`paradas`)
 *   - `tablero.json`    project name, product parts, milestones and the page's slug
 *   - `progress.md`     date each feature was completed
 *   - `qa/APROBADO*.md` approved review stops
 *   - GitHub pull requests, through `gh api` (optional)
 *
 * The page is republished over the same artifact after every finished feature,
 * review stop and evaluation, so the developer always shares one link.
 *
 * Exit codes:
 *   0 — page written.
 *   2 — script error (missing or malformed source files).
 *
 * Usage (from the project's repository root):
 *   node "$CLAUDE_PLUGIN_ROOT/scripts/tablero.mjs"
 *   node "$CLAUDE_PLUGIN_ROOT/scripts/tablero.mjs" --out .auto-code/tablero/index.html
 *   node "$CLAUDE_PLUGIN_ROOT/scripts/tablero.mjs" --root ../otro-repo --no-prs --json
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS = join('docs', 'auto-code');
const DEFAULT_OUT = join('.auto-code', 'tablero', 'index.html');
const UNASSIGNED_MODULE_ID = 'sin-asignar';

// ─── Fixed texts of the page ────────────────────────────

/** Chosen by `idioma` in tablero.json. Feature, part and milestone names come from the project. */
const TEXTS = {
  es: {
    product: 'Producto',
    unassigned: 'Sin parte asignada',
    unassignedDescription: 'Funcionalidades que todavía no figuran en ninguna parte de docs/auto-code/tablero.json.',
    milestonesMet: 'hitos cumplidos',
    months: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
    feature: { done: 'Hecha', current: 'En curso', pending: 'Pendiente' },
    stop: { approved: 'Aprobada', review: 'Esperando revisión', pending: 'Pendiente' },
    pr: { merged: 'Fusionado', open: 'Abierto', draft: 'Borrador', closed: 'Cerrado sin fusionar' },
    of: 'de',
    stopName: 'Parada',
    reviewStop: 'parada de revisión',
    reviewStops: 'Paradas de revisión',
    noGithub: 'No se pudo leer GitHub al generar esta versión.',
    noPrs: 'Todavía no hay pull requests.',
    prColumns: ['PR', 'Título', 'Estado', 'Rama', 'Actualizado'],
    headline: (project, percent, id) => `${project} al ${percent} %${id ? `, construyendo ${id}` : ''}`,
    title: (project) => `Avance de ${project}`,
    search:
      'Tablero del avance de construcción de un producto. Muestra el porcentaje total y por parte del producto, cada funcionalidad como una casilla en orden de construcción, las paradas de revisión, los hitos del criterio de terminado y los pull requests. Parecido a un tablero de proyecto o mapa de progreso.',
    hide: 'Ocultar',
    show: 'Ver funcionalidades',
    met: 'cumplido',
    now: (title) => `Ahora: ${title}. `,
    allDone: 'Todas las funcionalidades están hechas. ',
    lead: 'Cada casilla es una funcionalidad de la especificación, en el orden en que se construye.',
    featuresDone: 'funcionalidades hechas',
    track: 'Funcionalidades en orden de construcción',
    counts: { done: 'hechas', current: 'en curso', pending: 'pendientes' },
    parts: 'Avance por parte del producto',
    partsDescription: 'Las partes salen de la especificación, e incluyen la base que sostiene al producto aunque no tenga pantalla.',
    against: 'contra',
    generated: (moment, branch, commit) =>
      `Generado el ${moment}${branch ? ` desde la rama ${branch}` : ''}${commit ? ` en ${commit}` : ''}, con docs/auto-code/features.json, tablero.json y progress.md.`,
  },
  en: {
    product: 'Product',
    unassigned: 'Not assigned to a part',
    unassignedDescription: 'Features that are not in any part of docs/auto-code/tablero.json yet.',
    milestonesMet: 'milestones met',
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    feature: { done: 'Done', current: 'In progress', pending: 'Pending' },
    stop: { approved: 'Approved', review: 'Waiting for review', pending: 'Pending' },
    pr: { merged: 'Merged', open: 'Open', draft: 'Draft', closed: 'Closed without merging' },
    of: 'of',
    stopName: 'Stop',
    reviewStop: 'review stop',
    reviewStops: 'Review stops',
    noGithub: 'GitHub could not be read when this version was generated.',
    noPrs: 'There are no pull requests yet.',
    prColumns: ['PR', 'Title', 'Status', 'Branch', 'Updated'],
    headline: (project, percent, id) => `${project} at ${percent}%${id ? `, building ${id}` : ''}`,
    title: (project) => `${project} progress`,
    search:
      'Progress board of a product being built. Shows the total percentage and the percentage of each part, every feature as a square in build order, the review stops, the milestones of the definition of done and the pull requests. Similar to a project board or progress map.',
    hide: 'Hide',
    show: 'See features',
    met: 'met',
    now: (title) => `Now: ${title}. `,
    allDone: 'Every feature is done. ',
    lead: 'Each square is a feature of the specification, in the order it gets built.',
    featuresDone: 'features done',
    track: 'Features in build order',
    counts: { done: 'done', current: 'in progress', pending: 'pending' },
    parts: 'Progress by part of the product',
    partsDescription: 'The parts come from the specification, and include the foundation that supports the product even without a screen.',
    against: 'into',
    generated: (moment, branch, commit) =>
      `Generated on ${moment}${branch ? ` from branch ${branch}` : ''}${commit ? ` at ${commit}` : ''}, from docs/auto-code/features.json, tablero.json and progress.md.`,
  },
};

// ─── Parsing (pure) ─────────────────────────────────────

/** Expands "F023 a F027" ranges and lists of ids found in a text cell. */
export const parseFeatureRefs = (text) => {
  const ids = new Set();
  const rangePattern = /F(\d{3})\s+(?:a|to)\s+F(\d{3})/g;
  for (const match of text.matchAll(rangePattern)) {
    for (let number = Number(match[1]); number <= Number(match[2]); number += 1) {
      ids.add(`F${String(number).padStart(3, '0')}`);
    }
  }
  for (const match of text.matchAll(/F\d{3}/g)) {
    ids.add(match[0]);
  }
  return [...ids].sort();
};

/** Maps feature id → date of its first "## YYYY-MM-DD · Fnnn …" entry in progress.md. */
export const parseCompletionDates = (progressText) => {
  const dates = {};
  const pattern = /^## (\d{4}-\d{2}-\d{2}) · (F\d{3})\b/gm;
  for (const match of progressText.matchAll(pattern)) {
    dates[match[2]] ??= match[1];
  }
  return dates;
};

/** Feature ids named in the "APROBADO" headings of the evaluator's approval files. */
export const parseApprovedIds = (approvedTexts) => {
  const ids = new Set();
  for (const text of approvedTexts) {
    for (const line of text.split('\n')) {
      if (/^#+ .*APROBADO/.test(line)) {
        parseFeatureRefs(line).forEach((id) => ids.add(id));
      }
    }
  }
  return ids;
};

// ─── Board data (pure) ──────────────────────────────────

const toPercent = (done, total) => (total === 0 ? 0 : Math.round((done / total) * 100));

const summarize = (items) => {
  const done = items.filter((item) => item.state === 'done').length;
  return { done, total: items.length, percent: toPercent(done, items.length) };
};

export const buildBoard = ({
  featuresFile,
  boardFile,
  progressText,
  approvedTexts,
  pullRequests,
  generatedAt,
  commit,
  branch,
}) => {
  const language = boardFile.idioma === 'en' ? 'en' : 'es';
  const texts = TEXTS[language];
  const completionDates = parseCompletionDates(progressText);
  const ordered = [...featuresFile.features].sort((a, b) => a.prioridad - b.prioridad);
  const currentId = ordered.find((feature) => !feature.passes)?.id;
  const stopIds = new Set(featuresFile.paradas ?? []);

  const features = ordered.map((feature) => ({
    id: feature.id,
    number: Number(feature.id.slice(1)),
    title: feature.titulo,
    state: feature.passes ? 'done' : feature.id === currentId ? 'current' : 'pending',
    completedOn: completionDates[feature.id],
    isStop: stopIds.has(feature.id),
  }));
  const byId = new Map(features.map((feature) => [feature.id, feature]));

  const assigned = new Set();
  const modules = (boardFile.partes ?? []).map((module) => {
    const items = module.features.filter((id) => byId.has(id)).map((id) => byId.get(id));
    items.forEach((item) => assigned.add(item.id));
    return {
      id: module.id,
      name: module.nombre,
      description: module.descripcion,
      items,
      ...summarize(items),
    };
  });
  const unassigned = features.filter((feature) => !assigned.has(feature.id));
  if (unassigned.length > 0) {
    modules.push({
      id: UNASSIGNED_MODULE_ID,
      name: texts.unassigned,
      description: texts.unassignedDescription,
      items: unassigned,
      ...summarize(unassigned),
    });
  }

  const approvedIds = parseApprovedIds(approvedTexts);
  const stops = (featuresFile.paradas ?? []).map((id, index) => {
    const feature = byId.get(id);
    const isApproved = approvedIds.has(id);
    const state = isApproved ? 'approved' : feature?.state === 'done' ? 'review' : 'pending';
    return { order: index + 1, id, title: feature?.title ?? id, state };
  });

  const toGoal = (row) => {
    const items = (row.features ?? []).filter((id) => byId.has(id)).map((id) => byId.get(id));
    return { label: row.nombre, items, ...summarize(items) };
  };
  const milestoneGroups = (boardFile.hitos ?? []).map((group) => {
    const goals = (group.items ?? []).map(toGoal);
    return {
      title: group.titulo,
      description: group.descripcion,
      metLabel: group.etiqueta ?? texts.milestonesMet,
      goals,
      met: goals.filter((goal) => goal.total > 0 && goal.done === goal.total).length,
    };
  });

  return {
    language,
    project: boardFile.proyecto ?? texts.product,
    baseBranch: boardFile.ramaBase,
    generatedAt,
    commit,
    branch,
    total: summarize(features),
    current: currentId ? byId.get(currentId) : undefined,
    features,
    modules,
    stops,
    milestoneGroups,
    pullRequests,
  };
};

// ─── Rendering (pure) ───────────────────────────────────

export const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );

const formatDay = (isoDate, t) => {
  const [year, month, day] = isoDate.slice(0, 10).split('-').map(Number);
  return `${day} ${t.months[month - 1]} ${year}`;
};

const formatMoment = (isoMoment, t) => `${formatDay(isoMoment, t)}, ${isoMoment.slice(11, 16)} UTC`;

const renderTrackCell = (feature, t) =>
  `<li class="cell ${feature.state}${feature.isStop ? ' stop' : ''}" title="${escapeHtml(`${feature.id} · ${feature.title} · ${t.feature[feature.state]}`)}">${feature.number}</li>`;

const renderFeatureRow = (feature, t) => {
  const status =
    feature.state === 'done' && feature.completedOn
      ? `${t.feature.done} · ${formatDay(feature.completedOn, t)}`
      : t.feature[feature.state];
  return `<li class="feat ${feature.state}"><span class="code">${escapeHtml(feature.id)}</span><span class="name">${escapeHtml(feature.title)}${feature.isStop ? ` <em>· ${t.reviewStop}</em>` : ''}</span><span class="chip">${escapeHtml(status)}</span></li>`;
};

const renderBar = (percent) =>
  `<div class="bar" role="img" aria-label="${percent} %"><i style="width:${percent}%"></i></div>`;

const renderModule = (module, isOpen, t) => `
<details class="module"${isOpen ? ' open' : ''} id="m-${escapeHtml(module.id)}">
  <summary>
    <span class="mname">${escapeHtml(module.name)}</span>
    <span class="mcount"><b>${module.percent} %</b> · ${module.done} ${t.of} ${module.total}</span>
    ${renderBar(module.percent)}
    <span class="mdesc">${escapeHtml(module.description)}</span>
  </summary>
  <ul class="feats">${module.items.map((feature) => renderFeatureRow(feature, t)).join('')}</ul>
</details>`;

const renderGoal = (goal, t) => `
<li class="goal${goal.total > 0 && goal.done === goal.total ? ' met' : ''}">
  <span class="glabel">${escapeHtml(goal.label)}</span>
  <span class="gcount">${goal.done} ${t.of} ${goal.total}</span>
  ${renderBar(goal.percent)}
  <span class="gfeats">${goal.items.map((item) => `<span class="pill ${item.state}" title="${escapeHtml(item.title)}">${escapeHtml(item.id)}</span>`).join('')}</span>
</li>`;

const renderStop = (stop, t) => `
<li class="stopcard ${stop.state}">
  <span class="sorder">${t.stopName} ${stop.order}</span>
  <span class="sname">${escapeHtml(stop.id)} · ${escapeHtml(stop.title)}</span>
  <span class="chip">${t.stop[stop.state]}</span>
</li>`;

const renderMilestoneGroup = (group, index, t) => `
<section class="band${index % 2 === 0 ? ' alt' : ''}" id="hitos-${index + 1}"><div class="wrap">
  <h2>${escapeHtml(group.title)}</h2>
  ${group.description ? `<p class="sub">${escapeHtml(group.description)}</p>` : ''}
  <ul class="goals">${group.goals.map((goal) => renderGoal(goal, t)).join('')}</ul>
</div></section>`;

const renderPullRequests = (pullRequests, t) => {
  if (pullRequests === null) {
    return `<p class="note">${t.noGithub}</p>`;
  }
  if (pullRequests.length === 0) {
    return `<p class="note">${t.noPrs}</p>`;
  }
  const rows = pullRequests
    .map(
      (pr) =>
        `<tr class="${pr.state}"><td><a href="${escapeHtml(pr.url)}">#${pr.number}</a></td><td>${escapeHtml(pr.title)}</td><td><span class="chip">${t.pr[pr.state]}</span></td><td><code>${escapeHtml(pr.head)}</code></td><td>${formatDay(pr.updatedAt, t)}</td></tr>`
    )
    .join('');
  return `<div class="scroll"><table class="stack"><thead><tr>${t.prColumns.map((name) => `<th>${name}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
};

export const renderBoard = (board) => {
  const { total, current } = board;
  const t = TEXTS[board.language];
  const counts = { done: 0, current: 0, pending: 0 };
  board.features.forEach((feature) => {
    counts[feature.state] += 1;
  });
  const openModuleId = board.modules.find((module) =>
    module.items.some((item) => item.state === 'current')
  )?.id;
  const [mainGroup] = board.milestoneGroups;
  const headline = t.headline(board.project, total.percent, current?.id);

  return `<!DOCTYPE html>
<html lang="${board.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(t.title(board.project))}</title>
<meta name="claude:search" content="${t.search}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@700&family=Inter:wght@400;600&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#ffffff,#0d1311);--ink:light-dark(#10201c,#e8efec);--mute:light-dark(#53625e,#9fb0aa);--line:light-dark(#dfe6e3,#24302c);--track:light-dark(#e7ede9,#1d2724);--green:#00463c;--fill:light-dark(#00463c,#b9e48a);--lime:#e6f5c8;--coral:#ff6f59}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
html{scroll-padding-top:72px}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,sans-serif;overflow-x:clip}
h1,h2{font-family:"Inter Tight",Inter,system-ui,sans-serif;font-weight:700;line-height:1.05;margin:0}
h2{font-size:clamp(24px,3.4vw,34px);margin-bottom:8px}
a{color:inherit}
.band{padding-block:clamp(28px,4vw,64px);padding-left:max(5vw,16px,env(safe-area-inset-left,0px));padding-right:max(5vw,16px,env(safe-area-inset-right,0px))}
.wrap{max-width:1240px;margin:0 auto}
.hero{background:var(--green);color:#fff}
.hero h1{font-size:clamp(32px,5.4vw,52px);max-width:22ch}
.lead{color:var(--lime);margin:12px 0 0;max-width:60ch}
.figs{display:flex;flex-wrap:wrap;gap:12px 40px;margin:28px 0 24px;align-items:flex-end}
.big{font-family:"Inter Tight",Inter,sans-serif;font-size:clamp(64px,12vw,120px);line-height:.9;color:var(--lime)}
.fig{display:grid;font-size:15px;color:#cfe3dc}
.fig b{font:700 28px/1.1 "Inter Tight",Inter,sans-serif;color:#fff}
.sw{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.track{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(11,minmax(0,1fr));gap:6px}
@media(min-width:760px){.track{grid-template-columns:repeat(22,minmax(0,1fr))}}
.cell{height:34px;border-radius:6px;display:grid;place-items:center;font-size:13px;font-weight:600;background:rgba(255,255,255,.12);color:#cfe3dc;position:relative}
.cell.done{background:var(--lime);color:var(--green)}
.cell.current{background:#fff;color:var(--green);outline:2px solid var(--coral);outline-offset:2px}
.cell.stop::after{content:"";position:absolute;left:50%;bottom:-9px;width:8px;height:8px;margin-left:-4px;border-radius:50%;background:var(--coral)}
.trackkey{display:flex;flex-wrap:wrap;gap:8px 20px;margin-top:22px;font-size:14px;color:#cfe3dc}
.stops{list-style:none;padding:0;margin:20px 0 0;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.stopcard{display:grid;gap:4px;padding:14px 16px;border-radius:10px;background:rgba(255,255,255,.08)}
.sorder{font-size:13px;color:#ffb3a6}
.sname{font-weight:600}
.stopcard .chip{justify-self:start}
.chip{font-size:13px;padding:2px 10px;border-radius:999px;background:var(--track);color:var(--mute);white-space:nowrap}
.hero .chip{background:rgba(255,255,255,.14);color:#fff}
.hero .approved .chip{background:var(--lime);color:var(--green)}
.hero .review .chip{background:var(--coral);color:#2a0d07}
.sub{color:var(--mute);margin:0 0 22px;max-width:70ch}
.modules{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:0 48px}
.module{border-top:1px solid var(--line)}
.module summary{list-style:none;cursor:pointer;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;padding:16px 0;min-height:44px}
.module summary::-webkit-details-marker{display:none}
.module summary:focus-visible{outline:2px solid var(--fill);outline-offset:4px}
.mname{font-weight:600;font-size:17px}
.mcount{color:var(--mute);font-size:15px;white-space:nowrap}
.mcount b{color:var(--ink);font-size:17px}
.mdesc{grid-column:1/-1;color:var(--mute);font-size:14px}
.module[open] .mdesc::after{content:" ${t.hide}"}
.module:not([open]) .mdesc::after{content:" ${t.show}";text-decoration:underline}
.mdesc::after{color:var(--ink)}
.bar{grid-column:1/-1;height:10px;border-radius:999px;background:var(--track);overflow:hidden}
.bar i{display:block;height:100%;background:var(--fill);border-radius:999px}
.feats{list-style:none;margin:0 0 18px;padding:0}
.feat{display:grid;grid-template-columns:3.4em minmax(0,1fr) auto;gap:10px;align-items:baseline;padding:8px 0;border-top:1px dashed var(--line);font-size:15px}
.code{font-weight:600;color:var(--mute)}
.feat em{font-style:normal;color:var(--coral)}
.feat.done .chip{background:var(--fill);color:var(--bg)}
.feat.current .chip{background:var(--coral);color:#2a0d07}
.feat.current .name{font-weight:600}
.alt{background:light-dark(#f3f6f4,#121a17)}
.goals{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:0 48px}
.goal{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;padding:14px 0;border-top:1px solid var(--line)}
.glabel{font-weight:600}
.goal.met .glabel::after{content:" · ${t.met}";color:var(--fill)}
.gcount{color:var(--mute);font-size:15px;white-space:nowrap}
.gfeats{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px}
.pill{font-size:13px;padding:1px 8px;border-radius:6px;background:var(--track);color:var(--mute)}
.pill.done{background:var(--fill);color:var(--bg)}
.pill.current{background:var(--coral);color:#2a0d07}
h3{font:600 18px/1.2 Inter,sans-serif;margin:36px 0 8px}
table{border-collapse:collapse;width:100%;font-size:15px}
th,td{text-align:left;padding:10px 12px 10px 0;border-top:1px solid var(--line);vertical-align:top}
th{color:var(--mute);font-weight:600}
tr.merged .chip{background:var(--fill);color:var(--bg)}
tr.open .chip{background:var(--coral);color:#2a0d07}
code{font-size:14px;overflow-wrap:anywhere}
.scroll{overflow-x:auto}
.note,.foot{color:var(--mute);font-size:14px}
.foot{margin:0}
@media(max-width:600px){table{font-size:13px}.stack thead{display:none}.stack tr{display:grid;padding-block:10px;border-top:1px solid var(--line)}.stack td{display:flow-root;border:0;padding:3px 0;padding-inline-start:8em;text-align:start}.stack td::before{content:attr(data-l);float:inline-start;width:7.5em;margin-inline-start:-8em;white-space:normal;color:var(--mute)}.stack td:empty{display:none}}
</style>
<script>new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})</script>
</head>
<body>
<header class="band hero" id="resumen"><div class="wrap">
  <h1>${escapeHtml(headline)}</h1>
  <p class="lead">${current ? escapeHtml(t.now(current.title)) : t.allDone}${t.lead}</p>
  <div class="figs">
    <span class="big">${total.percent}<small style="font-size:.45em"> %</small></span>
    <span class="fig"><b>${total.done} ${t.of} ${total.total}</b>${t.featuresDone}</span>
    ${mainGroup ? `<span class="fig"><b>${mainGroup.met} ${t.of} ${mainGroup.goals.length}</b>${escapeHtml(mainGroup.metLabel)}</span>` : ''}
  </div>
  <ol class="track" aria-label="${t.track}">${board.features.map((feature) => renderTrackCell(feature, t)).join('')}</ol>
  <div class="trackkey">
    <span><i class="sw" style="background:var(--lime)"></i>${counts.done} ${t.counts.done}</span>
    <span><i class="sw" style="background:#fff;outline:2px solid var(--coral)"></i>${counts.current} ${t.counts.current}</span>
    <span><i class="sw" style="background:rgba(255,255,255,.2)"></i>${counts.pending} ${t.counts.pending}</span>
    <span><i class="sw" style="background:var(--coral);border-radius:50%"></i>${t.reviewStop}</span>
  </div>
  <ul class="stops" aria-label="${t.reviewStops}">${board.stops.map((stop) => renderStop(stop, t)).join('')}</ul>
</div></header>

<section class="band" id="modulos"><div class="wrap">
  <h2>${t.parts}</h2>
  <p class="sub">${t.partsDescription}</p>
  <div class="modules">${board.modules.map((module) => renderModule(module, module.id === openModuleId, t)).join('')}</div>
</div></section>

${board.milestoneGroups.map((group, index) => renderMilestoneGroup(group, index, t)).join('')}

<section class="band" id="prs"><div class="wrap">
  <h2>Pull requests${board.baseBranch ? ` ${t.against} ${escapeHtml(board.baseBranch)}` : ''}</h2>
  ${renderPullRequests(board.pullRequests, t)}
  <p class="foot" style="margin-top:28px">${t.generated(
    formatMoment(board.generatedAt, t),
    board.branch && `<code>${escapeHtml(board.branch)}</code>`,
    board.commit && `<code>${escapeHtml(board.commit)}</code>`
  )}</p>
</div></section>
</body>
</html>
`;
};

// ─── IO ─────────────────────────────────────────────────

const readText = (root, ...parts) => {
  const path = join(root, ...parts);
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
};

const readJson = (root, ...parts) => {
  const path = join(root, ...parts);
  if (!existsSync(path)) {
    throw new Error(`Falta ${join(...parts)}`);
  }
  return JSON.parse(readFileSync(path, 'utf8'));
};

const readApprovedTexts = (root) => {
  const directory = join(root, DOCS, 'qa');
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory)
    .filter((name) => name.startsWith('APROBADO') && name.endsWith('.md'))
    .map((name) => readFileSync(join(directory, name), 'utf8'));
};

const runGit = (root, args) => {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
};

const detectRepo = (root) => {
  const remote = runGit(root, ['remote', 'get-url', 'origin']);
  return remote.match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/)?.[1] ?? '';
};

/** Returns the repository's pull requests (against baseBranch if given), or null when GitHub can't be read. */
const fetchPullRequests = (repo, baseBranch) => {
  if (!repo) {
    return null;
  }
  try {
    const output = execFileSync(
      'gh',
      [
        'api',
        `repos/${repo}/pulls?state=all&per_page=100${baseBranch ? `&base=${encodeURIComponent(baseBranch)}` : ''}`,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    );
    return JSON.parse(output).map((pr) => ({
      number: pr.number,
      title: pr.title,
      url: pr.html_url,
      head: pr.head.ref,
      updatedAt: pr.updated_at,
      state: pr.merged_at
        ? 'merged'
        : pr.state === 'closed'
          ? 'closed'
          : pr.draft
            ? 'draft'
            : 'open',
    }));
  } catch {
    return null;
  }
};

const readOption = (args, name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};

const main = () => {
  const args = process.argv.slice(2);
  const root = resolve(readOption(args, '--root') ?? process.cwd());
  const out = resolve(root, readOption(args, '--out') ?? DEFAULT_OUT);
  const repo = readOption(args, '--repo') ?? detectRepo(root);
  const boardFile = readJson(root, DOCS, 'tablero.json');

  const board = buildBoard({
    featuresFile: readJson(root, DOCS, 'features.json'),
    boardFile,
    progressText: readText(root, DOCS, 'progress.md'),
    approvedTexts: readApprovedTexts(root),
    pullRequests: args.includes('--no-prs') ? null : fetchPullRequests(repo, boardFile.ramaBase),
    generatedAt: new Date().toISOString(),
    commit: runGit(root, ['rev-parse', '--short', 'HEAD']),
    branch:
      readOption(args, '--branch') ??
      runGit(root, ['rev-parse', '--abbrev-ref', 'HEAD']).replace(/^HEAD$/, ''),
  });

  if (args.includes('--json')) {
    process.stdout.write(`${JSON.stringify(board, null, 2)}\n`);
    return;
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, renderBoard(board));
  process.stdout.write(
    `${out}\n${board.total.done}/${board.total.total} funcionalidades (${board.total.percent} %)\n`
  );
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`tablero: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(2);
  }
}
