'use strict';
// Supports de rétrospective « à construire soi-même » : des pages 16/9 (960 × 540) composées de blocs placés librement
// (texte, image, émoji, forme, widget de données du sprint, post-its d'un atelier), exportées en PDF ou en PNG.
//  - Les supports sont rattachés à un sprint et enregistrés par équipe ; une page s'enregistre seule, peu après chaque modification.
//  - Les pages gardent une palette claire fixe (jamais celle du thème de l'outil) : le PDF est le même en mode clair ou sombre.
// Les règles (validation, limites) sont côté serveur (server/support.js) ; ici, édition et export.
// Utilise les fonctions de app.js (api, run, modal, confirmBox, snapshot, download…) et de retro.js (rsSlide, rsColorOf…).

const DK_W = 960, DK_H = 540;
// Décors des pages : les mêmes que ceux de l'animation (RS_THEMES), plus la page blanche.
const DK_THEMES = { blanc: 'Blanc (sobre)', ...Object.fromEntries(Object.entries(RS_THEMES).filter(([k]) => k !== 'sobre')) };
// Couleurs des graphiques (SVG) selon le décor : [accent, trait, texte discret, fond]. Blanc : palette claire fixe.
const DK_PAL = { ocean: ['#38bdf8', '#1c4a63', '#8fb4c8', '#0b2d40'], espace: ['#a78bfa', '#2a2a55', '#9a9ac8', '#13132e'], jungle: ['#34d399', '#1d4a30', '#8fb8a0', '#0c2a1a'],
  cinema: ['#f59e0b', '#3d2e25', '#b9a592', '#1e1612'], aurore: ['#4ade80', '#1b3b55', '#8fb3c6', '#0b1c2c'], sunset: ['#fb923c', '#4a2c78', '#c4a8dd', '#271644'],
  montagne: ['#60a5fa', '#263a5a', '#93a6c4', '#111b2e'], ville: ['#22d3ee', '#2a3558', '#9aa6cf', '#131a2e'], dunes: ['#fbbf24', '#54391f', '#c9ad8a', '#2a1c10'],
  zen: ['#f87171', '#2f353f', '#9aa0ab', '#1c1f25'], blueprint: ['#7dd3fc', '#2a5c94', '#9cc0e6', '#0e3560'], graphite: ['#a5b4fc', '#343941', '#9aa1ac', '#1f2226'],
  volcan: ['#f97316', '#4d2121', '#cfa39b', '#231010'], papier: ['#b45309', '#ddd3bd', '#7a7566', '#fffdf8'] };
const dkAccent = theme => (DK_PAL[theme] || ['#3451d1'])[0];
const dkDefaultColor = c => !c || c === '#1f2937';   // « couleur du décor » (l'ancien défaut est repris comme tel)
const DK_WIDGETS = { goal: 'Objectif du sprint', stats: 'Le sprint en chiffres', trend: 'Météo de l’équipe, jour après jour', burndown: 'Burndown du sprint', points: 'Story points fermés, restants et burndown', velocity: 'Vélocité comparée aux sprints précédents', throughput: 'Débit de l’équipe (Kanban)', cycle: 'Cycle time (Kanban)',
  journeys: 'Sujets passés par le brouillard ou l’orage', unfinished: 'Tickets non terminés', impediments: 'Impediments', lastActions: 'Actions des rétros précédentes', actions: 'Actions décidées ce sprint' };
const dkId = () => 'n' + Math.random().toString(16).slice(2, 10);

// Blocs neufs, posés à un endroit visible de la page.
const DK_NEW = {
  text: () => ({ type: 'text', x: 60, y: 160, w: 460, h: 120, text: 'Votre texte', size: 28, bold: false, align: 'left', color: '', bg: '' }),
  title: () => ({ type: 'text', x: 40, y: 28, w: 880, h: 78, text: 'Titre de la page', size: 44, bold: true, align: 'center', color: '', bg: '' }),
  emoji: () => ({ type: 'emoji', x: 410, y: 200, w: 140, h: 140, text: '🎯', size: 110 }),
  shape: () => ({ type: 'shape', x: 100, y: 170, w: 300, h: 160, shape: 'rect', bg: '#dbeafe', color: '' }),
  image: img => ({ type: 'image', x: 320, y: 140, w: 320, h: 240, image: img, fit: 'contain' }),
  widget: kind => ({ type: 'widget', x: 40, y: 128, w: 880, h: 384, widget: kind, scale: 0.9 }),
  notes: (sessionId, stepId) => ({ type: 'notes', x: 40, y: 128, w: 880, h: 384, sessionId, stepId, scale: 0.9 }),
};

/* ----------------------------- Rendu d'une page ----------------------------- */

function dkNotesHTML(b, sessions) {
  const s = sessions.find(x => x.id === b.sessionId), st = s && s.steps.find(x => x.id === b.stepId);
  if (!st || !st.columns) return '<p class="muted">Atelier introuvable : choisissez-en un autre dans le panneau de droite.</p>';
  const notes = s.notes.filter(n => n.stepId === st.id);
  return `<div class="dk-notes" style="--n:${st.columns.length}">${st.columns.map(c => {
    const list = notes.filter(n => n.col === c.id).sort((a, z) => z.votes - a.votes || (a.createdAt < z.createdAt ? -1 : 1));
    return `<section class="pc-${rsColorOf(st, c)}"><h4>${c.emoji ? esc(c.emoji) + ' ' : ''}${esc(c.label)} <span class="count">${list.length}</span></h4>
      ${list.map(n => `<div class="dk-pi">${esc(n.text)}${st.vote && n.votes ? ` <b class="dk-v">${n.votes} ★</b>` : ''}${rsThemeName(n, s) ? `<small>${esc(rsThemeName(n, s))}</small>` : ''}${n.author ? `<small>${esc(n.author)}</small>` : ''}</div>`).join('')}</section>`;
  }).join('')}</div>`;
}

