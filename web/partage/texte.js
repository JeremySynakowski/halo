'use strict';
// Échappement HTML partagé : chargé en premier par l'interface du Scrum Master et par la page participant (seul fichier de texte commun, sans DOM).
// Toute donnée qui n'est pas une constante du code passe par `esc()` avant d'entrer dans un gabarit HTML ; `br()` y ajoute les sauts de ligne.
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const br = v => esc(v).replace(/\n/g, '<br>');
