'use strict';

// ---------- Référentiel météo ----------
const W = {
  soleil:     { i: '☀️', l: 'Soleil',     sujet: 'En bonne voie',            perso: 'Tout va bien, je suis serein' },
  nuage:      { i: '☁️', l: 'Nuage',      sujet: 'Vigilance, risque léger',   perso: 'Quelques difficultés, mais je gère' },
  brouillard: { i: '🌫️', l: 'Brouillard', sujet: 'Manque de visibilité',      perso: 'Je manque de visibilité' },
  orage:      { i: '⛈️', l: 'Orage',      sujet: 'Bloqué ou en danger',       perso: 'Bloqué ou en surcharge' },
};
const ORDER = ['soleil', 'nuage', 'brouillard', 'orage'];
const GRAV = { orage: 0, brouillard: 1, nuage: 2, soleil: 3 };

// Préférences d'affichage du tableau, mémorisées dans le navigateur (facultatif).
function pref(key, def) { try { return localStorage.getItem('meteo.' + key) ?? def; } catch (e) { return def; } }
function savePref(key, v) { try { localStorage.setItem('meteo.' + key, v); } catch (e) { /* stockage indisponible */ } }
// Thème : « auto » suit le système, sinon « light » ou « dark » est forcé (data-theme sur <html>, lu aussi par index.html au chargement).
const THEMES = { auto: { next: 'light', label: 'Auto', icon: 'themeAuto' }, light: { next: 'dark', label: 'Clair', icon: 'sun' }, dark: { next: 'auto', label: 'Sombre', icon: 'moon' } };
const theme = () => (pref('theme', 'auto') in THEMES ? pref('theme', 'auto') : 'auto');
function applyTheme() { if (theme() === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme(); }
applyTheme();

// Icônes SVG au trait (grille 16×16, couleur du texte), comme dans Prism. Les emojis de météo restent des emojis : ils font l'identité de Halo.
const ICONS = {
  sync: '<path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2v3.5H10"/>',
  present: '<rect x="1.8" y="2.5" width="12.4" height="8.2" rx="1.2"/><path d="M5.5 13.5h5M8 10.7v2.8"/>',
  exitPresent: '<path d="M6 2.5v3.5H2.5M10 2.5v3.5h3.5M6 13.5V10H2.5M10 13.5V10h3.5"/>',
  camera: '<path d="M1.8 5h2.6l1-1.6h5.2l1 1.6h2.6v8H1.8z"/><circle cx="8" cy="8.8" r="2.4"/>',
  check: '<path d="M3 8.5l3.2 3.2L13 4.8"/>',
  sun: '<circle cx="8" cy="8" r="2.7"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"/>',
  moon: '<path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8z"/>',
  themeAuto: '<circle cx="8" cy="8" r="6.2"/><path class="f" d="M8 1.8a6.2 6.2 0 0 0 0 12.4z"/>',
  info: '<circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v4"/><path d="M8 4.8v.1"/>',
  power: '<path d="M8 1.8v5.6"/><path d="M4.6 4a5.6 5.6 0 1 0 6.8 0"/>',
  team: '<circle cx="6" cy="5.5" r="2.2"/><path d="M1.8 13c.3-2.4 2-3.8 4.2-3.8s3.9 1.4 4.2 3.8"/><path d="M10.6 3.6a2.2 2.2 0 0 1 0 3.8M12 9.5c1.3.5 2.1 1.7 2.3 3.5"/>',
  download: '<path d="M8 2v8.5M4.5 7 8 10.5 11.5 7"/><path d="M2.5 13.5h11"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  bell: '<path d="M3.5 11.5h9l-1.2-1.6V6.8a3.3 3.3 0 0 0-6.6 0v3.1z"/><path d="M6.6 13.5h2.8"/>',
  arrow: '<path d="M3 8h10M9 4l4 4-4 4"/>',
  x: '<path d="M4 4l8 8M12 4l-8 8"/>',
  tag: '<path d="M2 2h6.2l6 6-6.2 6.2-6-6z"/><path d="M5.2 5.2v.1"/>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.2"/><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"/>',
  reset: '<path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9"/><path d="M2.5 2v3.5H6"/>',
  warn: '<path d="M8 2.2 14.6 13.6H1.4z"/><path d="M8 6.4v3.4"/><path d="M8 11.8v.1"/>',
  idea: '<path d="M6 13.5h4M6.3 11.5h3.4"/><path d="M8 1.8a4 4 0 0 0-2.4 7.2c.5.4.7.8.7 1.4v1.1h3.4v-1.1c0-.6.2-1 .7-1.4A4 4 0 0 0 8 1.8z"/>',
  trophy: '<path d="M4.5 2.5h7v3.5a3.5 3.5 0 0 1-7 0z"/><path d="M4.5 4H2.5v1a2 2 0 0 0 2 2M11.5 4h2v1a2 2 0 0 1-2 2M8 9.5v2.5M5.5 13.5h5"/>',
  sprint: '<path d="M2.5 8a5.5 5.5 0 0 1 9.6-3.6M13.5 8a5.5 5.5 0 0 1-9.6 3.6"/><path d="M12.4 1.8v2.8H9.6M3.6 14.2v-2.8h2.8"/>',
  play: '<path d="M5 3.2v9.6L12.6 8z"/>',
  pause: '<path d="M5.5 3.2v9.6M10.5 3.2v9.6"/>',
  bell: '<path d="M4 11V7.5a4 4 0 0 1 8 0V11l1.2 1.5H2.8z"/><path d="M6.6 14h2.8"/>',
  bellOff: '<path d="M4 11V7.5a4 4 0 0 1 8 0V11l1.2 1.5H2.8z"/><path d="M6.6 14h2.8M2 2l12 12"/>',
  party: '<path d="M2.5 13.5l3-8 5 5z"/><path d="M8.5 3v1.5M12 5.5l-1 .8M13.5 9h-1.6"/>',
  flag: '<path d="M4 14V2.5M4 3h8l-1.8 2.6L12 8.2H4"/>',
  dice: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.5 5.5v.1M10.5 5.5v.1M8 8v.1M5.5 10.5v.1M10.5 10.5v.1"/>',
  target: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2.6"/><path d="M8 8v.1"/>',
};
const ico = (n, label = '') => `<svg class="ico" viewBox="0 0 16 16" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'} focusable="false">${ICONS[n] || ''}</svg>`;

// Bande de sous-onglets, la même pour le Daily et la Rétrospective : sous la barre des sections, pastilles, pastille de compteur,
// sémantique d'onglets. items : [clé, libellé, compteur]. attr : nom de l'attribut data-* qui porte la clé.
// extra : actions à droite de la bande (hors sémantique d'onglets).
const subtabsHTML = (label, items, current, attr, id = '', extra = '') => `<nav class="subtabs"${id ? ` id="${id}"` : ''} aria-label="${label}">${items.map(([k, l, n]) =>
  `<button data-${attr}="${k}" class="${k === current ? 'active' : ''}"${k === current ? ' aria-current="page"' : ''}>${l}${n ? ` <span class="count">${n}</span>` : ''}</button>`).join('')}${extra ? `<div class="subactions">${extra}</div>` : ''}</nav>`;

// Sous-onglets de l'onglet « Daily » : ce qui sert pendant le daily (et seul visible en mode présentation).
const DAILY_VIEWS = [{ k: 'board', label: 'Tableau' }, { k: 'objectives', label: 'Objectifs' }, { k: 'impediments', label: 'Impediments' }, { k: 'team', label: 'Météo équipe' }];
const S = { state: null, view: 'home', lastDaily: ['board', 'objectives', 'impediments', 'team'].includes(pref('dailyView', 'board')) ? pref('dailyView', 'board') : 'board', presenting: false, showClosed: false, showOut: false, filter: '', statusFilter: '', group: pref('groupe', '') === '1', byEpic: pref('parEpic', '1') === '1', typeFilter: pref('typeFilter', ''), sort: pref('tri', 'jira'), missingMembers: [], historySprint: null, histTab: pref('histTab', 'sprint') === 'trends' ? 'trends' : 'sprint', sprints: {}, synced: false };

// ---------- Utilitaires ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(d) { if (!d) return '—'; const [y, m, j] = d.split('-'); return `${j}/${m}/${y}`; }
function fmtShort(d) { if (!d) return ''; const [, m, j] = d.split('-'); return `${j}/${m}`; }
function fmtLong(d) {
  const [y, m, j] = d.split('-').map(Number);
  const s = new Date(y, m - 1, j).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function fmtTime(t) { const d = new Date(t); return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
function daysBetween(a, b) { return Math.round((new Date(b) - new Date(a)) / 86400000); }
function avgWeather(avg) { return avg >= 3.5 ? 'soleil' : avg >= 2.5 ? 'nuage' : avg >= 1.5 ? 'brouillard' : 'orage'; }
function fmtAvg(avg) { return avg.toFixed(1).replace('.', ','); }
function wtag(w) { return w && W[w] ? `${W[w].i} ${W[w].l}` : '—'; }
function prettyChange(s) { return esc(s).replace(/(soleil|nuage|brouillard|orage) → (soleil|nuage|brouillard|orage)$/, (_, a, b) => `${W[a].i} → ${W[b].i} ${W[b].l}`); }
function isBug(type) { return /bug|bogue|anomalie/i.test(type || ''); }
// Famille de ticket, pour la couleur de l'identifiant : US vert, bug rouge, enabler orange, tâche bleu, sous-tâche blanc.
function ticketKind(type) {
  const t = String(type || '').toLowerCase();
  // L'ordre compte : « Enabler Story » est un enabler, « Sous-tâche » n'est pas une tâche.
  if (/sous[- ]?t[âa]che|sub[- ]?task/.test(t)) return 'subtask';
  if (/epic|[ée]pop[ée]e/.test(t)) return 'epic';
  if (/enabler|habilitant|facilitateur/.test(t)) return 'enabler';
  if (/bug|bogue|anomalie/.test(t)) return 'bug';
  if (/story|r[ée]cit|histoire/.test(t)) return 'us';
  if (/t[âa]che|task/.test(t)) return 'task';
  return 'other';
}
// Identifiant Jira coloré selon le type de ticket ; en lien vers Jira si l'URL est fournie.
function keyBadge(key, type, url) {
  const label = `${esc(key)}`;
  const title = type ? ` title="${esc(type)}"` : '';
  const cls = `key k-${ticketKind(type)}`;
  return url ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener"${title}>${label}</a>` : `<span class="${cls}"${title}>${label}</span>`;
}
// Mention du type de ticket : les bugs en rouge, les autres types en neutre.
function typeChip(type) {
  if (!type) return '';
  return isBug(type) ? `<span class="chip bug">🐞 ${esc(type)}</span>` : `<span class="chip">${esc(type)}</span>`;
}
function slug(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase(); }

async function api(method, path, body) {
  const r = await fetch('/api' + path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  if ((r.headers.get('content-type') || '').includes('json')) data = await r.json();
  if (r.status === 401 && path !== '/login' && !path.startsWith('/password')) {
    S.state = null;
    renderAuth();
    throw new Error(data?.error || 'Session expirée');
  }
  if (!r.ok) { const e = new Error(data?.error || `Erreur ${r.status}`); e.status = r.status; throw e; }
  return data;
}

function toast(msg, error = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (error ? ' error' : '');
  if (error) t.setAttribute('role', 'alert');   // une erreur est annoncée tout de suite par les lecteurs d'écran
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), error ? 7000 : 3500);
}
async function run(fn) { try { return await fn(); } catch (e) { toast(e.message, true); } }

// Fenêtre « À propos » : qui a conçu l'outil, version, origine de l'idée.
function aboutModal() {
  modal(`<div class="about"><img class="logo" src="logo.svg" alt="" width="56" height="56">
    <h2>Halo</h2><p class="muted">Le compagnon du Scrum Master</p>
    <dl><dt>Conçu et développé par</dt><dd>Jérémy Synakowski</dd>
      ${S.state.version ? `<dt>Version</dt><dd>${esc(S.state.version)}</dd>` : ''}</dl>
    <details class="about-more"><summary>Pourquoi Halo ?</summary>
      <p>Un halo, c’est la lumière autour d’un astre : elle ne remplace rien, elle fait voir ce qui est déjà là. Halo veut faire de même pour une équipe : éclairer le sprint, la météo de chacun, les sujets qui coincent, pour que la conversation porte sur l’essentiel.</p>
      <p>Il prépare le terrain pour que le Scrum Master garde du temps pour ce qui compte : l’écoute, le dialogue, l’accompagnement. Le Scrum Master pilote ; les décisions restent à l’équipe.</p></details>
    <details class="about-more"><summary>Que fait Halo ?</summary>
      <ul><li><b>Daily</b> : tableau du sprint synchronisé avec Jira, météo de l’équipe, photo du jour, mode présentation.</li>
        <li><b>Suivi</b> : objectifs, impediments avec leur âge, actions de rétrospective suivies d’un sprint à l’autre.</li>
        <li><b>Rétrospective</b> : chiffres du sprint (story points, burndown, vélocité), ateliers animés pas à pas, collecte, regroupement et vote.</li>
        <li><b>Séance partagée</b> : chaque participant rejoint depuis son poste pour saisir sa météo, ses post-its anonymes, ses votes et son ROTI.</li>
        <li><b>Historique</b> : comparaison des sprints et tendances de l’équipe.</li>
        <li><b>Supports</b> : bilan de sprint à composer et à exporter en PDF.</li></ul></details>
    <div class="actions"><button class="btn primary" data-close>Fermer</button></div></div>`);
}

function modal(html, { wide = false, full = false, onClose } = {}) {
  const ov = document.createElement('div');
  ov.className = 'overlay' + (full ? ' full' : '');
  ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''} ${full ? 'full' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); onClose && onClose(); };
  const onKey = e => { if (e.key === 'Escape' && ov === [...document.querySelectorAll('.overlay')].pop()) close(); };   // Échap ne ferme que la fenêtre du dessus
  document.addEventListener('keydown', onKey);
  ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
  $$('[data-close]', ov).forEach(b => b.addEventListener('click', close));
  (document.fullscreenElement || document.body).appendChild(ov);   // en plein écran (animation de rétro), seul le contenu de l'élément plein écran est visible
  const first = $('input, textarea, select', ov);
  if (first) first.focus();
  return { el: ov, close };
}

function confirmBox(title, text, okLabel = 'Confirmer', danger = false) {
  return new Promise(resolve => {
    let done = false;
    const m = modal(`<h2>${esc(title)}</h2><p>${text}</p>
      <div class="actions"><button class="btn" data-close>Annuler</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button></div>`,
      { onClose: () => { if (!done) resolve(false); } });
    $('[data-ok]', m.el).addEventListener('click', () => { done = true; m.close(); resolve(true); });
  });
}

// Remplace window.prompt : saisie d'une ligne dans une fenêtre de l'outil. Renvoie le texte saisi, ou null si l'on annule.
function promptBox(title, label, value = '', okLabel = 'Valider') {
  return new Promise(resolve => {
    let done = false;
    const m = modal(`<h2>${esc(title)}</h2><form><label>${esc(label)}<input type="text" name="v" value="${esc(value)}" autocomplete="off"></label>
      <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary">${esc(okLabel)}</button></div></form>`,
      { onClose: () => { if (!done) resolve(null); } });
    $('form', m.el).addEventListener('submit', e => { e.preventDefault(); done = true; m.close(); resolve(e.target.v.value); });
  });
}

// ---------- Démarrage et authentification ----------
async function boot() {
  const st = await api('GET', '/status');
  if (!st.authenticated) return renderAuth();
  await load();
}

function renderAuth() {
  document.body.classList.remove('presenting');
  $('#app').innerHTML = `<div class="center"><form class="card auth" id="authForm">
    <h1 class="brandline"><img class="logo" src="logo.svg" alt=""> Halo</h1>
    <p class="muted small">L'outil compagnon du Scrum Master</p>
    <p class="muted">Connectez-vous pour continuer.</p>
    <label class="field"><span>Mot de passe</span><input type="password" name="pw" autocomplete="current-password" required></label>
    <button class="btn primary big" style="width:100%">Se connecter</button>
  </form></div>`;
  const f = $('#authForm');
  f.pw.focus();
  f.addEventListener('submit', e => {
    e.preventDefault();
    run(async () => { await api('POST', '/login', { password: f.pw.value }); await load(); });
  });
}

function passwordModal() {
  const on = S.state.passwordEnabled;
  const m = modal(`<h2>${on ? 'Changer le mot de passe' : 'Protéger l\'outil par un mot de passe'}</h2><form id="pwf">
    ${on ? '<label class="field"><span>Mot de passe actuel</span><input type="password" name="cur" autocomplete="current-password" required></label>' : ''}
    <label class="field"><span>${on ? 'Nouveau mot de passe' : 'Mot de passe'} (8 caractères minimum)</span><input type="password" name="pw" autocomplete="new-password" required minlength="8"></label>
    <label class="field"><span>Confirmer le mot de passe</span><input type="password" name="pw2" autocomplete="new-password" required></label>
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary">${on ? 'Changer' : 'Activer'}</button></div></form>`);
  const f = $('#pwf', m.el);
  f.pw.focus();
  f.addEventListener('submit', e => {
    e.preventDefault();
    if (f.pw.value !== f.pw2.value) return toast('Les deux mots de passe ne correspondent pas.', true);
    run(async () => { await api('PUT', '/password', { password: f.pw.value, current: f.cur?.value }); m.close(); toast(on ? 'Mot de passe changé.' : 'Mot de passe activé.'); await load(); });
  });
}

function disablePasswordModal() {
  const m = modal(`<h2>Désactiver le mot de passe</h2><form id="pwd">
    <p class="muted small">L'outil s'ouvrira sans connexion. Saisissez le mot de passe actuel pour confirmer.</p>
    <label class="field"><span>Mot de passe actuel</span><input type="password" name="cur" autocomplete="current-password" required></label>
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn danger">Désactiver</button></div></form>`);
  const f = $('#pwd', m.el);
  f.cur.focus();
  f.addEventListener('submit', e => {
    e.preventDefault();
    run(async () => { await api('POST', '/password/disable', { current: f.cur.value }); m.close(); toast('Mot de passe désactivé.'); await load(); });
  });
}

// Reconstruit la page en gardant la position de défilement (rafraîchissement automatique, synchro Jira) : sans cela, la page
// remontait en haut à chaque rafraîchissement.
function renderKeepScroll() {
  const x = window.scrollX, y = window.scrollY;
  render();
  window.scrollTo(x, y);
  requestAnimationFrame(() => window.scrollTo(x, y));
}

async function load(keepScroll) {
  S.state = await api('GET', '/state');
  if (keepScroll) renderKeepScroll(); else render();
  if (!S.synced && active()) { S.synced = true; doSync(true); }
}