// Données figées : le rendu enregistré est relu par le navigateur et débarrassé de tout ce qui pourrait s'exécuter.
function dkSafe(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  t.content.querySelectorAll('script, iframe, object, embed, link, meta, style, base, form').forEach(n => n.remove());
  t.content.querySelectorAll('*').forEach(n => [...n.attributes].forEach(a => {
    if (/^on/i.test(a.name) || (/^(href|src|xlink:href|action|formaction)$/i.test(a.name) && /^\s*(javascript|data:text)/i.test(a.value))) n.removeAttribute(a.name);
  }));
  return t.innerHTML;
}
// Rendu d'un widget aux couleurs du décor ; `freeze` : copie du rendu à la date du jour (le support ne bouge plus ensuite).
function dkRenderWidget(b, ctx, theme) { return rsSlide(b.widget, { ...ctx, noPoints: true }, DK_PAL[theme] || true); }   // « chiffres » : sans les story points, qui ont leurs pages
function dkFreeze(pages, ctx) {
  for (const p of pages) for (const b of p.blocks) if (b.type === 'widget') {
    try { b.html = dkRenderWidget(b, ctx, p.theme); b.frozenAt = S.state.today; } catch (e) { b.html = ''; b.frozenAt = ''; }
  }
  return pages;
}

function dkBlockHTML(b, ctx, sessions, sel, theme = 'blanc') {
  let inner = '';
  if (b.type === 'text') inner = `<div class="dk-text" style="font-size:${b.size}px;font-weight:${b.bold ? 700 : 400};text-align:${b.align};color:${dkDefaultColor(b.color) ? 'var(--text)' : esc(b.color)};${b.bg ? `background:${esc(b.bg)}` : ''}">${rsBr(b.text)}</div>`;
  else if (b.type === 'emoji') inner = `<div class="dk-emoji" style="font-size:${b.size}px">${esc(b.text)}</div>`;
  else if (b.type === 'image') inner = `<img src="${esc(b.image)}" alt="" style="object-fit:${b.fit}">`;
  else if (b.type === 'shape') inner = `<div class="dk-shape ${b.shape}" style="background:${esc(b.bg)};${b.color ? `border:4px solid ${esc(b.color)}` : ''}"></div>`;
  else {
    let html;
    try { html = b.type === 'widget' ? (b.html ? dkSafe(b.html) : dkRenderWidget(b, ctx, theme)) : dkNotesHTML(b, sessions); } catch (e) { html = `<p class="muted">Donnée indisponible (${esc(e.message)}).</p>`; }
    inner = `<div class="dk-scale${b.type === 'widget' ? ' rs-data' : ''}" style="transform:scale(${b.scale});width:${100 / b.scale}%">${html}</div>`;
  }
  return `<div class="dk-block dk-${b.type}${sel ? ' sel' : ''}" data-b="${esc(b.id)}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px">${inner}${sel ? '<span class="dk-h" data-h title="Redimensionner"></span>' : ''}</div>`;
}

// `edit` : poignée de redimensionnement et contour du bloc sélectionné (absents de l'export).
function dkPageHTML(page, ctx, sessions, edit = false, selId = '') {
  return `<div class="dk-page pg-${esc(page.theme)}">${page.bgImage ? `<div class="dk-bg" style="background-image:url('${esc(page.bgImage)}')"></div>` : ''}${page.blocks.map(b => dkBlockHTML(b, ctx, sessions, edit && b.id === selId, page.theme)).join('')}</div>`;
}

/* ----------------------------- Export PDF / PNG ----------------------------- */

// Rend chaque page à taille réelle, hors de la vue (sous un voile « Export en cours »), et en tire une image.
async function dkCanvases(deck, ctx, sessions, indexes) {
  const veil = document.createElement('div');
  veil.className = 'dk-veil';
  veil.textContent = 'Export en cours…';
  const host = document.createElement('div');
  host.className = 'dk-offscreen';
  document.body.append(host, veil);
  try {
    const out = [];
    for (const i of indexes) {
      host.innerHTML = dkPageHTML(deck.pages[i], ctx, sessions);
      await new Promise(r => setTimeout(r, 50));   // laisse les images se décoder
      out.push(await snapshot($('.dk-page', host)));
    }
    return out;
  } finally { host.remove(); veil.remove(); }
}
async function dkExport(deck, ctx, sessions, kind, pi) {
  if (kind === 'png') {
    const [c] = await dkCanvases(deck, ctx, sessions, [pi]);
    return download(c.toDataURL('image/png'), `${slug(deck.name)}-page-${pi + 1}.png`);
  }
  const canvases = await dkCanvases(deck, ctx, sessions, deck.pages.map((_, i) => i));
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [DK_W, DK_H] });
  canvases.forEach((c, i) => { if (i) pdf.addPage([DK_W, DK_H], 'landscape'); pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, DK_W, DK_H); });
  pdf.save(`${slug(deck.name)}.pdf`);
}

