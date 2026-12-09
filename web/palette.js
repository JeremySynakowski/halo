'use strict';

// Palette de commandes (Ctrl+K) et raccourcis clavier. Chargée après socle-ui.js (utilise $, $$, esc, modal) et avant les écrans :
// chaque écran déclare ses commandes avec paletteRegister(), à l'exécution de son fichier ; palette.js ne connaît aucun écran.
//
// Une source est une fonction () => [commande] appelée à chaque ouverture de la palette (elle lit donc l'état courant) :
//   { id, label, group, keywords?, keys?, run }
//   - group : rubrique affichée à droite (« Aller à », « Équipe », « Sujet », « Action »…)
//   - keywords : mots de recherche supplémentaires (clé du ticket, synonymes)
//   - keys : raccourci direct, deux frappes « g d » (g puis d), ou une touche seule (affichée dans l'aide)
//   - run : exécutée après la fermeture de la palette
// Ce fichier n'a aucun effet au chargement : l'écoute du clavier démarre avec paletteInit(), appelée par app.js.

const PALETTE_SOURCES = [];
const PALETTE_MAX = 40;   // résultats affichés : la liste reste lisible, on affine en tapant

function paletteRegister(source) { PALETTE_SOURCES.push(source); }

function paletteCommands() {
  const all = [];
  for (const src of PALETTE_SOURCES) { try { all.push(...src()); } catch (e) { /* une source en panne ne bloque pas la palette */ } }
  return all.map((c, i) => [c, i]).sort((x, y) => paletteGroupRank(x[0]) - paletteGroupRank(y[0]) || x[1] - y[1]).map(x => x[0]);   // rubriques dans l'ordre, déclaration en second
}
const PALETTE_GROUPS = ['Aller à', 'Action', 'Équipe', 'Sujet'];
const paletteGroupRank = c => { const i = PALETTE_GROUPS.indexOf(c.group); return i < 0 ? PALETTE_GROUPS.length : i; };

// Minuscules, sans accents : « equipe » trouve « Équipe ».
const paletteNorm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Filtrage : chaque mot tapé doit se retrouver dans le libellé, la rubrique ou les mots-clés. Ordre : libellé qui commence par la
// saisie, puis mot du libellé qui commence par la saisie, puis le reste, chacun dans l'ordre de déclaration. Saisie vide : tout.
function paletteFilter(commands, query) {
  const words = paletteNorm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return commands.slice(0, PALETTE_MAX);
  const q = words.join(' ');
  const scored = [];
  commands.forEach((c, i) => {
    const label = paletteNorm(c.label);
    const hay = `${label} ${paletteNorm(c.group)} ${paletteNorm(c.keywords)}`;
    if (!words.every(w => hay.includes(w))) return;
    const rank = label.startsWith(q) ? 0 : label.split(/[\s\-–:·]+/).some(t => t.startsWith(words[0])) ? 1 : 2;
    scored.push({ c, rank, i });
  });
  return scored.sort((a, b) => a.rank - b.rank || a.i - b.i).slice(0, PALETTE_MAX).map(x => x.c);
}

// Un champ de saisie (ou une zone éditable) garde ses touches : aucun raccourci à une touche n'y est actif.
function paletteTyping(el) {
  if (!el || !el.tagName) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || !!el.isContentEditable;
}

// Raccourcis à une ou deux frappes (sans Ctrl, Alt ni Méta). Renvoie la commande à lancer, ou null. `pending` : première frappe d'une
// séquence (« g »). Fonction pure : testée sans navigateur.
function paletteMatchKeys(commands, pending, key) {
  const wanted = pending ? `${pending} ${key}` : key;
  return commands.find(c => c.keys === wanted) || null;
}
const paletteIsPrefix = (commands, key) => commands.some(c => typeof c.keys === 'string' && c.keys.startsWith(key + ' '));

let paletteOpen = null;   // { close } quand la palette est ouverte