// Rafraîchit l'affichage chaque minute (la synchronisation Jira automatique tourne côté serveur),
// sauf pendant une saisie ou quand une fenêtre est ouverte.
setInterval(() => {
  if (!S.state || !active() || document.hidden) return;
  if (document.querySelector('.overlay, .personal-overlay')) return;
  const el = document.activeElement;
  if (el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
  if (S.view === 'history' || S.view === 'retro') return;
  api('GET', '/state').then(st => { S.state = st; renderKeepScroll(); }).catch(() => {});
}, 60000);
async function refresh() { await run(load); }

// ---------- Structure générale ----------
function active() { return S.state && S.state.active; }
// Équipe suivie en Kanban (board sans sprints) : périodes de N semaines à la place des sprints.
const isKanban = () => !!(active() && active().teamInfo && active().teamInfo.kanban);
const openImpediments = a => (a.impediments || []).filter(x => !x.resolvedAt).length;

function render() {
  if (!S.state.client) return renderOnboarding();
  const a = active();
  if (!a) return renderNoTeam();
  const c = a.client;
  const sprint = a.sprint;
  const ti = a.teamInfo;
  const clients = S.state.clients || [];
  const auto = ti.selectedSprintId === 0;
  $('#app').innerHTML = `
  <header class="top">
    <span class="brand brandline"><img class="logo" src="logo.svg" alt=""> Halo</span>
    <nav class="tabs" aria-label="Sections">
      <button data-v="home" class="cfg">Accueil</button>
      ${(c.teams || []).length > 1 ? '<button data-v="teams" class="cfg">Équipes</button>' : ''}
      <button data-v="daily">Daily</button>
      <button data-v="retro" class="cfg">Rétrospective</button>
      <button data-v="history" class="cfg">Historique</button>
      <button data-v="settings" class="cfg">Paramètres</button>
    </nav>
    <span class="spacer"></span>
    <div class="actions">
      <span class="sep cfg" aria-hidden="true"></span>
      ${postesPillHTML()}
      <button class="btn ghost cfg" id="syncBtn" title="Synchroniser avec Jira (${a.lastSync && !a.lastSync.startsWith('0001') ? 'dernière synchro à ' + new Date(a.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'jamais synchronisé'}${S.state.syncMinutes ? ', automatique toutes les ' + S.state.syncMinutes + ' min' : ', synchro automatique désactivée'})">${ico('sync')}<span class="sync-at">${a.lastSync && !a.lastSync.startsWith('0001') ? new Date(a.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'jamais'}</span></button>
      <button class="btn ghost icon cfg" id="themeBtn" title="Thème : ${THEMES[theme()].label} (cliquez pour changer ; Auto suit le système)" aria-label="Thème : ${THEMES[theme()].label}">${ico(THEMES[theme()].icon)}</button>
      <button class="btn ghost icon cfg" id="aboutBtn" title="À propos de Halo" aria-label="À propos de Halo">${ico('info')}</button>
      <button class="btn ghost icon cfg" id="quitBtn" title="Arrêter l'outil" aria-label="Quitter">${ico('power')}</button>
    </div>
  </header>
  ${DAILY_VIEWS.some(v => v.k === S.view) ? subtabsHTML('Daily', DAILY_VIEWS.map(v => [v.k, v.label, v.k === 'impediments' ? openImpediments(a) : 0]), S.view, 'sv', '', `<button class="btn" id="presentBtn">${ico(S.presenting ? 'exitPresent' : 'present')}${S.presenting ? 'Quitter la présentation' : 'Présentation'}</button><button class="btn primary" id="photoBtn" ${S.state.weekend ? 'disabled title="Les photos se prennent du lundi au vendredi"' : ''}>${ico(a.photoToday ? 'check' : 'camera')}Photo du jour</button>`) : ''}
  ${S.view === 'history' ? subtabsHTML('Historique', [['sprint', 'Par sprint', 0], ['trends', 'Tendances', 0]], S.histTab, 'ht') : ''}
  ${S.view === 'retro' ? subtabsHTML('Rétrospective', RETRO_TABS.map(([k, l]) => [k, l, 0]), retroTab(), 't', 'retroSubtabs') : ''}
  <main id="main"></main>`;
  if (S.view === 'teams' && (c.teams || []).length < 2) S.view = 'home';   // une seule équipe : pas de vue d'ensemble
  const topEl = $('header.top'); if (topEl) document.documentElement.style.setProperty('--top-h', topEl.offsetHeight + 'px'); // en-tête des colonnes collé sous l'en-tête
  if (S.presenting && !DAILY_VIEWS.some(v => v.k === S.view)) S.view = S.lastDaily;
  if (DAILY_VIEWS.some(v => v.k === S.view)) { S.lastDaily = S.view; savePref('dailyView', S.view); }
  $$('nav.tabs button').forEach(b => {
    const cur = b.dataset.v === S.view || (b.dataset.v === 'daily' && DAILY_VIEWS.some(v => v.k === S.view));
    b.classList.toggle('on', cur);
    if (cur) b.setAttribute('aria-current', 'page');
    b.addEventListener('click', () => { S.view = b.dataset.v === 'daily' ? S.lastDaily : b.dataset.v; render(); });
  });
  $$('nav.subtabs button[data-ht]').forEach(b => b.addEventListener('click', () => { S.histTab = b.dataset.ht; savePref('histTab', S.histTab); render(); }));
  $$('nav.subtabs button[data-sv]').forEach(b => b.addEventListener('click', () => { S.view = b.dataset.sv; render(); }));
  $('#syncBtn').addEventListener('click', () => doSync(false));
  $('#presentBtn')?.addEventListener('click', togglePresent);
  $('#photoBtn')?.addEventListener('click', takePhoto);
  $('#themeBtn').addEventListener('click', () => { savePref('theme', THEMES[theme()].next); applyTheme(); render(); }); // redessine : les graphiques lisent les couleurs à l'affichage
  $('#aboutBtn').addEventListener('click', aboutModal);
  $('#quitBtn').addEventListener('click', quitApp);
  ({ home: renderHome, teams: renderTeams, board: renderBoard, team: renderTeam, objectives: renderObjectives, impediments: renderImpediments, history: renderHistory, retro: () => renderHistory('retro'), settings: renderSettings })[S.view]();
  postesBindPill();
}

window.addEventListener('resize', () => { const t = $('header.top'); if (t) document.documentElement.style.setProperty('--top-h', t.offsetHeight + 'px'); });

function togglePresent() {
  S.presenting = !S.presenting;
  if (S.presenting && !DAILY_VIEWS.some(v => v.k === S.view)) S.view = S.lastDaily; // la présentation s'ouvre sur le daily, sous-menus visibles
  document.body.classList.toggle('presenting', S.presenting);
  if (S.presenting && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  if (!S.presenting && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  render();
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && S.presenting) togglePresent(); });

async function doSync(quiet) {
  const btn = $('#syncBtn');
  if (btn) { btn.disabled = true; btn.classList.add('busy'); btn.innerHTML = `${ico('sync')}<span class="sync-at">Synchro…</span>`; }
  try {
    const r = await api('POST', '/sync');
    S.missingMembers = r.missingMembers || [];
    if (!quiet) { toast('Synchronisation Jira terminée.'); delete S.sprints[active()?.teamInfo?.id]; }
    if (S.missingMembers.length) toast(`${S.missingMembers.length} personne(s) du sprint ne sont pas dans la liste des membres : voir Paramètres.`);
  } catch (e) { toast(e.message, true); }
  await run(() => load(true));
}

async function quitApp() {
  if (!await confirmBox('Quitter Halo', 'L\'outil va s\'arrêter. Relancez l\'exécutable pour le rouvrir.', 'Quitter')) return;
  // Le serveur s'arrête : on réutilise le logo déjà chargé, il ne pourrait plus être téléchargé.
  const logo = $('.logo');
  await run(() => api('POST', '/quit'));
  $('#app').innerHTML = '<div class="center"><div class="card auth"><h1 class="brandline"> À bientôt !</h1><p class="muted">Halo est arrêté. Vous pouvez fermer cet onglet.</p></div></div>';
  if (logo) $('#app h1').prepend(logo);
}

// ---------- Premier lancement : création d'un profil client ----------
function clientFormFields(c = {}) {
  return `
    <label class="field"><span>Nom du client</span><input type="text" name="name" value="${esc(c.name)}" required></label>
    <label class="field"><span>URL de l'instance Jira</span><input type="url" name="jiraUrl" value="${esc(c.jiraUrl)}" placeholder="https://entreprise.atlassian.net" required></label>
    <label class="field"><span>Adresse email du compte Atlassian</span><input type="email" name="email" value="${esc(c.email)}" required></label>
    <label class="field"><span>Jeton d'API Jira ${c.tokenHint ? `(actuel : ${esc(c.tokenHint)} — laisser vide pour le conserver)` : ''}</span>
      <input type="password" name="token" autocomplete="off" ${c.id ? '' : 'required'}></label>
    <p class="small muted" style="margin-top:-6px">Créez un jeton sur <b>id.atlassian.com → Sécurité → Jetons d'API</b>. Il est chiffré sur ce poste et n'est plus jamais affiché.</p>
    <label class="field"><span>Date d'expiration du jeton (facultatif, pour être prévenu 14 jours avant)</span><input type="date" name="tokenExpiry" value="${esc(c.tokenExpiry)}"></label>`;
}
function readClientForm(f) {
  return { name: f.name.value, jiraUrl: f.jiraUrl.value, email: f.email.value, token: f.token.value, tokenExpiry: f.tokenExpiry.value };
}

async function fillSprints(ti, sprint) {
  let list = S.sprints[ti.id];
  if (!list) {
    try { list = S.sprints[ti.id] = await api('GET', '/sprints'); } catch (e) { return; }
  }
  const sel = $('#sprintSel');
  if (!sel) return;
  const kb = !!ti.kanban, label = kb ? { active: 'en cours', future: 'à venir', closed: 'terminée' } : { active: 'en cours', future: 'à venir', closed: 'terminé' };
  const opts = list.map(x => `<option value="${x.id}" ${ti.selectedSprintId === x.id ? 'selected' : ''}>${esc(x.name)} — ${label[x.state] || x.state}${x.start ? ' (' + fmtShort(x.start) + ' → ' + fmtShort(x.end) + ')' : ''}</option>`).join('');
  sel.innerHTML = `<option value="0" ${ti.selectedSprintId === 0 ? 'selected' : ''}>${kb ? 'Période en cours (auto)' : 'Sprint actif (auto)'}${ti.selectedSprintId === 0 && sprint ? ' : ' + esc(sprint.name) : ''}</option>${opts}`;
}

function renderNoTeam() {
  const c = S.state.client;
  $('#app').innerHTML = `<div class="center"><div class="card" style="width:min(520px,100%)">
    <h2 class="brandline" style="margin-bottom:6px"><img class="logo" src="logo.svg" alt=""> ${esc(c.name)}</h2>
    <p class="muted">Connecté au Jira du client. Choisissez maintenant l'équipe (board Scrum ou Kanban) à suivre.</p>
    ${(S.state.warnings || []).map(w => `<div class="banner">⚠️ ${esc(w)}</div>`).join('')}
    <div class="row"><button class="btn primary big" id="pickTeam">Choisir l'équipe</button>
    ${(S.state.clients || []).length > 1 ? '<button class="btn" id="otherClient">Changer de client</button>' : ''}</div>
  </div></div>`;
  $('#pickTeam').addEventListener('click', () => chooseBoard(c.id));
  $('#otherClient')?.addEventListener('click', () => { S.state.client = null; renderOnboarding(); });
}

function renderOnboarding() {
  const has = (S.state.clients || []).length > 0;
  $('#app').innerHTML = `<div class="center"><form class="card" id="cf" style="width:min(560px,100%)">
    <h2 class="brandline" style="margin-bottom:6px"><img class="logo" src="logo.svg" alt=""> ${has ? 'Choisir un client' : 'Premier client'}</h2>
    ${has ? `<div class="row" style="margin-bottom:16px">${S.state.clients.map(c => `<button type="button" class="btn" data-act="${c.id}">${esc(c.name)}</button>`).join('')}</div><h3 style="margin-bottom:10px">ou créer un nouveau client</h3>` :
      '<p class="muted">Renseignez la connexion Jira du client. L\'outil testera la connexion puis vous proposera ses boards.</p>'}
    ${clientFormFields()}
    <button class="btn primary big" style="width:100%">Tester la connexion et continuer</button>
    ${has ? '' : '<p class="muted small" style="margin:14px 0 0;text-align:center">Vous utilisez déjà Halo sur un autre poste ? <button type="button" class="btn link" id="pcStart">Reprendre mes données depuis le dossier synchronisé</button></p>'}
  </form></div>`;
  $('#pcStart')?.addEventListener('click', postesStartBox);
  $$('[data-act]').forEach(b => b.addEventListener('click', () => run(async () => { await api('POST', `/clients/${b.dataset.act}/activate`); await load(); })));
  const f = $('#cf');
  f.addEventListener('submit', e => {
    e.preventDefault();
    const btn = $('button.primary', f);
    btn.disabled = true; btn.textContent = '⏳ Test de la connexion…';
    run(async () => {
      try {
        const r = await api('POST', '/clients', readClientForm(f));
        toast(`Connecté à Jira en tant que ${r.connectedAs}.`);
        await load();
        chooseBoard(r.id);
      } finally { btn.disabled = false; btn.textContent = 'Tester la connexion et continuer'; }
    });
  });
}

async function chooseBoard(clientId) {
  const m = modal(`<h2>Choisir l'équipe</h2><p class="muted">⏳ Chargement des boards…</p>`);
  let boards;
  try { boards = await api('GET', `/clients/${clientId}/boards`); } catch (e) { m.close(); return toast(e.message, true); }
  if (!boards.length) { m.close(); return toast('Aucun board accessible avec ce compte.', true); }
  $('.modal', m.el).innerHTML = `<h2>Choisir l'équipe (board Jira)</h2>
    <label class="field"><span>Filtrer</span><input type="text" id="bf" placeholder="Nom du board…"></label>
    <select id="bs" size="10" style="height:auto">${boards.map(b => `<option value="${b.id}">${esc(b.name)} (#${b.id})${b.type === 'kanban' ? ' · Kanban' : ''}</option>`).join('')}</select>
    <div class="actions"><button class="btn" data-close>Plus tard</button><button class="btn primary" id="bok">Suivre cette équipe</button></div>`;
  $$('[data-close]', m.el).forEach(b => b.addEventListener('click', m.close));
  const sel = $('#bs', m.el);
  sel.selectedIndex = 0;
  $('#bf', m.el).focus();
  $('#bf', m.el).addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    $$('option', sel).forEach(o => { o.hidden = !o.textContent.toLowerCase().includes(q); });
  });
  $('#bok', m.el).addEventListener('click', () => run(async () => {
    const b = boards.find(x => String(x.id) === sel.value);
    if (!b) return toast('Choisissez un board.', true);
    await api('POST', `/clients/${clientId}/teams`, { boardId: b.id, boardName: b.name, boardType: b.type || '' });
    m.close();
    S.historySprint = null;
    await load();
    await doSync(false);
  }));
}

// ---------- Tableau ----------
// Catégorie de ticket : 'us', 'bug', ou 'autre' (types ajoutés à la main, sujets manuels).
function kind(s) { const k = ticketKind(s.jiraType); return k === 'us' || k === 'bug' ? k : 'autre'; }
function keyNum(s) { const m = /-(\d+)$/.exec(s.jiraKey || ''); return m ? Number(m[1]) : 0; }

// Ordre de priorité Jira (Rank du board) ; les sujets sans rang (créés à la main) viennent ensuite.
function byJiraRank(x, y) {
  const rx = x.rank ?? Infinity, ry = y.rank ?? Infinity;
  return rx !== ry ? rx - ry : x.title.localeCompare(y.title);
}

// Terminé dans l'outil ou dans Jira (statut de la catégorie « Terminé »).
function isDone(s) { return s.status === 'termine' || !!s.jiraDone || !!s.done || !!s.doneByParent; }
// Un ticket clos au statut Jira « Ignoré » s'affiche « Ignoré » ; sinon « Terminé ».
function isIgnored(status) { return /ignor/i.test(status || ''); }
function doneChip(status) { return isIgnored(status) ? '<span class="chip ignored">⊘ Ignoré</span>' : '<span class="chip done">✓ Terminé</span>'; }
const OUT_TAG = '<span class="done-tag out" title="Ticket retiré du sprint dans Jira">↪ Sorti du sprint</span>';
function doneTag(status) { return isIgnored(status) ? '<span class="done-tag ignored">⊘ Ignoré</span>' : '<span class="done-tag">✓ Terminé</span>'; }

// Ticket clos dans Jira : statut « Terminé(e) » ou « Ignoré », ou tout statut de la catégorie « Terminé ».
// Ces sujets sont masqués du tableau (ils restent dans l'historique).
// Une sous-tâche dont le ticket parent est terminé l'est aussi (doneByParent), même restée ouverte dans Jira.
function closedInJira(s) { return !!s.jiraDone || !!s.doneByParent || /termin|ignor/i.test(s.jiraStatus || ''); }

// Sujets du tableau avant les filtres de météo, de statut et de type.
// Les tickets clos dans Jira et ceux sortis du sprint sont masqués tant qu'on ne demande pas à les voir.
function boardSubjects(a) {
  return a.subjects.filter(s => (s.status === 'actif' || s.status === 'termine' || (s.status === 'hors_sprint' && S.showOut))
    && (S.showClosed || !closedInJira(s)));
}

// Statuts Jira dans l'ordre du flux : à faire, en cours, terminé (catégorie Jira), puis par nom.
const CAT_ORDER = { new: 0, indeterminate: 1, done: 2 };
function statusList(subjects) {
  const m = new Map();
  for (const s of subjects) {
    if (!s.jiraStatus) continue;
    const e = m.get(s.jiraStatus) || { name: s.jiraStatus, cat: CAT_ORDER[s.jiraStatusCategory] ?? (closedInJira(s) ? 2 : 1), count: 0 };
    e.count++;
    m.set(s.jiraStatus, e);
  }
  return [...m.values()].sort((x, y) => (x.cat - y.cat) || x.name.localeCompare(y.name));
}

// Place chaque sous-tâche juste sous son ticket parent lorsque celui-ci est dans la liste.
function nestChildren(list) {
  const keys = new Set(list.map(s => s.jiraKey).filter(Boolean));
  const kids = new Map();
  const top = [];
  for (const s of list) {
    if (s.jiraParent && keys.has(s.jiraParent)) kids.set(s.jiraParent, [...(kids.get(s.jiraParent) || []), s]);
    else top.push(s);
  }
  const out = [];
  const add = s => { out.push(s); for (const k of kids.get(s.jiraKey) || []) add(k); };
  top.forEach(add);
  return out;
}

function visibleSubjects(a) {
  return nestChildren(sortSubjects(filterSubjects(a)));
}

// Statut qui place un sujet : celui de son ancêtre le plus haut présent dans la liste, pour qu'une sous-tâche
// suive son ticket parent dans le filtre et le regroupement par statut, quel que soit son propre statut.
function placingStatus(s, byKey) {
  let x = s;
  for (let i = 0; i < 5 && x.jiraParent && byKey.has(x.jiraParent); i++) x = byKey.get(x.jiraParent);
  return x.jiraStatus;
}

function filterSubjects(a) {
  let list = boardSubjects(a);
  if (S.statusFilter) {
    const byKey = new Map(list.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
    list = list.filter(s => placingStatus(s, byKey) === S.statusFilter);
  }
  if (S.filter === 'alerte') list = list.filter(s => (s.alerts || []).some(x => !x.resolvedAt));
  else if (S.filter) list = list.filter(s => s.weather === S.filter);
  if (S.typeFilter) list = list.filter(s => kind(s) === S.typeFilter);
  return list;
}

function sortSubjects(list) {
  const byWeather = (x, y) => (isDone(x) - isDone(y)) || (GRAV[x.weather] - GRAV[y.weather]) || (x.status === 'hors_sprint') - (y.status === 'hors_sprint') || x.title.localeCompare(y.title);
  if (S.sort === 'meteo') return list.sort(byWeather);
  if (S.sort === 'jira') return list.sort(byJiraRank);
  // Classement par type : le type choisi en premier, puis les autres ; dans chaque groupe, du ticket le plus récent au plus ancien.
  const rank = S.sort === 'bug' ? { bug: 0, us: 1, autre: 2 } : { us: 0, bug: 1, autre: 2 };
  return list.sort((x, y) => (rank[kind(x)] - rank[kind(y)]) || (keyNum(y) - keyNum(x)) || byWeather(x, y));
}

function countsHTML(counts) {
  return `<div class="counts">${ORDER.map(w => `<span class="count" title="${W[w].l}">${W[w].i}<span class="n">${counts[w] || 0}</span><span class="muted small">${W[w].l}</span></span>`).join('')}</div>`;
}

function teamCardHTML(team) {
  if (team.avg == null) return `<p class="muted">Météo de l'équipe non disponible : aucune météo personnelle saisie aujourd'hui.</p>`;
  const w = avgWeather(team.avg);
  return `<div class="row" style="gap:14px"><span style="font-size:2.4rem">${W[w].i}</span>
    <div><div style="font-size:1.6rem;font-weight:700">${fmtAvg(team.avg)} <span class="muted small">/ 4</span></div>
    <div class="muted small">${W[w].l} · ${team.responses} réponse(s) sur ${team.present} présent(s)</div></div></div>`;
}

// ---------- Tickets qui n'avancent plus ----------
// Motif d'alerte suggéré pour un ticket signalé dans Jira ou qui stagne dans un statut « en cours ».
function stallReason(s) {
  const r = [];
  if (s.jiraFlagged) r.push('Signalé (drapeau) dans Jira');
  if (s.stalledDays) r.push(`En « ${s.jiraStatus} » depuis ${s.stalledDays} jour(s) ouvré(s)`);
  return r.join(' · ');
}
// Suggestions écartées pour la journée, mémorisées dans le navigateur.
function ignoredToday() { try { return JSON.parse(pref('ignore.' + S.state.today, '[]')); } catch (e) { return []; } }
function suggestions(a) {
  const ignored = ignoredToday();
  return a.subjects.filter(s => s.status === 'actif' && !isDone(s) && !closedInJira(s) && stallReason(s)
    && !(s.alerts || []).some(x => !x.resolvedAt) && !ignored.includes(s.id));
}
// Epics du tableau en retard prévisible sur leur échéance, non écartées aujourd'hui.
function lateEpics(a) {
  const ignored = ignoredToday();
  const byKey = new Map(a.subjects.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const epics = new Map();
  for (const s of a.subjects) {
    const e = s.status === 'actif' && epicOf(s, byKey);
    if (e && (a.epicProgress || {})[e.key]?.delay && !ignored.includes('epic:' + e.key)) epics.set(e.key, e);
  }
  return [...epics.values()].map(e => ({ ...e, delay: a.epicProgress[e.key].delay }));
}
function suggestionsHTML(list, epics = []) {
  if (!list.length && !epics.length) return '';
  return `<div class="banner suggest"><b>${ico('idea')} À évoquer au daily</b>
    ${list.length ? `<div class="small" style="margin-top:4px">${list.length} ticket(s) n'avancent plus — créez une alerte si besoin :</div>
    <ul>${list.map(s => `<li data-sug="${s.id}">${keyBadge(s.jiraKey, s.jiraType, s.jiraUrl)} ${esc(s.title)} <span class="muted small">· ${esc(stallReason(s))}</span>
      <button class="btn small" data-sug-alert>${ico('warn')}Créer l'alerte</button><button class="btn link small" data-sug-ignore>Ignorer aujourd'hui</button></li>`).join('')}</ul>` : ''}
    ${epics.length ? `<div class="small" style="margin-top:6px">${epics.length} epic(s) en retard prévisible sur leur échéance :</div>
    <ul>${epics.map(e => `<li data-sug-epic="${esc(e.key)}">${keyBadge(e.key, 'Epic', e.url)} ${esc(e.summary)} <span class="muted small">· ${esc(delayText(e.delay, true))}</span>
      <button class="btn link small" data-sug-ignore>Ignorer aujourd'hui</button></li>`).join('')}</ul>` : ''}</div>`;
}

// État vide : une phrase et l'action qui sort de l'impasse.
const emptyHTML = (text, actions = '') => `<div class="empty"><p>${text}</p>${actions ? `<div class="row">${actions}</div>` : ''}</div>`;
function emptyBoardHTML(a) {
  if (S.filter || S.typeFilter || S.statusFilter) return emptyHTML('Aucun sujet ne correspond à ce filtre.', '<button class="btn" id="clearFilters">Effacer les filtres</button>');
  if (a.issueTypes.length && !a.issueTypes.some(t => t.shown)) return emptyHTML(`Aucun ticket du sprint n'est d'un type affiché (présents : ${a.issueTypes.map(t => esc(t.name)).join(', ')}).`, '<button class="btn primary" id="typesBtn2">Choisir les types affichés</button>');
  return emptyHTML('Aucun sujet pour l\'instant.', `<button class="btn primary cfg" id="emptySync">${ico('sync')}Synchroniser avec Jira</button><button class="btn" id="emptyAdd">${ico('plus')}Ajouter un sujet</button>`);
}

// Clic hors du menu « Affichage » (ou Échap) : il se referme.
function boardDispOutside(e) {
  const d = document.getElementById('dispMenu');
  if (!d) return document.removeEventListener('click', boardDispOutside);
  if (d.open && !d.contains(e.target)) d.open = false;
}
document.addEventListener('keydown', e => { const d = document.getElementById('dispMenu'); if (e.key === 'Escape' && d && d.open) { d.open = false; d.querySelector('summary').focus(); } });

function renderBoard() {
  const a = active();
  const today = S.state.today;
  const list = visibleSubjects(a);
  const base = boardSubjects(a);
  const baseByKey = new Map(base.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const statuses = statusList(base.map(s => ({ ...s, jiraStatus: placingStatus(s, baseByKey) })));
  const hiddenTypes = a.issueTypes.filter(t => !t.shown);
  const hidden = hiddenTypes.reduce((n, t) => n + t.count, 0);
  // Le résumé par météo ne compte que les sujets en cours.
  const all = a.subjects.filter(s => s.status === 'actif' && !isDone(s) && !closedInJira(s));
  const closed = a.subjects.filter(s => s.status !== 'archive' && closedInJira(s)).length;
  const out = a.subjects.filter(s => s.status === 'hors_sprint' && (S.showClosed || !closedInJira(s))).length;
  const counts = {}; all.forEach(s => { counts[s.weather] = (counts[s.weather] || 0) + 1; });
  // Réglages d'affichage rangés dans le menu « Affichage » : le nombre de ceux qui s'écartent de la valeur par défaut est signalé sur le bouton.
  const dispCount = [S.typeFilter, S.sort && S.sort !== 'jira', S.group, S.byEpic].filter(Boolean).length;
  $('#main').innerHTML = `
    ${(a.warnings || []).map(w => `<div class="banner cfg">⚠️ ${esc(w)}</div>`).join('')}

    <div class="summary sprint-summary">
      <div class="card wx-card"><h3>Météo</h3>
        <div class="wx-body"><div class="wx-team"><div class="wx-cap">Moyenne de l'équipe</div>${teamCardHTML(a.team)}</div><div class="wx-counts"><div class="wx-cap">Sujets en cours (${all.length}) par météo</div>${countsHTML(counts)}</div></div></div>
      <div class="card photo-card"><h3>Photo du jour</h3>${a.photoTodayId
        ? `<div class="photo-body"><button class="thumb" id="photoThumb" title="Afficher la photo du jour en plein écran" aria-label="Afficher la photo du jour en plein écran"><span class="muted small">⏳ Chargement…</span></button>
          <p class="muted small">✓ Prise aujourd'hui · cliquez pour l'agrandir. Vous pouvez la reprendre si besoin.</p></div>`
        : `<p class="muted" style="margin:8px 0 0">${S.state.weekend ? 'Pas de photo le week-end.' : 'Pas encore prise : cliquez sur « Photo du jour » à la fin du daily.'}</p>`}</div>
    </div>
    ${a.burndown ? `<div class="card" style="margin-bottom:16px"><h3>Burndown du sprint</h3>${burndownHTML(a.burndown, a.velocity)}</div>` : ''}
    ${a.throughput ? `<div class="card" style="margin-bottom:16px"><h3>Débit de l'équipe</h3>${throughputHTML(a.throughput)}</div>` : ''}
    ${a.wip ? wipHTML(a.wip) : ''}
    ${a.cycle ? `<div class="card" style="margin-bottom:16px"><h3>Cycle time</h3>${cycleHTML(a.cycle)}</div>` : ''}
    ${boardFollowHTML(a, today)}
    <div class="card">
      <div class="row" style="margin-bottom:10px">
        <h2>${isKanban() ? 'Tickets du board' : 'Sujets du sprint'}</h2><span class="muted small">(${list.length})</span>
        ${hidden ? `<button class="btn link small" id="typesBtn3" title="Types de tickets non affichés : cliquez pour les choisir">${hidden} ticket(s) masqué(s) : ${hiddenTypes.map(t => esc(t.name)).join(', ')}</button>` : ''}
        ${out ? `<button class="btn link small" id="toggleOut" title="Tickets retirés du ${isKanban() ? 'board' : 'sprint'} dans Jira : ils restent dans l'historique">${S.showOut ? 'Masquer' : 'Afficher'} les ${out} ticket(s) sortis du ${isKanban() ? 'board' : 'sprint'}</button>` : ''}
        ${closed ? `<button class="btn link small" id="toggleClosed" title="Tickets au statut « Terminé(e) » ou « Ignoré » dans Jira">${S.showClosed ? 'Masquer' : 'Afficher'} les ${closed} ticket(s) terminé(s) ou ignoré(s) dans Jira</button>` : ''}
        <span class="spacer"></span>
        <select id="filter" style="width:auto" aria-label="Filtrer">
          <option value="">Toutes les météos</option>
          ${ORDER.map(w => `<option value="${w}" ${S.filter === w ? 'selected' : ''}>${W[w].i} ${W[w].l}</option>`).join('')}
          <option value="alerte" ${S.filter === 'alerte' ? 'selected' : ''}>⚠️ Avec alerte</option>
        </select>
        <select id="statusFilter" style="width:auto" aria-label="Filtrer par statut Jira">
          <option value="">Tous les statuts</option>
          ${statuses.map(st => `<option value="${esc(st.name)}" ${S.statusFilter === st.name ? 'selected' : ''}>${esc(st.name)} (${st.count})</option>`).join('')}
          ${S.statusFilter && !statuses.some(st => st.name === S.statusFilter) ? `<option value="${esc(S.statusFilter)}" selected>${esc(S.statusFilter)} (0)</option>` : ''}
        </select>
        <details class="disp" id="dispMenu" ${S.dispOpen ? 'open' : ''}>
          <summary class="btn" title="Type, tri et regroupement du tableau">Affichage${dispCount ? ` <span class="chip">${dispCount}</span>` : ''}</summary>
          <div class="disp-pop">
            <select id="typeFilter" style="width:auto" aria-label="Filtrer par type">
                  <option value="">Tous les types affichés</option>
                  <option value="us" ${S.typeFilter === 'us' ? 'selected' : ''}>📘 User stories</option>
                  <option value="bug" ${S.typeFilter === 'bug' ? 'selected' : ''}>🐞 Bugs</option>
                </select>
                <select id="sortSel" style="width:auto" aria-label="Classer le tableau">
                  <option value="jira" ${S.sort === 'jira' ? 'selected' : ''}>Tri : ordre Jira (priorité)</option>
                  <option value="meteo" ${S.sort === 'meteo' ? 'selected' : ''}>Tri : météo (plus grave d'abord)</option>
                  <option value="us" ${S.sort === 'us' ? 'selected' : ''}>Tri : US puis bugs ↓</option>
                  <option value="bug" ${S.sort === 'bug' ? 'selected' : ''}>Tri : bugs puis US ↓</option>
                </select>
                <label class="row small" style="gap:4px" title="Regrouper les sujets par statut Jira, dans l'ordre du flux"><input type="checkbox" id="groupChk" ${S.group ? 'checked' : ''}> Par statut</label>
                <label class="row small" style="gap:4px" title="Ranger les tickets sous leur epic"><input type="checkbox" id="epicChk" ${S.byEpic ? 'checked' : ''}> Par epic</label>
          </div>
        </details>
        <button class="btn cfg" id="typesBtn" title="Types de tickets Jira affichés">${ico('tag')}${typesLabel(a)}</button>
        <button class="btn" id="addSubject">${ico('plus')}Sujet</button>
      </div>
      ${suggestionsHTML(suggestions(a), lateEpics(a))}
      ${list.length ? `<table class="subjects"><thead><tr>
        <th style="width:180px">Météo</th><th>Sujet</th><th>Responsable</th><th style="width:90px">Story points</th><th>Date cible</th><th></th>
      </tr></thead><tbody>${rowsHTML(list, a, today)}</tbody></table>`
      : emptyBoardHTML(a)}
    </div>
    <div class="card" style="margin-top:16px">
      <h3>Points clés du daily</h3>
      <p class="muted small" style="margin:4px 0 8px">Décisions, blocages, actions : repris dans la synthèse du jour.</p>
      <textarea id="kp" rows="4" placeholder="- Décision : …&#10;- Blocage : …&#10;- Action : …">${esc(a.daily.keyPoints)}</textarea>
    </div>`;

  $('#dispMenu').addEventListener('toggle', e => { S.dispOpen = e.target.open; });
  document.removeEventListener('click', boardDispOutside); document.addEventListener('click', boardDispOutside);
  $('#filter').addEventListener('change', e => { S.filter = e.target.value; renderBoard(); });
  $('#statusFilter').addEventListener('change', e => { S.statusFilter = e.target.value; renderBoard(); });
  $('#epicChk').addEventListener('change', e => { S.byEpic = e.target.checked; savePref('parEpic', S.byEpic ? '1' : ''); renderBoard(); });
  $$('tr[data-epic]').forEach(tr => tr.addEventListener('click', e => {
    if (e.target.closest('a')) return;
    toggleCollapsed(tr.dataset.epic); renderBoard();
  }));
  $('#groupChk').addEventListener('change', e => { S.group = e.target.checked; savePref('groupe', S.group ? '1' : ''); renderBoard(); });
  $('#typeFilter').addEventListener('change', e => { S.typeFilter = e.target.value; savePref('typeFilter', S.typeFilter); renderBoard(); });
  $('#sortSel').addEventListener('change', e => { S.sort = e.target.value; savePref('tri', S.sort); renderBoard(); });
  $('#addSubject').addEventListener('click', newSubject);
  $$('[data-sug]').forEach(li => {
    const s = a.subjects.find(x => x.id === li.dataset.sug);
    $('[data-sug-alert]', li).addEventListener('click', () => run(async () => {
      await api('POST', `/subjects/${s.id}/alerts`, { reason: stallReason(s), raisedBy: 'Halo (suggestion Jira)' });
      toast('Alerte enregistrée.'); await load();
    }));
    $('[data-sug-ignore]', li).addEventListener('click', () => { savePref('ignore.' + S.state.today, JSON.stringify([...ignoredToday(), s.id])); renderBoard(); });
  });
  $$('[data-sug-epic]').forEach(li => $('[data-sug-ignore]', li).addEventListener('click', () => {
    savePref('ignore.' + S.state.today, JSON.stringify([...ignoredToday(), 'epic:' + li.dataset.sugEpic])); renderBoard();
  }));
  if (a.photoTodayId) photoThumb(a.photoTodayId);
  $('#toggleClosed')?.addEventListener('click', () => { S.showClosed = !S.showClosed; renderBoard(); });
  $('#toggleOut')?.addEventListener('click', () => { S.showOut = !S.showOut; renderBoard(); });
  $('#typesBtn').addEventListener('click', chooseTypes);
  $('#typesBtn2')?.addEventListener('click', chooseTypes);
  $('#clearFilters')?.addEventListener('click', () => { S.filter = ''; S.typeFilter = ''; S.statusFilter = ''; savePref('typeFilter', ''); render(); });
  $('#emptySync')?.addEventListener('click', () => doSync(false));
  $('#emptyAdd')?.addEventListener('click', () => $('#addSubject').click());
  $('#typesBtn3')?.addEventListener('click', chooseTypes);
  bindBoardFollow();
  let kpTimer;
  $('#kp').addEventListener('input', e => {
    clearTimeout(kpTimer);
    const text = e.target.value;
    kpTimer = setTimeout(() => run(async () => { await api('PUT', '/keypoints', { text }); a.daily.keyPoints = text; }), 600);
  });
  $$('tr[data-id]').forEach(tr => {
    const s = a.subjects.find(x => x.id === tr.dataset.id);
    $$('.wpicker button', tr).forEach(b => b.addEventListener('click', () => setWeather(s, b.dataset.w)));
    $('[data-detail]', tr).addEventListener('click', () => subjectDetail(s.id));
    // Ligne d'un ticket parent : un clic hors des champs et boutons de saisie déplie ou replie ses sous-tâches.
    if (tr.dataset.key) tr.addEventListener('click', e => {
      if (e.target.closest('textarea, input, select, a, .wpicker, [data-detail]')) return;
      toggleCollapsed(tr.dataset.key); renderBoard();
    });
  });
}

function typesLabel(a) {
  const shown = a.issueTypes.filter(t => t.shown).map(t => t.name);
  if (!a.typesCustom) return 'Stories et bugs';
  return shown.length ? shown.join(', ') : 'Aucun type';
}

function chooseTypes() {
  const a = active();
  const types = a.issueTypes;
  const m = modal(`<h2>Types de tickets affichés</h2>
    <p class="muted small">Par défaut, seuls les <b>user stories</b> et les <b>bugs</b> sont affichés sur le tableau et dans la photo du jour. Les sujets créés à la main restent toujours visibles.</p>
    ${types.length ? `<div class="grid" style="gap:8px;margin:12px 0">${types.map(t => `<label class="row"><input type="checkbox" value="${esc(t.name)}" ${t.shown ? 'checked' : ''}> ${esc(t.name)} <span class="muted small">(${t.count} dans ce sprint)</span></label>`).join('')}</div>`
      : '<p class="muted">Aucun ticket Jira dans ce sprint pour l\'instant.</p>'}
    <div class="actions"><button class="btn" id="tDefault">Revenir aux stories et bugs</button><span class="spacer"></span><button class="btn" data-close>Annuler</button><button class="btn primary" id="tOk">Appliquer</button></div>`);
  $('#tDefault', m.el).addEventListener('click', () => run(async () => { await api('PUT', '/issuetypes', { types: [] }); m.close(); await load(); }));
  $('#tOk', m.el).addEventListener('click', () => run(async () => {
    const sel = $$('input[type=checkbox]', m.el).filter(i => i.checked).map(i => i.value);
    if (!sel.length) return toast('Cochez au moins un type.', true);
    await api('PUT', '/issuetypes', { types: sel }); m.close(); await load();
  }));
}

// Lignes du tableau : regroupées par statut Jira si demandé ; les sous-tâches sont décalées sous leur parent.
// Les tickets sortis du sprint, quand ils sont affichés, forment un bloc à part en fin de tableau.
function rowsHTML(list, a, today) {
  const out = list.filter(s => s.status === 'hors_sprint');
  const rest = list.filter(s => s.status !== 'hors_sprint');
  return sprintRowsHTML(rest, a, today) + (out.length
    ? `<tr class="group out"><td colspan="6">↪ Sortis du sprint <span class="muted small">(${out.length}) · retirés du sprint dans Jira, conservés dans l'historique</span></td></tr>${nestChildren(out).map(s => subjectRow(s, a, today, false)).join('')}`
    : '');
}

// Tickets dont les sous-tâches sont repliées, mémorisés dans le navigateur.
// `store` : 'replies' pour le tableau, 'repliesHist' pour l'historique.
function collapsedKeys(store = 'replies') { try { return new Set(JSON.parse(pref(store, '[]'))); } catch (e) { return new Set(); } }
function toggleCollapsed(key, store = 'replies') {
  const c = collapsedKeys(store);
  c.has(key) ? c.delete(key) : c.add(key);
  savePref(store, JSON.stringify([...c]));
}

function sprintRowsHTML(list, a, today) {
  const collapsed = collapsedKeys();
  // Une sous-tâche est masquée si l'un de ses ancêtres présents dans le groupe est replié.
  const hiddenUnder = (s, group) => {
    for (let p = group.find(x => x.jiraKey === s.jiraParent); p; p = group.find(x => x.jiraKey === p.jiraParent)) if (collapsed.has(p.jiraKey)) return true;
    return false;
  };
  const row = (s, group, inEpic = false) => {
    if (s.jiraParent && hiddenUnder(s, group)) return '';
    const kids = s.jiraKey ? group.filter(x => x.jiraParent === s.jiraKey).length : 0;
    return subjectRow(s, a, today, !!s.jiraParent && group.some(p => p.jiraKey === s.jiraParent), kids, collapsed.has(s.jiraKey), inEpic);
  };
  const byKey = new Map(a.subjects.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const rows = group => epicRowsHTML(nestChildren(group), group, byKey, collapsed, row, a);
  if (!S.group) return rows(list);
  const inList = new Map(list.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const placed = list.map(s => ({ ...s, jiraStatus: placingStatus(s, inList) }));
  const groups = statusList(placed).map(st => ({ name: st.name, items: list.filter((s, i) => placed[i].jiraStatus === st.name) }));
  const none = list.filter(s => !s.jiraStatus);
  if (none.length) groups.push({ name: 'Sans statut Jira (sujets manuels)', items: none });
  return groups.map(g => `<tr class="group"><td colspan="6">${esc(g.name)} <span class="muted small">(${g.items.length})</span></td></tr>` + rows(g.items)).join('');
}

// Météo d'une epic : la plus grave de ses tickets en cours (sous-tâches exclues), suivie entre parenthèses de la
// répartition de ses tickets, de la plus grave à la plus clémente pour que la cause se lise en premier.
// `done(s)` dit si un ticket est clos ; sans ticket en cours, l'epic est marquée terminée.
function epicWeatherHTML(items, done = isDone) {
  const open = items.filter(s => !done(s) && ticketKind(s.jiraType) !== 'subtask' && W[s.weather]);
  if (!open.length) return items.length ? '<span class="epic-w" title="Tous les tickets de l\'epic sont terminés">✅</span>' : '';
  const worst = open.reduce((w, s) => (GRAV[s.weather] < GRAV[w] ? s.weather : w), 'soleil');
  const counts = {}; open.forEach(s => { counts[s.weather] = (counts[s.weather] || 0) + 1; });
  return `<span class="epic-w" title="Météo de l'epic : la plus grave de ses ${open.length} ticket(s) en cours">${W[worst].i} ${W[worst].l}</span>
    <span class="epic-dist" title="Répartition des tickets en cours">(${[...ORDER].reverse().filter(w => counts[w]).map(w => `${W[w].i} ${counts[w]}`).join(' · ')})</span>`;
}
// Version courte (icône seule) pour les cellules jour par jour de l'historique.
function epicWeatherIcon(items) {
  const open = items.filter(s => !s.done && W[s.weather]);
  if (!open.length) return '<span title="Tous les tickets de l\'epic sont terminés">✅</span>';
  const worst = open.reduce((w, s) => (GRAV[s.weather] < GRAV[w] ? s.weather : w), 'soleil');
  return `<span title="Epic : ${W[worst].l} (la plus grave de ${open.length} ticket(s))">${W[worst].i}</span>`;
}

// Barre d'avancement d'une epic : US, bugs et enablers terminés / US, bugs et enablers de l'epic dans Jira (tous sprints
// confondus ; tâches et sous-tâches exclues) ; à défaut, parmi ceux du sprint. Le pourcentage s'affiche au survol.
function epicProgressHTML(key, a) {
  const jira = (a.epicProgress || {})[key];
  // Repli : tous les tickets du sprint rattachés à l'epic, y compris les terminés masqués du tableau.
  const byKey = new Map(a.subjects.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const open = a.subjects.filter(s => s.status !== 'archive' && ['us', 'bug', 'enabler'].includes(ticketKind(s.jiraType)) && epicOf(s, byKey)?.key === key);
  const p = jira && jira.total ? jira : { done: open.filter(s => isDone(s) || closedInJira(s)).length, total: open.length };
  if (!p.total) return '';
  const pct = Math.round((100 * p.done) / p.total);
  const tip = `Avancement de l'epic : ${pct} % (${p.done} US, bug(s) ou enabler(s) terminé(s) sur ${p.total}${jira && jira.total ? ', tous sprints confondus' : ' dans ce sprint'})`
    + (jira && jira.total ? `\nPérimètre : ${scopeText(jira.total, (a.epicScopeStart || {})[key])}` : '')
    + (jira?.forecast ? '\n' + forecastText(jira.forecast) : '')
    + (jira?.pace && jira.pace.status !== 'late' && !(jira.forecast && jira.forecast.endDate) ? `\nRythme : ${jira.pace.status === 'ahead' ? 'en avance' : 'dans le rythme'} (${jira.pace.pctDone} % du travail terminé pour ${jira.pace.pctTime} % du temps écoulé)` : '')
    + (jira?.dueDate ? `\nÉchéance de l'epic : ${fmtDate(jira.dueDate)}` : '');
  return `<span class="epic-progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(tip)}" title="${esc(tip)}"><span style="width:${pct}%"></span></span>`;
}

// Prévision de fin d'une epic, en clair (calculée au serveur : rythme réel en jours ouvrés depuis le début du travail).
function forecastText(f) {
  if (!f) return '';
  if (f.daysLeft === 0) return 'Epic terminée';
  if (f.daysLeft == null) return 'Pas de fin estimée : aucun ticket de l\'epic clos récemment pour mesurer le rythme';
  if (f.mode === 'velocity') {
    const v = String(f.velocity).replace('.', ',');
    const n1 = x => String(x).replace('.', ',');
    const range = f.optEndDate ? ` · fourchette : ${fmtDate(f.optEndDate)} (vélocité haute, ${n1(f.velocityHigh)} pts/sprint) à ${f.pesEndDate ? `${fmtDate(f.pesEndDate)} (vélocité basse, ${n1(f.velocityLow)} pts/sprint)` : 'indéterminée (vélocité basse nulle)'}` : '';
    return `Fin estimée : vers le ${fmtDate(f.endDate)} (≈ ${f.daysLeft} jour(s) ouvré(s)) · ${f.pointsLeft} point(s) restant(s) à la vélocité de ${v} point(s) par sprint (moyenne des ${f.sprints} dernier(s) sprint(s))${range}`
      + (f.unestimated ? ` · ${f.unestimated} ticket(s) sans estimation non comptés` : '');
  }
  const rate = String(f.rate || '< 0,1').replace('.', ',');
  return `Fin estimée : vers le ${fmtDate(f.endDate)} (≈ ${f.daysLeft} jour(s) ouvré(s)) · rythme ${rate} ticket(s) clos par jour ouvré depuis le ${fmtDate(f.since)}`;
}

// Retard d'une epic sur son échéance Jira, en clair (court pour les pastilles, long pour les infobulles).
function delayText(d, long = false) {
  if (!d) return '';
  if (d.overdue) return long ? `Échéance de l'epic dépassée (${fmtDate(d.dueDate)}) et epic non terminée` : `Échéance dépassée (${fmtDate(d.dueDate)})`;
  // Retard enregistré avant le calcul au rythme (en attendant la prochaine synchronisation Jira).
  if (d.pctDone == null) return long ? `Fin estimée le ${fmtDate(d.endDate)}, ${d.days} jour(s) ouvré(s) après l'échéance de l'epic (${fmtDate(d.dueDate)})` : `+${d.days} j après l'échéance (${fmtDate(d.dueDate)})`;
  const lost = d.lost ? ` ; ≈ ${d.lost} ${d.unit === 'points' ? 'point(s)' : 'ticket(s)'} probablement non terminé(s) à l'échéance` : '';
  return long ? `En retard sur l'échéance de l'epic (${fmtDate(d.dueDate)}) : ${d.pctDone} % du travail terminé (${d.unit}) pour ${d.pctTime} % du temps écoulé${lost}`
    : `En retard : ${d.pctDone} % fait pour ${d.pctTime} % du temps`;
}
// Epic à risque : la fin estimée moyenne tombe 1 jour ouvré après l'échéance.
function riskText(r, long = false) {
  if (!r) return '';
  if (!long) return 'À risque';
  return `À risque : fin estimée le ${fmtDate(r.endDate)}, ${r.days} jour ouvré après l'échéance de l'epic (${fmtDate(r.dueDate)})`;
}
// « Dans les temps » / « En avance » d'une epic : d'après la fin estimée moyenne face à l'échéance, à défaut d'après le rythme
// (sans fin estimée). Renvoie { label, tip } ou null.
function onTimeInfo(e) {
  if (!e) return null;
  if (e.onTime) return { label: e.onTime.status === 'ahead' ? 'En avance' : 'Dans les temps', tip: `Fin estimée le ${fmtDate(e.onTime.endDate)} (moyenne), ${e.onTime.status === 'ahead' ? `${-e.onTime.days} jour(s) ouvré(s) avant` : 'pile à'} l'échéance de l'epic (${fmtDate(e.onTime.dueDate)})` };
  if (e.pace && e.pace.status !== 'late' && !(e.forecast && e.forecast.endDate)) return { label: paceText(e.pace), tip: paceTip(e.pace) };
  return null;
}
// Verdict de rythme d'une epic quand il n'y a pas de retard : « Dans les temps » ou « En avance » (rien avant 20 % du temps écoulé).
function paceText(pace) { return pace ? (pace.status === 'ahead' ? 'En avance' : 'Dans les temps') : ''; }
function paceTip(pace) { return `${paceText(pace)} : ${pace.pctDone} % du travail terminé pour ${pace.pctTime} % du temps écoulé`; }
// Échéance de l'epic et fin estimée (moyenne de la prévision), côte à côte pour les comparer ; la fourchette du verdict est dans l'infobulle.
function datesNote(e) {
  if (!e || !e.dueDate) return '';
  const f = e.forecast || {};
  const end = f.endDate ? ` · fin estimée ${fmtDate(f.endDate)}` : '';
  const tip = f.optEndDate ? `Fourchette des derniers sprints : du meilleur rythme (${fmtDate(f.optEndDate)}) au plus lent (${f.pesEndDate ? fmtDate(f.pesEndDate) : 'indéterminé'}) ; le verdict (en retard, à risque, dans les temps, en avance) est fondé sur la fin estimée affichée, la moyenne` : '';
  return ` <span class="muted small epic-dates"${tip ? ` title="${esc(tip)}"` : ''}>échéance ${fmtDate(e.dueDate)}${end}</span>`;
}
function paceChip(e) {
  if (!e) return '';
  const dates = datesNote(e);
  if (e.delay) return delayChip(e.delay) + dates;
  if (e.risk) return ` <span class="chip worse" title="${esc(riskText(e.risk, true))}">⚠️ À risque</span>${dates}`;
  const ot = onTimeInfo(e);
  return (ot ? ` <span class="chip done" title="${esc(ot.tip)}">✓ ${ot.label}</span>` : '') + dates;
}
function delayChip(d) { return d ? ` <span class="chip late" title="${esc(delayText(d, true))}">⚠️ ${esc(delayText(d))}</span>` : ''; }

// Évolution du périmètre d'une epic depuis la première photo du sprint : « 11 tickets (+3 depuis le début du sprint) ».
function scopeText(total, start) {
  if (start == null || start === total) return `${total} ticket(s)`;
  return `${total} ticket(s) (${total > start ? '+' : ''}${total - start} depuis le début du sprint)`;
}

// Epic d'un sujet : la sienne, sinon celle de son parent (une sous-tâche hérite de l'epic de sa story).
function epicOf(s, byKey) {
  for (let x = s, i = 0; x && i < 5; x = byKey.get(x.jiraParent), i++) if (x.jiraEpic?.key) return x.jiraEpic;
  return null;
}

// Range les tickets sous un en-tête par epic, dans l'ordre de leur premier ticket ; les tickets sans epic suivent,
// sous « Sans epic ». Un ticket et ses sous-tâches forment un bloc indivisible. Une epic présente elle-même dans la
// liste n'a pas d'en-tête : ses tickets sont ses enfants.
const NO_EPIC = '__sans_epic__';
function epicRowsHTML(nested, group, byKey, collapsed, row, a) {
  if (!S.byEpic) return nested.map(s => row(s, group)).join('');
  const keys = new Set(group.map(s => s.jiraKey).filter(Boolean));
  const units = [];
  for (const s of nested) {
    if (s.jiraParent && keys.has(s.jiraParent) && units.length) units[units.length - 1].push(s);
    else units.push([s]);
  }
  const blocks = new Map();
  for (const u of units) {
    const e = epicOf(u[0], byKey);
    const k = e && !keys.has(e.key) ? e.key : NO_EPIC;
    if (!blocks.has(k)) blocks.set(k, { epic: k === NO_EPIC ? null : e, items: [] });
    blocks.get(k).items.push(...u);
  }
  const loose = blocks.get(NO_EPIC);
  blocks.delete(NO_EPIC);
  if (!blocks.size) return nested.map(s => row(s, group)).join(''); // aucune epic : pas d'en-tête
  const header = (key, label, n, folded) => `<tr class="epic${key === NO_EPIC ? ' none' : ''}" data-epic="${esc(key)}" title="Cliquez pour ${folded ? 'déplier' : 'replier'} ces tickets"><td colspan="6">
      <span class="fold-icon" aria-hidden="true">${folded ? '▸' : '▾'}</span> ${label}</td></tr>`;
  const block = (key, label, items) => {
    const folded = collapsed.has(key);
    return header(key, label, items.length, folded) + (folded ? '' : items.map(s => row(s, group, key !== NO_EPIC)).join(''));
  };
  return [...blocks].map(([k, b]) => block(k, `${epicWeatherHTML(b.items, s => isDone(s) || closedInJira(s))} <span class="epic-sep"></span> ${keyBadge(k, 'Epic', b.epic.url)} <b>${esc(b.epic.summary)}</b> ${epicProgressHTML(k, a)}${paceChip((a.epicProgress || {})[k])}`, b.items)).join('')
    + (loose ? block(NO_EPIC, '<b>Sans epic</b>', loose.items) : '');
}

function subjectRow(s, a, today, child = false, kids = 0, folded = false, inEpic = false) {
  const prev = a.prevWeather[s.id];
  const worse = prev && GRAV[s.weather] < GRAV[prev];
  const open = (s.alerts || []).filter(x => !x.resolvedAt);
  const done = isDone(s);
  const late = !done && s.targetDate && s.targetDate < today;
  const shift = s.initialTargetDate && s.targetDate !== s.initialTargetDate ? daysBetween(s.initialTargetDate, s.targetDate) : 0;
  return `<tr data-id="${s.id}" class="${worse && !done ? 'worse' : ''}${done ? ' done' : ''}${child ? ' child' : ''}${s.status === 'hors_sprint' ? ' out' : ''}${kids ? ' parent' : ''}${inEpic ? ' in-epic' : ''}"${kids ? ` data-key="${esc(s.jiraKey)}" title="Cliquez sur la ligne pour ${folded ? 'déplier' : 'replier'} les sous-tâches"` : ''}>
    <td><div class="wpicker" role="group" aria-label="Météo du sujet">${ORDER.map(w =>
      `<button data-w="${w}" class="${s.weather === w ? 'on' : ''}" title="${W[w].l} : ${W[w].sujet}" aria-label="${W[w].l}" aria-pressed="${s.weather === w}">${W[w].i}</button>`).join('')}</div>
      <div class="wlabel">${W[s.weather].l}${s.weatherComment ? ' · ' + esc(s.weatherComment) : ''}</div>
      ${worse ? `<span class="chip worse" title="Météo à la dernière photo : ${W[prev].l}">↘ en baisse depuis ${W[prev].i}</span>` : ''}</td>
    <td class="title">${child ? '<span class="muted" title="Sous-tâche de ' + esc(s.jiraParent) + '">↳ </span>' : ''}${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType, s.jiraUrl) : '<span class="chip">Manuel</span>'}
      <div class="stitle">${esc(s.title)}</div>
      ${kids ? `<button class="btn link small fold" aria-expanded="${!folded}">${folded ? '▸' : '▾'} ${kids} sous-tâche(s)${folded ? ' masquée(s)' : ''}</button>` : ''}
      <div class="row" style="margin-top:4px;gap:4px">
        ${done ? (s.doneByParent ? '<span class="chip done" title="Considérée terminée car son ticket parent est terminé, même si elle est restée ouverte dans Jira">✓ Terminé (parent terminé)</span>' : doneChip(s.jiraStatus)) : ''}
        ${typeChip(s.jiraType)}
        ${s.jiraStatus ? `<span class="chip">${esc(s.jiraStatus)}</span>` : ''}
        ${s.status === 'hors_sprint' ? `<span class="chip out">↪ Sorti du ${isKanban() ? 'board' : 'sprint'}</span>` : ''}
        ${s.jiraEpic && !inEpic ? `<span class="chip epic" title="Epic ${esc(s.jiraEpic.key)}">⚡ ${esc(s.jiraEpic.key)} · ${esc(s.jiraEpic.summary)}</span>` : ''}
        ${s.jiraFlagged && !done ? '<span class="chip alert" title="Ticket signalé (drapeau) dans Jira">🚩 Signalé</span>' : ''}
        ${s.move ? `<span class="chip move" title="${s.move.count > 1 ? s.move.count + ' changements de statut, dernier' : 'Changement de statut'} le ${fmtTime(s.move.at)} — depuis ${a.moveRef ? 'le ' + fmtTime(a.moveRef) : 'le dernier daily'}">🔀 ${esc(s.move.from)} → ${esc(s.move.to)}</span>` : ''}
        ${s.ageDays != null ? `<span class="chip${a.wip && a.wip.limit && s.ageDays > a.wip.limit.days ? ' worse' : ''}" title="Travail commencé le ${fmtDate(s.jiraStartedAt || s.jiraStatusSince)} (premier passage « en cours » dans Jira), jours ouvrés">🕒 en cours depuis ${s.ageDays} j</span>` : ''}
        ${s.stalledDays ? `<span class="chip worse" title="Statut inchangé depuis le ${fmtDate(s.jiraStatusSince)}">⏳ ${esc(s.jiraStatus)} depuis ${s.stalledDays} j</span>` : ''}
        ${open.length ? `<span class="chip alert">⚠️ ${open.length} alerte(s)</span>` : ''}
      </div></td>
    <td>${esc(s.owner) || '<span class="muted">—</span>'}</td>
    <td class="pts">${s.jiraPoints != null ? esc(String(s.jiraPoints)) : '<span class="muted">—</span>'}</td>
    <td>${fmtDate(s.targetDate)}
      ${late ? '<div><span class="chip late">Date dépassée</span></div>' : ''}
      ${s.revisions?.length ? `<div><span class="chip" title="Date initiale : ${fmtDate(s.initialTargetDate)}">📅 révisée ${s.revisions.length}× (${shift > 0 ? '+' : ''}${shift} j)</span></div>` : ''}</td>
    <td><button class="btn link" data-detail>Détails</button></td>
  </tr>`;
}

async function setWeather(s, w) {
  if (s.weather === w) return;
  let comment;
  if (w === 'brouillard' || w === 'orage') {
    comment = await new Promise(resolve => {
      let done = false;
      const m = modal(`<h2>${W[w].i} Passer « ${esc(s.title)} » en ${W[w].l}</h2>
        <label class="field"><span>Commentaire obligatoire : que se passe-t-il ?</span><textarea id="wc">${esc(s.weatherComment)}</textarea></label>
        <div class="actions"><button class="btn" data-close>Annuler</button><button class="btn primary" id="wok">Enregistrer</button></div>`,
        { onClose: () => { if (!done) resolve(null); } });
      $('#wok', m.el).addEventListener('click', () => {
        const v = $('#wc', m.el).value.trim();
        if (!v) return toast('Le commentaire est obligatoire.', true);
        done = true; m.close(); resolve(v);
      });
    });
    if (comment == null) return;
  }
  await run(async () => {
    await api('PUT', `/subjects/${s.id}`, comment != null ? { weather: w, weatherComment: comment } : { weather: w });
    await load();
  });
}

function newSubject() {
  const m = modal(`<h2>Nouveau sujet</h2><form id="nf">
    <label class="field"><span>Titre</span><input type="text" name="title" required></label>
    <div class="row"><label class="field" style="flex:1"><span>Date cible</span><input type="date" name="targetDate" min="${S.state.today}" required></label>
    <label class="field" style="flex:1"><span>Responsable</span><input type="text" name="owner" list="mlist"></label></div>
    <datalist id="mlist">${active().members.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary">Créer</button></div></form>`);
  $('#nf', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    run(async () => {
      await api('POST', '/subjects', { title: f.title.value, targetDate: f.targetDate.value, owner: f.owner.value });
      m.close(); await refresh();
    });
  });
}

async function subjectDetail(id) {
  const a = active();
  const s = a.subjects.find(x => x.id === id);
  if (!s) return;
  let photos = [];
  try { photos = await api('GET', '/photos'); } catch (e) { /* frise indisponible */ }
  const sprintId = a.sprint ? a.sprint.id : null;
  const frise = photos.filter(p => p.sprintId === sprintId).map(p => ({ d: p.date, w: (p.subjects || []).find(x => x.id === id)?.weather }));
  const open = (s.alerts || []).filter(x => !x.resolvedAt);
  const closed = (s.alerts || []).filter(x => x.resolvedAt);
  const m = modal(`
    <h2>${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType, s.jiraUrl) + ' ' : ''}${esc(s.title)}</h2>
    <form id="sf">
      ${s.jiraKey ? '' : `<label class="field"><span>Titre</span><input type="text" name="title" value="${esc(s.title)}"></label>`}
      <label class="field"><span>Responsable</span><input type="text" name="owner" value="${esc(s.owner)}" list="mlist2"></label>
      <datalist id="mlist2">${a.members.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>
      <label class="field"><span>Commentaire météo (${wtag(s.weather)})</span><input type="text" name="weatherComment" value="${esc(s.weatherComment)}"></label>
      <div class="actions" style="margin-top:0"><button class="btn primary">Enregistrer</button></div>
    </form>
    <h3>Frise météo du sprint</h3>
    <div class="row" style="margin:6px 0 14px">${frise.length ? frise.map(f => `<span class="chip" title="${f.w ? W[f.w].l : 'Absent de la photo'}">${fmtShort(f.d)} ${f.w ? W[f.w].i : '·'}</span>`).join('') : '<span class="muted small">Aucune photo pour l\'instant.</span>'}</div>

    <h3>Date cible : ${fmtDate(s.targetDate)} <span class="muted small">(initiale : ${fmtDate(s.initialTargetDate)}, ${s.revisions?.length || 0} révision(s))</span></h3>
    ${(s.revisions || []).length ? `<ul class="small">${s.revisions.map(r => `<li>${fmtTime(r.at)} : ${fmtDate(r.from)} → ${fmtDate(r.to)} — ${esc(r.reason)}${r.requestedBy ? ` (demandé par ${esc(r.requestedBy)})` : ''}</li>`).join('')}</ul>` : ''}
    <form id="rf" class="row" style="margin:8px 0 16px;align-items:flex-end">
      <label class="field" style="margin:0"><span>Nouvelle date</span><input type="date" name="date" required></label>
      <label class="field" style="margin:0;flex:2"><span>Justification</span><input type="text" name="reason" required></label>
      <label class="field" style="margin:0;flex:1"><span>Demandée par</span><input type="text" name="requestedBy" list="mlist2"></label>
      <button class="btn">Réviser la date</button>
    </form>

    <h3>Alertes</h3>
    ${open.length ? `<ul>${open.map(x => `<li>⚠️ ${esc(x.reason)} <span class="muted small">— remontée par ${esc(x.raisedBy)} le ${fmtTime(x.createdAt)}</span> <button class="btn link" data-resolve="${x.id}">Résoudre</button></li>`).join('')}</ul>` : '<p class="muted small">Aucune alerte ouverte.</p>'}
    ${closed.length ? `<details><summary class="muted small">${closed.length} alerte(s) résolue(s)</summary><ul class="small">${closed.map(x => `<li>✅ ${esc(x.reason)} — ${esc(x.resolution || 'résolue')} (${fmtTime(x.resolvedAt)})</li>`).join('')}</ul></details>` : ''}
    <form id="af" class="row" style="margin:8px 0 16px;align-items:flex-end">
      <label class="field" style="margin:0;flex:2"><span>Motif de l'alerte</span><input type="text" name="reason" required></label>
      <label class="field" style="margin:0;flex:1"><span>Remontée par</span><input type="text" name="raisedBy" list="mlist2" required></label>
      <button class="btn">Lever une alerte</button>
    </form>

    ${(s.history || []).length ? `<details><summary class="muted small">Journal des modifications</summary><ul class="small">${s.history.slice(-30).reverse().map(h => `<li>${fmtTime(h.at)} · ${esc(h.field)} : ${esc(h.from) || '∅'} → ${esc(h.to) || '∅'}</li>`).join('')}</ul></details>` : ''}
    <div class="actions">
      ${s.status === 'termine' ? `<button class="btn" data-status="actif">${ico('reset')}Réactiver</button>` : `<button class="btn" data-status="termine">${ico('check')}Marquer terminé</button>`}
      ${s.jiraDone ? (isIgnored(s.jiraStatus) ? '<span class="chip ignored">⊘ Ignoré dans Jira</span>' : '<span class="chip done" title="Statut de la catégorie « Terminé » dans Jira">✓ Terminé dans Jira</span>') : ''}
      ${s.jiraKey ? '' : '<button class="btn danger" data-status="archive">Archiver</button>'}
      <span class="spacer"></span><button class="btn" data-close>Fermer</button>
    </div>`, { wide: true, onClose: refresh });

  const reopen = async () => { m.close(); };
  $('#sf', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const body = { owner: f.owner.value, weatherComment: f.weatherComment.value };
    if (f.title) body.title = f.title.value;
    run(async () => { await api('PUT', `/subjects/${id}`, body); toast('Sujet enregistré.'); });
  });
  $('#rf', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    run(async () => { await api('POST', `/subjects/${id}/revise`, { date: f.date.value, reason: f.reason.value, requestedBy: f.requestedBy.value }); toast('Date révisée.'); await load(); reopen(); subjectDetail(id); });
  });
  $('#af', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    run(async () => { await api('POST', `/subjects/${id}/alerts`, { reason: f.reason.value, raisedBy: f.raisedBy.value }); toast('Alerte enregistrée.'); await load(); reopen(); subjectDetail(id); });
  });
  $$('[data-resolve]', m.el).forEach(b => b.addEventListener('click', async () => {
    const comment = await promptBox('Résoudre l’alerte', 'Comment l’alerte a-t-elle été résolue ?', '', 'Résoudre');
    if (comment === null) return;
    run(async () => { await api('POST', `/subjects/${id}/alerts/${b.dataset.resolve}/resolve`, { comment }); await load(); reopen(); subjectDetail(id); });
  }));
  $$('[data-status]', m.el).forEach(b => b.addEventListener('click', () => run(async () => {
    await api('POST', `/subjects/${id}/status`, { status: b.dataset.status }); m.close();
  })));
}

// ---------- Tour de table ----------
// ---------- Objectifs de l'équipe ----------
// Évolution de la météo d'un objectif depuis la photo précédente : ▲ vert, ▼ rouge, = gris.
function evoHTML(e) {
  if (e === 'up') return '<span class="evo up" title="Météo en amélioration depuis la photo précédente">▲</span>';
  if (e === 'down') return '<span class="evo down" title="Météo en baisse depuis la photo précédente">▼</span>';
  return '<span class="evo same" title="Météo inchangée depuis la photo précédente">=</span>';
}

// Petite flèche d'évolution (vue d'ensemble, PDF des objectifs).
function evoMini(e) {
  if (e === 'up') return '<span class="evo-mini up" title="En amélioration">▲</span>';
  if (e === 'down') return '<span class="evo-mini down" title="En baisse">▼</span>';
  return '<span class="evo-mini same" title="Inchangée">=</span>';
}
// Objectif atteint : pastille verte avec la date, et 🏆 à la place de la flèche d'évolution.
const achievedChip = o => (o.achievedAt || o.achieved ? `<span class="ach-chip">🏆 Atteint${o.achievedAt ? ' le ' + fmtShort(o.achievedAt) : ''}</span>`
  : o.missedAt || o.missed ? `<span class="miss-chip">✖ Non atteint${o.missedAt ? ' le ' + fmtShort(o.missedAt) : ''}</span>` : '');
const evoCell = o => (o.achievedAt || o.achieved ? '<span class="evo ach" title="Objectif atteint">🏆</span>' : o.missedAt || o.missed ? '<span class="evo" title="Objectif non atteint">✖</span>' : evoHTML(o.evolution));
const evoBetween = (w, prev) => (!prev || !W[prev] ? 'same' : GRAV[w] > GRAV[prev] ? 'up' : GRAV[w] < GRAV[prev] ? 'down' : 'same');

// Cellules jour par jour d'un objectif : météo de chaque photo et flèche par rapport au jour précédent affiché.
function objectiveCells(o, dates, byDate) {
  let prev = null;
  return dates.map(d => {
    const p = byDate[d];
    if (!p) return '<td><span class="empty" title="Pas de photo ce jour">–</span></td>';
    const x = (p.objectives || []).find(y => y.id === o.id);
    if (!x) return '<td><span class="empty">·</span></td>';
    const html = x.achieved ? '<span title="Objectif atteint">🏆</span>' : x.missed ? '<span title="Objectif non atteint">✖</span>'
      : `<span title="${W[x.weather].l}">${W[x.weather].i}</span>${prev ? evoMini(evoBetween(x.weather, prev)) : ''}`;
    prev = x.weather;
    return `<td>${html}</td>`;
  });
}

// PDF des objectifs : situation du jour, puis évolution jour après jour (photos des jours précédents).
async function objectivesPDF() {
  const a = active();
  const objs = a.objectives || [];
  if (!objs.length) return toast('Aucun objectif à exporter.', true);
  const photos = await api('GET', '/photos');
  const today = S.state.today;
  const byDate = {};
  photos.forEach(p => { if (p.date < today && (p.objectives || []).length) byDate[p.date] = p; });
  const dates = Object.keys(byDate).sort().slice(-10);
  const html = `<div class="synthese" id="objPdf">
    <div class="s-head">
      <div><h1>🎯 Objectifs — ${esc(a.teamInfo.boardName)}</h1><div style="margin-top:4px;font-size:16px">${esc(a.client.name)}${a.sprint ? ' · ' + esc(a.sprint.name) : ''}</div></div>
      <div class="meta"><b style="font-size:16px;color:#1c2433">${fmtLong(today)}</b><br>${objs.length} objectif(s)</div>
    </div>
    <div class="s-card objs"><h3>Situation au ${fmtDate(today)}</h3><table>
      <thead><tr><th>Objectif</th><th>Météo</th><th>Échéance</th><th class="evo-col">Évolution</th></tr></thead>
      <tbody>${objs.map(o => `<tr${o.achievedAt ? ' class="achieved"' : o.missedAt ? ' class="missed"' : ''}><td>${esc(o.title)} ${achievedChip(o)}${o.todayComment ? `<div class="obj-comment">${esc(o.todayComment)}</div>` : ''}</td>
        <td class="w">${W[o.weather].i} ${W[o.weather].l}</td>
        <td>${fmtDate(o.dueDate)}${!o.achievedAt && !o.missedAt && o.dueDate && o.dueDate < today ? ' <span class="late">Échéance dépassée</span>' : ''}</td>
        <td class="evo-col">${evoCell(o)}</td></tr>`).join('')}</tbody></table></div>
    <div class="s-card objs"><h3>Évolution jour après jour</h3>
      ${dates.length ? `<div class="timeline"><table>
        <thead><tr><th>Objectif</th>${dates.map(d => `<th>${fmtShort(d)}</th>`).join('')}<th>Aujourd'hui</th></tr></thead>
        <tbody>${objs.map(o => `<tr><td>${esc(o.title)}</td>${objectiveCells(o, dates, byDate).join('')}
          <td>${o.achievedAt ? '<span title="Objectif atteint">🏆</span>' : o.missedAt ? '<span title="Objectif non atteint">✖</span>' : `<span title="${W[o.weather].l}">${W[o.weather].i}</span>${evoMini(o.evolution)}`}</td></tr>`).join('')}</tbody></table></div>`
      : '<p>Pas encore de photo du jour d\'un jour précédent : l\'évolution apparaîtra à partir de la prochaine photo.</p>'}
    </div>
    <div class="foot"><span>▲ météo en amélioration · ▼ en baisse · = inchangée (par rapport à la photo précédente) · 🏆 objectif atteint</span><span>Halo</span></div>
  </div>`;
  const m = modal(`<div class="row" style="margin-bottom:12px"><h2 style="margin:0">PDF des objectifs</h2><span class="spacer"></span>
      <button class="btn primary" id="objPdfDl">${ico('download')}Télécharger le PDF</button><button class="btn" data-close>Fermer</button></div>
    <div class="synth-wrap">${html}</div>`, { wide: true });
  $('#objPdfDl', m.el).addEventListener('click', () => run(() => exportPDF($('#objPdf', m.el), `objectifs-${slug(a.teamInfo.boardName)}-${today}.pdf`, objectivesExport(a))));
}

// ---------- Export / import des objectifs via le PDF ----------
const OBJ_PDF_MARK = 'METEO-OBJECTIFS-V1:';
function toBase64(text) { const b = new TextEncoder().encode(text); let s = ''; b.forEach(x => { s += String.fromCharCode(x); }); return btoa(s); }
function fromBase64(b64) { const s = atob(b64); return new TextDecoder().decode(Uint8Array.from(s, c => c.charCodeAt(0))); }

function objectivesExport(a) {
  return {
    format: 'meteo-equipe/objectifs', version: 1, exportedAt: new Date().toISOString(),
    source: { client: a.client.name, team: a.teamInfo.boardName, date: S.state.today },
    objectives: (a.objectives || []).map(o => ({ id: o.id, title: o.title, weather: o.weather, initialWeather: o.initialWeather || '',
      dueDate: o.dueDate, achievedAt: o.achievedAt || '', missedAt: o.missedAt || '', comments: (o.comments || []).map(c => ({ date: c.date, text: c.text })) })),
  };
}

// Lit les objectifs glissés dans un PDF généré par « PDF des objectifs ».
async function readObjectivesPDF(file) {
  const text = new TextDecoder('latin1').decode(await file.arrayBuffer());
  const m = new RegExp(OBJ_PDF_MARK.replace(/[-]/g, '\\-') + '([A-Za-z0-9+/=]+)').exec(text);
  if (!m) throw new Error("Ce PDF ne contient pas d'objectifs importables. Utilisez un « PDF des objectifs » généré depuis l'onglet Objectifs (version du 16/10/2026 ou plus récente).");
  const data = JSON.parse(fromBase64(m[1]));
  if (data.format !== 'meteo-equipe/objectifs') throw new Error('Format de PDF non reconnu.');
  return data;
}

async function importObjectivesPDF(file) {
  const data = await readObjectivesPDF(file);
  const body = { objectives: data.objectives, source: data.source };
  const plan = await api('POST', '/objectives/import', body);
  const effect = it => it.action === 'nouveau' ? '<span class="chip">Nouveau</span>'
    : it.action === 'identique' ? '<span class="chip">Identique</span>'
    : `<span class="chip worse">Mise à jour : ${esc(it.changes.join(', ').replace(/(soleil|nuage|brouillard|orage)/g, w => W[w].i))}</span>`;
  const todo = plan.items.filter(it => it.action !== 'identique').length;
  const src = data.source || {};
  const m = modal(`<h2>${ico('download')} Import d'objectifs</h2>
    <p class="muted small">PDF exporté le ${fmtTime(data.exportedAt)}${src.team ? ` depuis « ${esc(src.team)} »${src.client ? ' (' + esc(src.client) + ')' : ''}` : ''}. Import dans l'équipe « ${esc(active().teamInfo.boardName)} ».</p>
    <table class="subjects"><thead><tr><th>Objectif</th><th>Météo</th><th>Échéance</th><th>Effet</th></tr></thead>
    <tbody>${plan.items.map(it => `<tr><td>${esc(it.title)}</td><td>${W[it.weather].i} ${W[it.weather].l}</td><td>${fmtDate(it.dueDate)}</td><td>${effect(it)}</td></tr>`).join('')}</tbody></table>
    ${plan.invalid ? `<div class="banner" style="margin-top:10px">${plan.invalid} objectif(s) illisible(s) ignoré(s).</div>` : ''}
    <p class="muted small">Les objectifs existants sont reconnus par leur identifiant ou leur libellé. Leurs commentaires sont complétés, jamais effacés.</p>
    <div class="actions"><button class="btn" data-close>Annuler</button>${todo ? `<button class="btn primary" id="doObjImport">Importer ${todo} objectif(s)</button>` : ''}</div>`, { wide: true });
  $('#doObjImport', m.el)?.addEventListener('click', () => run(async () => {
    const r = await api('POST', '/objectives/import?apply=1', body);
    m.close();
    toast(`📥 ${r.imported} objectif(s) importé(s).`);
    await load();
  }));
}

function autoGrow(ta) {
  ta.style.height = 'auto';
  ta.style.height = ta.scrollHeight + 2 + 'px';
}

// Objectifs rattachés à un ticket Jira : affichés sous le ticket (clé + libellé, lien Jira), indentés, les uns sous les autres ; le ticket se replie.
function objectiveRowsHTML(objs, a, today) {
  const row = (o, kind) => `<tr data-o="${o.id}"${o.achievedAt ? ' class="achieved"' : o.missedAt ? ' class="missed"' : ''}>
          <td><textarea class="inline autogrow obj-title" data-title rows="1"${o.jiraSprintId ? ' readonly title="Libellé repris de l\'objectif du sprint Jira : modifiez-le dans Jira"' : ''} aria-label="Libellé de l'objectif">${esc(o.title)}</textarea>${o.achievedAt || o.missedAt ? `<div>${achievedChip(o)}</div>` : ''}
            ${o.jiraSprintId ? `<div class="row" style="gap:4px;margin-top:2px"><span class="chip sprint-goal-chip" title="Importé de l'objectif du sprint saisi dans Jira">🎯 Objectif du sprint Jira</span>${o.jiraGoalRemoved ? '<span class="chip worse" title="Cette ligne ne figure plus dans l\'objectif du sprint Jira ; l\'objectif est conservé car vous l\'avez modifié">Retiré dans Jira</span>' : ''}</div>` : ''}</td>
          <td><textarea class="inline autogrow" data-comment rows="2" placeholder="Commentaire du jour…" aria-label="Commentaire du jour">${esc(o.todayComment)}</textarea>
            ${o.prevComment ? `<div class="prev">Précédent (${fmtShort(o.prevComment.date)}) : ${esc(o.prevComment.text)}</div>` : ''}
            ${(o.comments || []).length ? `<details class="small"><summary class="muted">Historique des commentaires (${o.comments.length})</summary>
              <ul>${[...o.comments].sort((x, y) => (x.date < y.date ? 1 : -1)).map(c => `<li><b>${fmtDate(c.date)}</b> : ${esc(c.text)}</li>`).join('')}</ul></details>` : ''}</td>
          <td><div class="wpicker" role="group" aria-label="Météo de l'objectif">${ORDER.map(w =>
            `<button data-w="${w}" class="${o.weather === w ? 'on' : ''}" title="${W[w].l}" aria-label="${W[w].l}" aria-pressed="${o.weather === w}">${W[w].i}</button>`).join('')}</div>
            <div class="wlabel">${W[o.weather].l}</div></td>
          <td><input type="date" class="inline" data-due value="${esc(o.dueDate)}" aria-label="Échéance">
            ${!o.achievedAt && !o.missedAt && o.dueDate && o.dueDate < today ? '<div><span class="chip late">Échéance dépassée</span></div>' : ''}</td>
          <td class="obj-evo">${evoCell(o)}${!o.achievedAt && W[o.prevWeather] ? `<div class="muted small" title="${({ change: 'Météo avant le dernier changement', photo: 'Météo à la dernière photo du jour', creation: 'Météo saisie à la création' })[o.refSource] || ''}">depuis ${W[o.prevWeather].i}${o.refSource === 'creation' ? ' (création)' : ''}</div>` : ''}</td>
          <td class="cfg"><div class="obj-actions">${o.achievedAt || o.missedAt
            ? '<button class="btn small" data-ach="0" title="Remettre l\'objectif en cours">↺ Rouvrir</button>'
            : `<button class="btn small ach-btn" data-ach="1" title="Marquer l'objectif comme atteint">${ico('trophy')}Atteint</button>
            <button class="btn small miss-btn" data-miss="1" title="Marquer l'objectif comme non atteint">✖ Non atteint</button>`}
            ${o.jiraSprintId ? '' : `<button class="btn link" data-del title="Supprimer l'objectif" aria-label="Supprimer l'objectif">${ico('x')}</button>`}</div></td>
        </tr>`.replace('<tr data-o', `<tr${kind !== undefined ? ` data-child="1" data-kind="${kind}"` : ''}${o.jiraSprintId ? ' data-sprint="1"' : ''} data-o`);
  objs = [...objs.filter(o => o.jiraSprintId), ...objs.filter(o => !o.jiraSprintId)];   // l'objectif du sprint (Jira) en tête
  const byKey = new Map();
  for (const o of objs) if (o.jiraKey) byKey.set(o.jiraKey, [...(byKey.get(o.jiraKey) || []), o]);
  const collapsed = collapsedKeys('objGroups'), done = new Set();
  return objs.map(o => {
    if (!o.jiraKey) return row(o);
    if (done.has(o.jiraKey)) return '';          // déjà affiché sous son ticket
    done.add(o.jiraKey);
    const kids = byKey.get(o.jiraKey), folded = collapsed.has(o.jiraKey);
    const subj = a.subjects.find(x => x.jiraKey === o.jiraKey);
    const label = kids.map(x => x.jiraSummary).find(Boolean) || subj?.title || '', type = kids.map(x => x.jiraType).find(Boolean) || subj?.jiraType || '';
    const url = a.client?.jiraUrl ? `${a.client.jiraUrl}/browse/${o.jiraKey}` : '', kind = ticketKind(type);
    return `<tr class="epic obj-parent" data-kind="${kind}" data-grp="${esc(o.jiraKey)}" title="Cliquez pour ${folded ? 'déplier' : 'replier'} les objectifs de ce ticket"><td colspan="6">
      <span class="fold-icon" aria-hidden="true">${folded ? '▸' : '▾'}</span> ${keyBadge(o.jiraKey, type, url)}${label ? ` ${url ? `<a class="obj-ticket-label" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>` : `<b>${esc(label)}</b>`}` : ''}
      ${kids.length > 1 ? `<span class="muted small">· ${kids.length} objectifs</span>` : ''}</td></tr>`
      + (folded ? '' : kids.map(x => row(x, kind)).join(''));
  }).join('');
}

function renderObjectives() {
  const a = active();
  const today = S.state.today;
  const objs = a.objectives || [];
  $('#main').innerHTML = `
    <div class="card">
      <div class="row" style="margin-bottom:6px"><h2>Objectifs</h2><span class="muted small">Ils figurent dans la synthèse du jour, avec leur météo et leur échéance. L'objectif du sprint saisi dans Jira est importé ici (une ligne = un objectif).</span>
        <span class="spacer"></span>
        <button class="btn cfg" id="objImportBtn" title="Reprendre les objectifs d'un « PDF des objectifs » généré sur un autre poste">${ico('download')}Importer un PDF d'objectifs</button>
        <input type="file" id="objPdfFile" accept=".pdf,application/pdf" hidden>
        ${objs.length ? `<button class="btn" id="objPdfBtn">${ico('download')}PDF des objectifs</button>` : ''}</div>
      <form id="newObj" class="row cfg" style="align-items:flex-end;margin:12px 0 16px">
        <label class="field" style="margin:0;flex:3;min-width:240px"><span>Objectif</span><input type="text" name="title" required placeholder="Ex. : Livrer le parcours de paiement en recette"></label>
        <div class="field" style="margin:0"><span>Météo</span><div class="wpicker" id="newObjW" role="group" aria-label="Météo de l'objectif">${ORDER.map(w =>
          `<button type="button" data-w="${w}" class="${w === 'soleil' ? 'on' : ''}" title="${W[w].l}" aria-label="${W[w].l}" aria-pressed="${w === 'soleil'}">${W[w].i}</button>`).join('')}</div></div>
        <label class="field" style="margin:0"><span>Ticket Jira</span><input type="text" name="jiraKey" placeholder="SCRUM-51 (facultatif)" pattern="[A-Za-z][A-Za-z0-9_]*-[0-9]+" title="Facultatif : clé d'un ticket Jira, ex. SCRUM-51" style="width:150px;text-transform:uppercase" autocomplete="off"></label>
        <label class="field" style="margin:0"><span>Échéance</span><input type="date" name="dueDate" required></label>
        <button class="btn primary">${ico('plus')}Ajouter l'objectif</button>
      </form>
      <div id="newObjKeyLbl" class="obj-key-lbl muted small" aria-live="polite"></div>
      ${objs.length ? `<table class="subjects objectives"><thead><tr>
          <th style="width:26%">Objectif</th><th>Commentaire du jour</th><th style="width:180px">Météo</th><th style="width:170px">Échéance</th><th style="width:150px;text-align:right">Évolution</th><th class="cfg" style="width:150px"></th>
        </tr></thead><tbody>${objectiveRowsHTML(objs, a, today)}</tbody></table>
        <p class="muted small" style="margin-top:8px">L'évolution indique le sens du dernier changement de météo depuis la dernière photo du jour d'un jour précédent (ou depuis la création de l'objectif) ; sans changement, elle compare à cette photo (ou à la météo de création).</p>`
      : emptyHTML('Aucun objectif pour l\'instant : ajoutez le premier avec le formulaire ci-dessus.')}
    </div>`;

  $('#objPdfBtn')?.addEventListener('click', () => run(objectivesPDF));
  $('#objImportBtn').addEventListener('click', () => $('#objPdfFile').click());
  $('#objPdfFile').addEventListener('change', e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) run(() => importObjectivesPDF(f));
  });
  // Les zones de texte s'agrandissent pour afficher tout le libellé ou tout le commentaire.
  $$('textarea.autogrow').forEach(ta => { autoGrow(ta); ta.addEventListener('input', () => autoGrow(ta)); });
  // Le libellé reste sur un seul paragraphe : Entrée valide la saisie.
  $$('textarea[data-title]').forEach(ta => ta.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ta.blur(); } }));
  let newWeather = 'soleil';
  $$('#newObjW button').forEach(b => b.addEventListener('click', () => {
    newWeather = b.dataset.w;
    $$('#newObjW button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
  }));
  // À la saisie d'une clé : le libellé du ticket s'affiche pour la vérifier.
  const keyIn = $('#newObj [name=jiraKey]'), keyLbl = $('#newObjKeyLbl');
  keyIn.addEventListener('change', async () => {
    const key = keyIn.value.trim().toUpperCase();
    keyLbl.textContent = '';
    if (!key) return;
    if (!keyIn.checkValidity()) { keyLbl.textContent = 'Clé invalide (ex. SCRUM-51)'; return; }
    keyLbl.textContent = 'Recherche…';
    try {
      const r = await api('GET', `/jira/issue?key=${encodeURIComponent(key)}`);
      if (keyIn.value.trim().toUpperCase() !== key) return;
      keyLbl.textContent = r.summary || 'Ticket trouvé (sans libellé)';
     
    } catch (err) { keyLbl.textContent = err.message || 'Ticket introuvable'; }
  });
  $('#newObj').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    run(async () => { await api('POST', '/objectives', { title: f.title.value, weather: newWeather, dueDate: f.dueDate.value, jiraKey: f.jiraKey.value }); await load(); });
  });
  $$('tr[data-grp]').forEach(tr => tr.addEventListener('click', e => {
    if (e.target.closest('a')) return;
    toggleCollapsed(tr.dataset.grp, 'objGroups'); renderObjectives();
  }));
  $$('tr[data-o]').forEach(tr => {
    const id = tr.dataset.o;
    const put = body => run(async () => { await api('PUT', `/objectives/${id}`, body); await load(); });
    $$('.wpicker button', tr).forEach(b => b.addEventListener('click', () => put({ weather: b.dataset.w })));
    $('[data-title]', tr).addEventListener('change', e => put({ title: e.target.value }));
    $('[data-comment]', tr).addEventListener('change', e => put({ comment: e.target.value }));
    $('[data-ach]', tr).addEventListener('click', e => put({ achieved: e.currentTarget.dataset.ach === '1', ...(e.currentTarget.dataset.ach === '0' ? { missed: false } : {}) }));
    const miss = $('[data-miss]', tr); if (miss) miss.addEventListener('click', () => put({ missed: true }));
    $('[data-due]', tr).addEventListener('change', e => put({ dueDate: e.target.value }));
    $('[data-del]', tr)?.addEventListener('click', async () => {
      const o = objs.find(x => x.id === id);
      if (await confirmBox('Supprimer l\'objectif', `L'objectif « ${esc(o.title)} » sera retiré des prochaines synthèses.`, 'Supprimer', true)) {
        run(async () => { await api('DELETE', `/objectives/${id}`); await load(); });
      }
    });
  });
}