/* ----------------------------- Supports prérempli ----------------------------- */

// Pages de départ : « Bilan de sprint » reprend les données du sprint, puis une page par atelier déjà animé.
// Toutes les pages partagent le même décor ; titres et contenus sont centrés, avec un filet d'accent sous le titre.
function dkStarter(kind, cur, sessions, theme = 'blanc') {
  const pg = blocks => ({ theme, blocks });
  const rule = { type: 'shape', x: 435, y: 108, w: 90, h: 5, shape: 'rect', bg: dkAccent(theme), color: '' };
  const T = o => ({ ...DK_NEW.title(), ...o });
  const page = (title, ...content) => pg([T({ text: title }), { ...rule }, ...content]);
  if (kind !== 'bilan') return [pg([])];
  const pages = [
    pg([{ ...DK_NEW.emoji(), x: 410, y: 80, text: '🔁' }, T({ x: 60, y: 224, w: 840, h: 120, text: `Rétrospective\n${cur.name}`, size: 52 }),
      { ...rule, x: 435, y: 358 },
      { ...DK_NEW.text(), x: 160, y: 388, w: 640, h: 50, text: `${active().client.name} · ${active().teamInfo.boardName}`, size: 24, align: 'center' }]),
    page('Le sprint en chiffres', DK_NEW.widget('stats')),
    // Équipe Kanban : une page de débit à la place des story points et de la vélocité.
    ...(isKanban() ? [page('Débit de l’équipe', { ...DK_NEW.widget('throughput'), scale: 0.95 }), page('Cycle time', { ...DK_NEW.widget('cycle'), scale: 0.8 })]
      : [page('Story points et burndown', { ...DK_NEW.widget('points'), scale: 0.62 }), page('Vélocité du sprint', { ...DK_NEW.widget('velocity'), scale: 0.95 })]),
    ...(isKanban() ? [] : [page('Objectif du sprint', { ...DK_NEW.widget('goal'), scale: 1.1 })]),
    page('La météo de l’équipe', { ...DK_NEW.widget('trend'), scale: 1.2 }),
    page('Ce qui s’est compliqué', { ...DK_NEW.widget('journeys'), w: 430, scale: 0.75 }, { ...DK_NEW.widget('unfinished'), x: 490, w: 430, scale: 0.75 }),
    page('Impediments et actions en cours', { ...DK_NEW.widget('impediments'), w: 430, scale: 0.75 }, { ...DK_NEW.widget('lastActions'), x: 490, w: 430, scale: 0.75 }),
  ];
  const last = sessions.filter(s => s.notes.length).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
  if (last) for (const st of last.steps.filter(x => x.kind === 'postits' || x.kind === 'board')) pages.push(page(st.title, DK_NEW.notes(last.id, st.id)));
  pages.push(page('Actions décidées', { ...DK_NEW.widget('actions'), scale: 1.1 }));
  return pages;
}

// À la clôture d'une séance : support « Bilan » créé d'office (décor de la séance, chiffres figés à ce jour), une seule fois par séance.
// Il reste un support ordinaire : modifiable, exportable, supprimable.
async function dkAuto({ s, ctx, cur }) {
  const decks = await api('GET', `/retro/decks?sprintId=${cur.id || 0}`);
  if (decks.some(d => d.sessionId === s.id)) return;
  const theme = s.theme in DK_THEMES ? s.theme : 'blanc';
  const pages = dkFreeze(dkStarter('bilan', cur, [s], theme), ctx);
  await api('POST', '/retro/decks', { name: `Support · ${s.name}`, sprintId: cur.id || 0, sprintName: cur.name, sessionId: s.id, pages });
  toast('Support de la séance créé : retrouvez-le dans « Supports ». Il reste modifiable.');
}

/* ----------------------------- Liste des supports (page Rétrospective) ----------------------------- */

async function dkFill(cur) {
  const body = $('#retroDecksBody');
  if (!body) return;
  let decks;
  try { decks = (await api('GET', `/retro/decks?sprintId=${cur.id || 0}`)).filter(d => d.sprintId === (cur.id || 0)); } catch (e) { body.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; return; }
  if (!$('#retroDecksBody')) return;
  body.innerHTML = `${decks.length ? `<ul class="rs-sessions">${decks.map(d => `<li data-d="${esc(d.id)}"><div class="rs-session-main"><b>${esc(d.name)}</b>
      <span class="muted small">${plural(d.pages, 'page')} · modifié le ${fmtDate(d.updatedAt.slice(0, 10))}</span></div>
      <span class="rs-session-btns"><button class="btn primary small" data-do="edit">Modifier</button><button class="btn small" data-do="pdf">${ico('download')}PDF</button>
      <button class="btn link" data-do="del" title="Supprimer le support" aria-label="Supprimer le support">${ico('x')}</button></span></li>`).join('')}</ul>`
    : '<p class="muted small">Aucun support pour ce sprint.</p>'}
    <div class="row" style="margin-top:8px"><button class="btn primary" id="dkNew">${ico('plus')}Nouveau support</button></div>`;
  $('#dkNew').addEventListener('click', () => dkNewModal(cur));
  $$('li[data-d]', body).forEach(li => {
    const id = li.dataset.d, d = decks.find(x => x.id === id);
    $('[data-do="edit"]', li).addEventListener('click', () => dkOpen(id, cur));
    $('[data-do="pdf"]', li).addEventListener('click', () => run(async () => {
      const deck = await api('GET', `/retro/decks/${id}`), sessions = await api('GET', `/retro/sessions?sprintId=${cur.id || 0}`);
      await dkExport(deck, S.retroCtx, sessions, 'pdf');
    }));
    $('[data-do="del"]', li).addEventListener('click', async () => {
      if (await confirmBox('Supprimer le support', `« ${esc(d.name)} » (${plural(d.pages, 'page')}) sera supprimé.`, 'Supprimer', true)) run(async () => { await api('DELETE', `/retro/decks/${id}`); dkFill(cur); });
    });
  });
}