function paletteShow() {
  if (paletteOpen) return paletteOpen.close();
  if (!S.state || !active() || document.querySelector('.overlay, .personal-overlay')) return;   // pas d'équipe active, ou une fenêtre est déjà ouverte
  const commands = paletteCommands();
  let shown = commands.slice(0, PALETTE_MAX), sel = 0;
  const m = modal(`<div class="palette" role="combobox" aria-expanded="true" aria-haspopup="listbox" aria-owns="palList">
    <input id="palInput" type="text" placeholder="Aller à, changer d'équipe, trouver un sujet, lancer une action…" aria-label="Palette de commandes" autocomplete="off" spellcheck="false" aria-controls="palList" aria-autocomplete="list">
    <ul id="palList" role="listbox" aria-label="Commandes"></ul>
    <p class="muted small palette-foot"><kbd>↑</kbd> <kbd>↓</kbd> choisir · <kbd>Entrée</kbd> valider · <kbd>Échap</kbd> fermer · <kbd>?</kbd> aide des raccourcis</p></div>`,
    { onClose: () => { paletteOpen = null; } });
  m.el.classList.add('palette-overlay');
  paletteOpen = m;
  const input = $('#palInput', m.el), list = $('#palList', m.el);
  const draw = () => {
    list.innerHTML = shown.length ? shown.map((c, i) => `<li role="option" id="palOpt${i}" data-i="${i}" aria-selected="${i === sel}" class="${i === sel ? 'sel' : ''}"><span class="pal-label">${esc(c.label)}</span>
      <span class="pal-meta">${c.keys ? `<kbd>${esc(c.keys)}</kbd>` : ''}<span class="muted small">${esc(c.group || '')}</span></span></li>`).join('')
      : '<li class="muted pal-none" role="presentation">Aucune commande ne correspond.</li>';
    if (shown.length) input.setAttribute('aria-activedescendant', 'palOpt' + sel); else input.removeAttribute('aria-activedescendant');
    $('.sel', list)?.scrollIntoView({ block: 'nearest' });
  };
  const exec = c => { m.close(); if (c) Promise.resolve().then(() => c.run()).catch(e => toast(e.message, true)); };
  input.addEventListener('input', () => { shown = paletteFilter(commands, input.value); sel = 0; draw(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (shown.length) sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
      draw();
    } else if (e.key === 'Enter') { e.preventDefault(); exec(shown[sel]); }
    else if (e.key === '?' && !input.value) { e.preventDefault(); m.close(); paletteHelp(); }   // saisie vide : « ? » ouvre l'aide
  });
  list.addEventListener('mousemove', e => { const li = e.target.closest('li[data-i]'); if (li && Number(li.dataset.i) !== sel) { sel = Number(li.dataset.i); $$('li', list).forEach((x, i) => { x.classList.toggle('sel', i === sel); x.setAttribute('aria-selected', i === sel); }); input.setAttribute('aria-activedescendant', 'palOpt' + sel); } });
  list.addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) exec(shown[Number(li.dataset.i)]); });
  draw();
}

// Aide des raccourcis (touche « ? ») : construite à partir des commandes qui déclarent un raccourci.
function paletteHelp() {
  if (document.querySelector('.overlay, .personal-overlay')) return;
  const rows = [['Ctrl + K', 'Ouvrir la palette de commandes'], ['?', 'Afficher cette aide'], ['Échap', 'Fermer la fenêtre ouverte'],
    ...paletteCommands().filter(c => c.keys).map(c => [c.keys, c.label])];
  modal(`<h2>Raccourcis clavier</h2>
    <table class="palette-help"><tbody>${rows.map(([k, l]) => `<tr><th scope="row"><kbd>${esc(k)}</kbd></th><td>${esc(l)}</td></tr>`).join('')}</tbody></table>
    <p class="muted small">Les raccourcis à une touche et « g » + lettre ne se déclenchent jamais pendant une saisie dans un champ ni quand une fenêtre est ouverte. Ctrl + K reste disponible dans un champ.</p>
    <div class="actions"><button class="btn primary" data-close>Fermer</button></div>`);
}

// Écoute du clavier de la page. Appelée une fois, par app.js, avant boot().
function paletteInit() {
  let pending = null, timer = null;
  const reset = () => { pending = null; clearTimeout(timer); };
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); reset(); return paletteShow(); }
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.key.length !== 1) return;
    if (paletteTyping(e.target) || paletteOpen || document.querySelector('.overlay, .personal-overlay') || !S.state || !active()) return reset();
    if (e.key === '?') { e.preventDefault(); reset(); return paletteHelp(); }
    const commands = paletteCommands();
    const hit = paletteMatchKeys(commands, pending, e.key);
    if (hit) { e.preventDefault(); reset(); Promise.resolve().then(() => hit.run()).catch(err => toast(err.message, true)); return; }
    reset();
    if (paletteIsPrefix(commands, e.key)) { pending = e.key; timer = setTimeout(reset, 1500); }
  });
}
