'use strict';
// Sauvegardes automatiques (voir server/sauvegarde.js) : la carte « Sauvegardes » des Paramètres liste les copies datées
// de donnees.json, permet d'en faire une à la demande et de restaurer l'une d'elles (la version actuelle est d'abord copiée).

const SV_KIND = { auto: '', manual: 'manuelle', before: 'avant une restauration', import: 'avant un import', migration: 'avant une mise à jour du format' };
const SV_WHEN = iso => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const svSize = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko');

const sauvegardesCardShell = () => `<div class="card" id="svCard"><h2 style="margin-bottom:10px">Sauvegardes</h2><p class="muted">⏳ Chargement…</p></div>`;

async function fillSauvegardes() {
  const card = $('#svCard');
  if (!card) return;
  let list;
  try { list = await api('GET', '/sauvegardes'); } catch (e) { card.innerHTML = `<h2>Sauvegardes</h2><p class="muted">${esc(e.message)}</p>`; return; }
  card.innerHTML = `<h2 style="margin-bottom:6px">Sauvegardes</h2>
    <p class="muted small" style="margin-top:0">Halo copie vos données à chaque lancement, puis au plus toutes les 30 minutes après une modification. Il garde les 10 copies les plus récentes et la dernière de chacun des 14 derniers jours. Si le fichier de données devient inutilisable, Halo démarre sans y toucher et vous propose de restaurer l'une de ces copies (le fichier abîmé est conservé à côté). Une copie est aussi faite avant chaque mise à jour du format des données. Les copies sont dans le dossier <b>meteo-equipe-donnees\\sauvegardes</b>.</p>
    <div class="row"><button class="btn" id="svNow">Sauvegarder maintenant</button></div>
    ${list.length ? `<ul class="pc-copies" style="margin-top:10px" id="svList">${list.map(b => `<li data-sv="${esc(b.name)}"><span>${esc(SV_WHEN(b.at))}${SV_KIND[b.kind] ? ` · ${SV_KIND[b.kind]}` : ''}
        <span class="muted small"> · ${b.valid ? `${b.clients} client${b.clients > 1 ? 's' : ''}, ${b.teams} équipe${b.teams > 1 ? 's' : ''}, ${b.photos} photo${b.photos > 1 ? 's' : ''} du jour` : 'illisible'} · ${svSize(b.size)}</span></span>
        ${b.valid ? `<button class="btn small" data-svrestore="${esc(b.name)}">Restaurer</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted small" style="margin-top:10px">Aucune sauvegarde pour l\'instant.</p>'}`;
  $('#svNow').addEventListener('click', () => run(async () => { await api('POST', '/sauvegardes'); toast('Sauvegarde créée.'); fillSauvegardes(); }));
  $$('[data-svrestore]', card).forEach(b => b.addEventListener('click', async () => {
    const when = SV_WHEN(list.find(x => x.name === b.dataset.svrestore).at);
    if (await confirmBox('Restaurer cette sauvegarde', `Les données actuelles seront remplacées par celles du ${when}. La version actuelle est d'abord sauvegardée (« avant une restauration »), et le mot de passe actuel est conservé. Si la synchronisation entre postes est activée, la version restaurée sera envoyée aux autres postes.`, 'Restaurer', true)) {
      run(async () => { await api('POST', '/sauvegardes/restore', { name: b.dataset.svrestore }); toast('Sauvegarde restaurée.'); await load(); });
    }
  }));
}
