'use strict';

// Fichier de données inutilisable (illisible, abîmé, mise à jour du format échouée) : écran de restauration guidée,
// et bandeau « lecture seule » quand les données viennent d'une version de Halo plus récente.
// Utilise le socle (esc, modal, ico…) et app.js (api, boot…) au moment des appels, jamais au chargement.

const RC_WHEN = iso => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const RC_KIND = { auto: '', manual: ' · manuelle', before: ' · avant une restauration', migration: ' · avant une mise à jour du format' };

async function renderRecovery(recovery) {
  document.body.classList.remove('presenting');
  const app = $('#app');
  app.innerHTML = `<div class="center"><div class="card" style="max-width:720px">
    <h1 class="brandline"><img class="logo" src="logo.svg" alt=""> Halo</h1>
    <h2>Vos données sont inutilisables</h2>
    <p>${esc(recovery.message)}</p>
    <p class="muted small">Rien n'a été modifié ni effacé. Choisissez une sauvegarde automatique à restaurer : le fichier actuel sera conservé à côté, sous le nom <b>donnees.corrompu-…json</b>, pour pouvoir le faire analyser.</p>
    <div id="rcList"><p class="muted">⏳ Chargement des sauvegardes…</p></div></div></div>`;
  let list = [];
  try { list = await api('GET', '/sauvegardes'); } catch (e) { $('#rcList').innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  $('#rcList').innerHTML = list.length ? `<ul class="pc-copies">${list.map(b => `<li><span>${esc(RC_WHEN(b.at))}${RC_KIND[b.kind] || ''}
      <span class="muted small"> · ${b.valid ? `${b.clients} client${b.clients > 1 ? 's' : ''}, ${b.teams} équipe${b.teams > 1 ? 's' : ''}` : 'illisible'}</span></span>
      ${b.valid ? `<button class="btn small" data-rcrestore="${esc(b.name)}">Restaurer</button>` : '<span class="muted small">non restaurable</span>'}</li>`).join('')}</ul>`
    : `<p class="muted">Aucune sauvegarde n'a été trouvée dans le dossier <b>meteo-equipe-donnees\\sauvegardes</b>. Remettez-y une copie de donnees.json puis relancez Halo.</p>`;
  $$('[data-rcrestore]', app).forEach(b => b.addEventListener('click', async () => {
    const when = RC_WHEN(list.find(x => x.name === b.dataset.rcrestore).at);
    if (await confirmBox('Restaurer cette sauvegarde', `Les données seront remplacées par celles du ${esc(when)}. Le fichier actuel est conservé à côté.`, 'Restaurer', true)) {
      run(async () => { await api('POST', '/sauvegardes/restore', { name: b.dataset.rcrestore }); toast('Sauvegarde restaurée.'); await boot(); });
    }
  }));
}

// Bandeau fixe au-dessus de l'application (hors de #app, que le rendu reconstruit en permanence).
function showReadOnlyBanner(readOnly) {
  let bar = $('#roBanner');
  if (!readOnly) { if (bar) bar.hidden = true; return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'roBanner'; bar.className = 'banner warn'; bar.setAttribute('role', 'alert'); $('#app').before(bar); }
  bar.hidden = false;
  bar.textContent = `Lecture seule : vos données viennent d'une version de Halo plus récente (format ${readOnly.version}, cette version lit jusqu'au ${readOnly.supported}). Rien ne sera modifié. Installez la dernière version de Halo.`;
}