const dkSwatch = k => (k === 'blanc' ? '--sw:linear-gradient(135deg,#ffffff 55%,#3451d1)' : rsSwatchStyle(k));
async function dkNewModal(cur) {
  // Décor proposé d'office : celui de la dernière séance de la rétro, pour que le support ressemble à l'animation.
  let dkTheme0 = 'blanc';
  try { const last = (await api('GET', `/retro/sessions?sprintId=${cur.id || 0}`)).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0]; if (last && last.theme in DK_THEMES) dkTheme0 = last.theme; } catch { /* décor blanc */ }
  const m = modal(`<h2>${ico('plus')} Nouveau support</h2>
    <label class="field"><span>Nom du support</span><input type="text" id="dkName" maxlength="100" value="Support ${esc(cur.name)}"></label>
    <label class="field"><span>Décor des pages</span><span class="rs-theme-pick"><select id="dkTheme">${Object.entries(DK_THEMES).map(([k, l]) => `<option value="${k}" ${k === dkTheme0 ? 'selected' : ''}>${l}</option>`).join('')}</select><span class="rs-swatch" id="dkSwatch" style="${dkSwatch(dkTheme0)}" aria-hidden="true"></span></span></label>
    <label class="row small" style="gap:6px;margin:0 0 8px"><input type="checkbox" id="dkFreeze" checked> Figer les chiffres à aujourd’hui (le support ne suivra plus les données du sprint)</label>
    <div class="rs-tpls" role="radiogroup" aria-label="Point de départ">
      <label class="rs-tpl"><input type="radio" name="dkStart" value="bilan" checked><span><b>Bilan de sprint pré-rempli</b><br><span class="muted small">Couverture, chiffres, objectif, météo, sujets compliqués, impediments, actions, et les post-its du dernier atelier.</span></span></label>
      <label class="rs-tpl"><input type="radio" name="dkStart" value="blank"><span><b>Page vide</b><br><span class="muted small">Vous composez tout vous-même.</span></span></label></div>
    <div class="actions"><button class="btn" data-close>Annuler</button><button class="btn primary" id="dkCreate">Créer et modifier</button></div>`);
  $('#dkTheme', m.el).addEventListener('change', e => $('#dkSwatch', m.el).setAttribute('style', dkSwatch(e.target.value)));
  $('#dkCreate', m.el).addEventListener('click', () => run(async () => {
    const sessions = await api('GET', `/retro/sessions?sprintId=${cur.id || 0}`);
    const pages = dkStarter($('input[name="dkStart"]:checked', m.el).value, cur, sessions, $('#dkTheme', m.el).value);
    const d = await api('POST', '/retro/decks', { name: $('#dkName', m.el).value, sprintId: cur.id || 0, sprintName: cur.name, pages: $('#dkFreeze', m.el).checked ? dkFreeze(pages, S.retroCtx) : pages });
    m.close();
    await dkFill(cur);
    dkOpen(d.id, cur);
  }));
}

/* ----------------------------- Éditeur ----------------------------- */

const DK = { el: null, deck: null, pi: 0, sel: '', k: 1, saveT: null, thumbT: null, cur: null, ctx: null, sessions: [], status: '', lastBg: '#fff7c2' };
const dkPage = () => DK.deck.pages[DK.pi];
const dkBlock = () => dkPage().blocks.find(b => b.id === DK.sel) || null;

async function dkOpen(deckId, cur) {
  if (DK.el) return;
  let deck, sessions;
  try { [deck, sessions] = await Promise.all([api('GET', `/retro/decks/${deckId}`), api('GET', `/retro/sessions?sprintId=${cur.id || 0}`)]); } catch (e) { return toast(e.message, true); }
  Object.assign(DK, { deck, pi: 0, sel: '', cur, ctx: S.retroCtx, sessions, status: '' });
  DK.el = document.createElement('div');
  DK.el.className = 'dke';
  DK.el.setAttribute('role', 'dialog');
  DK.el.setAttribute('aria-label', 'Éditeur de support');
  const noteOpts = sessions.flatMap(s => s.steps.filter(x => x.kind === 'postits' || x.kind === 'board').map(x => `<option value="${esc(s.id)}|${esc(x.id)}">${esc(s.name)} · ${esc(x.title)}</option>`)).join('');
  DK.el.innerHTML = `<header class="dke-top">
      <input type="text" id="dkTitle" maxlength="100" value="${esc(deck.name)}" aria-label="Nom du support">
      <span class="dke-add" role="group" aria-label="Ajouter un bloc"><button class="btn small" data-add="title">Titre</button><button class="btn small" data-add="text">Texte</button>
        <label class="btn small">Image<input type="file" id="dkImgFile" accept="image/png,image/jpeg,image/webp" hidden></label>
        <button class="btn small" data-add="emoji">Émoji</button><button class="btn small" data-add="shape">Forme</button>
        <select id="dkAddWidget" aria-label="Ajouter un widget de données"><option value="">+ Données du sprint…</option>${Object.entries(DK_WIDGETS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
        <select id="dkAddNotes" aria-label="Ajouter les post-its d’un atelier"><option value="">+ Post-its d’un atelier…</option>${noteOpts}</select></span>
      <span class="spacer"></span><span class="muted small" id="dkStatus" aria-live="polite"></span>
      <button class="btn" id="dkPng" title="Télécharger la page affichée en image">${ico('download')}PNG</button><button class="btn" id="dkPdf" title="Télécharger toutes les pages en PDF">${ico('download')}PDF</button>
      <button class="btn primary" id="dkClose">Fermer</button></header>
    <div class="dke-main"><aside class="dke-side" id="dkSide" aria-label="Pages"></aside><section class="dke-stage" id="dkStage"></section><aside class="dke-insp" id="dkInsp"></aside></div>`;
  document.body.appendChild(DK.el);
  document.body.classList.add('rs-open');
  document.addEventListener('keydown', dkKey);
  window.addEventListener('resize', dkCanvas);
  dkBindTop();
  $('#dkSide', DK.el).addEventListener('click', dkSideClick);
  dkSide(); dkCanvas(); dkInspector();
}

