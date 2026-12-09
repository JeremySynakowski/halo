'use strict';
// Onglet « Équipes » : vue d'ensemble des équipes du client actif (affiché quand il en a au moins deux).
// Une carte par équipe : santé du jour, sprint, suivi, signaux faibles (voir server/equipes.js).
// « Tout synchroniser » relit Jira pour chaque équipe, l'une après l'autre, sans changer l'équipe affichée.

const EQ_AT = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const eqPlural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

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
    <section><h3>${sp && sp.kanban ? 'Kanban' : 'Sprint'}</h3>${sprintHTML}</section>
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
  $$('[data-eq-open]').forEach(b => b.addEventListener('click', () => run(async () => {
    await api('POST', `/teams/${b.dataset.eqOpen}/activate`);
    S.historySprint = null; S.view = 'home';
    await load();
    doSync(true);
  })));
}

// Palette de commandes : changer d'équipe (même enchaînement que le sélecteur de Paramètres).
paletteRegister(() => {
  const a = active();
  return (a.client.teams || []).filter(t => t.id !== a.teamInfo.id).map(t => ({ id: 'team-' + t.id, label: 'Changer d’équipe : ' + t.boardName, group: 'Équipe', keywords: 'equipe board ' + (t.boardName || ''),
    run: () => run(async () => { await api('POST', `/teams/${t.id}/activate`); S.historySprint = null; await load(); doSync(true); }) }));
});
