'use strict';

// Socle partagé, partie 2 : sous-onglets, notifications, fenêtres modales (modal, confirmBox, promptBox).
// Chargé après socle-base.js (utilise $, $$ et esc) et avant les autres scripts.

// Bande de sous-onglets, la même pour le Daily et la Rétrospective : sous la barre des sections, pastilles, pastille de compteur,
// sémantique d'onglets. items : [clé, libellé, compteur]. attr : nom de l'attribut data-* qui porte la clé.
// extra : actions à droite de la bande (hors sémantique d'onglets).
const subtabsHTML = (label, items, current, attr, id = '', extra = '') => `<nav class="subtabs"${id ? ` id="${id}"` : ''} aria-label="${label}">${items.map(([k, l, n]) =>
  `<button data-${attr}="${k}" class="${k === current ? 'active' : ''}"${k === current ? ' aria-current="page"' : ''}>${l}${n ? ` <span class="count">${n}</span>` : ''}</button>`).join('')}${extra ? `<div class="subactions">${extra}</div>` : ''}</nav>`;
function toast(msg, error = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (error ? ' error' : '');
  if (error) t.setAttribute('role', 'alert');   // une erreur est annoncée tout de suite par les lecteurs d'écran
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), error ? 7000 : 3500);
}
async function run(fn) { try { return await fn(); } catch (e) { toast(e.message, true); } }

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

// Champ à sélectionner d'un clic (lien à copier) : écouteur global, car la politique de contenu interdit les attributs onfocus=…
document.addEventListener('focusin', e => { if (e.target.classList && e.target.classList.contains('sel-focus')) e.target.select(); });