async function dkClose() {
  if (!DK.el) return;
  await dkFlush();
  document.removeEventListener('keydown', dkKey);
  window.removeEventListener('resize', dkCanvas);
  DK.el.remove(); DK.el = null;
  document.body.classList.remove('rs-open');
  dkFill(DK.cur);
}

/* --- enregistrement : une page à la fois, peu après la dernière modification --- */
function dkChanged() {
  DK.status = 'Modifications non enregistrées…'; dkStatus();
  clearTimeout(DK.saveT); DK.saveT = setTimeout(dkFlush, 700);
  clearTimeout(DK.thumbT); DK.thumbT = setTimeout(() => dkThumb(DK.pi), 300);
}
function dkStatus() { const s = $('#dkStatus', DK.el); if (s) s.textContent = DK.status; }
async function dkFlush() {
  if (!DK.saveT) return;
  clearTimeout(DK.saveT); DK.saveT = null;
  const page = dkPage(), deck = DK.deck;
  try {
    await api('PUT', `/retro/decks/${deck.id}/pages/${page.id}`, { theme: page.theme, bgImage: page.bgImage, blocks: page.blocks });
    DK.status = 'Enregistré ✓';
  } catch (e) { DK.status = 'Non enregistré'; toast(e.message, true); }
  if (DK.el) dkStatus();
}

/* --- barre du haut --- */
function dkAddBlock(b) {
  const blk = { ...b, id: dkId() };
  dkPage().blocks.push(blk);
  DK.sel = blk.id;
  dkCanvas(); dkInspector(); dkChanged();
}
function dkBindTop() {
  const el = DK.el;
  $('#dkClose', el).addEventListener('click', dkClose);
  $('#dkTitle', el).addEventListener('change', e => run(async () => { await api('PUT', `/retro/decks/${DK.deck.id}`, { name: e.target.value }); DK.deck.name = e.target.value.trim() || DK.deck.name; }));
  $$('[data-add]', el).forEach(b => b.addEventListener('click', () => dkAddBlock(DK_NEW[b.dataset.add]())));
  $('#dkAddWidget', el).addEventListener('change', e => { if (e.target.value) dkAddBlock(DK_NEW.widget(e.target.value)); e.target.value = ''; });
  $('#dkAddNotes', el).addEventListener('change', e => { if (e.target.value) { const [s, st] = e.target.value.split('|'); dkAddBlock(DK_NEW.notes(s, st)); } e.target.value = ''; });
  $('#dkImgFile', el).addEventListener('change', e => run(async () => { const f = e.target.files[0]; e.target.value = ''; if (f) dkAddBlock(DK_NEW.image(await dkReadImage(f))); }));
  const exp = kind => run(async () => { await dkFlush(); await dkExport(DK.deck, DK.ctx, DK.sessions, kind, DK.pi); });
  $('#dkPdf', el).addEventListener('click', () => exp('pdf'));
  $('#dkPng', el).addEventListener('click', () => exp('png'));
}
// Image d'un bloc : réduite à 900 px et recompressée (400 000 caractères au plus côté serveur).
function dkReadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, 900 / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.78, out = c.toDataURL('image/jpeg', q);
      while (out.length > 380000 && q > 0.3) { q -= 0.12; out = c.toDataURL('image/jpeg', q); }
      out.length > 380000 ? reject(new Error('Image trop lourde : choisissez-en une plus petite.')) : resolve(out);
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible.')); };
    im.src = url;
  });
}

