'use strict';
// Vue d'ensemble des équipes du client actif (client à au moins deux équipes), ouverte par le sélecteur d'équipe du bandeau,
// la palette ou `g e`. Ce fichier porte aussi le sélecteur d'équipe du bandeau et le changement d'équipe.
// Une carte par équipe : santé du jour, sprint, suivi, signaux faibles (voir server/equipes.js).
// « Tout synchroniser » relit Jira pour chaque équipe, l'une après l'autre, sans changer l'équipe affichée.

const EQ_AT = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const eqPlural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

// Anomalies d'étiquettes d'une équipe (voir server/logic/etiquettes.js) : tickets sans étiquette d'équipe connue, tickets à deux étiquettes.
// Le compte « sans étiquette » inclut les équipes du client pas encore créées dans Halo : le message le dit pour ne pas induire en erreur.
function anomalyBannersHTML(an, kanban) {
  if (!an) return '';
  const out = [];
  if (an.untagged) out.push(`<div class="banner cfg" id="anomUntagged">⚠️ ${eqPlural(an.untagged, `ticket ${kanban ? 'de la période' : 'du sprint'} n’a`, `tickets ${kanban ? 'de la période' : 'du sprint'} n’ont`)} aucune étiquette d’équipe connue : ${an.untagged > 1 ? 'ils sont ignorés' : 'il est ignoré'} par Halo. Ce compte inclut les tickets des équipes du client pas encore créées dans Halo ; sinon, corrigez l’étiquette dans Jira.</div>`);
  if (an.doubles.length) out.push(`<div class="banner cfg" id="anomDoubles">⚠️ ${eqPlural(an.doubles.length, 'ticket porte', 'tickets portent')} deux étiquettes d’équipe (affiché${an.doubles.length > 1 ? 's' : ''} dans les deux équipes) : <b>${an.doubles.map(esc).join(', ')}</b>. À corriger dans Jira.</div>`);
  return out.join('');
}

function anomalyChipsHTML(an) {
  if (!an || (!an.untagged && !an.doubles.length)) return '';
  return `<div class="small eq-anom" style="margin-top:4px">${an.untagged ? `<div class="eq-warn">${ico('warn')}${eqPlural(an.untagged, 'ticket sans étiquette d’équipe connue', 'tickets sans étiquette d’équipe connue')}</div>` : ''}${an.doubles.length ? `<div class="eq-warn">${ico('warn')}${eqPlural(an.doubles.length, 'ticket à deux étiquettes', 'tickets à deux étiquettes')} : ${an.doubles.map(esc).join(', ')}</div>` : ''}</div>`;
}