function renderTeam() {
  const a = active();
  const members = a.members.filter(x => x.active);
  const d = a.daily;
  $('#main').innerHTML = `
    <div class="summary">
      <div class="card"><h3>Météo de l'équipe</h3><div style="margin-top:8px">${teamCardHTML(a.team)}</div></div>
      <div class="card"><h3>Répartition</h3>${countsHTML(a.team.counts || {})}</div>
    </div>
    <div class="card">
      <div class="row" style="margin-bottom:12px"><h2>Tour de table</h2><span class="muted small">Chacun clique sur son nom pour donner sa météo du jour.</span>
        <span class="spacer"></span><span id="mlSlot"></span>
        <button class="btn cfg" id="importXlsx" title="Reprendre les météos saisies par l'équipe dans le classeur Excel « Tour de table »">${ico('download')}Importer le tour de table Excel</button>
        <input type="file" id="xlsxFile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></div>
      ${members.length ? `<div class="members">${members.map(mb => {
        const p = d.personal?.[mb.id]; const abs = d.absent?.[mb.id];
        return `<div class="card member ${abs ? 'absent' : ''}" data-m="${mb.id}" tabindex="0" role="button" aria-label="Saisir la météo de ${esc(mb.name)}">
          ${p?.needHelp ? '<span class="help" title="A besoin d\'aide">🙋</span>' : ''}
          <div class="icon">${abs ? '🏖️' : p ? W[p.weather].i : '❔'}</div>
          <div class="name">${esc(mb.name)}</div>
          <div class="muted small">${abs ? 'Absent' : p ? W[p.weather].l + (p.bySM ? ' · saisie SM' : p.source === 'excel' ? ' · Excel' : p.source === 'participant' ? ' · saisie participant' : '') : 'Non renseignée'}</div>
        </div>`;
      }).join('')}</div>` : emptyHTML('Aucun membre pour l\'instant : ajoutez l\'équipe ci-dessous.')}
      <form id="qm" class="row cfg" style="margin-top:14px"><input type="text" name="name" placeholder="Nom d'un nouveau membre" style="max-width:280px" required aria-label="Nom d'un nouveau membre"><button class="btn">＋ Ajouter</button></form>
    </div>`;
  mlBind();
  $$('[data-m]').forEach(el => {
    const open = () => personalForm(members.find(x => x.id === el.dataset.m));
    el.addEventListener('click', open);
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
  $('#importXlsx').addEventListener('click', () => $('#xlsxFile').click());
  $('#xlsxFile').addEventListener('change', e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) run(() => importTourDeTable(f));
  });
  $('#qm').addEventListener('submit', e => {
    e.preventDefault();
    run(async () => {
      await api('POST', '/members', { name: e.target.name.value });
      await load();
      $('#qm input')?.focus();
    });
  });
}

