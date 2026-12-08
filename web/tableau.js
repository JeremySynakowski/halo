'use strict';

// Écran Tableau : liste et filtres des sujets, tickets qui n'avancent plus, lignes d'épics et prévisions, création d'un sujet.
// Utilise le socle (esc, modal, ico…) et app.js (S, api, active, render…) au moment des appels, jamais au chargement.

// ---------- Tableau ----------
// Catégorie de ticket : 'us', 'bug', ou 'autre' (types ajoutés à la main, sujets manuels).
function kind(s) { const k = ticketKind(s.jiraType); return k === 'us' || k === 'bug' ? k : 'autre'; }
function keyNum(s) { const m = /-(\d+)$/.exec(s.jiraKey || ''); return m ? Number(m[1]) : 0; }

// Ordre de priorité Jira (Rank du board) ; les sujets sans rang (créés à la main) viennent ensuite.
function byJiraRank(x, y) {
  const rx = x.rank ?? Infinity, ry = y.rank ?? Infinity;
  return rx !== ry ? rx - ry : x.title.localeCompare(y.title);
}

// Terminé dans l'outil ou dans Jira (statut de la catégorie « Terminé »).
function isDone(s) { return s.status === 'termine' || !!s.jiraDone || !!s.done || !!s.doneByParent; }
// Un ticket clos au statut Jira « Ignoré » s'affiche « Ignoré » ; sinon « Terminé ».
function isIgnored(status) { return /ignor/i.test(status || ''); }
function doneChip(status) { return isIgnored(status) ? '<span class="chip ignored">⊘ Ignoré</span>' : '<span class="chip done">✓ Terminé</span>'; }
const OUT_TAG = '<span class="done-tag out" title="Ticket retiré du sprint dans Jira">↪ Sorti du sprint</span>';
function doneTag(status) { return isIgnored(status) ? '<span class="done-tag ignored">⊘ Ignoré</span>' : '<span class="done-tag">✓ Terminé</span>'; }

// Ticket clos dans Jira : statut « Terminé(e) » ou « Ignoré », ou tout statut de la catégorie « Terminé ».
// Ces sujets sont masqués du tableau (ils restent dans l'historique).
// Une sous-tâche dont le ticket parent est terminé l'est aussi (doneByParent), même restée ouverte dans Jira.
function closedInJira(s) { return !!s.jiraDone || !!s.doneByParent || /termin|ignor/i.test(s.jiraStatus || ''); }

// Sujets du tableau avant les filtres de météo, de statut et de type.
// Les tickets clos dans Jira et ceux sortis du sprint sont masqués tant qu'on ne demande pas à les voir.
function boardSubjects(a) {
  return a.subjects.filter(s => (s.status === 'actif' || s.status === 'termine' || (s.status === 'hors_sprint' && S.showOut))
    && (S.showClosed || !closedInJira(s)));
}

// Statuts Jira dans l'ordre du flux : à faire, en cours, terminé (catégorie Jira), puis par nom.
const CAT_ORDER = { new: 0, indeterminate: 1, done: 2 };
function statusList(subjects) {
  const m = new Map();
  for (const s of subjects) {
    if (!s.jiraStatus) continue;
    const e = m.get(s.jiraStatus) || { name: s.jiraStatus, cat: CAT_ORDER[s.jiraStatusCategory] ?? (closedInJira(s) ? 2 : 1), count: 0 };
    e.count++;
    m.set(s.jiraStatus, e);
  }
  return [...m.values()].sort((x, y) => (x.cat - y.cat) || x.name.localeCompare(y.name));
}

// Place chaque sous-tâche juste sous son ticket parent lorsque celui-ci est dans la liste.
function nestChildren(list) {
  const keys = new Set(list.map(s => s.jiraKey).filter(Boolean));
  const kids = new Map();
  const top = [];
  for (const s of list) {
    if (s.jiraParent && keys.has(s.jiraParent)) kids.set(s.jiraParent, [...(kids.get(s.jiraParent) || []), s]);
    else top.push(s);
  }
  const out = [];
  const add = s => { out.push(s); for (const k of kids.get(s.jiraKey) || []) add(k); };
  top.forEach(add);
  return out;
}

function visibleSubjects(a) {
  return nestChildren(sortSubjects(filterSubjects(a)));
}