function eqCardHTML(x) {
  const h = x.health, sp = x.sprint, su = x.suivi, sg = x.signals;
  const meteo = h.avg != null ? `<span class="eq-big">${W[avgWeather(h.avg)].i} ${fmtAvg(h.avg)}<span class="muted small"> / 4</span></span>`
    : '<span class="muted small">Pas de météo personnelle aujourd’hui</span>';
  const bad = [h.orage ? `${W.orage.i} ${h.orage} en orage` : '', h.brouillard ? `${W.brouillard.i} ${h.brouillard} en brouillard` : ''].filter(Boolean).join(' · ');
  const pct = sp && sp.tickets ? Math.round(100 * sp.ticketsDone / sp.tickets) : 0;
  const sprintHTML = !sp ? '<p class="muted small">Aucun sprint actif.</p>' : `
    <div class="eq-line"><b>${esc(sp.name)}</b> <span class="muted small">· ${sp.over ? (sp.kanban ? 'terminée' : 'terminé') : sp.daysLeft === 0 ? 'dernier jour' : `${eqPlural(sp.daysLeft, 'jour ouvré restant', 'jours ouvrés restants')}`}</span></div>
    <div class="eq-bar" role="img" aria-label="${sp.ticketsDone} tickets terminés sur ${sp.tickets}"><span style="width:${pct}%"></span></div>
    <div class="muted small">${sp.ticketsDone} / ${eqPlural(sp.tickets, 'ticket terminé', 'tickets terminés')}${sp.points ? ` · ${sp.points.remaining} pts restants sur ${sp.points.total}` : ''}${sp.throughput ? ` · débit habituel ${String(sp.throughput.avg).replace('.', ',')} / semaine` : ''}</div>
    ${sg.derive != null ? `<div class="chip late" style="margin-top:4px">${ico('warn')}Dérive : ${sg.derive} % au-dessus de la trajectoire</div>` : ''}`;
  const suivi = [
    su.impediments ? `<span class="${su.staleImpediments ? 'eq-warn' : ''}">${eqPlural(su.impediments, 'impediment ouvert', 'impediments ouverts')}${su.staleImpediments ? `, dont ${su.staleImpediments} ancien${su.staleImpediments > 1 ? 's' : ''}` : ''}</span>` : '',
    su.actions ? `<span class="${su.lateActions ? 'eq-warn' : ''}">${eqPlural(su.actions, 'action de rétro', 'actions de rétro')}${su.lateActions ? `, dont ${su.lateActions} en retard` : ''}</span>` : '',
  ].filter(Boolean);
  return `<article class="card eq-card${x.active ? ' on' : ''}" data-eq="${esc(x.id)}" aria-label="Équipe ${esc(x.name)}">
    <div class="row eq-head"><h2>${esc(x.name)}</h2>${x.active ? '<span class="chip">Affichée</span>' : ''}<span class="spacer"></span>
      ${x.active ? '' : `<button class="btn small" data-eq-open="${esc(x.id)}">Ouvrir${ico('arrow')}</button>`}</div>
    <section><h3>Aujourd’hui</h3>
      <div class="eq-line">${h.photoToday ? `<span class="chip done">${ico('check')}Photo prise</span>` : '<span class="chip">Photo à prendre</span>'} ${meteo}</div>
      <div class="muted small">${h.present ? `${h.responses} météo${h.responses > 1 ? 's' : ''} sur ${h.present} présent${h.present > 1 ? 's' : ''}` : 'Aucun membre présent'}${bad ? ` · ${bad}` : ''}</div></section>
    <section><h3>${sp && sp.kanban ? 'Kanban' : 'Sprint'}</h3>${sprintHTML}${anomalyChipsHTML(x.anomalies)}</section>
    <section><h3>Suivi</h3>${suivi.length ? `<div class="small">${suivi.join('<br>')}</div>` : '<p class="muted small">Rien d’ouvert.</p>'}
      ${sg.count ? `<div class="small" style="margin-top:4px">${ico('bell')} ${eqPlural(sg.count, 'signal faible', 'signaux faibles')} dans « À faire »</div>` : ''}</section>
    <p class="muted small eq-sync">${x.lastSyncError ? `<span class="eq-warn">${ico('warn')}${esc(x.lastSyncError)}</span>` : x.lastSync ? `Jira lu le ${esc(EQ_AT(x.lastSync))}` : 'Jamais synchronisée avec Jira'}</p>
  </article>`;
}

async function renderTeams() {
  const main = $('#main');
  main.innerHTML = '<div class="card"><p class="muted">⏳ Chargement des équipes…</p></div>';
  let ov;
  try { ov = await api('GET', '/teams/overview'); } catch (e) { main.innerHTML = `<div class="card"><p>${esc(e.message)}</p></div>`; return; }
  if (S.view !== 'teams') return;   // l'utilisateur est passé ailleurs pendant le chargement
  eqDraw(ov);
}