// Import du classeur Excel « Tour de table » : aperçu, puis confirmation.
async function importTourDeTable(file) {
  const buf = await file.arrayBuffer();
  const send = async query => {
    const r = await fetch('/api/import/tour-de-table' + query, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: buf });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) { renderAuth(); throw new Error('Session expirée'); }
    if (!r.ok) throw new Error(data.error || `Erreur ${r.status}`);
    return data;
  };
  const plan = await send('');
  const wlabel = w => (w === 'absent' ? '🏖️ Absent' : `${W[w].i} ${W[w].l}`);
  const change = it => ({ nouveau: '<span class="chip">Nouveau</span>', identique: '<span class="chip">Identique</span>',
    remplace: `<span class="chip worse">Remplace ${it.current === 'absent' ? '🏖️ Absent' : W[it.current] ? W[it.current].i + ' ' + W[it.current].l : ''}</span>` })[it.change] || '';
  const row = (it, eff) => `<tr><td>${esc(it.name)}</td><td>${wlabel(it.weather)}${it.needHelp ? ' 🙋' : ''}</td><td class="small">${esc(it.comment)}</td><td>${eff}</td></tr>`;
  const total = plan.updates.length + plan.unknown.length;
  const m = modal(`<h2>${ico('download')} Import du tour de table</h2>
    <p class="muted small">Seules les saisies datées d'aujourd'hui (${fmtDate(plan.today)}) sont reprises.</p>
    ${total ? `<table class="subjects"><thead><tr><th>Membre</th><th>Météo</th><th>Commentaire</th><th>Effet</th></tr></thead>
      <tbody>${plan.updates.map(it => row(it, change(it))).join('')}${plan.unknown.map(it => row(it, '<span class="chip alert">Inconnu dans l\'outil</span>')).join('')}</tbody></table>`
      : '<p>Aucune météo du jour à importer.</p>'}
    ${plan.unknown.length ? `<label class="row" style="margin-top:10px"><input type="checkbox" id="addUnknown" checked> Ajouter à l'équipe les ${plan.unknown.length} membre(s) inconnu(s) : ${plan.unknown.map(u => esc(u.name)).join(', ')}</label>` : ''}
    ${plan.invalid.length ? `<div class="banner" style="margin-top:10px">Météo non reconnue, ligne ignorée : ${plan.invalid.map(i => `${esc(i.name)} (« ${esc(i.value)} »)`).join(', ')}</div>` : ''}
    ${plan.ignored.length ? `<details style="margin-top:10px"><summary class="muted small">${plan.ignored.length} ligne(s) sans saisie du jour, ignorée(s)</summary>
      <ul class="small">${plan.ignored.map(i => `<li>${esc(i.name)} — ${esc(i.reason)}</li>`).join('')}</ul></details>` : ''}
    <div class="actions"><button class="btn" data-close>Annuler</button>${total ? `<button class="btn primary" id="doImport">Importer ${total} météo(s)</button>` : ''}</div>`, { wide: true });
  $('#doImport', m.el)?.addEventListener('click', () => run(async () => {
    const add = $('#addUnknown', m.el)?.checked ? '1' : '0';
    const r = await send(`?apply=1&addUnknown=${add}`);
    m.close();
    toast(`📥 ${r.imported} météo(s) importée(s) depuis Excel.`);
    await load();
  }));
}

function personalForm(mb) {
  const existing = active().daily.personal?.[mb.id];
  const isAbsent = !!active().daily.absent?.[mb.id];
  let chosen = existing?.weather || '';
  const ov = document.createElement('div');
  ov.className = 'personal-overlay';
  ov.innerHTML = `<div class="personal-form" role="dialog" aria-modal="true">
    <h2>${esc(mb.name)}, quelle est ta météo du jour ?</h2>
    ${isAbsent ? '<p class="muted" style="margin-top:-10px">Actuellement marqué(e) <b>absent(e)</b> : choisir une météo le/la repasse présent(e).</p>' : ''}
    <div class="bigweather">${ORDER.map(w => `<button type="button" data-w="${w}" class="${chosen === w ? 'on' : ''}" aria-pressed="${chosen === w}">
      <span class="i">${W[w].i}</span><span class="l">${W[w].l}</span><span class="d">${W[w].perso}</span></button>`).join('')}</div>
    <label class="row ${chosen === 'orage' ? '' : 'hidden'}" id="helpRow" style="justify-content:center;margin-bottom:12px;font-weight:600">
      <input type="checkbox" id="help" ${existing?.needHelp ? 'checked' : ''}> 🙋 J'ai besoin d'aide</label>
    <label class="field" style="text-align:left"><span>Commentaire (facultatif, visible uniquement par le Scrum Master)</span><textarea id="pc" rows="2">${esc(existing?.comment)}</textarea></label>
    <label class="row small muted" style="justify-content:center"><input type="checkbox" id="bysm" ${existing?.bySM ? 'checked' : ''}> Saisie par le Scrum Master pour un membre à distance</label>
    <div class="actions" style="justify-content:center"><button class="btn big" id="pcancel">Annuler</button>
      ${isAbsent ? '' : '<button class="btn big" id="pabs" title="Personne absente au daily aujourd\'hui">🏖️ Absent(e) aujourd\'hui</button>'}
      <button class="btn primary big" id="pok" ${chosen ? '' : 'disabled'}>Valider</button></div>
  </div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $$('.bigweather button', ov).forEach(b => b.addEventListener('click', () => {
    chosen = b.dataset.w;
    $$('.bigweather button', ov).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    $('#helpRow', ov).classList.toggle('hidden', chosen !== 'orage');
    $('#pok', ov).disabled = false;
  }));
  $('.bigweather button', ov).focus();
  $('#pcancel', ov).addEventListener('click', close);
  $('#pabs', ov)?.addEventListener('click', () => run(async () => {
    await api('POST', '/absent', { memberId: mb.id, absent: true });
    close();
    toast(`${mb.name} est noté(e) absent(e) aujourd'hui.`);
    await load();
  }));
  $('#pok', ov).addEventListener('click', () => run(async () => {
    await api('POST', '/personal', { memberId: mb.id, weather: chosen, comment: $('#pc', ov).value,
      needHelp: chosen === 'orage' && $('#help', ov).checked, bySM: $('#bysm', ov).checked });
    close();
    toast(`Merci ${mb.name} !`);
    await load();
  }));
}