/* --- colonne des pages --- */
function dkThumbHTML(p, i) {
  return `<div class="dk-th${i === DK.pi ? ' on' : ''}" data-pi="${i}" role="button" tabindex="0" aria-label="Page ${i + 1}"><div class="dk-thin">${dkPageHTML(p, DK.ctx, DK.sessions)}</div><span class="dk-thn">${i + 1}</span></div>`;
}
function dkSide() {
  const side = $('#dkSide', DK.el), n = DK.deck.pages.length;
  side.innerHTML = `${DK.deck.pages.map(dkThumbHTML).join('')}
    <div class="dk-pbtns"><button class="btn small" data-pg="add">${ico('plus')}Page</button><button class="btn small" data-pg="dup" title="Dupliquer la page">${ico('copy')}</button>
      <button class="btn small" data-pg="up" ${DK.pi === 0 ? 'disabled' : ''} aria-label="Monter la page">↑</button><button class="btn small" data-pg="down" ${DK.pi === n - 1 ? 'disabled' : ''} aria-label="Descendre la page">↓</button>
      <button class="btn small" data-pg="del" ${n === 1 ? 'disabled' : ''} aria-label="Supprimer la page" title="Supprimer la page">${ico('x')}</button></div>`;
}
// Clics sur la colonne des pages (délégation : la colonne est redessinée à chaque changement de pages).
function dkSideClick(e) {
  const op = e.target.closest('[data-pg]'), th = e.target.closest('.dk-th');
  if (op) run(() => dkPageOp(op.dataset.pg));
  else if (th) dkGoto(Number(th.dataset.pi));
}
function dkThumb(i) { const t = $(`.dk-th[data-pi="${i}"]`, DK.el); if (t) t.outerHTML = dkThumbHTML(DK.deck.pages[i], i); }
async function dkGoto(i) { await dkFlush(); DK.pi = i; DK.sel = ''; dkSide(); dkCanvas(); dkInspector(); }
async function dkPageOp(op) {
  await dkFlush();
  const d = DK.deck, p = dkPage();
  if (op === 'add' || op === 'dup') {
    const np = await api('POST', `/retro/decks/${d.id}/pages`, { after: p.id, page: op === 'dup' ? { theme: p.theme, bgImage: p.bgImage, blocks: p.blocks } : { theme: 'blanc', blocks: [] } });
    d.pages.splice(DK.pi + 1, 0, np); DK.pi++;
  } else if (op === 'del') {
    if (!await confirmBox('Supprimer la page', `La page ${DK.pi + 1} et son contenu seront supprimés.`, 'Supprimer', true)) return;
    await api('DELETE', `/retro/decks/${d.id}/pages/${p.id}`);
    d.pages.splice(DK.pi, 1); DK.pi = Math.min(DK.pi, d.pages.length - 1);
  } else {
    const j = DK.pi + (op === 'up' ? -1 : 1), order = d.pages.map(x => x.id);
    [order[DK.pi], order[j]] = [order[j], order[DK.pi]];
    await api('PUT', `/retro/decks/${d.id}`, { order });
    [d.pages[DK.pi], d.pages[j]] = [d.pages[j], d.pages[DK.pi]]; DK.pi = j;
  }
  DK.sel = ''; dkSide(); dkCanvas(); dkInspector();
}

/* --- page en cours : affichage, sélection, déplacement et redimensionnement --- */
function dkCanvas() {
  if (!DK.el) return;
  const stage = $('#dkStage', DK.el);
  DK.k = Math.max(0.3, Math.min(((stage.clientWidth || 1100) - 48) / DK_W, ((stage.clientHeight || 700) - 48) / DK_H));
  stage.innerHTML = `<div class="dk-wrap" style="width:${DK_W * DK.k}px;height:${DK_H * DK.k}px"><div class="dk-scalebox" style="transform:scale(${DK.k})">${dkPageHTML(dkPage(), DK.ctx, DK.sessions, true, DK.sel)}</div></div>`;
  $('.dk-scalebox', stage).addEventListener('pointerdown', dkPointer);
}
function dkMoveEl(b) {
  const e = $(`.dk-scalebox .dk-block[data-b="${b.id}"]`, DK.el);   // la page affichée, pas sa vignette
  if (e) Object.assign(e.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
}
function dkPointer(ev) {
  const blk = ev.target.closest('.dk-block');
  if (!blk) { if (DK.sel) { DK.sel = ''; dkCanvas(); dkInspector(); } return; }
  const id = blk.dataset.b, b = dkPage().blocks.find(x => x.id === id);
  if (!b) return;
  const resize = !!ev.target.closest('[data-h]');
  if (DK.sel !== id) { DK.sel = id; dkCanvas(); dkInspector(); }
  const x0 = ev.clientX, y0 = ev.clientY, o = { x: b.x, y: b.y, w: b.w, h: b.h };
  let moved = false;
  ev.preventDefault();
  const mv = e => {
    const dx = (e.clientX - x0) / DK.k, dy = (e.clientY - y0) / DK.k;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 2) return;
    moved = true;
    if (resize) { b.w = Math.max(24, Math.round(o.w + dx)); b.h = Math.max(24, Math.round(o.h + dy)); } else { b.x = Math.round(o.x + dx); b.y = Math.round(o.y + dy); }
    dkMoveEl(b);
  };
  const up = () => {
    document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
    if (moved) { dkChanged(); dkInspector(); }
  };
  document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
}
function dkKey(e) {
  if (!DK.el || document.querySelector('.overlay')) return;
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement && document.activeElement.tagName);
  if (typing) return;
  const b = dkBlock();
  if (e.key === 'Escape' && DK.sel) { DK.sel = ''; dkCanvas(); dkInspector(); return; }
  if (!b) return;
  const step = e.shiftKey ? 10 : 1;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); dkRemove(); }
  else if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    if (e.key === 'ArrowLeft') b.x -= step; else if (e.key === 'ArrowRight') b.x += step; else if (e.key === 'ArrowUp') b.y -= step; else b.y += step;
    dkMoveEl(b); dkChanged(); dkInspector();
  }
}
function dkFreezeBlock(b) { try { b.html = dkRenderWidget(b, DK.ctx, dkPage().theme); b.frozenAt = S.state.today; } catch (e) { b.html = ''; b.frozenAt = ''; toast(e.message, true); } }
function dkRemove() { const p = dkPage(); p.blocks = p.blocks.filter(b => b.id !== DK.sel); DK.sel = ''; dkCanvas(); dkInspector(); dkChanged(); }

