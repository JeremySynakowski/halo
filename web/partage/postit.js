'use strict';
// Post-it partagé : un seul gabarit pour l'animation de rétro, la page participant et le PDF des supports. Dépend de `esc` et `br` (texte.js), rien d'autre.
//
// postitHTML({ id, text, color, hidden, hiddenText, flat, win, badge, meta, cls, attrs, style, lead, foot })
//   id          identifiant du post-it : fixe son inclinaison (la même sur tous les écrans).
//   text        texte du post-it (non fiable : échappé ici, sauts de ligne conservés).
//   color       couleur de colonne (yellow, pink, blue, green, orange, purple, red, teal), échappée ici ; absente : hérite de la colonne (`pc-…` du parent), sinon jaune.
//   hidden      état « caché » (post-it d'un collègue pas encore révélé) : le texte est remplacé par `hiddenText` (« 🔒 Post-it caché » par défaut).
//   flat        sans inclinaison (PDF) ; win : « le plus voté » (contour doré).
//   badge       court texte à droite du texte (votes : « 3 ★ »), échappé ici.
//   meta        lignes de texte sous le post-it (thème, auteur), tableau de chaînes échappées ici.
//   cls, attrs, style, lead, foot   HTML déjà construit par l'appelant, donc déjà passé par esc() pour toute donnée : classes additionnelles (constantes),
//               attributs (ex. data-note), déclarations de style (nombres seulement), contenu avant le texte et zone d'outils après (boutons de vote, réactions…).
// Classes produites : .postit, .postit-text, .postit-badge, .postit-meta, .is-hidden, .is-win, .is-flat ; la forme est dans partage/postit.css.
const postitTilt = id => ((parseInt(String(id).slice(0, 2), 16) || 0) % 5 - 2) * 0.45;
function postitHTML(o) {
  const cls = ['postit', o.color ? `pc-${esc(o.color)}` : '', o.hidden ? 'is-hidden' : '', o.win ? 'is-win' : '', o.flat ? 'is-flat' : '', o.cls || ''].filter(Boolean).join(' ');
  const tilt = o.flat || o.id == null ? '' : `--tilt:${postitTilt(o.id)}deg;`;
  const style = `${tilt}${o.style || ''}`;
  const text = o.hidden ? esc(o.hiddenText || '🔒 Post-it caché') : br(o.text);
  return `<div class="${cls}"${o.attrs ? ' ' + o.attrs : ''}${style ? ` style="${style}"` : ''}>${o.lead || ''}<div class="postit-text">${o.badge ? `<b class="postit-badge">${esc(o.badge)}</b>` : ''}${text}</div>`
    + `${(o.meta || []).filter(Boolean).map(m => `<small class="postit-meta">${esc(m)}</small>`).join('')}${o.foot || ''}</div>`;
}
