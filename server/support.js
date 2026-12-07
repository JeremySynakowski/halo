'use strict';
// Supports de rétrospective « à construire soi-même » : des pages à blocs libres (texte, image, widget de données du sprint,
// post-its d'un atelier, forme, émoji), exportées en PDF ou PNG par le navigateur. Stockés par équipe (t.retroDecks) ;
// ce module ne contient que les règles, sans accès disque.
//
//  - Support : { id, name, sprintId, sprintName, sessionId, pages, createdAt, updatedAt }   (sessionId : séance dont il a été tiré, '' si créé à la main)
//  - Page : { id, theme, bgImage, blocks } sur une grille de 960 × 540 ; theme : décor de la page ('blanc' par défaut)
//  - Bloc : { id, type, x, y, w, h, … } ; un widget peut être figé : html (rendu à la date frozenAt) remplace la lecture des données en direct ; l'ordre dans la page est l'ordre d'empilement (le dernier est au-dessus)

const L = require('./logic');
const { InvalidInput } = require('./suivi');
const RET = require('./retro');

const trim = v => String(v ?? '').trim();
const bad = msg => new InvalidInput(msg);

const PAGE_W = 960, PAGE_H = 540;
const TYPES = ['text', 'image', 'widget', 'notes', 'shape', 'emoji'];
// Données du sprint proposées en widget : les diapos de l'animation, plus le burndown (ou le débit Kanban) et les actions décidées.
const WIDGETS = [...RET.SLIDES, 'burndown', 'actions', 'points', 'velocity', 'throughput', 'cycle'];
// Mêmes décors que l'animation (sauf « sobre », qui suit le mode de l'outil), plus la page blanche.
const PAGE_THEMES = ['blanc', ...RET.THEMES.filter(t => t !== 'sobre')];
const MAX_PAGES = 30, MAX_BLOCKS = 40, MAX_IMG = 400000, MAX_PAGE_IMG = 900000, MAX_HTML = 120000, MAX_PAGE_HTML = 300000;

const num = (v, min, max, def) => {
  const n = Number(v);
  return v === '' || v === null || v === undefined || !Number.isFinite(n) ? def : Math.min(max, Math.max(min, Math.round(n * 100) / 100));
};
const color = v => { const c = trim(v); return /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : ''; };

function cleanBlock(raw, where) {
  const type = trim(raw && raw.type);
  if (!TYPES.includes(type)) throw bad(`${where} : type de bloc inconnu.`);
  const b = { id: trim(raw.id).slice(0, 40) || L.newID(), type, x: num(raw.x, -300, PAGE_W + 300, 40), y: num(raw.y, -300, PAGE_H + 300, 40),
    w: num(raw.w, 24, 1400, 240), h: num(raw.h, 24, 900, 120) };
  if (type === 'text') {
    b.text = trim(raw.text).slice(0, 4000);
    b.size = num(raw.size, 8, 200, 28);
    b.bold = !!raw.bold;
    b.align = ['left', 'center', 'right'].includes(raw.align) ? raw.align : 'left';
    b.color = color(raw.color);   // vide : couleur du texte du décor
    b.bg = color(raw.bg);
  } else if (type === 'emoji') {
    b.text = trim(raw.text).slice(0, 8) || '🙂';
    b.size = num(raw.size, 16, 400, 96);
  } else if (type === 'image') {
    b.image = RET.cleanImage(raw.image, MAX_IMG);
    if (!b.image) throw bad(`${where} : une image est vide.`);
    b.fit = raw.fit === 'cover' ? 'cover' : 'contain';
  } else if (type === 'widget') {
    if (!WIDGETS.includes(raw.widget)) throw bad(`${where} : widget inconnu.`);
    b.widget = raw.widget;
    b.scale = num(raw.scale, 0.3, 3, 0.8);
    // Données figées : rendu enregistré à la clôture (le navigateur l'assainit avant affichage).
    const html = typeof raw.html === 'string' ? raw.html : '';
    if (html.length > MAX_HTML) throw bad(`${where} : données figées trop volumineuses.`);
    const at = trim(raw.frozenAt);
    b.html = /^\d{4}-\d{2}-\d{2}$/.test(at) ? html : '';
    b.frozenAt = b.html ? at : '';
  } else if (type === 'notes') {
    b.sessionId = trim(raw.sessionId).slice(0, 40);
    b.stepId = trim(raw.stepId).slice(0, 40);
    b.scale = num(raw.scale, 0.3, 3, 0.8);
  } else if (type === 'shape') {
    b.shape = raw.shape === 'ellipse' ? 'ellipse' : 'rect';
    b.bg = color(raw.bg) || '#dbeafe';
    b.color = color(raw.color);
  }
  return b;
}

