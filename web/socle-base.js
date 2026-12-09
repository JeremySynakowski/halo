'use strict';

// Socle partagé, partie 1 : référentiel météo, préférences et thème, icônes, utilitaires de dates, de texte et de tickets.
// Chargé avant tous les autres scripts (voir docs/structure-web.md) ; n'utilise ni S ni api, seulement le DOM.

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
// Échelle du mode présentation (#149) : un palier par poste, mémorisé dans le navigateur, posé sur le jeton CSS --echelle-presentation.
const ECHELLES = [100, 125, 150];
function echellePresentation() { const v = Number(pref('echellePresentation', '100')); return ECHELLES.includes(v) ? v : 100; }
function appliquerEchelle(v) {
  if (v !== undefined) savePref('echellePresentation', ECHELLES.includes(Number(v)) ? Number(v) : 100);
  document.documentElement.style.setProperty('--echelle-presentation', String(echellePresentation() / 100));
}

// Icônes SVG au trait (grille 16×16, couleur du texte), comme dans Prism. Les emojis de météo restent des emojis : ils font l'identité de Halo.
const ICONS = {
  search: '<circle cx="7" cy="7" r="4.6"/><path d="M10.4 10.4 14 14"/>',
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
const ico = (n, label = '') => `<svg class="ico" viewBox="0 0 16 16" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'} focusable="false">${ICONS[n] || ''}</svg>`;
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