// Même décor sur toutes les pages : la page affichée part avec la prochaine sauvegarde, les autres sont enregistrées tout de suite.
async function dkThemeAll() {
  const theme = dkPage().theme;
  for (const p of DK.deck.pages) {
    if (p.theme === theme) continue;
    p.theme = theme;
    await api('PUT', `/retro/decks/${DK.deck.id}/pages/${p.id}`, { theme, bgImage: p.bgImage, blocks: p.blocks });
  }
  dkSide(); dkCanvas(); toast('Décor appliqué à toutes les pages.');
}

/* --- panneau de droite : propriétés du bloc sélectionné, ou de la page --- */
const dkNum = (b, k, label, min = 0, max = 2000) => `<label class="dk-f"><span>${label}</span><input type="number" data-p="${k}" value="${Math.round(b[k])}" min="${min}" max="${max}"></label>`;
function dkInspector() {
  const box = $('#dkInsp', DK.el), b = dkBlock(), p = dkPage();
  if (!b) {
    box.innerHTML = `<h3>Page ${DK.pi + 1}</h3><label class="field"><span>Décor de la page</span><span class="rs-theme-pick"><select data-pg="theme">${Object.entries(DK_THEMES).map(([k, l]) => `<option value="${k}" ${p.theme === k ? 'selected' : ''}>${l}</option>`).join('')}</select><span class="rs-swatch" style="${dkSwatch(p.theme)}" aria-hidden="true"></span></span></label>
      <button class="btn small" id="dkThemeAll" ${DK.deck.pages.length > 1 ? '' : 'hidden'}>Appliquer ce décor à toutes les pages</button>
      <div class="rs-img"><span class="rs-img-prev" ${p.bgImage ? `style="background-image:url('${esc(p.bgImage)}')"` : 'hidden'}></span><label class="btn small">Image de fond<input type="file" id="dkBgFile" accept="image/png,image/jpeg,image/webp" hidden></label>
        <button class="btn link small" id="dkBgDel" ${p.bgImage ? '' : 'hidden'}>Retirer</button></div>
      <p class="muted small" style="margin-top:14px">Cliquez sur un bloc pour le modifier. Glissez-le pour le déplacer, tirez son coin pour le redimensionner. Flèches : déplacer d’un pixel (Maj : dix). Suppr : supprimer.</p>`;
    return;
  }
  let f = '';
  if (b.type === 'text') f = `<label class="field"><span>Texte</span><textarea data-p="text" rows="5" maxlength="4000">${esc(b.text)}</textarea></label>
    <div class="dk-row"><label class="dk-f"><span>Taille</span><input type="number" data-p="size" value="${b.size}" min="8" max="200"></label>
      <label class="dk-f"><span>Alignement</span><select data-p="align">${[['left', 'Gauche'], ['center', 'Centré'], ['right', 'Droite']].map(([k, l]) => `<option value="${k}" ${b.align === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="dk-row"><label class="dk-f"><span>Couleur</span><input type="color" data-p="color" value="${esc(b.color || '#1f2937')}"></label>
      <label class="dk-f"><span><input type="checkbox" data-p="bgOn" ${b.bg ? 'checked' : ''}> Fond</span><input type="color" data-p="bg" value="${esc(b.bg || DK.lastBg)}"></label>
      <label class="dk-f"><span><input type="checkbox" data-p="bold" ${b.bold ? 'checked' : ''}> Gras</span></label></div>`;
  else if (b.type === 'emoji') f = `<label class="field"><span>Émoji</span><input type="text" data-p="text" value="${esc(b.text)}" maxlength="8"></label><label class="dk-f"><span>Taille</span><input type="number" data-p="size" value="${b.size}" min="16" max="400"></label>`;
  else if (b.type === 'image') f = `<label class="dk-f"><span>Ajustement</span><select data-p="fit"><option value="contain" ${b.fit === 'contain' ? 'selected' : ''}>Image entière</option><option value="cover" ${b.fit === 'cover' ? 'selected' : ''}>Remplir le cadre</option></select></label>`;
  else if (b.type === 'shape') f = `<label class="dk-f"><span>Forme</span><select data-p="shape"><option value="rect" ${b.shape === 'rect' ? 'selected' : ''}>Rectangle</option><option value="ellipse" ${b.shape === 'ellipse' ? 'selected' : ''}>Ellipse</option></select></label>
    <div class="dk-row"><label class="dk-f"><span>Remplissage</span><input type="color" data-p="bg" value="${esc(b.bg || '#dbeafe')}"></label>
      <label class="dk-f"><span><input type="checkbox" data-p="lineOn" ${b.color ? 'checked' : ''}> Contour</span><input type="color" data-p="color" value="${esc(b.color || '#3451d1')}"></label></div>`;
  else if (b.type === 'widget') f = `<div class="dk-frozen ${b.html ? 'on' : ''}"><span>${b.html ? `🔒 Chiffres figés au ${fmtDate(b.frozenAt)}` : 'Données en direct'}</span>
      <button class="btn small" data-do="${b.html ? 'unfreeze' : 'freeze'}">${b.html ? 'Repasser en direct' : 'Figer à aujourd’hui'}</button>${b.html ? '<button class="btn small" data-do="freeze">Actualiser</button>' : ''}</div>
    <label class="field"><span>Donnée du sprint</span><select data-p="widget">${Object.entries(DK_WIDGETS).map(([k, l]) => `<option value="${k}" ${b.widget === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="dk-f"><span>Zoom ${Math.round(b.scale * 100)} %</span><input type="range" data-p="scale" min="0.3" max="2" step="0.05" value="${b.scale}"></label>`;
  else if (b.type === 'notes') f = `<label class="field"><span>Atelier</span><select data-p="notesRef">${DK.sessions.flatMap(s => s.steps.filter(x => x.kind === 'postits' || x.kind === 'board').map(x => `<option value="${esc(s.id)}|${esc(x.id)}" ${b.sessionId === s.id && b.stepId === x.id ? 'selected' : ''}>${esc(s.name)} · ${esc(x.title)}</option>`)).join('') || '<option value="">Aucun atelier</option>'}</select></label>
    <label class="dk-f"><span>Zoom ${Math.round(b.scale * 100)} %</span><input type="range" data-p="scale" min="0.3" max="2" step="0.05" value="${b.scale}"></label>`;
  box.innerHTML = `<h3>${{ text: 'Texte', emoji: 'Émoji', image: 'Image', shape: 'Forme', widget: 'Données du sprint', notes: 'Post-its d’un atelier' }[b.type]}</h3>${f}
    <div class="dk-row">${dkNum(b, 'x', 'X', -300, 1260)}${dkNum(b, 'y', 'Y', -300, 840)}${dkNum(b, 'w', 'Largeur', 24, 1400)}${dkNum(b, 'h', 'Hauteur', 24, 900)}</div>
    <div class="dk-btns"><button class="btn small" data-do="front">Premier plan</button><button class="btn small" data-do="back">Arrière-plan</button><button class="btn small" data-do="dup">${ico('copy')}Dupliquer</button><button class="btn small danger" data-do="del">${ico('x')}Supprimer</button></div>`;
}

// Saisies du panneau de droite (délégation : le panneau est redessiné à chaque sélection).
document.addEventListener('input', dkField);
document.addEventListener('change', dkField);
document.addEventListener('click', dkClick);
function dkField(e) {
  const t = e.target;
  if (!DK.el || !t.closest || !t.closest('#dkInsp')) return;
  if (t.dataset.pg === 'theme') { if (e.type !== 'change') return; dkPage().theme = t.value; dkCanvas(); dkInspector(); dkChanged(); return; }
  if (t.id === 'dkBgFile') { if (e.type !== 'change' || !t.files[0]) return; run(async () => { dkPage().bgImage = await dkReadImage(t.files[0]); dkCanvas(); dkInspector(); dkChanged(); }); return; }
  const k = t.dataset.p, b = dkBlock();
  if (!k || !b) return;
  const v = t.type === 'checkbox' ? t.checked : (t.type === 'number' || t.type === 'range') ? Number(t.value) : t.value;
  if (k === 'bgOn') b.bg = v ? DK.lastBg : '';
  else if (k === 'lineOn') b.color = v ? ($('[data-p="color"]', DK.el)?.value || '#3451d1') : '';
  else if (k === 'widget') { b.widget = v; if (b.html) dkFreezeBlock(b); }
  else if (k === 'notesRef') { const [s, st] = String(v).split('|'); b.sessionId = s; b.stepId = st; }
  else if (k === 'bg' && b.type === 'text') { b.bg = v; DK.lastBg = v; }
  else if (k === 'color' && b.type === 'shape' && !$('[data-p="lineOn"]', DK.el).checked) return;
  else b[k] = typeof b[k] === 'number' && Number.isNaN(v) ? b[k] : v;
  dkMoveEl(b);
  if (e.type === 'change' || ['text', 'size', 'x', 'y', 'w', 'h', 'scale', 'color', 'bg'].includes(k)) { dkCanvas(); dkChanged(); }
  if (e.type === 'change' && ['widget', 'scale', 'notesRef', 'bold', 'bgOn', 'lineOn', 'shape', 'align', 'fit'].includes(k)) dkInspector();
}
function dkClick(e) {
  const t = e.target.closest && e.target.closest('#dkInsp [data-do], #dkBgDel, #dkThemeAll');
  if (!DK.el || !t) return;
  if (t.id === 'dkThemeAll') return run(dkThemeAll);
  if (t.id === 'dkBgDel') { dkPage().bgImage = ''; dkCanvas(); dkInspector(); dkChanged(); return; }
  const p = dkPage(), i = p.blocks.findIndex(b => b.id === DK.sel), b = p.blocks[i];
  if (!b) return;
  const k = t.dataset.do;
  if (k === 'freeze') dkFreezeBlock(b);
  else if (k === 'unfreeze') { b.html = ''; b.frozenAt = ''; }
  else if (k === 'front') { p.blocks.push(p.blocks.splice(i, 1)[0]); }
  else if (k === 'back') { p.blocks.unshift(p.blocks.splice(i, 1)[0]); }
  else if (k === 'dup') { const c = { ...JSON.parse(JSON.stringify(b)), id: dkId(), x: b.x + 20, y: b.y + 20 }; p.blocks.push(c); DK.sel = c.id; }
  else if (k === 'del') return dkRemove();
  dkCanvas(); dkInspector(); dkChanged();
}