// Statut qui place un sujet : celui de son ancêtre le plus haut présent dans la liste, pour qu'une sous-tâche
// suive son ticket parent dans le filtre et le regroupement par statut, quel que soit son propre statut.
function placingStatus(s, byKey) {
  let x = s;
  for (let i = 0; i < 5 && x.jiraParent && byKey.has(x.jiraParent); i++) x = byKey.get(x.jiraParent);
  return x.jiraStatus;
}

function filterSubjects(a) {
  let list = boardSubjects(a);
  if (S.statusFilter) {
    const byKey = new Map(list.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
    list = list.filter(s => placingStatus(s, byKey) === S.statusFilter);
  }
  if (S.filter === 'alerte') list = list.filter(s => (s.alerts || []).some(x => !x.resolvedAt));
  else if (S.filter) list = list.filter(s => s.weather === S.filter);
  if (S.typeFilter) list = list.filter(s => kind(s) === S.typeFilter);
  return list;
}

function sortSubjects(list) {
  const byWeather = (x, y) => (isDone(x) - isDone(y)) || (GRAV[x.weather] - GRAV[y.weather]) || (x.status === 'hors_sprint') - (y.status === 'hors_sprint') || x.title.localeCompare(y.title);
  if (S.sort === 'meteo') return list.sort(byWeather);
  if (S.sort === 'jira') return list.sort(byJiraRank);
  // Classement par type : le type choisi en premier, puis les autres ; dans chaque groupe, du ticket le plus récent au plus ancien.
  const rank = S.sort === 'bug' ? { bug: 0, us: 1, autre: 2 } : { us: 0, bug: 1, autre: 2 };
  return list.sort((x, y) => (rank[kind(x)] - rank[kind(y)]) || (keyNum(y) - keyNum(x)) || byWeather(x, y));
}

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

// ---------- Tickets qui n'avancent plus ----------
// Motif d'alerte suggéré pour un ticket signalé dans Jira ou qui stagne dans un statut « en cours ».
function stallReason(s) {
  const r = [];
  if (s.jiraFlagged) r.push('Signalé (drapeau) dans Jira');
  if (s.stalledDays) r.push(`En « ${s.jiraStatus} » depuis ${s.stalledDays} jour(s) ouvré(s)`);
  return r.join(' · ');
}
// Suggestions écartées pour la journée, mémorisées dans le navigateur.
function ignoredToday() { try { return JSON.parse(pref('ignore.' + S.state.today, '[]')); } catch (e) { return []; } }
function suggestions(a) {
  const ignored = ignoredToday();
  return a.subjects.filter(s => s.status === 'actif' && !isDone(s) && !closedInJira(s) && stallReason(s)
    && !(s.alerts || []).some(x => !x.resolvedAt) && !ignored.includes(s.id));
}
// Epics du tableau en retard prévisible sur leur échéance, non écartées aujourd'hui.
function lateEpics(a) {
  const ignored = ignoredToday();
  const byKey = new Map(a.subjects.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const epics = new Map();
  for (const s of a.subjects) {
    const e = s.status === 'actif' && epicOf(s, byKey);
    if (e && (a.epicProgress || {})[e.key]?.delay && !ignored.includes('epic:' + e.key)) epics.set(e.key, e);
  }
  return [...epics.values()].map(e => ({ ...e, delay: a.epicProgress[e.key].delay }));
}
function suggestionsHTML(list, epics = []) {
  if (!list.length && !epics.length) return '';
  return `<div class="banner suggest"><b>${ico('idea')} À évoquer au daily</b>
    ${list.length ? `<div class="small" style="margin-top:4px">${list.length} ticket(s) n'avancent plus — créez une alerte si besoin :</div>
    <ul>${list.map(s => `<li data-sug="${s.id}">${keyBadge(s.jiraKey, s.jiraType, s.jiraUrl)} ${esc(s.title)} <span class="muted small">· ${esc(stallReason(s))}</span>
      <button class="btn small" data-sug-alert>${ico('warn')}Créer l'alerte</button><button class="btn link small" data-sug-ignore>Ignorer aujourd'hui</button></li>`).join('')}</ul>` : ''}
    ${epics.length ? `<div class="small" style="margin-top:6px">${epics.length} epic(s) en retard prévisible sur leur échéance :</div>
    <ul>${epics.map(e => `<li data-sug-epic="${esc(e.key)}">${keyBadge(e.key, 'Epic', e.url)} ${esc(e.summary)} <span class="muted small">· ${esc(delayText(e.delay, true))}</span>
      <button class="btn link small" data-sug-ignore>Ignorer aujourd'hui</button></li>`).join('')}</ul>` : ''}</div>`;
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

// Météo d'une epic : la plus grave de ses tickets en cours (sous-tâches exclues), suivie entre parenthèses de la
// répartition de ses tickets, de la plus grave à la plus clémente pour que la cause se lise en premier.
// `done(s)` dit si un ticket est clos ; sans ticket en cours, l'epic est marquée terminée.
function epicWeatherHTML(items, done = isDone) {
  const open = items.filter(s => !done(s) && ticketKind(s.jiraType) !== 'subtask' && W[s.weather]);
  if (!open.length) return items.length ? '<span class="epic-w" title="Tous les tickets de l\'epic sont terminés">✅</span>' : '';
  const worst = open.reduce((w, s) => (GRAV[s.weather] < GRAV[w] ? s.weather : w), 'soleil');
  const counts = {}; open.forEach(s => { counts[s.weather] = (counts[s.weather] || 0) + 1; });
  return `<span class="epic-w" title="Météo de l'epic : la plus grave de ses ${open.length} ticket(s) en cours">${W[worst].i} ${W[worst].l}</span>
    <span class="epic-dist" title="Répartition des tickets en cours">(${[...ORDER].reverse().filter(w => counts[w]).map(w => `${W[w].i} ${counts[w]}`).join(' · ')})</span>`;
}
// Version courte (icône seule) pour les cellules jour par jour de l'historique.
function epicWeatherIcon(items) {
  const open = items.filter(s => !s.done && W[s.weather]);
  if (!open.length) return '<span title="Tous les tickets de l\'epic sont terminés">✅</span>';
  const worst = open.reduce((w, s) => (GRAV[s.weather] < GRAV[w] ? s.weather : w), 'soleil');
  return `<span title="Epic : ${W[worst].l} (la plus grave de ${open.length} ticket(s))">${W[worst].i}</span>`;
}

// Barre d'avancement d'une epic : US, bugs et enablers terminés / US, bugs et enablers de l'epic dans Jira (tous sprints
// confondus ; tâches et sous-tâches exclues) ; à défaut, parmi ceux du sprint. Le pourcentage s'affiche au survol.
function epicProgressHTML(key, a) {
  const jira = (a.epicProgress || {})[key];
  // Repli : tous les tickets du sprint rattachés à l'epic, y compris les terminés masqués du tableau.
  const byKey = new Map(a.subjects.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const open = a.subjects.filter(s => s.status !== 'archive' && ['us', 'bug', 'enabler'].includes(ticketKind(s.jiraType)) && epicOf(s, byKey)?.key === key);
  const p = jira && jira.total ? jira : { done: open.filter(s => isDone(s) || closedInJira(s)).length, total: open.length };
  if (!p.total) return '';
  const pct = Math.round((100 * p.done) / p.total);
  const tip = `Avancement de l'epic : ${pct} % (${p.done} US, bug(s) ou enabler(s) terminé(s) sur ${p.total}${jira && jira.total ? ', tous sprints confondus' : ' dans ce sprint'})`
    + (jira && jira.total ? `\nPérimètre : ${scopeText(jira.total, (a.epicScopeStart || {})[key])}` : '')
    + (jira?.forecast ? '\n' + forecastText(jira.forecast) : '')
    + (jira?.pace && jira.pace.status !== 'late' && !(jira.forecast && jira.forecast.endDate) ? `\nRythme : ${jira.pace.status === 'ahead' ? 'en avance' : 'dans le rythme'} (${jira.pace.pctDone} % du travail terminé pour ${jira.pace.pctTime} % du temps écoulé)` : '')
    + (jira?.dueDate ? `\nÉchéance de l'epic : ${fmtDate(jira.dueDate)}` : '');
  return `<span class="epic-progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(tip)}" title="${esc(tip)}"><span style="width:${pct}%"></span></span>`;
}

// Prévision de fin d'une epic, en clair (calculée au serveur : rythme réel en jours ouvrés depuis le début du travail).
function forecastText(f) {
  if (!f) return '';
  if (f.daysLeft === 0) return 'Epic terminée';
  if (f.daysLeft == null) return 'Pas de fin estimée : aucun ticket de l\'epic clos récemment pour mesurer le rythme';
  if (f.mode === 'velocity') {
    const v = String(f.velocity).replace('.', ',');
    const n1 = x => String(x).replace('.', ',');
    const range = f.optEndDate ? ` · fourchette : ${fmtDate(f.optEndDate)} (vélocité haute, ${n1(f.velocityHigh)} pts/sprint) à ${f.pesEndDate ? `${fmtDate(f.pesEndDate)} (vélocité basse, ${n1(f.velocityLow)} pts/sprint)` : 'indéterminée (vélocité basse nulle)'}` : '';
    return `Fin estimée : vers le ${fmtDate(f.endDate)} (≈ ${f.daysLeft} jour(s) ouvré(s)) · ${f.pointsLeft} point(s) restant(s) à la vélocité de ${v} point(s) par sprint (moyenne des ${f.sprints} dernier(s) sprint(s))${range}`
      + (f.unestimated ? ` · ${f.unestimated} ticket(s) sans estimation non comptés` : '');
  }
  const rate = String(f.rate || '< 0,1').replace('.', ',');
  return `Fin estimée : vers le ${fmtDate(f.endDate)} (≈ ${f.daysLeft} jour(s) ouvré(s)) · rythme ${rate} ticket(s) clos par jour ouvré depuis le ${fmtDate(f.since)}`;
}

// Retard d'une epic sur son échéance Jira, en clair (court pour les pastilles, long pour les infobulles).
function delayText(d, long = false) {
  if (!d) return '';
  if (d.overdue) return long ? `Échéance de l'epic dépassée (${fmtDate(d.dueDate)}) et epic non terminée` : `Échéance dépassée (${fmtDate(d.dueDate)})`;
  // Retard enregistré avant le calcul au rythme (en attendant la prochaine synchronisation Jira).
  if (d.pctDone == null) return long ? `Fin estimée le ${fmtDate(d.endDate)}, ${d.days} jour(s) ouvré(s) après l'échéance de l'epic (${fmtDate(d.dueDate)})` : `+${d.days} j après l'échéance (${fmtDate(d.dueDate)})`;
  const lost = d.lost ? ` ; ≈ ${d.lost} ${d.unit === 'points' ? 'point(s)' : 'ticket(s)'} probablement non terminé(s) à l'échéance` : '';
  return long ? `En retard sur l'échéance de l'epic (${fmtDate(d.dueDate)}) : ${d.pctDone} % du travail terminé (${d.unit}) pour ${d.pctTime} % du temps écoulé${lost}`
    : `En retard : ${d.pctDone} % fait pour ${d.pctTime} % du temps`;
}
// Epic à risque : la fin estimée moyenne tombe 1 jour ouvré après l'échéance.
function riskText(r, long = false) {
  if (!r) return '';
  if (!long) return 'À risque';
  return `À risque : fin estimée le ${fmtDate(r.endDate)}, ${r.days} jour ouvré après l'échéance de l'epic (${fmtDate(r.dueDate)})`;
}
// « Dans les temps » / « En avance » d'une epic : d'après la fin estimée moyenne face à l'échéance, à défaut d'après le rythme
// (sans fin estimée). Renvoie { label, tip } ou null.
function onTimeInfo(e) {
  if (!e) return null;
  if (e.onTime) return { label: e.onTime.status === 'ahead' ? 'En avance' : 'Dans les temps', tip: `Fin estimée le ${fmtDate(e.onTime.endDate)} (moyenne), ${e.onTime.status === 'ahead' ? `${-e.onTime.days} jour(s) ouvré(s) avant` : 'pile à'} l'échéance de l'epic (${fmtDate(e.onTime.dueDate)})` };
  if (e.pace && e.pace.status !== 'late' && !(e.forecast && e.forecast.endDate)) return { label: paceText(e.pace), tip: paceTip(e.pace) };
  return null;
}
// Verdict de rythme d'une epic quand il n'y a pas de retard : « Dans les temps » ou « En avance » (rien avant 20 % du temps écoulé).
function paceText(pace) { return pace ? (pace.status === 'ahead' ? 'En avance' : 'Dans les temps') : ''; }
function paceTip(pace) { return `${paceText(pace)} : ${pace.pctDone} % du travail terminé pour ${pace.pctTime} % du temps écoulé`; }
// Échéance de l'epic et fin estimée (moyenne de la prévision), côte à côte pour les comparer ; la fourchette du verdict est dans l'infobulle.
function datesNote(e) {
  if (!e || !e.dueDate) return '';
  const f = e.forecast || {};
  const end = f.endDate ? ` · fin estimée ${fmtDate(f.endDate)}` : '';
  const tip = f.optEndDate ? `Fourchette des derniers sprints : du meilleur rythme (${fmtDate(f.optEndDate)}) au plus lent (${f.pesEndDate ? fmtDate(f.pesEndDate) : 'indéterminé'}) ; le verdict (en retard, à risque, dans les temps, en avance) est fondé sur la fin estimée affichée, la moyenne` : '';
  return ` <span class="muted small epic-dates"${tip ? ` title="${esc(tip)}"` : ''}>échéance ${fmtDate(e.dueDate)}${end}</span>`;
}
function paceChip(e) {
  if (!e) return '';
  const dates = datesNote(e);
  if (e.delay) return delayChip(e.delay) + dates;
  if (e.risk) return ` <span class="chip worse" title="${esc(riskText(e.risk, true))}">⚠️ À risque</span>${dates}`;
  const ot = onTimeInfo(e);
  return (ot ? ` <span class="chip done" title="${esc(ot.tip)}">✓ ${ot.label}</span>` : '') + dates;
}
function delayChip(d) { return d ? ` <span class="chip late" title="${esc(delayText(d, true))}">⚠️ ${esc(delayText(d))}</span>` : ''; }

// Évolution du périmètre d'une epic depuis la première photo du sprint : « 11 tickets (+3 depuis le début du sprint) ».
function scopeText(total, start) {
  if (start == null || start === total) return `${total} ticket(s)`;
  return `${total} ticket(s) (${total > start ? '+' : ''}${total - start} depuis le début du sprint)`;
}

// Epic d'un sujet : la sienne, sinon celle de son parent (une sous-tâche hérite de l'epic de sa story).
function epicOf(s, byKey) {
  for (let x = s, i = 0; x && i < 5; x = byKey.get(x.jiraParent), i++) if (x.jiraEpic?.key) return x.jiraEpic;
  return null;
}

// Range les tickets sous un en-tête par epic, dans l'ordre de leur premier ticket ; les tickets sans epic suivent,
// sous « Sans epic ». Un ticket et ses sous-tâches forment un bloc indivisible. Une epic présente elle-même dans la
// liste n'a pas d'en-tête : ses tickets sont ses enfants.
const NO_EPIC = '__sans_epic__';
function epicRowsHTML(nested, group, byKey, collapsed, row, a) {
  if (!S.byEpic) return nested.map(s => row(s, group)).join('');
  const keys = new Set(group.map(s => s.jiraKey).filter(Boolean));
  const units = [];
  for (const s of nested) {
    if (s.jiraParent && keys.has(s.jiraParent) && units.length) units[units.length - 1].push(s);
    else units.push([s]);
  }
  const blocks = new Map();
  for (const u of units) {
    const e = epicOf(u[0], byKey);
    const k = e && !keys.has(e.key) ? e.key : NO_EPIC;
    if (!blocks.has(k)) blocks.set(k, { epic: k === NO_EPIC ? null : e, items: [] });
    blocks.get(k).items.push(...u);
  }
  const loose = blocks.get(NO_EPIC);
  blocks.delete(NO_EPIC);
  if (!blocks.size) return nested.map(s => row(s, group)).join(''); // aucune epic : pas d'en-tête
  const header = (key, label, n, folded) => `<tr class="epic${key === NO_EPIC ? ' none' : ''}" data-epic="${esc(key)}" title="Cliquez pour ${folded ? 'déplier' : 'replier'} ces tickets"><td colspan="6">
      <span class="fold-icon" aria-hidden="true">${folded ? '▸' : '▾'}</span> ${label}</td></tr>`;
  const block = (key, label, items) => {
    const folded = collapsed.has(key);
    return header(key, label, items.length, folded) + (folded ? '' : items.map(s => row(s, group, key !== NO_EPIC)).join(''));
  };
  return [...blocks].map(([k, b]) => block(k, `${epicWeatherHTML(b.items, s => isDone(s) || closedInJira(s))} <span class="epic-sep"></span> ${keyBadge(k, 'Epic', b.epic.url)} <b>${esc(b.epic.summary)}</b> ${epicProgressHTML(k, a)}${paceChip((a.epicProgress || {})[k])}`, b.items)).join('')
    + (loose ? block(NO_EPIC, '<b>Sans epic</b>', loose.items) : '');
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