// ---------- Photo du jour et synthèse ----------
async function takePhoto() {
  const a = active();
  const missing = a.members.filter(m => m.active && !a.daily.absent?.[m.id] && !a.daily.personal?.[m.id]);
  if (missing.length && !await confirmBox('Météos personnelles manquantes',
    `Ces membres n'ont pas encore donné leur météo : <b>${missing.map(m => esc(m.name)).join(', ')}</b>.<br>Prendre la photo quand même ?`, 'Prendre la photo')) {
    S.view = 'team'; return render();
  }
  const linkWasOpen = await api('GET', '/daily/live').then(i => i.open, () => false);   // la photo ferme le lien de la météo du matin
  const btn = $('#photoBtn');
  btn.disabled = true; btn.innerHTML = `${ico('camera')}Photo en cours…`;
  let photo;
  try {
    photo = await api('POST', '/photo', { replace: false });
  } catch (e) {
    if (e.status === 409 && await confirmBox('Photo déjà prise', 'Une photo du jour existe déjà. La remplacer ? L\'ancienne reste tracée.', 'Remplacer')) {
      photo = await run(() => api('POST', '/photo', { replace: true }));
    } else if (e.status !== 409) toast(e.message, true);
  }
  await refresh();
  if (photo) {
    toast('📸 Photo du jour enregistrée.' + (linkWasOpen ? ' Le lien de la météo du matin a été fermé.' : ''));
    if (linkWasOpen) { ML.info = null; mlStop(); }
    showSynthese(photo);
  }
}

