'use strict';

// Écran Tableau : rendu du tableau et de ses lignes, création et détail d'un sujet (suggestions : tableau-suggestions.js ; epics : tableau-epics.js).
// Utilise le socle (esc, modal, ico…) et app.js (S, api, active, render…) au moment des appels, jamais au chargement.

// ---------- Tableau ----------
function doneChip(status) { return isIgnored(status) ? '<span class="chip ignored">⊘ Ignoré</span>' : '<span class="chip done">✓ Terminé</span>'; }
const OUT_TAG = '<span class="done-tag out" title="Ticket retiré du sprint dans Jira">↪ Sorti du sprint</span>';
function doneTag(status) { return isIgnored(status) ? '<span class="done-tag ignored">⊘ Ignoré</span>' : '<span class="done-tag">✓ Terminé</span>'; }

function countsHTML(counts) {
  return `<div class="counts">${ORDER.map(w => `<span class="count" title="${W[w].l}">${W[w].i}<span class="n">${counts[w] || 0}</span><span class="muted small">${W[w].l}</span></span>`).join('')}</div>`;
}

function teamCardHTML(team) {
  if (team.avg == null) return `<p class="muted">Météo de l'équipe non disponible : aucune météo personnelle saisie aujourd'hui.</p>`;
  const w = avgWeather(team.avg);
  return `<div class="row" style="gap:14px"><span style="font-size:2.4rem">${W[w].i}</span>
    <div><div style="font-size:1.6rem;font-weight:700">${fmtAvg(team.avg)} <span class="muted small">/ 4</span></div>
    <div class="muted small">${W[w].l} · ${team.responses} réponse(s) sur ${team.present} présent(s)</div></div></div>`;
}

// État vide : une phrase et l'action qui sort de l'impasse.
const emptyHTML = (text, actions = '') => `<div class="empty"><p>${text}</p>${actions ? `<div class="row">${actions}</div>` : ''}</div>`;
function emptyBoardHTML(a) {
  if (S.filter || S.typeFilter || S.statusFilter) return emptyHTML('Aucun sujet ne correspond à ce filtre.', '<button class="btn" id="clearFilters">Effacer les filtres</button>');
  if (a.issueTypes.length && !a.issueTypes.some(t => t.shown)) return emptyHTML(`Aucun ticket du sprint n'est d'un type affiché (présents : ${a.issueTypes.map(t => esc(t.name)).join(', ')}).`, '<button class="btn primary" id="typesBtn2">Choisir les types affichés</button>');
  return emptyHTML('Aucun sujet pour l\'instant.', `<button class="btn primary cfg" id="emptySync">${ico('sync')}Synchroniser avec Jira</button><button class="btn" id="emptyAdd">${ico('plus')}Ajouter un sujet</button>`);
}

// Clic hors du menu « Affichage » (ou Échap) : il se referme.
function boardDispOutside(e) {
  const d = document.getElementById('dispMenu');
  if (!d) return document.removeEventListener('click', boardDispOutside);
  if (d.open && !d.contains(e.target)) d.open = false;
}
document.addEventListener('keydown', e => { const d = document.getElementById('dispMenu'); if (e.key === 'Escape' && d && d.open) { d.open = false; d.querySelector('summary').focus(); } });

