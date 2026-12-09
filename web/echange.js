'use strict';
// Export et import complets d'une équipe ou d'un client (server/echange.js) : carte des Paramètres.
// L'import se fait en deux temps : aperçu de ce qui sera ajouté ou remplacé, puis confirmation (une sauvegarde est prise avant).

const echangeCardShell = a => `<div class="card" id="exCard">
  <h2 style="margin-bottom:6px">Export et import complets</h2>
  <p class="muted small" style="margin-top:0">Archivez ou déplacez une équipe, ou tout un client : membres, historique, réglages, rétrospectives et supports. Le jeton Jira n'est jamais exporté : il est à ressaisir après l'import. Le fichier garde en revanche les auteurs et les votes des rétrospectives, comme les sauvegardes : ne le diffusez pas à l'équipe. À l'import, Halo montre d'abord ce qui sera ajouté, puis fait une sauvegarde avant d'appliquer.</p>
  <div class="row"><a class="btn" href="/api/export/complet?scope=team">${ico('download')}Exporter l'équipe ${esc(a.teamInfo.boardName)}</a>
    <a class="btn" href="/api/export/complet?scope=client">${ico('download')}Exporter le client ${esc(a.client.name)}</a>
    <button class="btn" id="exImport">${ico('download')}Importer un export…</button><input type="file" id="exFile" accept=".json,application/json" hidden></div></div>`;

function bindEchange() {
  $('#exImport')?.addEventListener('click', () => $('#exFile').click());
  $('#exFile')?.addEventListener('change', e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) run(() => importerExport(f));
  });
}

const EX_STATUS = { ajoutee: ['Ajoutée', ''], remplacee: ['Remplacée', 'worse'], conservee: ['Conservée (déjà là)', ''], ignoree: ['Ignorée', 'alert'] };

async function importerExport(file) {
  const buf = await file.arrayBuffer();
  const send = async query => {
    const r = await fetch('/api/import/complet' + query, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: buf });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) { renderAuth(); throw new Error('Session expirée'); }
    if (!r.ok) throw new Error(data.error || `Erreur ${r.status}`);
    return data;
  };
  let mode = 'fusion';
  let plan = await send('?mode=fusion');
  const m = modal('', { wide: true });
  const draw = () => {
    $('.modal', m.el).innerHTML = `<h2>${ico('download')} Import d'un export</h2>
      <p>Client <b>${esc(plan.client.name)}</b> · ${plan.client.existing ? 'déjà présent sur ce poste' : 'nouveau sur ce poste'}</p>
      <div class="row" role="radiogroup">
        <label><input type="radio" name="exMode" value="fusion" ${mode === 'fusion' ? 'checked' : ''}> Fusionner : ajouter ce qui manque, garder l'existant</label>
        <label><input type="radio" name="exMode" value="remplacement" ${mode === 'remplacement' ? 'checked' : ''}> Remplacer : l'import écrase ce qui a le même identifiant</label></div>
      <table class="subjects"><thead><tr><th>Équipe</th><th>Contenu</th><th>Effet</th></tr></thead><tbody>${plan.teams.map(t => {
        const [label, cls] = EX_STATUS[t.status];
        return `<tr><td>${esc(t.name)}</td><td class="small">${t.members} membre(s), ${t.photos} photo(s), ${t.retros} rétro(s), ${t.supports} support(s)</td>
          <td><span class="chip ${cls}">${label}</span>${t.conflict ? `<div class="muted small">${esc(t.conflict)}</div>` : ''}</td></tr>`;
      }).join('')}</tbody></table>
      ${plan.warnings.map(w => `<div class="banner" style="margin-top:10px">${esc(w)}</div>`).join('')}
      <div class="actions"><button class="btn" data-close>Annuler</button>${plan.changes ? '<button class="btn primary" id="exApply">Importer</button>' : ''}</div>`;
    $$('[data-close]', m.el).forEach(b => b.addEventListener('click', m.close));
    $$('[name=exMode]', m.el).forEach(r => r.addEventListener('change', () => run(async () => { try { plan = await send('?mode=' + r.value); mode = r.value; } finally { draw(); } })));
    $('#exApply', m.el)?.addEventListener('click', () => run(async () => {
      await send(`?apply=1&mode=${mode}`);
      m.close();
      toast('📥 Import terminé (une sauvegarde a été prise avant).');
      await load();
    }));
  };
  draw();
}