function eqDraw(ov, busy = false) {
  $('#main').innerHTML = `
    <div class="row" style="margin-bottom:12px"><h1 class="eq-title">Équipes — ${esc(ov.client)}</h1><span class="spacer"></span>
      ${ov.archived ? '' : `<button class="btn" id="eqSyncAll" ${busy || ov.syncing ? 'disabled' : ''}>${ico('sync')}${busy || ov.syncing ? 'Synchronisation…' : 'Tout synchroniser'}</button>`}</div>
    <p class="muted small" style="margin-top:-6px">Les chiffres Jira de chaque équipe datent de sa dernière synchronisation (indiquée en bas de sa carte). Les signaux faibles sont détaillés dans « À faire » de l’équipe.</p>
    <div class="eq-grid">${ov.teams.map(eqCardHTML).join('')}</div>`;
  $('#eqSyncAll')?.addEventListener('click', async () => {
    eqDraw(ov, true);
    try {
      const r = await api('POST', '/teams/sync-all');
      const ko = r.results.filter(x => !x.ok);
      toast(ko.length ? `Synchronisation terminée, en échec pour : ${ko.map(x => x.name).join(', ')}.` : 'Toutes les équipes sont synchronisées.', ko.length > 0);
      await run(() => load(true));   // redessine l'onglet avec les données relues
    } catch (e) { toast(e.message, true); eqDraw(ov); }
  });
  $$('[data-eq-open]').forEach(b => b.addEventListener('click', () => switchTeam(b.dataset.eqOpen, 'home')));
}

// Palette de commandes : changer d'équipe (même enchaînement que le sélecteur de Paramètres).
paletteRegister(() => {
  const a = active();
  return (a.client.teams || []).filter(t => t.id !== a.teamInfo.id).map(t => ({ id: 'team-' + t.id, label: 'Changer d’équipe : ' + t.name, group: 'Équipe', keywords: 'equipe board ' + (t.name || ''),
    run: () => switchTeam(t.id) }));
});

// Changement d'équipe, un seul enchaînement (sélecteur du bandeau, Paramètres, palette, cartes de la vue d'ensemble) :
// activation, rechargement, puis synchro Jira silencieuse. Choisir l'équipe déjà active ne fait rien.
// `view` : écran à ouvrir ensuite (sinon l'écran courant reste affiché).
function switchTeam(id, view) {
  const same = active().teamInfo.id === id;
  if (same && !view) return Promise.resolve();
  return run(async () => {
    if (!same) { await api('POST', `/teams/${id}/activate`); S.historySprint = null; }
    if (view) S.view = view;
    await load();
    if (!same) doSync(true);
  });
}

// Sélecteur d'équipe du bandeau : seulement avec au moins deux équipes (masqué en présentation par la classe `cfg`).
const TEAM_OVERVIEW = '__overview', TEAM_ADD = '__add';
function teamSwitchHTML(c, a) {
  const teams = c.teams || [];
  if (teams.length < 2) return '';
  const cur = S.view === 'teams' ? TEAM_OVERVIEW : a.teamInfo.id;
  const opt = (v, label) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
  const nom = (teams.find(t => t.id === cur) || {}).name;   // nom complet en infobulle : le sélecteur tronque les noms longs
  return `<select class="team-switch cfg" id="teamSwitch" aria-label="Équipe active" title="${esc(nom ? 'Équipe : ' + nom : 'Changer d’équipe')}">${teams.map(t => opt(t.id, t.name)).join('')}${opt(TEAM_OVERVIEW, 'Vue d’ensemble des équipes…')}${opt(TEAM_ADD, '＋ Ajouter une équipe…')}</select>`;
}
function teamSwitchBind() {
  $('#teamSwitch')?.addEventListener('change', e => {
    if (e.target.value === TEAM_ADD) {   // même choix de board que Paramètres ; le sélecteur revient sur l'affichage courant (annulation comprise)
      e.target.value = S.view === 'teams' ? TEAM_OVERVIEW : active().teamInfo.id;
      return chooseBoard(active().client.id);
    }
    if (e.target.value === TEAM_OVERVIEW) { S.view = 'teams'; return render(); }
    switchTeam(e.target.value, S.view === 'teams' ? 'home' : undefined);
  });
}