function renderBoard() {
  const a = active();
  const today = S.state.today;
  const list = visibleSubjects(a);
  const base = boardSubjects(a);
  const baseByKey = new Map(base.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const statuses = statusList(base.map(s => ({ ...s, jiraStatus: placingStatus(s, baseByKey) })));
  const hiddenTypes = a.issueTypes.filter(t => !t.shown);
  const hidden = hiddenTypes.reduce((n, t) => n + t.count, 0);
  // Le résumé par météo ne compte que les sujets en cours.
  const all = a.subjects.filter(s => s.status === 'actif' && !isDone(s) && !closedInJira(s));
  const closed = a.subjects.filter(s => s.status !== 'archive' && closedInJira(s)).length;
  const out = a.subjects.filter(s => s.status === 'hors_sprint' && (S.showClosed || !closedInJira(s))).length;
  const counts = {}; all.forEach(s => { counts[s.weather] = (counts[s.weather] || 0) + 1; });
  // Réglages d'affichage rangés dans le menu « Affichage » : le nombre de ceux qui s'écartent de la valeur par défaut est signalé sur le bouton.
  const dispCount = [S.typeFilter, S.sort && S.sort !== 'jira', S.group, S.byEpic].filter(Boolean).length;
  $('#main').innerHTML = `
    ${(a.warnings || []).map(w => `<div class="banner cfg">⚠️ ${esc(w)}</div>`).join('')}

    <div class="summary sprint-summary">
      <div class="card wx-card"><h3>Météo</h3>
        <div class="wx-body"><div class="wx-team"><div class="wx-cap">Moyenne de l'équipe</div>${teamCardHTML(a.team)}</div><div class="wx-counts"><div class="wx-cap">Sujets en cours (${all.length}) par météo</div>${countsHTML(counts)}</div></div></div>
      <div class="card photo-card"><h3>Photo du jour</h3>${a.photoTodayId
        ? `<div class="photo-body"><button class="thumb" id="photoThumb" title="Afficher la photo du jour en plein écran" aria-label="Afficher la photo du jour en plein écran"><span class="muted small">⏳ Chargement…</span></button>
          <p class="muted small">✓ Prise aujourd'hui · cliquez pour l'agrandir. Vous pouvez la reprendre si besoin.</p></div>`
        : `<p class="muted" style="margin:8px 0 0">${S.state.weekend ? 'Pas de photo le week-end.' : 'Pas encore prise : cliquez sur « Photo du jour » à la fin du daily.'}</p>`}</div>
    </div>
    ${a.burndown ? `<div class="card" style="margin-bottom:16px"><h3>Burndown du sprint</h3>${burndownHTML(a.burndown, a.velocity)}</div>` : ''}
    ${a.throughput ? `<div class="card" style="margin-bottom:16px"><h3>Débit de l'équipe</h3>${throughputHTML(a.throughput)}</div>` : ''}
    ${a.wip ? wipHTML(a.wip) : ''}
    ${a.cycle ? `<div class="card" style="margin-bottom:16px"><h3>Cycle time</h3>${cycleHTML(a.cycle)}</div>` : ''}
    ${boardFollowHTML(a, today)}
    <div class="card">
      <div class="row" style="margin-bottom:10px">
        <h2>${isKanban() ? 'Tickets du board' : 'Sujets du sprint'}</h2><span class="muted small">(${list.length})</span>
        ${hidden ? `<button class="btn link small" id="typesBtn3" title="Types de tickets non affichés : cliquez pour les choisir">${hidden} ticket(s) masqué(s) : ${hiddenTypes.map(t => esc(t.name)).join(', ')}</button>` : ''}
        ${out ? `<button class="btn link small" id="toggleOut" title="Tickets retirés du ${isKanban() ? 'board' : 'sprint'} dans Jira : ils restent dans l'historique">${S.showOut ? 'Masquer' : 'Afficher'} les ${out} ticket(s) sortis du ${isKanban() ? 'board' : 'sprint'}</button>` : ''}
        ${closed ? `<button class="btn link small" id="toggleClosed" title="Tickets au statut « Terminé(e) » ou « Ignoré » dans Jira">${S.showClosed ? 'Masquer' : 'Afficher'} les ${closed} ticket(s) terminé(s) ou ignoré(s) dans Jira</button>` : ''}
        <span class="spacer"></span>
        <select id="filter" style="width:auto" aria-label="Filtrer">
          <option value="">Toutes les météos</option>
          ${ORDER.map(w => `<option value="${w}" ${S.filter === w ? 'selected' : ''}>${W[w].i} ${W[w].l}</option>`).join('')}
          <option value="alerte" ${S.filter === 'alerte' ? 'selected' : ''}>⚠️ Avec alerte</option>
        </select>
        <select id="statusFilter" style="width:auto" aria-label="Filtrer par statut Jira">
          <option value="">Tous les statuts</option>
          ${statuses.map(st => `<option value="${esc(st.name)}" ${S.statusFilter === st.name ? 'selected' : ''}>${esc(st.name)} (${st.count})</option>`).join('')}
          ${S.statusFilter && !statuses.some(st => st.name === S.statusFilter) ? `<option value="${esc(S.statusFilter)}" selected>${esc(S.statusFilter)} (0)</option>` : ''}
        </select>
        <details class="disp" id="dispMenu" ${S.dispOpen ? 'open' : ''}>
          <summary class="btn" title="Type, tri et regroupement du tableau">Affichage${dispCount ? ` <span class="chip">${dispCount}</span>` : ''}</summary>
          <div class="disp-pop">
            <select id="typeFilter" style="width:auto" aria-label="Filtrer par type">
                  <option value="">Tous les types affichés</option>
                  <option value="us" ${S.typeFilter === 'us' ? 'selected' : ''}>📘 User stories</option>
                  <option value="bug" ${S.typeFilter === 'bug' ? 'selected' : ''}>🐞 Bugs</option>
                </select>
                <select id="sortSel" style="width:auto" aria-label="Classer le tableau">
                  <option value="jira" ${S.sort === 'jira' ? 'selected' : ''}>Tri : ordre Jira (priorité)</option>
                  <option value="meteo" ${S.sort === 'meteo' ? 'selected' : ''}>Tri : météo (plus grave d'abord)</option>
                  <option value="us" ${S.sort === 'us' ? 'selected' : ''}>Tri : US puis bugs ↓</option>
                  <option value="bug" ${S.sort === 'bug' ? 'selected' : ''}>Tri : bugs puis US ↓</option>
                </select>
                <label class="row small" style="gap:4px" title="Regrouper les sujets par statut Jira, dans l'ordre du flux"><input type="checkbox" id="groupChk" ${S.group ? 'checked' : ''}> Par statut</label>
                <label class="row small" style="gap:4px" title="Ranger les tickets sous leur epic"><input type="checkbox" id="epicChk" ${S.byEpic ? 'checked' : ''}> Par epic</label>
          </div>
        </details>
        <button class="btn cfg" id="typesBtn" title="Types de tickets Jira affichés">${ico('tag')}${typesLabel(a)}</button>
        <button class="btn" id="addSubject">${ico('plus')}Sujet</button>
      </div>
      ${suggestionsHTML(suggestions(a), lateEpics(a))}
      ${list.length ? `<table class="subjects"><thead><tr>
        <th style="width:180px">Météo</th><th>Sujet</th><th>Responsable</th><th style="width:90px">Story points</th><th>Date cible</th><th></th>
      </tr></thead><tbody>${rowsHTML(list, a, today)}</tbody></table>`
      : emptyBoardHTML(a)}
    </div>
    <div class="card" style="margin-top:16px">
      <h3>Points clés du daily</h3>
      <p class="muted small" style="margin:4px 0 8px">Décisions, blocages, actions : repris dans la synthèse du jour.</p>
      <textarea id="kp" rows="4" placeholder="- Décision : …&#10;- Blocage : …&#10;- Action : …">${esc(a.daily.keyPoints)}</textarea>
    </div>`;

  $('#dispMenu').addEventListener('toggle', e => { S.dispOpen = e.target.open; });
  document.removeEventListener('click', boardDispOutside); document.addEventListener('click', boardDispOutside);
  $('#filter').addEventListener('change', e => { S.filter = e.target.value; renderBoard(); });
  $('#statusFilter').addEventListener('change', e => { S.statusFilter = e.target.value; renderBoard(); });
  $('#epicChk').addEventListener('change', e => { S.byEpic = e.target.checked; savePref('parEpic', S.byEpic ? '1' : ''); renderBoard(); });
  $$('tr[data-epic]').forEach(tr => tr.addEventListener('click', e => {
    if (e.target.closest('a')) return;
    toggleCollapsed(tr.dataset.epic); renderBoard();
  }));
  $('#groupChk').addEventListener('change', e => { S.group = e.target.checked; savePref('groupe', S.group ? '1' : ''); renderBoard(); });
  $('#typeFilter').addEventListener('change', e => { S.typeFilter = e.target.value; savePref('typeFilter', S.typeFilter); renderBoard(); });
  $('#sortSel').addEventListener('change', e => { S.sort = e.target.value; savePref('tri', S.sort); renderBoard(); });
  $('#addSubject').addEventListener('click', newSubject);
  $$('[data-sug]').forEach(li => {
    const s = a.subjects.find(x => x.id === li.dataset.sug);
    $('[data-sug-alert]', li).addEventListener('click', () => run(async () => {
      await api('POST', `/subjects/${s.id}/alerts`, { reason: stallReason(s), raisedBy: 'Halo (suggestion Jira)' });
      toast('Alerte enregistrée.'); await load();
    }));
    $('[data-sug-ignore]', li).addEventListener('click', () => { savePref('ignore.' + S.state.today, JSON.stringify([...ignoredToday(), s.id])); renderBoard(); });
  });
  $$('[data-sug-epic]').forEach(li => $('[data-sug-ignore]', li).addEventListener('click', () => {
    savePref('ignore.' + S.state.today, JSON.stringify([...ignoredToday(), 'epic:' + li.dataset.sugEpic])); renderBoard();
  }));
  if (a.photoTodayId) photoThumb(a.photoTodayId);
  $('#toggleClosed')?.addEventListener('click', () => { S.showClosed = !S.showClosed; renderBoard(); });
  $('#toggleOut')?.addEventListener('click', () => { S.showOut = !S.showOut; renderBoard(); });
  $('#typesBtn').addEventListener('click', chooseTypes);
  $('#typesBtn2')?.addEventListener('click', chooseTypes);
  $('#clearFilters')?.addEventListener('click', () => { S.filter = ''; S.typeFilter = ''; S.statusFilter = ''; savePref('typeFilter', ''); render(); });
  $('#emptySync')?.addEventListener('click', () => doSync(false));
  $('#emptyAdd')?.addEventListener('click', () => $('#addSubject').click());
  $('#typesBtn3')?.addEventListener('click', chooseTypes);
  bindBoardFollow();
  let kpTimer;
  $('#kp').addEventListener('input', e => {
    clearTimeout(kpTimer);
    const text = e.target.value;
    kpTimer = setTimeout(() => run(async () => { await api('PUT', '/keypoints', { text }); a.daily.keyPoints = text; }), 600);
  });
  $$('tr[data-id]').forEach(tr => {
    const s = a.subjects.find(x => x.id === tr.dataset.id);
    $$('.wpicker button', tr).forEach(b => b.addEventListener('click', () => setWeather(s, b.dataset.w)));
    $('[data-detail]', tr).addEventListener('click', () => subjectDetail(s.id));
    // Ligne d'un ticket parent : un clic hors des champs et boutons de saisie déplie ou replie ses sous-tâches.
    if (tr.dataset.key) tr.addEventListener('click', e => {
      if (e.target.closest('textarea, input, select, a, .wpicker, [data-detail]')) return;
      toggleCollapsed(tr.dataset.key); renderBoard();
    });
  });
}

function typesLabel(a) {
  const shown = a.issueTypes.filter(t => t.shown).map(t => t.name);
  if (!a.typesCustom) return 'Stories et bugs';
  return shown.length ? shown.join(', ') : 'Aucun type';
}

function chooseTypes() {
  const a = active();
  const types = a.issueTypes;
  const m = modal(`<h2>Types de tickets affichés</h2>
    <p class="muted small">Par défaut, seuls les <b>user stories</b> et les <b>bugs</b> sont affichés sur le tableau et dans la photo du jour. Les sujets créés à la main restent toujours visibles.</p>
    ${types.length ? `<div class="grid" style="gap:8px;margin:12px 0">${types.map(t => `<label class="row"><input type="checkbox" value="${esc(t.name)}" ${t.shown ? 'checked' : ''}> ${esc(t.name)} <span class="muted small">(${t.count} dans ce sprint)</span></label>`).join('')}</div>`
      : '<p class="muted">Aucun ticket Jira dans ce sprint pour l\'instant.</p>'}
    <div class="actions"><button class="btn" id="tDefault">Revenir aux stories et bugs</button><span class="spacer"></span><button class="btn" data-close>Annuler</button><button class="btn primary" id="tOk">Appliquer</button></div>`);
  $('#tDefault', m.el).addEventListener('click', () => run(async () => { await api('PUT', '/issuetypes', { types: [] }); m.close(); await load(); }));
  $('#tOk', m.el).addEventListener('click', () => run(async () => {
    const sel = $$('input[type=checkbox]', m.el).filter(i => i.checked).map(i => i.value);
    if (!sel.length) return toast('Cochez au moins un type.', true);
    await api('PUT', '/issuetypes', { types: sel }); m.close(); await load();
  }));
}

// Lignes du tableau : regroupées par statut Jira si demandé ; les sous-tâches sont décalées sous leur parent.
// Les tickets sortis du sprint, quand ils sont affichés, forment un bloc à part en fin de tableau.
function rowsHTML(list, a, today) {
  const out = list.filter(s => s.status === 'hors_sprint');
  const rest = list.filter(s => s.status !== 'hors_sprint');
  return sprintRowsHTML(rest, a, today) + (out.length
    ? `<tr class="group out"><td colspan="6">↪ Sortis du sprint <span class="muted small">(${out.length}) · retirés du sprint dans Jira, conservés dans l'historique</span></td></tr>${nestChildren(out).map(s => subjectRow(s, a, today, false)).join('')}`
    : '');
}

// Tickets dont les sous-tâches sont repliées, mémorisés dans le navigateur.
// `store` : 'replies' pour le tableau, 'repliesHist' pour l'historique.
function collapsedKeys(store = 'replies') { try { return new Set(JSON.parse(pref(store, '[]'))); } catch (e) { return new Set(); } }
function toggleCollapsed(key, store = 'replies') {
  const c = collapsedKeys(store);
  c.has(key) ? c.delete(key) : c.add(key);
  savePref(store, JSON.stringify([...c]));
}

function sprintRowsHTML(list, a, today) {
  const collapsed = collapsedKeys();
  // Une sous-tâche est masquée si l'un de ses ancêtres présents dans le groupe est replié.
  const hiddenUnder = (s, group) => {
    for (let p = group.find(x => x.jiraKey === s.jiraParent); p; p = group.find(x => x.jiraKey === p.jiraParent)) if (collapsed.has(p.jiraKey)) return true;
    return false;
  };
  const row = (s, group, inEpic = false) => {
    if (s.jiraParent && hiddenUnder(s, group)) return '';
    const kids = s.jiraKey ? group.filter(x => x.jiraParent === s.jiraKey).length : 0;
    return subjectRow(s, a, today, !!s.jiraParent && group.some(p => p.jiraKey === s.jiraParent), kids, collapsed.has(s.jiraKey), inEpic);
  };
  const byKey = new Map(a.subjects.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const rows = group => epicRowsHTML(nestChildren(group), group, byKey, collapsed, row, a);
  if (!S.group) return rows(list);
  const inList = new Map(list.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const placed = list.map(s => ({ ...s, jiraStatus: placingStatus(s, inList) }));
  const groups = statusList(placed).map(st => ({ name: st.name, items: list.filter((s, i) => placed[i].jiraStatus === st.name) }));
  const none = list.filter(s => !s.jiraStatus);
  if (none.length) groups.push({ name: 'Sans statut Jira (sujets manuels)', items: none });
  return groups.map(g => `<tr class="group"><td colspan="6">${esc(g.name)} <span class="muted small">(${g.items.length})</span></td></tr>` + rows(g.items)).join('');
}

function subjectRow(s, a, today, child = false, kids = 0, folded = false, inEpic = false) {
  const prev = a.prevWeather[s.id];
  const worse = prev && GRAV[s.weather] < GRAV[prev];
  const open = (s.alerts || []).filter(x => !x.resolvedAt);
  const done = isDone(s);
  const late = !done && s.targetDate && s.targetDate < today;
  const shift = s.initialTargetDate && s.targetDate !== s.initialTargetDate ? daysBetween(s.initialTargetDate, s.targetDate) : 0;
  return `<tr data-id="${s.id}" class="${worse && !done ? 'worse' : ''}${done ? ' done' : ''}${child ? ' child' : ''}${s.status === 'hors_sprint' ? ' out' : ''}${kids ? ' parent' : ''}${inEpic ? ' in-epic' : ''}"${kids ? ` data-key="${esc(s.jiraKey)}" title="Cliquez sur la ligne pour ${folded ? 'déplier' : 'replier'} les sous-tâches"` : ''}>
    <td><div class="wpicker" role="group" aria-label="Météo du sujet">${ORDER.map(w =>
      `<button data-w="${w}" class="${s.weather === w ? 'on' : ''}" title="${W[w].l} : ${W[w].sujet}" aria-label="${W[w].l}" aria-pressed="${s.weather === w}">${W[w].i}</button>`).join('')}</div>
      <div class="wlabel">${W[s.weather].l}${s.weatherComment ? ' · ' + esc(s.weatherComment) : ''}</div>
      ${worse ? `<span class="chip worse" title="Météo à la dernière photo : ${W[prev].l}">↘ en baisse depuis ${W[prev].i}</span>` : ''}</td>
    <td class="title">${child ? '<span class="muted" title="Sous-tâche de ' + esc(s.jiraParent) + '">↳ </span>' : ''}${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType, s.jiraUrl) : '<span class="chip">Manuel</span>'}
      <div class="stitle">${esc(s.title)}</div>
      ${kids ? `<button class="btn link small fold" aria-expanded="${!folded}">${folded ? '▸' : '▾'} ${kids} sous-tâche(s)${folded ? ' masquée(s)' : ''}</button>` : ''}
      <div class="row" style="margin-top:4px;gap:4px">
        ${done ? (s.doneByParent ? '<span class="chip done" title="Considérée terminée car son ticket parent est terminé, même si elle est restée ouverte dans Jira">✓ Terminé (parent terminé)</span>' : doneChip(s.jiraStatus)) : ''}
        ${typeChip(s.jiraType)}
        ${s.jiraStatus ? `<span class="chip">${esc(s.jiraStatus)}</span>` : ''}
        ${s.status === 'hors_sprint' ? `<span class="chip out">↪ Sorti du ${isKanban() ? 'board' : 'sprint'}</span>` : ''}
        ${s.jiraEpic && !inEpic ? `<span class="chip epic" title="Epic ${esc(s.jiraEpic.key)}">⚡ ${esc(s.jiraEpic.key)} · ${esc(s.jiraEpic.summary)}</span>` : ''}
        ${s.jiraFlagged && !done ? '<span class="chip alert" title="Ticket signalé (drapeau) dans Jira">🚩 Signalé</span>' : ''}
        ${s.move ? `<span class="chip move" title="${s.move.count > 1 ? s.move.count + ' changements de statut, dernier' : 'Changement de statut'} le ${fmtTime(s.move.at)} — depuis ${a.moveRef ? 'le ' + fmtTime(a.moveRef) : 'le dernier daily'}">🔀 ${esc(s.move.from)} → ${esc(s.move.to)}</span>` : ''}
        ${s.ageDays != null ? `<span class="chip${a.wip && a.wip.limit && s.ageDays > a.wip.limit.days ? ' worse' : ''}" title="Travail commencé le ${fmtDate(s.jiraStartedAt || s.jiraStatusSince)} (premier passage « en cours » dans Jira), jours ouvrés">🕒 en cours depuis ${s.ageDays} j</span>` : ''}
        ${s.stalledDays ? `<span class="chip worse" title="Statut inchangé depuis le ${fmtDate(s.jiraStatusSince)}">⏳ ${esc(s.jiraStatus)} depuis ${s.stalledDays} j</span>` : ''}
        ${open.length ? `<span class="chip alert">⚠️ ${open.length} alerte(s)</span>` : ''}
      </div></td>
    <td>${esc(s.owner) || '<span class="muted">—</span>'}</td>
    <td class="pts">${s.jiraPoints != null ? esc(String(s.jiraPoints)) : '<span class="muted">—</span>'}</td>
    <td>${fmtDate(s.targetDate)}
      ${late ? '<div><span class="chip late">Date dépassée</span></div>' : ''}
      ${s.revisions?.length ? `<div><span class="chip" title="Date initiale : ${fmtDate(s.initialTargetDate)}">📅 révisée ${s.revisions.length}× (${shift > 0 ? '+' : ''}${shift} j)</span></div>` : ''}</td>
    <td><button class="btn link" data-detail>Détails</button></td>
  </tr>`;
}

async function setWeather(s, w) {
  if (s.weather === w) return;
  let comment;
  if (w === 'brouillard' || w === 'orage') {
    comment = await new Promise(resolve => {
      let done = false;
      const m = modal(`<h2>${W[w].i} Passer « ${esc(s.title)} » en ${W[w].l}</h2>
        <label class="field"><span>Commentaire obligatoire : que se passe-t-il ?</span><textarea id="wc">${esc(s.weatherComment)}</textarea></label>
        <div class="actions"><button class="btn" data-close>Annuler</button><button class="btn primary" id="wok">Enregistrer</button></div>`,
        { onClose: () => { if (!done) resolve(null); } });
      $('#wok', m.el).addEventListener('click', () => {
        const v = $('#wc', m.el).value.trim();
        if (!v) return toast('Le commentaire est obligatoire.', true);
        done = true; m.close(); resolve(v);
      });
    });
    if (comment == null) return;
  }
  await run(async () => {
    await api('PUT', `/subjects/${s.id}`, comment != null ? { weather: w, weatherComment: comment } : { weather: w });
    await load();
  });
}

function newSubject() {
  const m = modal(`<h2>Nouveau sujet</h2><form id="nf">
    <label class="field"><span>Titre</span><input type="text" name="title" required></label>
    <div class="row"><label class="field" style="flex:1"><span>Date cible</span><input type="date" name="targetDate" min="${S.state.today}" required></label>
    <label class="field" style="flex:1"><span>Responsable</span><input type="text" name="owner" list="mlist"></label></div>
    <datalist id="mlist">${active().members.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary">Créer</button></div></form>`);
  $('#nf', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    run(async () => {
      await api('POST', '/subjects', { title: f.title.value, targetDate: f.targetDate.value, owner: f.owner.value });
      m.close(); await refresh();
    });
  });
}

// Palette de commandes : trouver un sujet par clé Jira ou par titre (ouvre sa fiche sur le tableau).
paletteRegister(() => active().subjects.filter(s => s.status !== 'archive').map(s => ({ id: 'subject-' + s.id, label: `${s.jiraKey ? s.jiraKey + ' · ' : ''}${s.title || ''}`, group: 'Sujet', keywords: `${s.jiraKey || ''} sujet ticket`,
  run: () => { S.view = 'board'; render(); return subjectDetail(s.id); } })));

async function subjectDetail(id) {
  const a = active();
  const s = a.subjects.find(x => x.id === id);
  if (!s) return;
  let photos = [];
  try { photos = await api('GET', '/photos'); } catch (e) { /* frise indisponible */ }
  const sprintId = a.sprint ? a.sprint.id : null;
  const frise = photos.filter(p => p.sprintId === sprintId).map(p => ({ d: p.date, w: (p.subjects || []).find(x => x.id === id)?.weather }));
  const open = (s.alerts || []).filter(x => !x.resolvedAt);
  const closed = (s.alerts || []).filter(x => x.resolvedAt);
  const m = modal(`
    <h2>${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType, s.jiraUrl) + ' ' : ''}${esc(s.title)}</h2>
    <form id="sf">
      ${s.jiraKey ? '' : `<label class="field"><span>Titre</span><input type="text" name="title" value="${esc(s.title)}"></label>`}
      <label class="field"><span>Responsable</span><input type="text" name="owner" value="${esc(s.owner)}" list="mlist2"></label>
      <datalist id="mlist2">${a.members.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>
      <label class="field"><span>Commentaire météo (${wtag(s.weather)})</span><input type="text" name="weatherComment" value="${esc(s.weatherComment)}"></label>
      <div class="actions" style="margin-top:0"><button class="btn primary">Enregistrer</button></div>
    </form>
    <h3>Frise météo du sprint</h3>
    <div class="row" style="margin:6px 0 14px">${frise.length ? frise.map(f => `<span class="chip" title="${f.w ? W[f.w].l : 'Absent de la photo'}">${fmtShort(f.d)} ${f.w ? W[f.w].i : '·'}</span>`).join('') : '<span class="muted small">Aucune photo pour l\'instant.</span>'}</div>

    <h3>Date cible : ${fmtDate(s.targetDate)} <span class="muted small">(initiale : ${fmtDate(s.initialTargetDate)}, ${s.revisions?.length || 0} révision(s))</span></h3>
    ${(s.revisions || []).length ? `<ul class="small">${s.revisions.map(r => `<li>${fmtTime(r.at)} : ${fmtDate(r.from)} → ${fmtDate(r.to)} — ${esc(r.reason)}${r.requestedBy ? ` (demandé par ${esc(r.requestedBy)})` : ''}</li>`).join('')}</ul>` : ''}
    <form id="rf" class="row" style="margin:8px 0 16px;align-items:flex-end">
      <label class="field" style="margin:0"><span>Nouvelle date</span><input type="date" name="date" required></label>
      <label class="field" style="margin:0;flex:2"><span>Justification</span><input type="text" name="reason" required></label>
      <label class="field" style="margin:0;flex:1"><span>Demandée par</span><input type="text" name="requestedBy" list="mlist2"></label>
      <button class="btn">Réviser la date</button>
    </form>

    <h3>Alertes</h3>
    ${open.length ? `<ul>${open.map(x => `<li>⚠️ ${esc(x.reason)} <span class="muted small">— remontée par ${esc(x.raisedBy)} le ${fmtTime(x.createdAt)}</span> <button class="btn link" data-resolve="${x.id}">Résoudre</button></li>`).join('')}</ul>` : '<p class="muted small">Aucune alerte ouverte.</p>'}
    ${closed.length ? `<details><summary class="muted small">${closed.length} alerte(s) résolue(s)</summary><ul class="small">${closed.map(x => `<li>✅ ${esc(x.reason)} — ${esc(x.resolution || 'résolue')} (${fmtTime(x.resolvedAt)})</li>`).join('')}</ul></details>` : ''}
    <form id="af" class="row" style="margin:8px 0 16px;align-items:flex-end">
      <label class="field" style="margin:0;flex:2"><span>Motif de l'alerte</span><input type="text" name="reason" required></label>
      <label class="field" style="margin:0;flex:1"><span>Remontée par</span><input type="text" name="raisedBy" list="mlist2" required></label>
      <button class="btn">Lever une alerte</button>
    </form>

    ${(s.history || []).length ? `<details><summary class="muted small">Journal des modifications</summary><ul class="small">${s.history.slice(-30).reverse().map(h => `<li>${fmtTime(h.at)} · ${esc(h.field)} : ${esc(h.from) || '∅'} → ${esc(h.to) || '∅'}</li>`).join('')}</ul></details>` : ''}
    <div class="actions">
      ${s.status === 'termine' ? `<button class="btn" data-status="actif">${ico('reset')}Réactiver</button>` : `<button class="btn" data-status="termine">${ico('check')}Marquer terminé</button>`}
      ${s.jiraDone ? (isIgnored(s.jiraStatus) ? '<span class="chip ignored">⊘ Ignoré dans Jira</span>' : '<span class="chip done" title="Statut de la catégorie « Terminé » dans Jira">✓ Terminé dans Jira</span>') : ''}
      ${s.jiraKey ? '' : '<button class="btn danger" data-status="archive">Archiver</button>'}
      <span class="spacer"></span><button class="btn" data-close>Fermer</button>
    </div>`, { wide: true, onClose: refresh });

  const reopen = async () => { m.close(); };
  $('#sf', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const body = { owner: f.owner.value, weatherComment: f.weatherComment.value };
    if (f.title) body.title = f.title.value;
    run(async () => { await api('PUT', `/subjects/${id}`, body); toast('Sujet enregistré.'); });
  });
  $('#rf', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    run(async () => { await api('POST', `/subjects/${id}/revise`, { date: f.date.value, reason: f.reason.value, requestedBy: f.requestedBy.value }); toast('Date révisée.'); await load(); reopen(); subjectDetail(id); });
  });
  $('#af', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    run(async () => { await api('POST', `/subjects/${id}/alerts`, { reason: f.reason.value, raisedBy: f.raisedBy.value }); toast('Alerte enregistrée.'); await load(); reopen(); subjectDetail(id); });
  });
  $$('[data-resolve]', m.el).forEach(b => b.addEventListener('click', async () => {
    const comment = await promptBox('Résoudre l’alerte', 'Comment l’alerte a-t-elle été résolue ?', '', 'Résoudre');
    if (comment === null) return;
    run(async () => { await api('POST', `/subjects/${id}/alerts/${b.dataset.resolve}/resolve`, { comment }); await load(); reopen(); subjectDetail(id); });
  }));
  $$('[data-status]', m.el).forEach(b => b.addEventListener('click', () => run(async () => {
    await api('POST', `/subjects/${id}/status`, { status: b.dataset.status }); m.close();
  })));
}