function syntheseHTML(p) {
  const counts = {}; (p.subjects || []).filter(s => !s.done).forEach(s => { counts[s.weather] = (counts[s.weather] || 0) + 1; });
  const t = p.team || {};
  const ch = p.changes || {};
  const items = [];
  if (!ch.first) {
    if (t.avg != null && ch.teamAvgPrev != null) items.push(`🌡️ Météo de l'équipe : ${fmtAvg(ch.teamAvgPrev)} → <b>${fmtAvg(t.avg)}</b>`);
    (ch.degraded || []).forEach(x => items.push(`↘ ${prettyChange(x)}`));
    (ch.improved || []).forEach(x => items.push(`↗ ${prettyChange(x)}`));
    (ch.revised || []).forEach(x => items.push(`📅 ${esc(x).replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3/$2/$1')}`));
    (ch.closed || []).forEach(x => items.push(`✅ Terminé — ${esc(x)}`));
    (ch.moved || []).forEach(x => items.push(`🔀 ${esc(x)}`));
    (ch.added || []).forEach(x => items.push(`🆕 Arrivé dans le sprint — ${esc(x)}`));
    (ch.alertsOpened || []).forEach(x => items.push(`⚠️ Nouvelle alerte — ${esc(x)}`));
    (ch.alertsResolved || []).forEach(x => items.push(`✅ Alerte résolue — ${esc(x)}`));
  }
  const teamBlock = t.avg == null ? '<p>Météo de l\'équipe non disponible.</p>' : `
    <div class="avg"><span class="i">${W[avgWeather(t.avg)].i}</span><div><div class="v">${fmtAvg(t.avg)} / 4</div><div>${W[avgWeather(t.avg)].l}</div></div></div>
    <div style="margin-top:8px">${ORDER.map(w => `${W[w].i} ${t.counts?.[w] || 0}`).join(' &nbsp; ')}</div>
    <div style="margin-top:4px;color:#4a5568">${t.responses} réponse(s) sur ${t.present} présent(s)</div>`;
  return `<div class="synthese" id="synth">
    <div class="s-head">
      <div><h1>⛅ Météo du jour — ${esc(p.teamName || p.clientName)}</h1><div style="margin-top:4px;font-size:16px">${p.teamName ? esc(p.clientName) + ' · ' : ''}${esc(p.sprintName)}</div></div>
      <div class="meta"><b style="font-size:16px;color:#1c2433">${fmtLong(p.date)}</b><br>${p.sprintId ? `${p.daysLeft} jour(s) ouvré(s) restant(s) dans le sprint` : ''}</div>
    </div>
    ${p.syncWarning ? `<div class="warn">⚠️ ${esc(p.syncWarning)}</div>` : ''}
    <div class="s-cards">
      <div class="s-card"><h3>Sujets par météo</h3>${ORDER.map(w => `<div style="font-size:16px;margin-bottom:3px">${W[w].i} <b>${counts[w] || 0}</b> ${W[w].l}</div>`).join('')}</div>
      <div class="s-card"><h3>Météo de l'équipe</h3>${teamBlock}</div>
      <div class="s-card"><h3>Ce qui a changé${ch.prevDate ? ' depuis le ' + fmtDate(ch.prevDate) : ''}</h3>
        ${ch.first ? '<p>Première photo : pas encore de comparaison.</p>' : items.length ? `<ul>${items.map(x => `<li>${x}</li>`).join('')}</ul>` : '<p>Aucun changement.</p>'}</div>
    </div>
    ${p.burndown ? `<div class="s-card" style="margin-bottom:14px"><h3>Burndown du sprint</h3>${burndownHTML(p.burndown, p.velocity, true)}</div>` : ''}
    ${p.throughput ? `<div class="s-card" style="margin-bottom:14px"><h3>Débit de l'équipe</h3>${throughputHTML(p.throughput, true)}</div>` : ''}
    ${(p.objectives || []).length ? `<div class="s-card objs"><h3>Objectifs</h3><table>
      <thead><tr><th>Objectif</th><th>Météo</th><th>Échéance</th><th class="evo-col">Évolution</th></tr></thead>
      <tbody>${synthObjectivesHTML(p)}</tbody></table></div>` : ''}
    ${(p.impediments || []).length ? `<div class="s-card imps"><h3>Impediments en cours (${p.impediments.length})</h3><ul>${synthImpedimentsHTML(p)}</ul></div>` : ''}
    ${p.keyPoints?.trim() ? `<h3 style="font-size:13px;text-transform:uppercase;color:#4a5568;margin-bottom:6px">Points clés du daily</h3><div class="kp">${esc(p.keyPoints.trim())}</div>` : ''}
    <table class="s-subjects"><thead><tr><th class="brace-col"></th><th>Météo</th><th>Sujet</th><th>Responsable</th><th class="obj">Objectif du jour</th><th>Date cible</th><th>Alertes</th></tr></thead>
    <tbody>${synthRowsHTML(p.subjects || [], p.epicProgress || {}, s => `
      <td class="w">${s.done ? '<span class="muted-cell">—</span>' : `${W[s.weather].i} ${W[s.weather].l}${s.weatherComment ? `<div style="font-weight:400;color:#4a5568;font-size:12px;white-space:normal">${esc(s.weatherComment)}</div>` : ''}`}</td>
      <td>${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType) + ' ' : ''}<span class="stitle">${esc(s.title)}</span>${s.done ? ' ' + doneTag(s.jiraStatus) : ''}${s.jiraType ? `<div class="type${isBug(s.jiraType) ? ' bug' : ''}">${isBug(s.jiraType) ? '🐞 ' : ''}${esc(s.jiraType)}</div>` : ''}</td>
      <td>${esc(s.owner)}</td>
      <td>${esc(s.dailyObjective) || '—'}</td>
      <td>${s.done ? `<span class="closed-at${isIgnored(s.jiraStatus) ? ' ignored' : ''}">${isIgnored(s.jiraStatus) ? 'Ignoré' : 'Clôturé'}${s.closedAt ? ' le ' + fmtDate(s.closedAt) : ''}</span>`
        : `${fmtDate(s.targetDate)}${s.overdue ? '<div class="late">Date dépassée</div>' : ''}${s.revisionCount ? `<div style="font-size:12px;color:#4a5568">révisée ${s.revisionCount}× (initiale ${fmtDate(s.initialTargetDate)})</div>` : ''}`}</td>
      <td class="alert">${(s.openAlerts || []).map(x => '⚠️ ' + esc(x)).join('<br>')}</td>`) || '<tr><td colspan="7">Aucun sujet actif.</td></tr>'}</tbody></table>
    <div class="foot"><span>Photo prise le ${fmtTime(p.takenAt)}</span><span>Halo</span></div>
  </div>`;
}

// Miniature de la photo du jour dans l'encadré du tableau ; un clic l'ouvre en plein écran.
async function photoThumb(id, maxH = 96) {
  if (S.thumb?.id !== id) {
    const [p] = await api('GET', `/photos?id=${encodeURIComponent(id)}`).catch(() => []);
    if (!p) return;
    S.thumb = { id, photo: p };
  }
  const btn = $('#photoThumb');
  if (!btn) return;
  const p = S.thumb.photo;
  btn.innerHTML = `<div class="thumb-in">${syntheseHTML(p).replace('id="synth"', '')}</div>`;
  const inner = btn.firstElementChild;
  if (btn.closest('.hero-photo')) {
    // Dans le bandeau : la miniature remplit la hauteur du panneau (celle de « À faire »), photo entière et centrée
    const k = Math.min(btn.clientWidth / inner.offsetWidth, btn.clientHeight / inner.offsetHeight);
    inner.style.transform = `scale(${k})`;
    inner.style.left = (btn.clientWidth - inner.offsetWidth * k) / 2 + 'px';
  } else {
    const k = btn.clientWidth / inner.offsetWidth;
    inner.style.transform = `scale(${k})`;
    btn.style.height = Math.min(inner.offsetHeight * k, maxH) + 'px';
  }
  btn.onclick = () => showSynthese(p, { full: true });
}

// Impediments de la photo : ceux rattachés à un ticket Jira sont rangés sous leur ticket (clé + libellé, couleur du type), indentés.
function synthImpedimentsHTML(p) {
  const item = (x, kind) => `<li${kind !== undefined ? ` class="imp-child" data-kind="${kind}"` : ''}>${esc(x.text)}${x.owner ? ` <span class="imp-owner">— ${esc(x.owner)}</span>` : ''} <span class="imp-age${x.ageDays >= 3 ? ' stale' : ''}">ouvert depuis ${x.ageDays} j ouvré${x.ageDays > 1 ? 's' : ''}</span></li>`;
  const list = p.impediments || [], done = new Set();
  return [...list.filter(x => !x.key).map(x => item(x)), ...list.filter(x => x.key).map(x => {
    if (done.has(x.key)) return '';
    done.add(x.key);
    const kids = list.filter(y => y.key === x.key);
    const label = kids.map(y => y.jiraSummary).find(Boolean) || '', type = kids.map(y => y.jiraType).find(Boolean) || '', kind = ticketKind(type);
    return `<li class="imp-parent" data-kind="${kind}">${keyBadge(x.key, type)}${label ? ` <b>${esc(label)}</b>` : ''}${kids.length > 1 ? ` <span class="obj-count">· ${kids.length} impediments</span>` : ''}</li>`
      + kids.map(y => item(y, kind)).join('');
  })].join('');
}

// Objectifs de la photo : ceux rattachés à un ticket Jira sont rangés sous leur ticket (clé + libellé, couleur du type), indentés.
function synthObjectivesHTML(p) {
  const row = (o, kind) => `<tr${o.achieved ? ' class="achieved"' : ''}${kind !== undefined ? ` data-child="1" data-kind="${kind}"` : ''}${o.sprintGoal ? ' data-sprint="1"' : ''}><td>${o.sprintGoal ? '<div class="sprint-goal-tag">🎯 Objectif du sprint</div>' : ''}${esc(o.title)} ${achievedChip(o)}${o.comment ? `<div class="obj-comment">${esc(o.comment)}</div>` : ''}</td><td class="w">${W[o.weather].i} ${W[o.weather].l}</td>
        <td>${fmtDate(o.dueDate)}${!o.achieved && !o.missed && o.dueDate && o.dueDate < p.date ? ' <span class="late">Échéance dépassée</span>' : ''}</td>
        <td class="evo-col">${evoCell(o)}</td></tr>`;
  const list = [...(p.objectives || []).filter(o => o.sprintGoal), ...(p.objectives || []).filter(o => !o.sprintGoal)], done = new Set();   // l'objectif du sprint (Jira) en tête
  return list.map(o => {
    if (!o.jiraKey) return row(o);
    if (done.has(o.jiraKey)) return '';
    done.add(o.jiraKey);
    const kids = list.filter(x => x.jiraKey === o.jiraKey);
    const label = kids.map(x => x.jiraSummary).find(Boolean) || '', type = kids.map(x => x.jiraType).find(Boolean) || '', kind = ticketKind(type);
    return `<tr class="obj-parent" data-kind="${kind}"><td colspan="4">${keyBadge(o.jiraKey, type)}${label ? ` <b>${esc(label)}</b>` : ''}${kids.length > 1 ? ` <span class="obj-count">· ${kids.length} objectifs</span>` : ''}</td></tr>`
      + kids.map(x => row(x, kind)).join('');
  }).join('');
}

// Lignes des sujets de la synthèse : les tickets d'une même epic sont regroupés, au rang de leur ticket le plus
// prioritaire, sous une accolade violette portant la clé et le titre de l'epic. `cells` rend les cellules d'un sujet.
function synthRowsHTML(subjects, progress, cells) {
  const blocks = [], byEpic = new Map();
  for (const s of subjects) {
    if (!s.epic?.key) { blocks.push({ items: [s] }); continue; }
    if (!byEpic.has(s.epic.key)) { const b = { epic: s.epic, items: [] }; byEpic.set(s.epic.key, b); blocks.push(b); }
    byEpic.get(s.epic.key).items.push(s);
  }
  const tr = s => `<tr${s.done ? ' class="done"' : ''}>`;
  return blocks.map(b => b.epic
    ? `<tr class="epic-label"><td class="brace" rowspan="${b.items.length + 1}"><div class="brace-line"></div></td>
        <td colspan="6"><span class="epic-meteo">${epicWeatherHTML(b.items)}</span> <span class="epic-sep"></span> <span class="epic-key">${esc(b.epic.key)}</span> ${esc(b.epic.summary)}${synthProgressHTML(progress[b.epic.key])}</td></tr>`
      + b.items.map(s => tr(s) + cells(s) + '</tr>').join('')
    : b.items.map(s => tr(s) + '<td></td>' + cells(s) + '</tr>').join('')).join('');
}

// Avancement d'une epic dans la synthèse : mini-barre et pourcentage écrit (lisible imprimé en noir et blanc).
function synthProgressHTML(e) {
  if (!e || !e.total) return '';
  const pct = Math.round((100 * e.done) / e.total);
  return ` <span class="s-progress"><span class="bar"><span style="width:${pct}%"></span></span> ${pct} % <span class="detail">(${e.done}/${e.total})</span></span>`
    + (e.delay ? ` <span class="s-delay">⚠️ ${esc(delayText(e.delay))}</span>` : e.risk ? ` <span class="s-delay" title="${esc(riskText(e.risk, true))}">⚠️ À risque</span>`
      : onTimeInfo(e) ? ` <span class="s-ok" title="${esc(onTimeInfo(e).tip)}">✓ ${onTimeInfo(e).label}</span>` : '');
}

function showSynthese(p, { full = false } = {}) {
  const m = modal(`<div class="row" style="margin-bottom:12px"><h2 style="margin:0">Synthèse du ${fmtDate(p.date)}</h2><span class="spacer"></span>
      <button class="btn primary" id="dlPdf">${ico('download')}PDF</button><button class="btn" id="dlPng">${ico('download')}PNG</button><button class="btn" id="cpPng">${ico('copy')}Copier l'image</button><button class="btn" data-close>Fermer</button></div>
    <div class="synth-wrap">${syntheseHTML(p)}</div>`, { wide: true, full });
  const el = $('#synth', m.el);
  const base = `meteo-${slug(p.clientName)}-${p.date}`;
  $('#dlPdf', m.el).addEventListener('click', () => run(() => exportPDF(el, base + '.pdf')));
  $('#dlPng', m.el).addEventListener('click', () => run(() => exportPNG(el, base + '.png')));
  $('#cpPng', m.el).addEventListener('click', () => run(() => copyPNG(el)));
}

const SNAP_SCALE = 2;
// Éléments qu'une coupe de page du PDF ne doit pas traverser : lignes de tableau, puces, titres, paragraphes, courbes, tuiles.
const PDF_ATOMS = 'tr, li, h2, h3, h4, p, svg, img, .s-head, .retro-tiles > .card';
// `atoms` (facultatif) reçoit la position de ces éléments dans l'image produite, mesurée sur la copie que html2canvas
// met en page (donc sans les contrôles exclus du PDF, qui décalent le reste).
async function snapshot(el, atoms) {
  return html2canvas(el, { scale: SNAP_SCALE, backgroundColor: '#ffffff', useCORS: true, logging: false,
    onclone: atoms ? (doc, root) => {
      const top = root.getBoundingClientRect().top;
      root.querySelectorAll(PDF_ATOMS).forEach(n => {
        const r = n.getBoundingClientRect();
        if (r.height > 0) atoms.push({ top: (r.top - top) * SNAP_SCALE, bottom: (r.bottom - top) * SNAP_SCALE });
      });
    } : undefined });
}
// Ordonnées de coupe des pages : au plus pagePx de haut, remontées au début de l'élément qu'une coupe traverserait.
// Un élément plus haut que 60 % d'une page (grand graphique…) n'est pas déplacé : la coupe le traverse.
function pageCuts(total, pagePx, atoms) {
  const cuts = [0];
  let y = 0;
  while (total - y > pagePx) {
    let cut = y + pagePx, moved = true;
    while (moved) {
      moved = false;
      for (const a of atoms) if (a.top < cut && a.bottom > cut + 2 && a.top > y + pagePx * 0.4) { cut = a.top; moved = true; }
    }
    y = Math.floor(cut);
    cuts.push(y);
  }
  cuts.push(total);
  return cuts;
}
function download(url, name) {
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
async function exportPNG(el, name) {
  const canvas = await snapshot(el);
  download(canvas.toDataURL('image/png'), name);
}
async function copyPNG(el) {
  const canvas = await snapshot(el);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  toast('Image copiée : collez-la dans Teams, Slack ou un email.');
}
// `data` (facultatif) est glissé dans les propriétés du PDF pour pouvoir être réimporté (PDF des objectifs).
async function exportPDF(el, name, data) {
  const atoms = [];
  const canvas = await snapshot(el, atoms);
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  if (data) pdf.setProperties({ title: name.replace(/\.pdf$/, ''), subject: 'Objectifs - Halo', creator: 'Halo', keywords: OBJ_PDF_MARK + toBase64(JSON.stringify(data)) });
  const pageW = 297, pageH = 210;
  const pxPerMm = canvas.width / pageW;
  const pagePx = Math.floor(pageH * pxPerMm);
  const cuts = pageCuts(canvas.height, pagePx, atoms);
  for (let i = 0; i < cuts.length - 1; i++) {
    const y = cuts[i], h = cuts[i + 1] - y;
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, h);
    ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    if (i) pdf.addPage();
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pageW, h / pxPerMm);
  }
  pdf.save(name);
}

// ---------- Historique ----------
function weekdaysBetween(start, end) {
  const out = [];
  const d = new Date(start + 'T12:00:00'); const e = new Date(end + 'T12:00:00');
  while (d <= e) {
    if (d.getDay() !== 0 && d.getDay() !== 6) out.push(d.toISOString().slice(0, 10));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

// ---------- Rétrospective ----------
// Indicateurs d'un sprint, calculés à partir de ses photos (ordre chronologique).
// `rows` (facultatif) : sujets du sprint en cours, pour tenir compte de ceux terminés depuis la dernière photo.
function sprintStats(ps, rows) {
  const last = new Map();
  const first = new Set((ps[0]?.subjects || []).map(s => s.id));
  const alerts = new Set();
  for (const p of ps) for (const s of p.subjects || []) {
    last.set(s.id, s);
    (s.openAlerts || []).forEach(r => alerts.add(s.id + '|' + r));
  }
  const subjects = rows || [...last.values()];
  const revised = [...last.values()].filter(s => s.revisionCount > 0);
  const avgs = ps.filter(p => p.team?.avg != null).map(p => ({ date: p.date, avg: p.team.avg }));
  return {
    photos: ps.length, tracked: subjects.length, done: subjects.filter(s => s.done).length,
    added: ps.length > 1 ? subjects.filter(s => last.has(s.id) && !first.has(s.id)).length : 0,
    revised: revised.length, shift: revised.reduce((n, s) => n + daysBetween(s.initialTargetDate, s.targetDate), 0),
    alerts: alerts.size, avgs, mean: avgs.length ? avgs.reduce((n, x) => n + x.avg, 0) / avgs.length : null,
  };
}

// Parcours météo de chaque sujet sur le sprint : les sujets passés par le brouillard ou l'orage d'abord.
function subjectJourneys(ps) {
  const m = new Map();
  for (const p of ps) for (const s of p.subjects || []) {
    const j = m.get(s.id) || { s, path: [], bad: 0, done: false };
    j.s = s;
    if (s.done) j.done = true;
    else {
      if (j.path[j.path.length - 1] !== s.weather) j.path.push(s.weather);
      if (s.weather === 'orage' || s.weather === 'brouillard') j.bad++;
    }
    m.set(s.id, j);
  }
  return [...m.values()].filter(j => j.bad > 0 || (j.path.length > 1 && GRAV[j.path[j.path.length - 1]] < GRAV[j.path[0]]))
    .sort((x, y) => (y.bad - x.bad) || (GRAV[x.path[x.path.length - 1]] - GRAV[y.path[y.path.length - 1]]));
}

// Courbe de la météo moyenne de l'équipe (échelle 1 à 4), une série : pas de légende, le titre la nomme.
function teamTrendSVG(avgs, light) {
  if (avgs.length < 2) return '<p class="muted small">La courbe apparaîtra à partir de deux photos avec une météo d\'équipe.</p>';
  // `light` : true (palette claire fixe) ou [accent, trait, texte discret, fond] (décor d’un support). Couleurs du thème lues à l’avance : les attributs SVG et l'export PDF ne résolvent pas les variables CSS.
  const css = getComputedStyle(document.documentElement);
  const [accent, border, muted, surface] = Array.isArray(light) ? light : light ? ['#2f5bd8', '#d5dbe6', '#4a5568', '#ffffff'] : ['--accent', '--line', '--muted', '--panel'].map(v => css.getPropertyValue(v).trim());
  const Wd = 640, H = 170, L = 34, R = 24, T = 10, B = 24;
  const x = i => L + (i * (Wd - L - R)) / (avgs.length - 1);
  const y = v => T + ((4 - v) * (H - T - B)) / 3;
  const grid = [4, 3, 2, 1].map((v, i) => `<line x1="${L}" x2="${Wd - R}" y1="${y(v)}" y2="${y(v)}" stroke="${border}" stroke-width="1"/>
    <text x="${L - 8}" y="${y(v) + 5}" text-anchor="end" font-size="13">${W[ORDER[i]].i}</text>`).join('');
  const every = Math.ceil(avgs.length / 10);
  const labels = avgs.map((a, i) => i % every === 0 || i === avgs.length - 1 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="${muted}">${fmtShort(a.date)}</text>` : '').join('');
  const line = avgs.map((a, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(a.avg).toFixed(1)}`).join(' ');
  const dots = avgs.map((a, i) => `<g class="pt"><circle cx="${x(i)}" cy="${y(a.avg)}" r="12" fill="transparent"/><circle cx="${x(i)}" cy="${y(a.avg)}" r="4" fill="${accent}" stroke="${surface}" stroke-width="2"/>
    <title>${fmtDate(a.date)} : ${fmtAvg(a.avg)} / 4 (${W[avgWeather(a.avg)].l})</title></g>`).join('');
  return `<svg viewBox="0 0 ${Wd} ${H}" class="trend" role="img" aria-label="Météo moyenne de l'équipe par jour">${grid}${labels}
    <path d="${line}" fill="none" stroke="${accent}" stroke-width="2" stroke-linejoin="round"/>${dots}</svg>`;
}

// Burndown du sprint en cours : points restants jour après jour contre la droite idéale, et vélocité de l'équipe.
function burndownHTML(b, v, light) {
  if (!b) return isKanban() ? '<p class="muted small">Pas de burndown pour une équipe suivie en Kanban : voir le débit de l’équipe.</p>'
    : '<p class="muted small">Le burndown apparaîtra dès que les tickets du sprint ont une estimation en story points (synchronisation Jira).</p>';
  // La photo est toujours claire (aperçu, plein écran, PDF) : palette fixe, sinon couleurs du thème.
  const css = getComputedStyle(document.documentElement);
  const [accent, border, muted, surface] = Array.isArray(light) ? light : light ? ['#2f5bd8', '#d5dbe6', '#4a5568', '#ffffff'] : ['--accent', '--line', '--muted', '--panel'].map(k => css.getPropertyValue(k).trim());
  const Wd = 640, H = 190, L = 38, R = 24, T = 12, B = 24, n = b.days.length;
  const x = i => L + (n < 2 ? 0 : (i * (Wd - L - R)) / (n - 1));
  const y = v => T + ((b.total - v) * (H - T - B)) / b.total;
  const ticks = [...new Set([0, Math.round(b.total / 2), b.total])];
  const grid = ticks.map(v => `<line x1="${L}" x2="${Wd - R}" y1="${y(v)}" y2="${y(v)}" stroke="${border}" stroke-width="1"/>
    <text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="${muted}">${v}</text>`).join('');
  const every = Math.ceil(n / 10);
  const labels = b.days.map((d, i) => i % every === 0 || i === n - 1 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="${muted}">${fmtShort(d.date)}</text>` : '').join('');
  const path = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const ideal = path(b.days.map((d, i) => ({ i, v: d.ideal })));
  const real = b.days.map((d, i) => ({ i, v: d.remaining, date: d.date })).filter(p => p.v != null);
  const dots = real.map(p => `<g class="pt"><circle cx="${x(p.i)}" cy="${y(p.v)}" r="12" fill="transparent"/><circle cx="${x(p.i)}" cy="${y(p.v)}" r="4" fill="${accent}" stroke="${surface}" stroke-width="2"/>
    <title>${fmtDate(p.date)} : ${p.v} point(s) restant(s) · idéal ${b.days[p.i].ideal}</title></g>`).join('');
  const day = b.days.find(d => d.remaining != null && d.date === S.state.today) || [...b.days].reverse().find(d => d.remaining != null);
  const gap = day ? b.remaining - day.ideal : 0; // > 0 : plus de points restants que prévu
  const verdict = !day ? '' : gap > 0.5 ? `<b class="late">${Math.round(gap * 10) / 10} point(s) de retard</b> sur la droite idéale` : gap < -0.5 ? `<b>${Math.round(-gap * 10) / 10} point(s) d'avance</b> sur la droite idéale` : '<b>dans la droite idéale</b>';
  const vel = v ? `Vélocité de l'équipe : <b>${String(v.perSprint).replace('.', ',')} point(s) par sprint</b> <span class="muted">(moyenne des ${v.sprints} dernier(s) sprint(s) terminé(s))</span>`
    : '<span class="muted">Vélocité : pas encore de sprint terminé avec des points livrés.</span>';
  return `<div class="burndown"><svg viewBox="0 0 ${Wd} ${H}" class="trend" role="img" aria-label="Burndown du sprint : points restants par jour ouvré">${grid}${labels}
      <path d="${ideal}" fill="none" stroke="${muted}" stroke-width="1.5" stroke-dasharray="5 4"/>
      <path d="${path(real)}" fill="none" stroke="${accent}" stroke-width="2" stroke-linejoin="round"/>${dots}</svg>
    <p class="small" style="margin:6px 0 0">${b.remaining} point(s) restant(s) sur ${b.total} · ${verdict}${b.unestimated ? ` <span class="muted">· ${b.unestimated} ticket(s) sans estimation, non comptés</span>` : ''}</p>
    <p class="small" style="margin:2px 0 0">${vel} <span class="muted">· <span class="bd-key ideal"></span> idéal <span class="bd-key real"></span> réel</span></p></div>`;
}

