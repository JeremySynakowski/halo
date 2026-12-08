'use strict';

// Écran Météo de l'équipe (membres) et formulaire de météo personnelle.
// Utilise le socle (esc, modal, ico…) et app.js (S, api, active, load, render…) au moment des appels, jamais au chargement.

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