function cleanPage(raw, where = 'Page') {
  const theme = trim(raw && raw.theme) || 'blanc';
  if (!PAGE_THEMES.includes(theme)) throw bad(`${where} : décor inconnu.`);
  const list = Array.isArray(raw && raw.blocks) ? raw.blocks : [];
  if (list.length > MAX_BLOCKS) throw bad(`${where} : au plus ${MAX_BLOCKS} blocs par page.`);
  const seen = new Set();
  const blocks = list.map((r, i) => {
    const b = cleanBlock(r, `${where}, bloc ${i + 1}`);
    if (seen.has(b.id)) b.id = L.newID();
    seen.add(b.id);
    return b;
  });
  if (blocks.reduce((n, b) => n + (b.html ? b.html.length : 0), 0) > MAX_PAGE_HTML) throw bad(`${where} : trop de données figées sur la page.`);
  const bgImage = RET.cleanImage(raw.bgImage, MAX_IMG);
  const weight = blocks.reduce((n, b) => n + (b.image ? b.image.length : 0), 0) + bgImage.length;
  if (weight > MAX_PAGE_IMG) throw bad(`${where} : trop d'images sur la page (limitez-vous à deux ou trois).`);
  return { id: trim(raw.id).slice(0, 40) || L.newID(), theme, bgImage, blocks };
}

function createDeck(body, now = L.nowISO()) {
  const name = trim(body.name).slice(0, 100);
  if (!name) throw bad('Le nom du support est obligatoire.');
  const raw = Array.isArray(body.pages) && body.pages.length ? body.pages : [{}];
  if (raw.length > MAX_PAGES) throw bad(`Un support contient au plus ${MAX_PAGES} pages.`);
  const pages = raw.map((p, i) => ({ ...cleanPage(p, `Page ${i + 1}`), id: L.newID() }));
  return { id: L.newID(), name, sprintId: Number(body.sprintId) || 0, sprintName: trim(body.sprintName), sessionId: trim(body.sessionId).slice(0, 40), pages, createdAt: now, updatedAt: now };
}

// Nom du support, et/ou nouvel ordre des pages (`order` : identifiants de toutes les pages).
function updateDeck(d, body, now = L.nowISO()) {
  if (body.name !== undefined) {
    const name = trim(body.name).slice(0, 100);
    if (!name) throw bad('Le nom du support est obligatoire.');
    d.name = name;
  }
  if (body.order !== undefined) {
    const ids = Array.isArray(body.order) ? body.order : [];
    if (ids.length !== d.pages.length || !d.pages.every(p => ids.includes(p.id))) throw bad('Ordre des pages invalide.');
    d.pages = ids.map(id => d.pages.find(p => p.id === id));
  }
  d.updatedAt = now;
  return d;
}

function addPage(d, body, now = L.nowISO()) {
  if (d.pages.length >= MAX_PAGES) throw bad(`Un support contient au plus ${MAX_PAGES} pages.`);
  const page = { ...cleanPage(body.page || {}, 'Nouvelle page'), id: L.newID() };
  const i = d.pages.findIndex(p => p.id === body.after);
  d.pages.splice(i < 0 ? d.pages.length : i + 1, 0, page);
  d.updatedAt = now;
  return page;
}

function savePage(d, pageId, body, now = L.nowISO()) {
  const i = d.pages.findIndex(p => p.id === pageId);
  if (i < 0) return null;
  d.pages[i] = { ...cleanPage(body, `Page ${i + 1}`), id: pageId };
  d.updatedAt = now;
  return d.pages[i];
}

function removePage(d, pageId, now = L.nowISO()) {
  if (!d.pages.some(p => p.id === pageId)) return false;
  if (d.pages.length === 1) throw bad('Un support garde au moins une page.');
  d.pages = d.pages.filter(p => p.id !== pageId);
  d.updatedAt = now;
  return true;
}

const summary = d => ({ id: d.id, name: d.name, sprintId: d.sprintId, sprintName: d.sprintName, sessionId: d.sessionId || '', pages: d.pages.length, createdAt: d.createdAt, updatedAt: d.updatedAt });

module.exports = { PAGE_W, PAGE_H, TYPES, WIDGETS, PAGE_THEMES, MAX_PAGES, MAX_BLOCKS, cleanPage, createDeck, updateDeck, addPage, savePage, removePage, summary };