// Débit d'une équipe Kanban (à la place du burndown) : tickets terminés par semaine sur les dernières semaines, semaines
// de la période en couleur, moyenne des semaines complètes en pointillé, et projection à la fin de la période.
function throughputHTML(tp, light) {
  if (!tp) return '<p class="muted small">Le débit apparaîtra après la prochaine synchronisation Jira.</p>';
  const css = getComputedStyle(document.documentElement);
  const [accent, border, muted] = Array.isArray(light) ? light : light ? ['#2f5bd8', '#d5dbe6', '#4a5568', '#ffffff'] : ['--accent', '--line', '--muted', '--panel'].map(k => css.getPropertyValue(k).trim());
  const f = n => String(n).replace('.', ',');
  const Wd = 640, H = 170, L = 30, R = 12, T = 16, B = 24, n = tp.weeks.length;
  const max = Math.max(4, ...tp.weeks.map(w => w.count), Math.ceil(tp.avg || 0));
  const slot = (Wd - L - R) / n, bw = Math.min(44, slot * 0.62);
  const y = v => T + ((max - v) * (H - T - B)) / max;
  const ticks = [...new Set([0, Math.round(max / 2), max])];
  const grid = ticks.map(v => `<line x1="${L}" x2="${Wd - R}" y1="${y(v)}" y2="${y(v)}" stroke="${border}" stroke-width="1"/>
    <text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="${muted}">${v}</text>`).join('');
  const bars = tp.weeks.map((w, i) => {
    const cx = L + slot * (i + 0.5), top = y(w.count);
    return `<g class="pt"><rect x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, y(0) - top).toFixed(1)}" rx="3"
        fill="${w.inPeriod ? accent : muted}" fill-opacity="${w.inPeriod ? (w.current ? 0.55 : 1) : 0.35}"/>
      ${w.count ? `<text x="${cx.toFixed(1)}" y="${(top - 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="${muted}">${w.count}</text>` : ''}
      <text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="${muted}">${fmtShort(w.start)}</text>
      <title>Semaine du ${fmtDate(w.start)} : ${w.count} ticket(s) terminé(s)${w.current ? ' (semaine en cours)' : ''}</title></g>`;
  }).join('');
  const avgLine = tp.avg == null ? '' : `<line x1="${L}" x2="${Wd - R}" y1="${y(tp.avg).toFixed(1)}" y2="${y(tp.avg).toFixed(1)}" stroke="${muted}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  const habit = tp.avg == null ? '<span class="muted">Rythme habituel : disponible après la première semaine complète de suivi.</span>'
    : `Rythme habituel : <b>${f(tp.avg)} ticket(s) par semaine</b> <span class="muted">(de ${tp.low} à ${tp.high} sur ${tp.sample > 1 ? `les ${tp.sample} semaines précédentes` : 'la semaine précédente'})</span>`;
  const proj = tp.expected != null && tp.daysLeft ? ` · à ce rythme, <b>environ ${tp.expected}</b> d'ici la fin de la période` : '';
  return `<div class="burndown"><svg viewBox="0 0 ${Wd} ${H}" class="trend" role="img" aria-label="Débit de l'équipe : tickets terminés par semaine">${grid}${bars}${avgLine}</svg>
    <p class="small" style="margin:6px 0 0"><b>${tp.periodDone} ticket(s) terminé(s)</b> pendant la période${proj}</p>
    <p class="small" style="margin:2px 0 0">${habit} <span class="muted">· <span class="bd-key tp"></span> semaines de la période${tp.avg == null ? '' : ' <span class="bd-key ideal"></span> moyenne'}</span></p>
    <p class="muted small" style="margin:2px 0 0">Tickets passés à « Terminé » dans Jira, sous-tâches non comptées. Semaine en cours en clair.</p></div>`;
}

// Équipe Kanban : travail en cours (WIP, tickets au statut « en cours » dans Jira, par statut) et âge de ce travail
// (jours ouvrés depuis le début du travail), avec les tickets les plus anciens. Un ticket « vieillit » au-delà du seuil
// calculé par le serveur (85e centile du cycle time habituel, à défaut le double de l'âge moyen).
function wipHTML(w) {
  const f = n => String(n).replace('.', ',');
  const top = w.items.slice(0, 5), max = Math.max(1, w.maxAge || 0);
  const tile = (title, big, sub) => `<div class="card"><h3>${title}</h3><div class="big">${big}</div><div class="muted small">${sub}</div></div>`;
  const limit = !w.limit ? 'seuil calculé dès 2 tickets en cours'
    : w.limit.from === 'p85' ? `en cours depuis plus de ${w.limit.days} j : d’habitude, 85 % des tickets sont finis en ${w.limit.days} j ou moins`
    : `en cours depuis plus de ${w.limit.days} j (double de l’âge moyen, faute de cycle time de référence)`;
  return `<div class="card" style="margin-bottom:16px"><h3>Travail en cours</h3>
    ${!w.count ? '<p class="muted small">Aucun ticket au statut « en cours » dans Jira.</p>' : `<div class="summary retro-tiles">
      ${tile('Travail en cours (WIP)', w.count, w.byStatus.map(x => `${esc(x.status)} : ${x.count}`).join(' · '))}
      ${tile('Âge moyen', `${f(w.avgAge)} <span class="muted small">j</span>`, `le plus ancien : ${w.maxAge} j · jours ouvrés depuis le début du travail`)}
      ${tile('Tickets qui vieillissent', w.items.filter(x => x.old).length, limit)}</div>
    <h3 style="margin-top:12px">Les plus anciens</h3>
    ${daysBarsHTML(top.map(x => ({ key: x.key, title: x.title, extra: x.status, days: x.age, hot: x.old, note: `depuis le ${fmtDate(x.since)}` })), max)}`}</div>`;
}

// Liste de tickets avec une barre proportionnelle à leur durée en jours ouvrés (âge ou cycle time).
function daysBarsHTML(list, max, light) {
  const col = light ? '#2f5bd8' : 'var(--accent)', hot = light ? '#c0392b' : 'var(--danger)';
  return `<ul class="retro-list">${list.map(x => `<li>${keyBadge(x.key)} ${esc(x.title)}${x.extra ? ` <span class="muted small">· ${esc(x.extra)}</span>` : ''}
      <div class="row small" style="gap:8px"><span style="display:inline-block;height:8px;border-radius:4px;width:${Math.max(4, Math.round(160 * x.days / Math.max(1, max)))}px;background:${x.hot ? hot : col}"></span>
      <span${x.hot ? ` style="color:${hot};font-weight:600"` : ''}>${x.days} j</span> <span class="muted">· ${x.note}</span></div></li>`).join('')}</ul>`;
}

// Équipe Kanban : cycle time des tickets terminés pendant la période (jours ouvrés du début du travail à la fin, bornes
// comprises), comparé à celui des semaines précédentes. c : { period: { stats, items }, ref }.
function cycleHTML(c, light) {
  if (!c) return '<p class="muted small">Le cycle time apparaîtra après la prochaine synchronisation Jira.</p>';
  const f = n => String(n).replace('.', ',');
  const st = c.period.stats, ref = c.ref;
  const tile = (title, big, sub) => `<div class="card"><h3>${title}</h3><div class="big">${big}</div><div class="muted small">${sub}</div></div>`;
  const cmp = (v, r) => (r == null ? 'pas encore de référence' : `habituel : ${f(r)} j${v > r ? ' · ↗ plus long' : v < r ? ' · ↘ plus court' : ''}`);
  if (!st) return `<p class="muted small">Aucun ticket terminé pendant la période (ou aucun n’est passé par un statut « en cours » dans Jira).</p>
    ${ref ? `<p class="small">Cycle time habituel : <b>${f(ref.avg)} j</b> en moyenne · 85 % des tickets finis en <b>${ref.p85} j</b> ou moins <span class="muted">(${ref.count} ticket(s) des semaines précédentes)</span></p>` : ''}`;
  const top = c.period.items.slice(0, 6);
  return `<div class="summary retro-tiles">
      ${tile('Cycle time moyen', `${f(st.avg)} <span class="muted small">j</span>`, `${st.count} ticket(s) terminé(s) · ${cmp(st.avg, ref && ref.avg)}`)}
      ${tile('Médiane', `${st.median} <span class="muted small">j</span>`, cmp(st.median, ref && ref.median))}
      ${tile('85 % des tickets', `≤ ${st.p85} <span class="muted small">j</span>`, `de ${st.min} à ${st.max} j · ${cmp(st.p85, ref && ref.p85)}`)}</div>
    <h3 style="margin-top:12px">Les plus longs de la période</h3>
    ${daysBarsHTML(top.map(x => ({ key: x.key, title: x.title, days: x.days, hot: !!ref && ref.count >= 5 && x.days > ref.p85, note: `du ${fmtShort(x.startedAt)} au ${fmtShort(x.closedAt)}` })), st.max, light)}
    <p class="muted small" style="margin:6px 0 0">Jours ouvrés du premier passage « en cours » dans Jira à la fin, jour de début compris.${ref ? ` Référence : ${ref.count} ticket(s) terminé(s) les semaines précédentes.` : ''}</p>`;
}

// Lecture de la rétro par epic : météo à la dernière photo, tickets terminés, jours passés en brouillard ou orage.
function epicRetroHTML(rows, ps, isCurrentSprint) {
  const epics = new Map();
  for (const s of rows) if (s.epic?.key) {
    if (!epics.has(s.epic.key)) epics.set(s.epic.key, { epic: s.epic, items: [] });
    epics.get(s.epic.key).items.push(s);
  }
  if (!epics.size) return '';
  // Jours en difficulté : photos où l'epic était en brouillard ou en orage (au moins un de ses tickets en cours l'était),
  // sur les photos où elle figure.
  const hardDays = items => {
    const ids = new Set(items.map(s => s.id));
    const seen = ps.filter(p => (p.subjects || []).some(y => ids.has(y.id)));
    const hard = seen.filter(p => (p.subjects || []).some(y => ids.has(y.id) && !y.done && (y.weather === 'orage' || y.weather === 'brouillard')));
    return `${hard.length} j / ${seen.length}`;
  };
  const last = new Map(); ps.forEach(p => (p.subjects || []).forEach(y => last.set(y.id, y)));
  // Avancement de l'epic à la première et à la dernière photo du sprint qui le mentionnent.
  const progressAt = (key, list) => { for (const p of list) { const e = (p.epicProgress || {})[key]; if (e && e.total) return Math.round((100 * e.done) / e.total); } return null; };
  const progressCell = key => {
    const a = progressAt(key, ps), b = progressAt(key, [...ps].reverse());
    if (a == null) return '<span class="muted">—</span>';
    return a === b ? `${b} %` : `${a} % → <b>${b} %</b> <span class="muted small">(${b - a > 0 ? '+' : ''}${b - a} pts)</span>`;
  };
  const forecast = key => {
    const e = isCurrentSprint && (active().epicProgress || {})[key];
    if (!e?.forecast) return '<span class="muted">—</span>';
    return esc(forecastText(e.forecast).replace(/^Fin estimée : /, '')) + (e.delay ? `<div class="late">⚠️ ${esc(delayText(e.delay))}</div>` : e.risk ? `<div class="small" title="${esc(riskText(e.risk, true))}">⚠️ ${esc(riskText(e.risk))} (échéance ${fmtDate(e.dueDate)})</div>` : e.dueDate ? `<div class="muted small">${onTimeInfo(e) ? onTimeInfo(e).label.toLowerCase() : 'dans les temps'} (échéance ${fmtDate(e.dueDate)})</div>` : '');
  };
  // Périmètre : nombre de tickets de l'epic à la première et à la dernière photo du sprint.
  const totalAt = (key, list) => { for (const p of list) { const e = (p.epicProgress || {})[key]; if (e && e.total) return e.total; } return null; };
  const scopeCell = key => {
    const a = totalAt(key, ps), b = totalAt(key, [...ps].reverse());
    if (a == null) return '<span class="muted">—</span>';
    return a === b ? `${b}` : `${a} → <b>${b}</b> <span class="${b > a ? 'late' : 'muted'} small">(${b > a ? '+' : ''}${b - a})</span>`;
  };
  return `<div><h3>Par epic</h3><div class="timeline"><table class="compare"><thead><tr><th>Epic</th><th>Météo</th><th title="Avancement de l'epic (US, bugs et enablers terminés, tous sprints confondus) à la première et à la dernière photo du sprint">Avancement</th><th title="Nombre d'US, bugs et enablers de l'epic à la première et à la dernière photo du sprint : une hausse signale des tickets ajoutés en cours de route">Périmètre</th><th>Terminés</th><th title="Nombre de jours (photos) où l'epic était en brouillard ou en orage, sur le nombre de photos où elle figure">Jours en difficulté</th>${isCurrentSprint ? '<th>Fin estimée</th>' : ''}</tr></thead>
    <tbody>${[...epics.values()].map(e => `<tr><td>${keyBadge(e.epic.key, 'Epic')} ${esc(e.epic.summary)}</td>
      <td>${epicWeatherHTML(e.items.map(s => ({ ...(last.get(s.id) || s), done: s.done })))}</td>
      <td>${progressCell(e.epic.key)}</td>
      <td>${scopeCell(e.epic.key)}</td>
      <td>${e.items.filter(s => s.done).length} / ${e.items.length}</td>
      <td title="Jours où au moins un ticket en cours de l'epic était en brouillard ou en orage, sur les jours où l'epic figure dans la photo">${hardDays(e.items)}</td>
      ${isCurrentSprint ? `<td class="forecast">${forecast(e.epic.key)}</td>` : ''}</tr>`).join('')}</tbody></table></div></div>`;
}

// Vélocité Jira d'un sprint (story points terminés), mémorisée à la synchronisation.
function velocityCell(sp) {
  const v = (active().sprintVelocities || {})[sp.id];
  return v == null ? '—' : `${String(v).replace('.', ',')} pt${v > 1 ? 's' : ''}`;
}

// Sprints Jira de l'équipe (sauf ceux à venir), pour pouvoir ouvrir la rétrospective d'un sprint sans photo.
async function retroJiraSprints() {
  const id = active().teamInfo.id;
  let list = S.sprints[id];
  if (!list) { try { list = S.sprints[id] = await api('GET', '/sprints'); } catch (e) { return []; } }   // Jira injoignable : sprints avec photos seulement
  return list.filter(x => x.state !== 'future');
}
// Sprints avec photos + sprints Jira sans photo, du plus récent au plus ancien (les identifiants Jira croissent avec le temps).
function mergeRetroSprints(photoSprints, jira) {
  const out = photoSprints.map(s => ({ ...s }));
  for (const j of jira) if (!out.some(s => s.id === j.id)) out.push({ k: `${j.id}|${j.name}`, id: j.id, name: j.name, jira: j });
  return out.sort((a, b) => (b.id || 0) - (a.id || 0));
}
const retroSprintSelect = (sprints, cur) => `<select id="hs" style="width:auto" aria-label="Sprint">${sprints.map(s => `<option value="${esc(s.k)}" ${s.k === cur.k ? 'selected' : ''}>${esc(s.name)}${s.jira ? ' — sans photo' : ''}</option>`).join('')}</select>`;

// Coque de l'écran Rétrospective : en-tête (sprint, PDF, Animer) + trois onglets qui suivent le déroulé réel :
// Bilan du sprint (lecture) → Atelier (animer, supports, rapport) → Suivi (actions et impediments, le résultat de la rétro).
// `#retro` englobe les trois panneaux : le PDF les exporte tous (voir bindRetroShell).
const RETRO_TABS = [['bilan', 'Bilan du sprint'], ['atelier', 'Atelier'], ['suivi', 'Suivi']];
// Dernier sous-onglet ouvert, retenu d'une visite à l'autre comme celui du Daily.
const retroTab = () => { const t = S.retroTab || pref('retroTab', 'bilan'); return RETRO_TABS.some(x => x[0] === t) ? t : 'bilan'; };
function retroShellHTML(cur, sprints, sub, isCurrentSprint, panels) {
  const a = active(), tab = retroTab();
  const todo = (a.actions || []).filter(x => x.status === 'open' && (!cur.id || !x.sprintId || x.sprintId <= cur.id)).length
    + (a.impediments || []).filter(x => !x.resolvedAt && (x.sprintId === cur.id || isCurrentSprint)).length;
  return `<div id="retro" class="retro-page" data-todo="${todo}">
    <div class="rt-head" ${NO_PDF}>
      <div class="row"><h2>${ico('sprint')} Rétrospective</h2>${retroSprintSelect(sprints, cur)}<span class="muted small">${sub}</span>
        <span class="spacer"></span><button class="btn" id="retroPdf" title="Exporte le bilan, l’atelier et le suivi">${ico('download')}PDF</button>
        <button class="btn primary" id="retroPresent" title="Lance l’animation de la dernière séance, là où vous l’aviez quittée">${ico('present')}Présenter</button></div></div>
    <h2 class="rt-printtitle">Rétrospective · ${esc(cur.name)}</h2>
    ${RETRO_TABS.map(([k]) => `<section class="rt-panel" data-p="${k}" ${k === tab ? '' : 'hidden'}>${panels[k]}</section>`).join('')}</div>`;
}
function retroSetTab(t) {
  S.retroTab = t; savePref('retroTab', t);
  $$('#retro .rt-panel').forEach(p => { p.hidden = p.dataset.p !== t; });
  $$('#retroSubtabs button').forEach(b => { const on = b.dataset.t === t; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
function bindRetroShell(pdfName) {
  $('#hs').addEventListener('change', e => { S.historySprint = e.target.value; renderHistory('retro'); });
  const band = $('#retroSubtabs');   // la bande est posée par render() ; ici on y met le compteur du suivi, puis on la branche
  if (band) {
    band.outerHTML = subtabsHTML('Rétrospective', RETRO_TABS.map(([k, l]) => [k, l, k === 'suivi' ? Number($('#retro').dataset.todo) || 0 : 0]), retroTab(), 't', 'retroSubtabs');
    $$('#retroSubtabs button').forEach(b => b.addEventListener('click', () => retroSetTab(b.dataset.t)));
  }
  $('#retroPresent').addEventListener('click', () => retroPresent(S.retroCtx.cur));
  $('#retroPdf').addEventListener('click', () => run(async () => {
    const root = $('#retro'), hid = $$('.rt-panel[hidden]', root);
    hid.forEach(p => { p.hidden = false; }); root.classList.add('retro-print');
    try { await exportPDF(root, pdfName); } finally { hid.forEach(p => { p.hidden = true; }); root.classList.remove('retro-print'); }
  }));
}

// Signaux du sprint affiché pour la suggestion d'atelier (voir /api/retro/suggest) : jours de météo d'équipe brumeuse ou orageuse,
// impediments encore ouverts, objectif manqué (null si aucun objectif suivi). Sans photo, pas de donnée : aucune suggestion.
function retroSignals(ctx) {
  if (!ctx || !ctx.ps || !ctx.ps.length) return { hasData: false, stormDays: 0, openImpediments: 0, goalMissed: null };
  const st = sprintStats(ctx.ps, ctx.rows || []);
  const bad = st.avgs.filter(x => ['brouillard', 'orage'].includes(avgWeather(x.avg))).length;
  const imps = (active().impediments || []).filter(x => !x.resolvedAt && (x.sprintId === ctx.cur.id || ctx.isCurrentSprint)).length;
  const objs = ctx.objRows || [];
  return { hasData: true, stormDays: bad, openImpediments: imps, goalMissed: objs.length ? objs.some(o => o.missedAt) : null };
}

// Rétrospective d'un sprint sans photo du jour : pas de météo, mais ce que Jira a permis d'enregistrer
// (tickets terminés ou non, points, vélocité) et le suivi de Halo (actions, impediments).
async function renderRetroSansPhoto(cur, sprints) {
  const a = active(), isCurrent = !!(a.sprint && a.sprint.id === cur.id);
  const meta = cur.jira || (S.sprints[a.teamInfo.id] || []).find(x => x.id === cur.id) || (isCurrent ? a.sprint : {}) || {};
  let data;
  try { data = await api('GET', `/sprint-subjects?id=${cur.id}`); } catch (e) { return toast(e.message, true); }
  // Un ticket fini après la fin de ce sprint (reporté, puis terminé au sprint suivant) n'était pas terminé à son terme.
  const rows = data.subjects.map(s => ({ ...s, done: s.done && (!s.closedAt || !meta.end || s.closedAt <= meta.end) }));
  const done = rows.filter(s => s.done), open = rows.filter(s => !s.done);
  const pts = list => list.reduce((n, s) => n + (Number(s.points) || 0), 0);
  const tile = (title, big, sub) => `<div class="card"><h3>${title}</h3><div class="big">${big}</div><div class="muted small">${sub}</div></div>`;
  const state = { active: 'sprint en cours', closed: 'sprint terminé' }[meta.state] || '';
  const goalLines = String(meta.goal || '').split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, '').trim()).filter(Boolean);
  const line = s => `<li>${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType, s.jiraUrl) + ' ' : ''}${esc(s.title)}${s.points != null ? ` <span class="muted small">· ${s.points} pt${s.points > 1 ? 's' : ''}</span>` : ''}${!s.done && s.jiraStatus ? ` <span class="muted small">· ${esc(s.jiraStatus)}</span>` : ''}</li>`;
  const velocity = data.points != null ? data.points : (done.length ? pts(done) : null);
  const bilan = `<div class="banner">Aucune photo du jour n'a été prise pendant ce sprint : la météo de l'équipe et des sujets n'est pas disponible. Les tickets ci-dessous viennent de Jira, tels qu'ils étaient à la dernière synchronisation.</div>
    ${goalLines.length && !isKanban() ? `<div class="card"><h3>🎯 Objectif du sprint</h3><ul class="retro-list">${goalLines.map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>` : ''}
    ${rows.length ? `<div class="summary retro-tiles">
      ${isKanban() ? tile('Sujets terminés', done.length, 'terminés pendant la période') : tile('Sujets terminés', `${done.length} <span class="muted small">/ ${rows.length}</span>`, `${Math.round((100 * done.length) / rows.length)} % des tickets du sprint`)}
      ${isKanban() ? '' : tile('Vélocité', velocity == null ? '—' : `${String(velocity).replace('.', ',')} <span class="muted small">pt${velocity > 1 ? 's' : ''}</span>`, data.points != null ? 'points terminés (Jira)' : 'points des tickets terminés')}
      </div>
      ${isKanban() ? `<div class="card"><h3>Cycle time</h3>${cycleHTML(data.cycle)}</div>` : ''}
      <div class="rt-two">
        <div class="card"><h3>Tickets terminés <span class="muted">(${done.length})</span></h3>${done.length ? `<ul class="retro-list">${done.map(line).join('')}</ul>` : '<p class="muted small">Aucun ticket terminé.</p>'}</div>
        <div class="card"><h3>Tickets non terminés <span class="muted">(${open.length})</span></h3>${open.length ? `<ul class="retro-list">${open.map(line).join('')}</ul>` : '<p class="muted small">Tous les tickets ont été terminés. 🎉</p>'}</div>
      </div>`
      : `<p class="muted">Aucun ticket de ce sprint n'est enregistré dans Halo : il n'a jamais été chargé. Choisissez-le dans les Paramètres (Sprint affiché) pour le synchroniser, puis revenez ici.</p>`}`;
  $('#main').innerHTML = retroShellHTML(cur, sprints, `${esc(cur.name)}${state ? ' · ' + state : ''}${meta.start ? ` · ${fmtShort(meta.start)} → ${fmtShort(meta.end)}` : ''}`, isCurrent,
    { bilan, atelier: retroAnimHTML(cur), suivi: retroSuiviHTML(cur, isCurrent) });
  bindRetroShell(`retro-${slug(a.client.name)}-${slug(cur.name)}.pdf`);
  bindRetroActions(cur);
  S.retroCtx = { cur, ps: [], rows, objRows: [], isCurrentSprint: isCurrent, goal: meta.goal || '', velocity, cycle: data.cycle || null, sprintList: sprints.map(s => ({ id: s.id, name: s.name })) };
  retroAnimFill(cur);
}

function retroHTML(cur, ps, rows, photos, sprints, isCurrentSprint, objRows = [], allSprints = sprints, cycle = null) {
  const goal = isCurrentSprint ? (active().sprint || {}).goal : [...ps].reverse().map(p => p.sprintGoal).find(Boolean);
  const norm = t => String(t || '').trim().toLowerCase();
  const goalObj = l => objRows.find(o => norm(o.title) === norm(l));
  const goalLinesList = String(goal || '').split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, '').trim()).filter(Boolean);
  const otherObjs = objRows.filter(o => !goalLinesList.some(l => norm(l) === norm(o.title)));
  const st = sprintStats(ps, rows);
  const journeys = subjectJourneys(ps).slice(0, 6);
  const open = isCurrentSprint ? [] : rows.filter(s => !s.done);
  const delta = st.avgs.length > 1 ? st.avgs[st.avgs.length - 1].avg - st.avgs[0].avg : null;
  const tile = (title, big, sub) => `<div class="card"><h3>${title}</h3><div class="big">${big}</div><div class="muted small">${sub}</div></div>`;
  const history = sprints.map(sp => {
    const sps = photos.filter(p => `${p.sprintId}|${p.sprintName}` === sp.k);
    return { sp, st: sp.k === cur.k ? st : sprintStats(sps) };
  });
  const kanban = isKanban();
  const bilan = `${kanban ? '' : `<div class="card"><h3>🎯 Objectif du sprint</h3>
      ${goalLinesList.length ? `<ul class="retro-list">${goalLinesList.map(l => { const o = goalObj(l); return `<li>${esc(l)} ${o ? achievedChip(o) || '<span class="muted small">en cours</span>' : ''}</li>`; }).join('')}</ul>` : '<p class="muted small">Aucun objectif saisi dans Jira pour ce sprint.</p>'}
      ${otherObjs.length ? `<h3 style="margin-top:12px">Autres objectifs de l'équipe</h3><ul class="retro-list">${otherObjs.map(o => `<li>${esc(o.title)} ${achievedChip(o) || '<span class="muted small">en cours</span>'}</li>`).join('')}</ul>` : ''}</div>`}
    <div class="summary retro-tiles">
      ${tile('Météo de l\'équipe', st.mean == null ? '—' : `${W[avgWeather(st.mean)].i} ${fmtAvg(st.mean)} <span class="muted small">/ 4</span>`,
        st.mean == null ? 'Aucune météo personnelle saisie.' : `moyenne du sprint${delta != null ? ` · ${delta > 0 ? '↗ +' : delta < 0 ? '↘ ' : '→ '}${fmtAvg(delta)} du premier au dernier jour` : ''}`)}
      ${kanban ? tile('Sujets terminés', st.done, 'terminés pendant la période')
        : tile('Sujets terminés', `${st.done} <span class="muted small">/ ${st.tracked}</span>`,
        `${st.tracked ? Math.round((100 * st.done) / st.tracked) : 0} % des sujets suivis${st.added ? ` · ${st.added} ajouté(s) en cours de sprint` : ''}`)}
      ${tile('Dates cibles révisées', st.revised, st.revised ? `décalage cumulé : ${st.shift > 0 ? '+' : ''}${st.shift} jour(s)` : 'aucune révision')}
      ${tile('Alertes levées', st.alerts, `sur ${st.photos} photo(s)`)}
    </div>
    <div class="rt-two">
      ${isCurrentSprint && !isKanban() ? `<div class="card"><h3>Burndown du sprint</h3>${burndownHTML(active().burndown, active().velocity)}</div>` : ''}
      ${isCurrentSprint && isKanban() ? `<div class="card"><h3>Débit de l'équipe</h3>${throughputHTML(active().throughput)}</div>` : ''}
      <div class="card"><h3>Météo moyenne de l'équipe, jour après jour</h3>${teamTrendSVG(st.avgs)}</div></div>
    ${kanban ? `<div class="card"><h3>Cycle time</h3>${cycleHTML(cycle)}</div>` : ''}
    <div class="rt-two">
      <div class="card"><h3>Sujets passés par le brouillard ou l'orage</h3>
        ${journeys.length ? `<ul class="retro-list">${journeys.map(j => `<li>${j.s.jiraKey ? keyBadge(j.s.jiraKey, j.s.jiraType) + ' ' : ''}${esc(j.s.title)}
          <div class="small">${j.path.map(w => `<span title="${W[w].l}">${W[w].i}</span>`).join(' → ')}${j.done ? ' → ✅' : ''}
          <span class="muted">· ${j.bad} jour(s) en brouillard ou orage${j.s.revisionCount ? ` · 📅 révisée ${j.s.revisionCount}×` : ''}</span></div></li>`).join('')}</ul>`
          : '<p class="muted small">Aucun sujet n\'est passé par le brouillard ou l\'orage.</p>'}</div>
      ${isCurrentSprint ? '' : `<div class="card"><h3>Sujets non terminés à la fin du sprint</h3>${open.length ? `<ul class="retro-list">${open.map(s => `<li>${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType) + ' ' : ''}${esc(s.title)}${s.out ? ' ' + OUT_TAG : ''}</li>`).join('')}</ul>` : '<p class="muted small">Tous les sujets suivis ont été terminés. 🎉</p>'}</div>`}</div>
    ${(h => h ? `<div class="card">${h}</div>` : '')(epicRetroHTML(rows, ps, isCurrentSprint))}
    <details class="card rt-fold" open><summary><b>Comparaison avec ${isCurrentSprint ? 'les sprints précédents' : 'les autres sprints'}</b></summary>
      <div class="timeline"><table class="compare"><thead><tr><th>Sprint</th><th>Météo équipe</th><th>Terminés</th><th title="Story points terminés dans le sprint (Jira)">Vélocité</th><th>Dates révisées</th><th>Alertes</th></tr></thead>
        <tbody>${history.map(({ sp, st: x }) => `<tr${sp.k === cur.k ? ' class="cur"' : ''}><td>${esc(sp.name)}</td>
          <td>${x.mean == null ? '—' : `${W[avgWeather(x.mean)].i} ${fmtAvg(x.mean)}`}</td>
          <td>${kanban ? x.done : `${x.done} / ${x.tracked}`}</td><td>${velocityCell(sp)}</td><td>${x.revised}</td><td>${x.alerts}</td></tr>`).join('')}</tbody></table></div></details>`;
  return retroShellHTML(cur, allSprints, `${esc(cur.name)}${isCurrentSprint ? ' · sprint en cours' : ''}`, isCurrentSprint,
    { bilan, atelier: retroAnimHTML(cur), suivi: retroSuiviHTML(cur, isCurrentSprint) });
}

// Lignes de la vue d'ensemble rangées par epic, comme au tableau : un en-tête repliable par epic (au rang de son
// premier ticket), puis « Sans epic ». `row(s, inEpic)` rend la ligne d'un sujet, `span` le nombre de colonnes,
// `dayCells(items)` les cellules jour par jour de l'en-tête d'une epic (sa météo à chaque photo).
function historyRowsHTML(rows, span, row, dayCells) {
  if (!S.byEpic || !rows.some(s => s.epic?.key)) return rows.map(s => row(s, false)).join('');
  const collapsed = collapsedKeys('repliesHist');
  const blocks = new Map();
  for (const s of rows) {
    const k = s.epic?.key || NO_EPIC;
    if (!blocks.has(k)) blocks.set(k, { epic: s.epic, items: [] });
    blocks.get(k).items.push(s);
  }
  const loose = blocks.get(NO_EPIC);
  blocks.delete(NO_EPIC);
  const block = (k, label, items) => {
    const folded = collapsed.has(k);
    const head = `<span class="fold-icon" aria-hidden="true">${folded ? '▸' : '▾'}</span> ${label}`;
    return `<tr class="epic${k === NO_EPIC ? ' none' : ''}" data-epic="${esc(k)}" title="Cliquez pour ${folded ? 'déplier' : 'replier'} ces tickets">
      ${k === NO_EPIC || !dayCells ? `<td colspan="${span}">${head}</td>` : `<td>${head}</td>${dayCells(items)}`}</tr>`
      + (folded ? '' : items.map(s => row(s, k !== NO_EPIC)).join(''));
  };
  return [...blocks].map(([k, b]) => block(k, `${keyBadge(k, 'Epic')} <b>${esc(b.epic.summary)}</b>`, b.items)).join('')
    + (loose ? block(NO_EPIC, '<b>Sans epic</b>', loose.items) : '');
}

async function renderHistory(mode = 'history') {
  const isRetro = mode === 'retro';
  if (!isRetro && S.histTab === 'trends') return renderTrends();
  const a = active();
  $('#main').innerHTML = `<p class="muted">⏳ Chargement ${isRetro ? 'de la rétrospective' : 'de l\'historique'}…</p>`;
  let photos;
  try { photos = await api('GET', '/photos'); } catch (e) { return toast(e.message, true); }
  // La rétrospective propose aussi les sprints Jira de l'équipe qui n'ont pas de photo (voir renderRetroSansPhoto).
  const jiraSprints = isRetro ? await retroJiraSprints() : [];
  if (!photos.length && !jiraSprints.length) { $('#main').innerHTML = `<div class="card"><h2>${isRetro ? 'Rétrospective' : 'Historique'}</h2>${emptyHTML('Aucune photo pour l\'instant : prenez la première à la fin du prochain daily.', '<button class="btn" id="emptyBoard">Aller au tableau</button>')}</div>`; $('#emptyBoard').addEventListener('click', () => { S.view = S.lastDaily; render(); }); return; }
  const photoSprints = [];
  photos.forEach(p => { const k = `${p.sprintId}|${p.sprintName}`; if (!photoSprints.find(s => s.k === k)) photoSprints.push({ k, id: p.sprintId, name: p.sprintName }); });
  photoSprints.reverse();
  const sprints = isRetro ? mergeRetroSprints(photoSprints, jiraSprints) : photoSprints;
  // Par défaut : le sprint avec photos le plus récent (sinon le plus récent tout court).
  if (!S.historySprint || !sprints.find(s => s.k === S.historySprint)) S.historySprint = (photoSprints[0] || sprints[0]).k;
  const cur = sprints.find(s => s.k === S.historySprint);
  const ps = photos.filter(p => `${p.sprintId}|${p.sprintName}` === cur.k);
  if (isRetro && !ps.length) return renderRetroSansPhoto(cur, sprints);
  // Équipe Kanban : cycle time de la période, calculé par le serveur.
  const cycle = isRetro && isKanban() ? await api('GET', `/sprint-subjects?id=${cur.id}`).then(d => d.cycle, () => null) : null;
  const byDate = Object.fromEntries(ps.map(p => [p.date, p]));
  let dates = ps.map(p => p.date);
  if (a.sprint && a.sprint.id === cur.id && a.sprint.start) {
    const end = a.sprint.end < S.state.today ? a.sprint.end : S.state.today;
    dates = [...new Set([...weekdaysBetween(a.sprint.start, end), ...dates])].sort();
  }
  const subj = new Map();
  ps.forEach(p => (p.subjects || []).forEach(s => subj.set(s.id, s)));
  // Pour le sprint affiché dans l'outil, la vue d'ensemble reflète aussi l'état actuel des sujets :
  // un sujet terminé depuis la dernière photo (ou absent des photos) apparaît barré.
  const isCurrentSprint = !!(a.sprint && a.sprint.id === cur.id);
  const current = new Map(isCurrentSprint ? (a.subjects || []).filter(s => s.status !== 'archive').map(s => [s.id, s]) : []);
  if (isCurrentSprint) {
    for (const s of current.values()) {
      if (!subj.has(s.id) && ticketKind(s.jiraType) !== 'subtask') subj.set(s.id, { id: s.id, jiraKey: s.jiraKey, jiraType: s.jiraType, title: s.title, rank: s.rank });
    }
  }
  // Lignes dans l'ordre de priorité Jira : rang de la photo la plus récente, sinon rang actuel du sujet.
  const currentRank = Object.fromEntries((a.subjects || []).map(s => [s.id, s.rank]));
  // Sorti du sprint : pour le sprint en cours, ticket marqué « Hors sprint » à la synchronisation ;
  // pour un sprint passé, sujet non terminé photographié pendant le sprint mais absent de sa dernière photo.
  const inLastPhoto = new Set((ps[ps.length - 1].subjects || []).map(s => s.id));
  const rows = [...subj.values()].map(s => {
    const now = current.get(s.id);
    const done = !!s.done || (!!now && isDone(now));
    const out = !done && (isCurrentSprint ? now?.status === 'hors_sprint' : !inLastPhoto.has(s.id));
    // Epic : celle de la photo la plus récente, sinon l'epic actuelle du ticket (photos prises avant l'enregistrement de l'epic).
    const epic = s.epic || (now?.jiraEpic ? { key: now.jiraEpic.key, summary: now.jiraEpic.summary } : null);
    return { ...s, jiraType: s.jiraType || now?.jiraType, jiraStatus: now?.jiraStatus || s.jiraStatus, rank: s.rank ?? currentRank[s.id], done, out, epic };
  }).sort(byJiraRank);
  // Objectifs de l'équipe présents dans les photos du sprint (et objectifs actuels pour le sprint en cours).
  const objMap = new Map();
  ps.forEach(p => (p.objectives || []).forEach(o => objMap.set(o.id, { id: o.id, title: o.title, dueDate: o.dueDate, achievedAt: o.achievedAt || '', missedAt: o.missedAt || '' })));
  if (isCurrentSprint) (a.objectives || []).forEach(o => objMap.set(o.id, { id: o.id, title: o.title, dueDate: o.dueDate, achievedAt: o.achievedAt || '', missedAt: o.missedAt || '' }));
  const objRows = [...objMap.values()];
  const members = new Set(); ps.forEach(p => Object.keys(p.personal || {}).forEach(n => members.add(n)));
  if (isRetro) {
    $('#main').innerHTML = retroHTML(cur, ps, rows, photos, photoSprints, isCurrentSprint, objRows, sprints, cycle);
    bindRetroShell(`retro-${slug(a.client.name)}-${slug(cur.name)}.pdf`);
    bindRetroActions(cur);
    S.retroCtx = { cur, ps, rows, objRows, isCurrentSprint, cycle, goal: isCurrentSprint ? (a.sprint || {}).goal : [...ps].reverse().map(p => p.sprintGoal).find(Boolean), sprintList: sprints.map(s => ({ id: s.id, name: s.name })) };
    retroAnimFill(cur);
    return;
  }
  const cell = (d, f) => { const p = byDate[d]; return p ? f(p) : '<span class="empty" title="Pas de photo ce jour">–</span>'; };

  $('#main').innerHTML = `
    <div class="card">
      <div class="row" style="margin-bottom:12px"><h2>Historique</h2>
        <select id="hs" style="width:auto">${sprints.map(s => `<option value="${esc(s.k)}" ${s.k === cur.k ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
        <label class="row small" style="gap:4px" title="Ranger les tickets sous leur epic"><input type="checkbox" id="hEpicChk" ${S.byEpic ? 'checked' : ''}> Par epic</label>
        <span class="spacer"></span>
        <button class="btn" id="ovPdf">${ico('download')}Vue d'ensemble PDF</button><button class="btn" id="ovPng">${ico('download')}PNG</button>
        <a class="btn" href="/api/export.csv">${ico('download')}CSV</a><a class="btn" href="/api/export.json">${ico('download')}JSON</a>
      </div>
      <div class="synth-wrap"><div class="synthese" id="overview" style="width:auto;min-width:900px">
        <div class="s-head"><div><h1>Vue d'ensemble — ${esc(cur.name)}</h1><div>${esc(a.client.name)} · ${esc(a.teamInfo.boardName)}</div></div><div class="meta">${ps.length} photo(s)</div></div>
        <div class="timeline"><table>
          <thead><tr><th>Sujet</th>${dates.map(d => `<th>${fmtShort(d)}</th>`).join('')}</tr></thead>
          <tbody>
            <tr><td><b>🌡️ Météo moyenne de l'équipe</b></td>${dates.map(d => `<td>${cell(d, p => p.team?.avg != null ? `${W[avgWeather(p.team.avg)].i}<div style="font-size:12px">${fmtAvg(p.team.avg)}</div>` : '·')}</td>`).join('')}</tr>
            ${objRows.length ? `<tr class="sep"><td colspan="${dates.length + 1}">🎯 Objectifs</td></tr>
              ${objRows.map(o => `<tr><td>${esc(o.title)} ${achievedChip(o)}${o.dueDate ? `<div class="muted small">échéance ${fmtDate(o.dueDate)}</div>` : ''}</td>${objectiveCells(o, dates, byDate).join('')}</tr>`).join('')}
              <tr class="sep"><td colspan="${dates.length + 1}">Sujets</td></tr>` : ''}
            ${historyRowsHTML(rows, dates.length + 1, (s, inEpic) => `<tr class="${s.done ? 'done' : ''}${inEpic ? ' in-epic' : ''}"><td>${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType) + ' ' : ''}<span class="stitle">${esc(s.title)}</span>${s.done ? ' ' + doneTag(s.jiraStatus) : ''}${s.out ? ' ' + OUT_TAG : ''}${isBug(s.jiraType) ? ' <span style="color:var(--danger);font-size:12px">🐞 ' + esc(s.jiraType) + '</span>' : ''}</td>${dates.map((d, i) => `<td>${cell(d, p => {
              const x = (p.subjects || []).find(y => y.id === s.id);
              if (!x) return '<span class="empty">·</span>';
              if (x.done) return isIgnored(x.jiraStatus || (current.get(s.id) || {}).jiraStatus) ? '<span title="Ignoré">⊘</span>' : '<span title="Terminé">✅</span>';
              const prevP = dates.slice(0, i).reverse().map(dd => byDate[dd]).find(Boolean);
              const px = prevP && (prevP.subjects || []).find(y => y.id === s.id);
              return `<span title="${W[x.weather].l}">${W[x.weather].i}</span>${px && px.targetDate !== x.targetDate ? '<span title="Date révisée">📅</span>' : ''}${x.openAlerts?.length ? '<span title="Alerte ouverte">⚠️</span>' : ''}`;
            })}</td>`).join('')}</tr>`, items => dates.map(d => `<td>${cell(d, p => {
              const xs = items.map(s => (p.subjects || []).find(y => y.id === s.id)).filter(Boolean);
              return xs.length ? epicWeatherIcon(xs) : '<span class="empty">·</span>';
            })}</td>`).join(''))}
          </tbody></table></div>
        <div class="foot"><span>▲▼= évolution d'un objectif · 🏆 objectif atteint · 📅 date cible révisée · ⚠️ alerte ouverte · ✅ terminé · ⊘ ignoré · ↪ sorti du sprint · – pas de photo ce jour</span><span>Halo</span></div>
      </div></div>
    </div>

    <div class="card" style="margin-top:16px">
      <h3>Synthèses du sprint</h3>
      <div class="photos-list" style="margin-top:8px">${ps.slice().reverse().map(p => `<button class="btn" data-ph="${p.id}">${ico('camera')}${fmtLong(p.date)}</button>`).join('')}</div>
    </div>

    <div class="card" style="margin-top:16px">
      <h3>Comparer deux photos</h3>
      <div class="row" style="margin-top:8px">
        <select id="c1" style="width:auto">${ps.map(p => `<option value="${p.id}">${fmtDate(p.date)}</option>`).join('')}</select> →
        <select id="c2" style="width:auto">${ps.map((p, i) => `<option value="${p.id}" ${i === ps.length - 1 ? 'selected' : ''}>${fmtDate(p.date)}</option>`).join('')}</select>
        <button class="btn" id="cmp">Comparer</button>
      </div>
      <div id="cmpOut" style="margin-top:10px"></div>
    </div>

    ${members.size ? `<div class="card" style="margin-top:16px">
      <h3>Météo personnelle par membre</h3>
      <p class="muted small">Visible uniquement par vous : jamais incluse dans les synthèses ni la vue d'ensemble exportée.</p>
      <div class="timeline"><table><thead><tr><th>Membre</th>${dates.map(d => `<th>${fmtShort(d)}</th>`).join('')}</tr></thead>
      <tbody>${[...members].sort().map(n => `<tr><td>${esc(n)}</td>${dates.map(d => `<td>${cell(d, p => p.personal?.[n] ? W[p.personal[n]].i : '<span class="empty">·</span>')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    </div>` : ''}`;

  $('#hs').addEventListener('change', e => { S.historySprint = e.target.value; renderHistory(); });
  $('#hEpicChk').addEventListener('change', e => { S.byEpic = e.target.checked; savePref('parEpic', S.byEpic ? '1' : ''); renderHistory(); });
  $$('#overview tr[data-epic]').forEach(tr => tr.addEventListener('click', () => { toggleCollapsed(tr.dataset.epic, 'repliesHist'); renderHistory(); }));
  const ov = $('#overview');
  $('#ovPdf').addEventListener('click', () => run(() => exportPDF(ov, `meteo-${slug(a.client.name)}-${slug(cur.name)}.pdf`)));
  $('#ovPng').addEventListener('click', () => run(() => exportPNG(ov, `meteo-${slug(a.client.name)}-${slug(cur.name)}.png`)));
  $$('[data-ph]').forEach(b => b.addEventListener('click', () => showSynthese(photos.find(p => p.id === b.dataset.ph))));
  $('#cmp').addEventListener('click', () => {
    const p1 = photos.find(p => p.id === $('#c1').value), p2 = photos.find(p => p.id === $('#c2').value);
    const m1 = Object.fromEntries((p1.subjects || []).map(s => [s.id, s]));
    const diffs = [];
    (p2.subjects || []).forEach(s => {
      const o = m1[s.id];
      const label = `${s.jiraKey ? s.jiraKey + ' ' : ''}${s.title}`;
      if (!o) return diffs.push(`🆕 ${esc(label)} (absent le ${fmtDate(p1.date)})`);
      if (o.weather !== s.weather) diffs.push(`${GRAV[s.weather] < GRAV[o.weather] ? '↘' : '↗'} ${esc(label)} : ${wtag(o.weather)} → ${wtag(s.weather)}`);
      if (o.targetDate !== s.targetDate) diffs.push(`📅 ${esc(label)} : ${fmtDate(o.targetDate)} → ${fmtDate(s.targetDate)}`);
    });
    $('#cmpOut').innerHTML = diffs.length ? `<ul>${diffs.map(d => `<li>${d}</li>`).join('')}</ul>` : '<p class="muted">Aucune différence de météo ni de date cible.</p>';
  });
}

// ---------- Paramètres ----------
function renderSettings() {
  const a = active();
  const clients = S.state.clients;
  const missing = S.missingMembers.filter(n => !a.members.some(m => m.name.toLowerCase() === n.toLowerCase()));
  const kb = a.teamInfo.kanban;
  $('#main').innerHTML = `
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(420px,1fr))">
    <div class="card">
      <h2 style="margin-bottom:10px">Jira : client, équipe et sprint affichés</h2>
      <label class="field"><span>Client</span>
        <select id="clientSel">${clients.filter(x => !x.archived || x.id === a.client.id).map(x => `<option value="${x.id}" ${x.id === a.client.id ? 'selected' : ''}>${esc(x.name)}${x.archived ? ' (archivé)' : ''}</option>`).join('')}</select></label>
      <label class="field"><span>Équipe (board Jira)</span>
        <select id="teamSel">${a.client.teams.map(t => `<option value="${t.id}" ${t.id === a.teamInfo.id ? 'selected' : ''}>${esc(t.boardName)}</option>`).join('')}
        <option value="__add">＋ Ajouter une équipe…</option></select></label>
      <label class="field"><span>${kb ? 'Période affichée' : 'Sprint affiché'}</span>
        <select id="sprintSel"><option value="0" ${a.teamInfo.selectedSprintId === 0 ? 'selected' : ''}>${kb ? 'Période en cours (auto)' : 'Sprint actif (auto)'}${a.teamInfo.selectedSprintId === 0 && a.sprint ? ' : ' + esc(a.sprint.name) : ''}</option>
        ${a.teamInfo.selectedSprintId !== 0 && a.sprint ? `<option value="${a.sprint.id}" selected>${esc(a.sprint.name)}</option>` : ''}</select></label>
      <p class="muted small">${a.sprint ? `${esc(a.sprint.name)} : fin le ${fmtDate(a.sprint.end)}${a.sprint.state === 'closed' ? (kb ? ' (terminée)' : ' (terminé)') : a.sprint.state === 'future' ? ' (à venir)' : ''}.` : 'Aucun sprint actif.'}</p>
      <h3 style="margin:16px 0 6px">Équipe en Kanban</h3>
      <label class="row small"><input type="checkbox" id="kbOn" ${kb ? 'checked' : ''}> Suivre cette équipe sans sprints, par périodes</label>
      ${kb ? `<div class="row" style="margin-top:8px"><label class="field" style="margin:0"><span>Durée d'une période</span>
          <select id="kbWeeks">${[1, 2, 3, 4, 6].map(n => `<option value="${n}" ${kb.weeks === n ? 'selected' : ''}>${n} semaine${n > 1 ? 's' : ''}</option>`).join('')}</select></label>
        <label class="field" style="margin:0"><span>Début de la première période</span><input type="date" id="kbStart" value="${esc(kb.start)}"></label></div>` : ''}
      <p class="muted small">${kb ? 'Le tableau montre tous les tickets non terminés du board, backlog compris, et ceux terminés pendant la période. Chaque période range les photos, les rétrospectives et les tendances comme un sprint. À la place du burndown et de la vélocité : le débit (tickets terminés par semaine).'
        : 'Pour un board Kanban ou un projet sans sprints. Un board sans sprints est reconnu tout seul à la synchronisation.'}</p>
    </div>
    <div class="card">
      <div class="row" style="margin-bottom:10px"><h2>Profils client</h2><span class="spacer"></span><button class="btn primary" id="newClient">${ico('plus')}Nouveau client</button></div>
      ${clients.map(c => `<div class="card" style="margin-bottom:10px;box-shadow:none">
        <div class="row"><b>${esc(c.name)}</b>${c.id === a.client.id ? '<span class="chip">Actif</span>' : ''}${c.archived ? '<span class="chip">Archivé</span>' : ''}</div>
        <div class="small muted">${esc(c.jiraUrl)} · ${esc(c.email)} · jeton ${esc(c.tokenHint || 'aucun')}${c.tokenExpiry ? ` (expire le ${fmtDate(c.tokenExpiry)})` : ''}</div>
        <div class="small" style="margin-top:6px">Équipes : ${c.teams.length ? c.teams.map(t => `<span class="chip">👥 ${esc(t.boardName)}${c.id === a.client.id ? ` <button class="btn link small" data-delteam="${t.id}" title="Retirer cette équipe" aria-label="Retirer ${esc(t.boardName)}">${ico('x')}</button>` : ''}</span>`).join(' ') : '<span class="muted">aucune</span>'}</div>
        <div class="row" style="margin-top:8px">
          ${c.id !== a.client.id ? `<button class="btn" data-activate="${c.id}">Activer</button>` : ''}
          <button class="btn" data-edit="${c.id}">Modifier</button>
          ${c.archived ? '' : `<button class="btn" data-board="${c.id}">${ico('plus')}Équipe</button><button class="btn" data-archive="${c.id}">Archiver</button>`}
          <button class="btn danger" data-delete="${c.id}">Supprimer</button>
        </div></div>`).join('')}
    </div>
    <div class="card">
      <h2 style="margin-bottom:10px">Membres — ${esc(a.teamInfo.boardName)}</h2>
      ${missing.length ? `<div class="banner">Présents dans le sprint Jira mais pas dans la liste : ${missing.map(n => `<button class="btn link" data-addm="${esc(n)}">＋ ${esc(n)}</button>`).join(' ')}</div>` : ''}
      <form id="am" class="row" style="margin-bottom:12px"><input type="text" name="name" placeholder="Nom du membre" required style="flex:1"><button class="btn">Ajouter</button></form>
      ${a.members.length ? `<table class="subjects"><tbody>${a.members.map(m => `<tr>
        <td><input class="inline" data-rename="${m.id}" value="${esc(m.name)}" aria-label="Nom"></td>
        <td style="width:140px"><label class="row small"><input type="checkbox" data-activem="${m.id}" ${m.active ? 'checked' : ''}> Actif</label></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Aucun membre.</p>'}
    </div>
    <div class="card">
      <h2 style="margin-bottom:10px">Synchronisation Jira</h2>
      <label class="field"><span>Synchronisation automatique de l'équipe affichée (tant que l'outil est ouvert)</span>
        <select id="syncMin">${[0, 5, 10, 15, 30, 60].map(n => `<option value="${n}" ${S.state.syncMinutes === n ? 'selected' : ''}>${n ? 'Toutes les ' + n + ' minutes' : 'Désactivée'}</option>`).join('')}</select></label>
      <label class="field"><span>Signaler un ticket qui n'avance plus : statut « en cours » inchangé depuis</span>
        <select id="stallDays">${[0, 2, 3, 4, 5, 7, 10].map(n => `<option value="${n}" ${S.state.stallDays === n ? 'selected' : ''}>${n ? n + ' jours ouvrés' : 'Ne pas signaler'}</option>`).join('')}</select></label>
      <p class="muted small">Une synchronisation a aussi lieu à l'ouverture, au changement d'équipe ou de sprint, et avant chaque photo du jour.</p>
      <h3 style="margin:16px 0 6px">Tickets des actions de rétrospective</h3>
      <p class="muted small">Le bouton « Ticket Jira » d'une action crée un ticket avec votre compte Jira (il faut le droit « Créer des tickets » dans le projet). L'action passe à « Faite » quand le ticket est terminé.</p>
      <div class="row"><label class="field" style="margin:0"><span>Projet (vide : celui du board)</span><input type="text" id="actProject" maxlength="20" value="${esc((a.actionJira || {}).project || '')}" placeholder="Ex. : PAY"></label>
        <label class="field" style="margin:0"><span>Type de ticket</span><input type="text" id="actType" maxlength="60" value="${esc((a.actionJira || {}).type || '')}" placeholder="Task"></label></div>
    </div>
    <div class="card">
      <h2 style="margin-bottom:10px">Signaux faibles — ${esc(a.teamInfo.boardName)}</h2>
      <p class="muted small">Halo relit l'historique des photos du jour et vous prévient, dans « À faire », de ce qui s'installe sans bruit. Réglages propres à cette équipe.</p>
      ${!a.signalThresholds ? '<p class="banner">Le serveur de Halo est d’une version antérieure : quittez Halo (⏻) puis relancez-le pour régler les signaux.</p>' : [['meteoJours', 'Sujet en brouillard ou en orage à chacun de ses derniers daily', [0, 2, 3, 4, 5, 7], n => n + ' jours de suite'],
         ['membreJours', 'Membre en orage à chacune de ses dernières météos personnelles (vous seul le voyez)', [0, 2, 3, 4, 5, 7], n => n + ' jours de suite'],
         ['objectifJours', 'Même objectif du jour repris, ou objectif de l’équipe échu', [0, 2, 3, 4, 5, 7], n => n + ' jours de suite'],
         ['deriveSeuil', 'Reste à faire au-dessus de la trajectoire idéale du sprint de plus de', [0, 10, 15, 20, 25, 30, 40, 50], n => n + ' % des points']]
        .map(([k, label, vals, fmt]) => `<label class="field"><span>${label}</span>
        <select data-sg="${k}">${vals.map(n => `<option value="${n}" ${a.signalThresholds[k] === n ? 'selected' : ''}>${n ? fmt(n) : 'Ne pas signaler'}</option>`).join('')}</select></label>`).join('')}
    </div>
    ${postesCardShell()}
    ${sauvegardesCardShell()}
    <div class="card">
      <h2 style="margin-bottom:10px">Export et session</h2>
      <p class="muted small">Toutes les données sont dans le dossier <b>meteo-equipe-donnees</b>, à côté de l'exécutable : copiez-le pour changer de poste (le jeton Jira devra être ressaisi sur un autre compte Windows).</p>
      <div class="row"><a class="btn" href="/api/export.json">${ico('download')}Export JSON</a><a class="btn" href="/api/export.csv">${ico('download')}Export CSV</a>
      <span class="spacer"></span></div>
      <h3 style="margin:16px 0 6px">Mot de passe</h3>
      <p class="muted small">${S.state.passwordEnabled ? 'Un mot de passe est demandé à chaque ouverture de l\'outil.' : 'Aucun mot de passe : l\'outil s\'ouvre directement. Activez-en un si le poste est partagé.'}</p>
      <div class="row">${S.state.passwordEnabled
        ? '<button class="btn" id="pwChange">Changer le mot de passe</button><button class="btn" id="pwOff">Désactiver</button><span class="spacer"></span><button class="btn" id="logout">Se déconnecter</button>'
        : '<button class="btn" id="pwOn">Protéger par un mot de passe</button>'}</div>
    </div>
    </div>`;

  $('#clientSel')?.addEventListener('change', e => run(async () => { await api('POST', `/clients/${e.target.value}/activate`); S.historySprint = null; await load(); doSync(true); }));
  $('#teamSel').addEventListener('change', e => {
    if (e.target.value === '__add') { e.target.value = a.teamInfo.id; return chooseBoard(a.client.id); }
    run(async () => { await api('POST', `/teams/${e.target.value}/activate`); S.historySprint = null; await load(); doSync(true); });
  });
  $('#sprintSel').addEventListener('change', e => run(async () => {
    await api('PUT', '/sprint', { sprintId: Number(e.target.value) });
    S.historySprint = null;
    await doSync(true);
  }));
  fillSprints(a.teamInfo, a.sprint);
  // Suivi Kanban : activation et cadence. Le découpage change : la liste des périodes est relue puis Jira resynchronisé.
  const setKanban = body => run(async () => {
    await api('PUT', '/kanban', body);
    delete S.sprints[a.teamInfo.id];
    S.historySprint = null;
    await load();
    await doSync(true);
  });
  $('#kbOn').addEventListener('change', e => setKanban(e.target.checked ? {} : { off: true }));
  $('#kbWeeks')?.addEventListener('change', e => setKanban({ weeks: Number(e.target.value) }));
  $('#kbStart')?.addEventListener('change', e => { if (e.target.value) setKanban({ start: e.target.value }); });
  $('#newClient').addEventListener('click', () => clientModal());
  $$('[data-activate]').forEach(b => b.addEventListener('click', () => run(async () => { await api('POST', `/clients/${b.dataset.activate}/activate`); await load(); doSync(true); })));
  $$('[data-edit]').forEach(b => b.addEventListener('click', () => clientModal(clients.find(c => c.id === b.dataset.edit))));
  $$('[data-board]').forEach(b => b.addEventListener('click', () => chooseBoard(b.dataset.board)));
  $$('[data-delteam]').forEach(b => b.addEventListener('click', async () => {
    const t = a.client.teams.find(x => x.id === b.dataset.delteam);
    if (await confirmBox('Retirer l\'équipe', `Les sujets, membres, photos et l'historique de <b>${esc(t.boardName)}</b> seront supprimés définitivement. Pensez à exporter l'historique avant.`, 'Retirer définitivement', true))
      run(async () => { await api('DELETE', `/teams/${t.id}`); await load(); });
  }));
  $('#syncMin').addEventListener('change', e => run(async () => { await api('PUT', '/settings', { syncMinutes: Number(e.target.value) }); toast('Réglage enregistré.'); await load(); }));
  document.querySelectorAll('[data-sg]').forEach(sel => sel.addEventListener('change', e => run(async () => { await api('PUT', '/signals', { [sel.dataset.sg]: Number(e.target.value) }); toast('Réglage enregistré.'); await load(); })));
  ['actProject', 'actType'].forEach(id => $('#' + id)?.addEventListener('change', e => run(async () => { await api('PUT', '/actionjira', { [id === 'actProject' ? 'project' : 'type']: e.target.value }); toast('Réglage enregistré.'); await load(); })));
  $('#stallDays').addEventListener('change', e => run(async () => { await api('PUT', '/settings', { stallDays: Number(e.target.value) }); toast('Réglage enregistré.'); await load(); }));
  $$('[data-archive]').forEach(b => b.addEventListener('click', async () => {
    if (await confirmBox('Archiver le profil', 'Le jeton d\'API sera supprimé définitivement et la synchronisation arrêtée. L\'historique reste consultable.', 'Archiver', true))
      run(async () => { await api('POST', `/clients/${b.dataset.archive}/archive`); await load(); });
  }));
  $$('[data-delete]').forEach(b => b.addEventListener('click', async () => {
    const c = clients.find(x => x.id === b.dataset.delete);
    if (await confirmBox('Supprimer le profil', `Toutes les données de <b>${esc(c.name)}</b> (sujets, photos, membres, jeton) seront supprimées définitivement. Pensez à exporter l'historique avant.`, 'Supprimer définitivement', true))
      run(async () => { await api('DELETE', `/clients/${c.id}`); await load(); });
  }));
  $('#am').addEventListener('submit', e => { e.preventDefault(); run(async () => { await api('POST', '/members', { name: e.target.name.value }); await load(); $('#am input')?.focus(); }); });
  $$('[data-addm]').forEach(b => b.addEventListener('click', () => run(async () => { await api('POST', '/members', { name: b.dataset.addm }); await load(); })));
  $$('[data-rename]').forEach(i => i.addEventListener('change', () => run(async () => { await api('PUT', `/members/${i.dataset.rename}`, { name: i.value }); await load(); })));
  $$('[data-activem]').forEach(i => i.addEventListener('change', () => run(async () => { await api('PUT', `/members/${i.dataset.activem}`, { active: i.checked }); await load(); })));
  $('#logout')?.addEventListener('click', () => run(async () => { await api('POST', '/logout'); renderAuth(); }));
  $('#pwOn')?.addEventListener('click', passwordModal);
  $('#pwChange')?.addEventListener('click', passwordModal);
  $('#pwOff')?.addEventListener('click', disablePasswordModal);
  fillPostes();
  fillSauvegardes();
}

function clientModal(c) {
  const m = modal(`<h2>${c ? 'Modifier ' + esc(c.name) : 'Nouveau client'}</h2><form id="cm">${clientFormFields(c || {})}
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary">${c ? 'Enregistrer' : 'Tester et créer'}</button></div></form>`);
  $('#cm', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const btn = $('button.primary', m.el);
    btn.disabled = true;
    run(async () => {
      try {
        if (c) { await api('PUT', `/clients/${c.id}`, readClientForm(e.target)); toast('Profil enregistré.'); m.close(); await load(); }
        else { const r = await api('POST', '/clients', readClientForm(e.target)); toast(`Connecté en tant que ${r.connectedAs}.`); m.close(); await load(); chooseBoard(r.id); }
      } finally { btn.disabled = false; }
    });
  });
}

boot().catch(e => toast(e.message, true));
