'use strict';

// Paramètres : clients, Jira, mot de passe, sauvegardes.
// Utilise le socle (esc, modal, ico…) et app.js (S, api, active, load, render…) au moment des appels, jamais au chargement.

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
        <select id="teamSel">${a.client.teams.map(t => `<option value="${t.id}" ${t.id === a.teamInfo.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
        <option value="__add">＋ Ajouter une équipe…</option></select></label>
      <label class="field"><span>${kb ? 'Période affichée' : 'Sprint affiché'}</span>
        <select id="sprintSel"><option value="0" ${a.teamInfo.selectedSprintId === 0 ? 'selected' : ''}>${kb ? 'Période en cours (auto)' : 'Sprint actif (auto)'}${a.teamInfo.selectedSprintId === 0 && a.sprint ? ' : ' + esc(a.sprint.name) : ''}</option>
        ${a.teamInfo.selectedSprintId !== 0 && a.sprint ? `<option value="${a.sprint.id}" selected>${esc(a.sprint.name)}</option>` : ''}</select></label>
      <p class="muted small">${a.sprint ? `${esc(a.sprint.name)} : fin le ${fmtDate(a.sprint.end)}${a.sprint.state === 'closed' ? (kb ? ' (terminée)' : ' (terminé)') : a.sprint.state === 'future' ? ' (à venir)' : ''}.` : 'Aucun sprint actif.'}</p>
      <h3 style="margin:16px 0 6px">Nom et étiquette de l'équipe</h3>
      <label class="field"><span>Nom d'affichage</span><input type="text" id="teamName" maxlength="120" value="${esc(a.teamInfo.name)}" placeholder="${esc(a.teamInfo.boardName)}"></label>
      <label class="field"><span>Étiquette Jira</span><input type="text" id="teamLabel" autocomplete="off" value="${esc(a.teamInfo.label || '')}" placeholder="ex. equipe-alpha" aria-describedby="teamLabelHelp"></label>
      <p class="muted small" id="teamLabelHelp">${a.teamInfo.label ? 'Seuls les tickets portant cette étiquette sont suivis. Sans espace, unique dans ce client. Un aperçu des tickets conservés et retirés précède tout changement ; les vélocités déjà calculées sont ensuite recalculées.'
        : 'Cette équipe suit encore tous les tickets de son board. Poser une étiquette limite le suivi aux tickets qui la portent (aperçu avant application).'}</p>
      <div class="row"><button class="btn" id="teamSave">Enregistrer</button></div>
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
        <div class="small" style="margin-top:6px">Équipes : ${c.teams.length ? c.teams.map(t => `<span class="chip">👥 ${esc(t.name)}${c.id === a.client.id ? ` <button class="btn link small" data-delteam="${t.id}" title="Retirer cette équipe" aria-label="Retirer ${esc(t.name)}">${ico('x')}</button>` : ''}</span>`).join(' ') : '<span class="muted">aucune</span>'}</div>
        <div class="row" style="margin-top:8px">
          ${c.id !== a.client.id ? `<button class="btn" data-activate="${c.id}">Activer</button>` : ''}
          <button class="btn" data-edit="${c.id}">Modifier</button>
          ${c.archived ? '' : `<button class="btn" data-board="${c.id}">${ico('plus')}Équipe</button><button class="btn" data-archive="${c.id}">Archiver</button>`}
          <button class="btn danger" data-delete="${c.id}">Supprimer</button>
        </div></div>`).join('')}
    </div>
    <div class="card">
      <h2 style="margin-bottom:10px">Membres — ${esc(a.teamInfo.name)}</h2>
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
      <div class="row"><label class="field" style="margin:0"><span>Projet (vide : celui du board ; à renseigner si le board couvre plusieurs projets)</span><input type="text" id="actProject" maxlength="20" value="${esc((a.actionJira || {}).project || '')}" placeholder="Ex. : PAY"></label>
        <label class="field" style="margin:0"><span>Type de ticket</span><input type="text" id="actType" maxlength="60" value="${esc((a.actionJira || {}).type || '')}" placeholder="Task"></label></div>
    </div>
    <div class="card">
      <h2 style="margin-bottom:10px">Signaux faibles — ${esc(a.teamInfo.name)}</h2>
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
    ${echangeCardShell(a)}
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
    switchTeam(e.target.value);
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
  $('#teamSave').addEventListener('click', () => run(async () => {
    const id = a.teamInfo.id, name = $('#teamName').value.trim(), label = $('#teamLabel').value.trim();
    const body = {};
    if (name !== a.teamInfo.name) body.name = name;
    if (label !== (a.teamInfo.label || '')) body.label = label;
    if (!Object.keys(body).length) return toast('Rien à modifier.');
    if (body.label) {   // aperçu d'abord : ce que l'étiquette garde et retire du sprint affiché
      const p = await api('POST', `/teams/${id}/label-preview`, { label });
      if (!(await confirmBox('Appliquer l\'étiquette', labelPreviewHTML(p), 'Appliquer et resynchroniser', p.removed.length > 0))) return;
    }
    const r = await api('PUT', `/teams/${id}`, body);
    S.historySprint = null;
    await load();
    toast(r.syncError ? `Modifié, mais Jira n'a pas pu être relu : ${r.syncError}` : r.resynced ? 'Étiquette appliquée, équipe resynchronisée.' : 'Équipe modifiée.', !!r.syncError);
  }));
  $('#newClient').addEventListener('click', () => clientModal());
  $$('[data-activate]').forEach(b => b.addEventListener('click', () => run(async () => { await api('POST', `/clients/${b.dataset.activate}/activate`); await load(); doSync(true); })));
  $$('[data-edit]').forEach(b => b.addEventListener('click', () => clientModal(clients.find(c => c.id === b.dataset.edit))));
  $$('[data-board]').forEach(b => b.addEventListener('click', () => chooseBoard(b.dataset.board)));
  $$('[data-delteam]').forEach(b => b.addEventListener('click', async () => {
    const t = a.client.teams.find(x => x.id === b.dataset.delteam);
    if (await confirmBox('Retirer l\'équipe', `Les sujets, membres, photos et l'historique de <b>${esc(t.name)}</b> seront supprimés définitivement. Pensez à exporter l'historique avant.`, 'Retirer définitivement', true))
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
  bindEchange();
}

// Aperçu d'une étiquette posée sur l'équipe (réponse de /teams/{id}/label-preview), pour la fenêtre de confirmation.
function labelPreviewHTML(p) {
  if (p.noSprint) return `Aucun sprint n'est affiché pour cette équipe : l'aperçu n'est pas disponible. L'étiquette <b>${esc(p.label)}</b> sera appliquée à la prochaine lecture de Jira.`;
  const keys = l => (l.length > 15 ? l.slice(0, 15).join(', ') + '…' : l.join(', '));
  const n = (list, one, many) => `${list.length} ${list.length > 1 ? many : one}`;
  return `Avec l'étiquette <b>${esc(p.label)}</b>, sur le sprint affiché :<br>
    <b>${n(p.kept, 'ticket conservé', 'tickets conservés')}</b>${p.kept.length ? ` : ${esc(keys(p.kept))}` : ''}<br>
    <b>${n(p.removed, 'ticket retiré', 'tickets retirés')}</b>${p.removed.length ? ` : ${esc(keys(p.removed))}` : ''}<br>
    <b>${n(p.added, 'ticket ajouté', 'tickets ajoutés')}</b>${p.added.length ? ` : ${esc(keys(p.added))}` : ''}<br><br>
    Les vélocités déjà calculées seront recalculées avec ce filtre, puis Jira sera relu.`;
}

// Champ des story points (profil existant) : liste des champs « nombre » de Jira, « Automatique » par défaut. Reste vide si Jira est illisible : la valeur actuelle est alors conservée.
async function fillPointsField(c, el) {
  const sel = $('#pf', el), note = $('#pfNote', el);
  try {
    const r = await api('GET', `/clients/${c.id}/points-fields`);
    const auto = r.fields.find(x => x.auto);
    const fields = r.current && !r.fields.some(x => x.id === r.current) ? [...r.fields, { id: r.current, name: r.current }] : r.fields;   // champ réglé mais absent de la liste : conservé
    sel.innerHTML = `<option value="">Automatique${auto ? ` (${esc(auto.name)})` : ' (aucun champ trouvé)'}</option>` + fields.map(x => `<option value="${esc(x.id)}">${esc(x.name)} (${esc(x.id)})</option>`).join('');
    sel.value = r.current;
    sel.disabled = false;
    note.textContent = auto || r.current ? '' : 'Aucun champ de story points trouvé automatiquement : choisissez celui de votre Jira, sinon les points restent à « — ».';
  } catch (e) { note.textContent = 'Champs Jira illisibles : ' + e.message; }
}

function clientModal(c) {
  const m = modal(`<h2>${c ? 'Modifier ' + esc(c.name) : 'Nouveau client'}</h2><form id="cm">${clientFormFields(c || {})}
    ${c ? `<label class="field"><span>Champ des story points</span><select id="pf" name="pointsField" disabled><option value="">Chargement…</option></select></label>
    <p class="small muted" id="pfNote" style="margin-top:-6px"></p>` : ''}
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary">${c ? 'Enregistrer' : 'Tester et créer'}</button></div></form>`);
  if (c) fillPointsField(c, m.el);
  $('#cm', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const btn = $('button.primary', m.el);
    btn.disabled = true;
    run(async () => {
      try {
        if (c) { const pf = $('#pf', m.el); await api('PUT', `/clients/${c.id}`, { ...readClientForm(e.target), ...(pf && !pf.disabled ? { pointsField: pf.value } : {}) }); toast('Profil enregistré.'); m.close(); await load(); }
        else { const r = await api('POST', '/clients', readClientForm(e.target)); toast(`Connecté en tant que ${r.connectedAs}.`); m.close(); await load(); chooseBoard(r.id); }
      } finally { btn.disabled = false; }
    });
  });
}
