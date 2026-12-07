'use strict';
// Suivi du Scrum Master d'un sprint à l'autre :
//  - Impediments : sous-onglet « Impediments » du Daily (registre des obstacles, avec leur âge en jours ouvrés) ;
//  - Actions de rétrospective : deux cartes dans l'onglet Rétrospective (« ce qu'on avait décidé » en ouverture,
//    « nos actions » en conclusion) ; une action reste ouverte, sprint après sprint, jusqu'à être faite ou abandonnée.
// Les règles (âge, tri, validation) sont côté serveur (server/suivi.js) ; ici, seulement l'affichage et les saisies.
// Les contrôles portent data-html2canvas-ignore : ils n'apparaissent pas dans le PDF de la rétrospective.

const ageLabel = n => (n <= 0 ? 'aujourd’hui' : `${n} jour${n > 1 ? 's' : ''} ouvré${n > 1 ? 's' : ''}`);
const NO_PDF = 'data-html2canvas-ignore';

/* ----------------------------- Impediments ----------------------------- */
function impAgeChip(x) {
  if (x.resolvedAt) return `<span class="chip done" title="Levé le ${fmtDate(x.resolvedAt)}">${ico('check')}Levé · ${ageLabel(x.ageDays)}</span>`;
  return `<span class="chip${x.stale ? ' late' : ''}" title="Ouvert le ${fmtDate(x.openedAt)}">${x.stale ? ico('warn') : ''}${ageLabel(x.ageDays)}</span>`;
}
function impKey(x, a) {
  if (!x.key) return '';
  const s = a.subjects.find(y => y.jiraKey === x.key);
  return s ? keyBadge(x.key, s.jiraType, s.jiraUrl) : `<span class="key" title="Pas dans le sprint affiché">${esc(x.key)}</span>`;
}

const kindAttr = kind => (kind === undefined ? '' : ` data-child="1" data-kind="${kind}"`);
// Impediments rattachés à un ticket Jira : rangés sous le ticket (clé + libellé, lien Jira, couleur du type), indentés,
// comme les objectifs ; le ticket se replie. Les impediments sans ticket restent à plat, en tête.
function impRowsHTML(list, rowFn, a, store) {
  const byKey = new Map();
  for (const x of list) if (x.key) byKey.set(x.key, [...(byKey.get(x.key) || []), x]);
  const collapsed = collapsedKeys(store), seen = new Set();
  return [...list.filter(x => !x.key).map(x => rowFn(x)), ...list.filter(x => x.key).map(x => {
    if (seen.has(x.key)) return '';
    seen.add(x.key);
    const kids = byKey.get(x.key), folded = collapsed.has(x.key), subj = a.subjects.find(y => y.jiraKey === x.key);
    const label = kids.map(y => y.jiraSummary).find(Boolean) || subj?.title || '', type = kids.map(y => y.jiraType).find(Boolean) || subj?.jiraType || '';
    const url = a.client?.jiraUrl ? `${a.client.jiraUrl}/browse/${x.key}` : '', kind = ticketKind(type);
    return `<tr class="epic obj-parent" data-kind="${kind}" data-grp-imp="${esc(x.key)}" title="Cliquez pour ${folded ? 'déplier' : 'replier'} les impediments de ce ticket"><td colspan="4">
      <span class="fold-icon" aria-hidden="true">${folded ? '▸' : '▾'}</span> ${keyBadge(x.key, type, url)}${label ? ` ${url ? `<a class="obj-ticket-label" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>` : `<b>${esc(label)}</b>`}` : ''}
      ${kids.length > 1 ? `<span class="muted small">· ${kids.length} impediments</span>` : ''}</td></tr>`
      + (folded ? '' : kids.map(y => rowFn(y, kind)).join(''));
  })].join('');
}

function renderImpediments() {
  const a = active(), today = S.state.today;
  const all = a.impediments || [], open = all.filter(x => !x.resolvedAt), done = all.filter(x => x.resolvedAt);
  // Un impediment levé est figé : texte, responsable et résolution en lecture seule, seule la réouverture reste possible.
  const doneRow = (x, kind) => `<tr data-imp="${esc(x.id)}" class="frozen"${kindAttr(kind)}>
    <td><div class="frozen-text">${esc(x.text)}</div>
      ${x.resolution ? `<div class="imp-sub"><span class="muted small">Résolution : ${esc(x.resolution)}</span></div>` : ''}</td>
    <td>${x.owner ? esc(x.owner) : '<span class="muted">—</span>'}</td>
    <td>${fmtDate(x.openedAt)}<div>${impAgeChip(x)}</div></td>
    <td class="cfg" style="white-space:nowrap;text-align:right"><button class="btn small" data-do="reopen" title="Rouvrir l’impediment pour pouvoir le modifier">↺ Rouvrir</button></td></tr>`;
  const row = (x, kind) => `<tr data-imp="${esc(x.id)}"${kindAttr(kind)}>
    <td><textarea class="inline autogrow" data-f="text" rows="1" aria-label="Impediment">${esc(x.text)}</textarea>
      ${x.resolution ? `<div class="imp-sub"><span class="muted small">Résolution : ${esc(x.resolution)}</span></div>` : ''}</td>
    <td><input type="text" class="inline" data-f="owner" value="${esc(x.owner)}" placeholder="Qui s’en occupe ?" aria-label="Responsable" maxlength="80"></td>
    <td>${fmtDate(x.openedAt)}<div>${impAgeChip(x)}</div></td>
    <td class="cfg" style="white-space:nowrap;text-align:right"><button class="btn small ach-btn" data-do="resolve" title="Marquer l’impediment comme levé">${ico('check')}Levé</button>
      <button class="btn link" data-do="del" title="Supprimer l’impediment" aria-label="Supprimer l’impediment">${ico('x')}</button></td></tr>`;
  const head = '<thead><tr><th>Impediment</th><th style="width:200px">Responsable</th><th style="width:190px">Ouvert depuis</th><th class="cfg" style="width:170px"></th></tr></thead>';
  $('#main').innerHTML = `
    <div class="card">
      <div class="row" style="margin-bottom:6px"><h2>Impediments</h2>
        <span class="muted small">Les obstacles qui freinent l’équipe : ouverts tant qu’ils ne sont pas levés, avec leur âge en jours ouvrés (en rouge dès ${STALE_DAYS_UI} jours).</span></div>
      <form id="newImp" class="row cfg obj-form" style="align-items:flex-end;margin:12px 0 16px">
        <label class="field" style="margin:0;flex:3;min-width:240px"><span>Impediment</span><input type="text" name="text" required maxlength="300" placeholder="Ex. : Environnement de recette indisponible depuis lundi"></label>
        <label class="field" style="margin:0;flex:1;min-width:140px"><span>Responsable</span><input type="text" name="owner" maxlength="80" placeholder="Qui s’en occupe ?"></label>
        <label class="field" style="margin:0"><span>Ticket Jira</span><input type="text" name="key" maxlength="40" placeholder="SCRUM-51 (facultatif)" pattern="[A-Za-z][A-Za-z0-9_]*-[0-9]+" title="Facultatif : clé d'un ticket Jira, ex. SCRUM-51" style="width:150px;text-transform:uppercase" autocomplete="off"></label>
        <label class="field" style="margin:0"><span>Ouvert le</span><input type="date" name="openedAt" value="${today}" max="${today}" required></label>
        <button class="btn primary">${ico('plus')}Ajouter</button>
      </form>
      <div id="newImpKeyLbl" class="obj-key-lbl muted small" aria-live="polite"></div>
      ${open.length ? `<table class="subjects imp">${head}<tbody>${impRowsHTML(open, row, a, 'impGroups')}</tbody></table>`
        : emptyHTML(all.length ? 'Aucun impediment ouvert. 🎉' : 'Aucun impediment pour l’instant : ajoutez le premier avec le formulaire ci-dessus.')}
      ${done.length ? `<details class="imp-done"${S.impDoneOpen !== false ? ' open' : ''}><summary><b>Impediments levés</b> <span class="muted">(${done.length})</span></summary>
        <table class="subjects imp">${head}<tbody>${impRowsHTML(done, doneRow, a, 'impGroups')}</tbody></table></details>` : ''}
    </div>`;
  $$('textarea.autogrow').forEach(ta => { autoGrow(ta); ta.addEventListener('input', () => autoGrow(ta)); });
  $$('textarea[data-f="text"]').forEach(ta => ta.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ta.blur(); } }));
  const det = $('.imp-done');
  if (det) det.addEventListener('toggle', () => { S.impDoneOpen = det.open; });
  // À la saisie d'une clé : le libellé du ticket s'affiche pour la vérifier (comme pour les objectifs).
  const keyIn = $('#newImp [name=key]'), keyLbl = $('#newImpKeyLbl');
  keyIn.addEventListener('change', async () => {
    const key = keyIn.value.trim().toUpperCase();
    keyLbl.textContent = '';
    if (!key) return;
    if (!keyIn.checkValidity()) { keyLbl.textContent = 'Clé invalide (ex. SCRUM-51)'; return; }
    keyLbl.textContent = 'Recherche…';
    try {
      const r = await api('GET', `/jira/issue?key=${encodeURIComponent(key)}`);
      if (keyIn.value.trim().toUpperCase() === key) keyLbl.textContent = r.summary || 'Ticket trouvé (sans libellé)';
    } catch (err) { keyLbl.textContent = err.message || 'Ticket introuvable'; }
  });
  $('#newImp').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    run(async () => {
      const v = f.elements;
      await api('POST', '/impediments', { text: v.text.value, owner: v.owner.value, key: v.key.value, openedAt: v.openedAt.value });
      await load();
      $('#newImp input')?.focus();
    });
  });
  $$('tr[data-grp-imp]').forEach(tr => tr.addEventListener('click', e => {
    if (e.target.closest('a')) return;
    toggleCollapsed(tr.dataset.grpImp, 'impGroups'); renderImpediments();
  }));
  $$('tr[data-imp]').forEach(tr => {
    const id = tr.dataset.imp, x = all.find(y => y.id === id);
    const put = body => run(async () => { await api('PUT', `/impediments/${id}`, body); await load(); });
    $$('[data-f]', tr).forEach(el => el.addEventListener('change', e => put({ [el.dataset.f]: e.target.value })));
    $('[data-do="resolve"]', tr)?.addEventListener('click', () => resolveImpediment(x, put));
    $('[data-do="reopen"]', tr)?.addEventListener('click', () => put({ resolved: false }));
    $('[data-do="del"]', tr)?.addEventListener('click', async () => {
      if (await confirmBox('Supprimer l’impediment', `« ${esc(x.text)} » sera retiré du registre.`, 'Supprimer', true)) {
        run(async () => { await api('DELETE', `/impediments/${id}`); await load(); });
      }
    });
  });
}
const STALE_DAYS_UI = 3;   // même seuil que server/suivi.js (STALE_DAYS)

// Lever un impediment : une note de résolution, facultative, pour s'en souvenir en rétrospective.
function resolveImpediment(x, put) {
  const m = modal(`<h2>${ico('check')} Impediment levé</h2>
    <p>${esc(x.text)}</p>
    <label class="field"><span>Comment a-t-il été levé ? (facultatif)</span><textarea id="impRes" rows="3" maxlength="500" placeholder="Ex. : l’équipe infra a redémarré l’environnement"></textarea></label>
    <div class="actions"><button class="btn" data-close>Annuler</button><button class="btn primary" id="impResOk">Marquer comme levé</button></div>`);
  $('#impResOk', m.el).addEventListener('click', () => { const resolution = $('#impRes', m.el).value; m.close(); put({ resolution, resolved: true }); });
}

/* ----------------------------- Actions de rétrospective ----------------------------- */
const ACTION_CHIP = { done: '<span class="chip done">Faite</span>', dropped: '<span class="chip ignored">Abandonnée</span>' };

// Ticket Jira d'une action : clé (lien vers Jira, couleur du type) et statut lu à la dernière synchronisation.
function actionTicket(x) {
  if (!x.key) return '';
  const base = ((active().client || {}).jiraUrl || '').replace(/\/+$/, '');
  const badge = keyBadge(x.key, x.ticketType, base ? `${base}/browse/${encodeURIComponent(x.key)}` : '');
  const st = x.ticketStatus ? ` <span class="chip${x.ticketDone ? ' done' : ''}" title="Statut dans Jira">${esc(x.ticketStatus)}</span>` : '';
  return `<span class="act-ticket">${badge}${st}${x.closedByJira ? ' <span class="muted small">· fermée par Jira</span>' : ''}</span>`;
}

function actionRow(x, today) {
  const late = x.status === 'open' && x.due && x.due < today;
  const buttons = `<button class="btn small ach-btn" data-act="done" title="Marquer l’action comme faite">${ico('check')}Faite</button><button class="btn small" data-act="dropped" title="Abandonner l’action">Abandonner</button>`;
  return `<li class="act" data-action="${esc(x.id)}">
    <div class="act-main"><textarea class="inline autogrow" data-f="text" rows="1" aria-label="Action">${esc(x.text)}</textarea>
      <div class="act-meta">
        ${actionTicket(x)}
        ${x.sprintName ? `<span class="muted small">décidée à la rétro du ${esc(x.sprintName)}</span>` : ''}
        ${late ? `<span class="chip late">${ico('warn')}Échéance dépassée</span>` : ''}
        ${x.key ? `<button type="button" class="btn link small cfg" data-act="unlink" ${NO_PDF} title="Détacher le ticket (il reste dans Jira)">Détacher</button>`
          : `<span class="cfg" ${NO_PDF}><button type="button" class="btn small" data-act="ticket" title="Créer un ticket dans Jira pour cette action ; l’action se fermera quand le ticket sera terminé">${ico('plus')}Ticket Jira</button><button type="button" class="btn link small" data-act="link" title="Rattacher un ticket Jira existant">Rattacher</button></span>`}</div></div>
    <input type="text" class="inline act-owner" data-f="owner" value="${esc(x.owner)}" placeholder="Qui ?" aria-label="Responsable" maxlength="80">
    <input type="date" class="inline act-due" data-f="due" value="${esc(x.due)}" aria-label="Échéance">
    <span class="act-btns cfg" ${NO_PDF}>${buttons}<button class="btn link" data-act="del" title="Supprimer l’action" aria-label="Supprimer l’action">${ico('x')}</button></span></li>`;
}
// Une action close (faite ou abandonnée) est figée : tout en lecture seule, seule la réouverture reste possible.
function closedActionRow(x) {
  return `<li class="act closed frozen" data-action="${esc(x.id)}">
    <div class="act-main"><div class="frozen-text">${esc(x.text)}</div>
      <div class="act-meta">${ACTION_CHIP[x.status] || ''} ${actionTicket(x)}
        ${x.sprintName ? `<span class="muted small">décidée à la rétro du ${esc(x.sprintName)}</span>` : ''}
        ${x.closedAt ? `<span class="muted small">· ${x.status === 'done' ? 'faite' : 'abandonnée'} le ${fmtDate(x.closedAt)}</span>` : ''}</div></div>
    <span class="act-owner">${x.owner ? esc(x.owner) : '<span class="muted">—</span>'}</span>
    <span class="act-due">${x.due ? fmtDate(x.due) : '<span class="muted">—</span>'}</span>
    <span class="act-btns cfg" ${NO_PDF}><button class="btn small" data-act="open" title="Rouvrir l’action pour pouvoir la modifier">↺ Rouvrir</button></span></li>`;
}
function actionList(list, today, empty) {
  return list.length ? `<ul class="act-list">${list.map(x => actionRow(x, today)).join('')}</ul>` : `<p class="muted small">${empty}</p>`;
}

// Une seule carte pour toutes les actions : en cours (celles décidées jusqu'à ce sprint, les plus urgentes d'abord), formulaire
// d'ajout pour ce sprint, puis réalisées (figées). Placée en tête de la rétrospective : on y relit ce qui avait été
// décidé, puis on y ajoute les nouvelles actions.
function retroActionsHTML(cur) {
  // Rétro d'un sprint passé : seulement ce qui a été décidé à cette rétro ou avant (pas les actions décidées aux rétros suivantes).
  const today = S.state.today, all = (active().actions || []).filter(x => !cur.id || !x.sprintId || x.sprintId <= cur.id);
  const open = all.filter(x => x.status === 'open').sort((p, q) => (p.due || '9999').localeCompare(q.due || '9999') || (p.createdAt < q.createdAt ? -1 : 1));
  const done = all.filter(x => x.status !== 'open').sort((p, q) => (q.closedAt || '').localeCompare(p.closedAt || '') || (p.createdAt < q.createdAt ? 1 : -1));
  const made = done.filter(x => x.status === 'done').length, dropped = done.length - made, late = open.filter(x => x.due && x.due < today).length;
  const bilan = !all.length ? 'Aucune action pour l’instant.'
    : `${plural(open.length, 'action')} en cours${late ? `, dont ${late} en retard` : ''} · ${plural(made, 'réalisée')}${dropped ? ` · ${plural(dropped, 'abandonnée')}` : ''}.`;
  return `<div class="card" style="margin-bottom:12px" id="retroActions"><h3>${ico('idea')} Actions de rétrospective</h3>
    <p class="muted small" style="margin:2px 0 0">${bilan}</p>
    <h4 class="act-sub">En cours <span class="muted">(${open.length})</span></h4>
    ${actionList(open, today, all.length ? 'Plus aucune action en cours. 🎉' : 'Ajoutez ci-dessous les actions que l’équipe retient.')}
    <form id="newAction" class="row cfg" ${NO_PDF} style="align-items:flex-end;margin-top:12px">
      <label class="field" style="margin:0;flex:3;min-width:240px"><span>Nouvelle action (décidée à la rétro du ${esc(cur.name)})</span><input type="text" name="text" required maxlength="300" placeholder="Ex. : Relire les PR sous 24 h"></label>
      <label class="field" style="margin:0;flex:1;min-width:140px"><span>Responsable</span><input type="text" name="owner" maxlength="80" placeholder="Qui ?"></label>
      <label class="field" style="margin:0"><span>Échéance</span><input type="date" name="due" min="${today}"></label>
      <button class="btn primary">${ico('plus')}Ajouter l’action</button></form>
    ${done.length ? `<h4 class="act-sub">Réalisées <span class="muted">(${done.length})</span></h4><ul class="act-list">${done.map(closedActionRow).join('')}</ul>` : ''}</div>`;
}

// Tableau du Daily : les actions de rétrospective encore ouvertes (de tous les sprints), pour ne pas les perdre de vue
// pendant le sprint. Visible en présentation (sans le bouton « Faite »). Rien n'est affiché s'il n'y en a aucune.
const BOARD_ACTIONS_MAX = 8;
function boardActionsHTML(a, today) {
  const open = (a.actions || []).filter(x => x.status === 'open')
    .sort((p, q) => (p.due || '9999').localeCompare(q.due || '9999') || (p.createdAt < q.createdAt ? -1 : 1));
  if (!open.length) return '';
  const late = open.filter(x => x.due && x.due < today).length, shown = open.slice(0, BOARD_ACTIONS_MAX);
  const when = x => !x.due ? '<span class="muted">sans échéance</span>' : x.due < today ? `<span class="chip late">${ico('warn')}En retard · ${fmtShort(x.due)}</span>` : `<span class="muted">${bdUntil(x.due, today) === 0 ? 'aujourd’hui' : bdUntil(x.due, today) === 1 ? 'demain' : fmtShort(x.due)}</span>`;
  return `<div class="card board-actions" id="boardActions">
    <div class="row" style="margin-bottom:4px"><h3>${ico('idea')} Actions de rétrospective en cours <span class="muted">(${open.length}${late ? `, dont ${late} en retard` : ''})</span></h3>
      <span class="spacer"></span><button class="btn link small cfg" data-ba="retro">Voir la rétrospective</button></div>
    <ul class="ba-list">${shown.map(x => `<li data-ba-id="${esc(x.id)}"><span class="ba-when">${when(x)}</span>
      <span class="ba-what">${esc(x.text)}${x.key ? ' ' + actionTicket(x) : ''}${x.owner ? ` <span class="muted">· ${esc(x.owner)}</span>` : ''}${x.sprintName ? ` <span class="muted small">· rétro du ${esc(x.sprintName)}</span>` : ''}</span>
      <button class="btn small ach-btn cfg" data-ba="done" title="Marquer l’action comme faite" aria-label="Marquer l’action « ${esc(x.text)} » comme faite">${ico('check')}Faite</button></li>`).join('')}</ul>
    ${open.length > shown.length ? `<p class="muted small" style="margin:6px 0 0">+ ${open.length - shown.length} autre${open.length - shown.length > 1 ? 's' : ''} dans la rétrospective.</p>` : ''}</div>`;
}
// Tableau du Daily : les impediments ouverts, les plus anciens d'abord, pour les avoir sous les yeux pendant le daily.
// Visible en présentation (sans les boutons). Rien n'est affiché s'il n'y en a aucun.
function boardImpedimentsHTML(a) {
  const open = (a.impediments || []).filter(x => !x.resolvedAt);   // triés du plus ancien au plus récent par le serveur
  if (!open.length) return '';
  const stale = open.filter(x => x.stale).length, shown = open.slice(0, BOARD_ACTIONS_MAX);
  return `<div class="card board-impediments" id="boardImpediments">
    <div class="row" style="margin-bottom:4px"><h3>${ico('warn')} Impediments ouverts <span class="muted">(${open.length}${stale ? `, dont ${stale} depuis plus de ${STALE_DAYS_UI} jours` : ''})</span></h3>
      <span class="spacer"></span><button class="btn link small cfg" data-bi="all">Voir les impediments</button></div>
    <ul class="ba-list">${shown.map(x => `<li data-bi-id="${esc(x.id)}"><span class="ba-when">${impAgeChip(x)}</span>
      <span class="ba-what">${esc(x.text)}${x.key ? ' ' + impKey(x, a) : ''}${x.owner ? ` <span class="muted">· ${esc(x.owner)}</span>` : ''}</span>
      <button class="btn small ach-btn cfg" data-bi="resolve" title="Marquer l’impediment comme levé" aria-label="Marquer l’impediment « ${esc(x.text)} » comme levé">${ico('check')}Levé</button></li>`).join('')}</ul>
    ${open.length > shown.length ? `<p class="muted small" style="margin:6px 0 0">+ ${open.length - shown.length} autre${open.length - shown.length > 1 ? 's' : ''} dans l’onglet Impediments.</p>` : ''}</div>`;
}
// Cartes de suivi du tableau (impediments, puis actions de rétro), côte à côte quand la place le permet.
function boardFollowHTML(a, today) {
  const html = boardImpedimentsHTML(a) + boardActionsHTML(a, today);
  return html ? `<div class="board-follow">${html}</div>` : '';
}
function bindBoardFollow() {
  const a = active();
  $('#boardActions')?.addEventListener('click', e => {
    const b = e.target.closest('[data-ba]');
    if (!b) return;
    if (b.dataset.ba === 'retro') { S.view = 'retro'; return render(); }
    const id = b.closest('li').dataset.baId;
    run(async () => { await api('PUT', `/actions/${id}`, { status: 'done' }); toast('Action marquée comme faite.'); await load(); });
  });
  $('#boardImpediments')?.addEventListener('click', e => {
    const b = e.target.closest('[data-bi]');
    if (!b) return;
    if (b.dataset.bi === 'all') { S.view = 'impediments'; return render(); }
    const id = b.closest('li').dataset.biId, x = (a.impediments || []).find(y => y.id === id);
    if (x) resolveImpediment(x, body => run(async () => { await api('PUT', `/impediments/${id}`, body); await load(); }));
  });
}

// Impediments du sprint affiché : ceux ouverts pendant ce sprint (et, pour le sprint en cours, tous les ouverts).
function retroImpedimentsHTML(cur, isCurrentSprint) {
  const mine = (active().impediments || []).filter(x => x.sprintId === cur.id || (isCurrentSprint && !x.resolvedAt));
  const open = mine.filter(x => !x.resolvedAt).length, done = mine.length - open;
  return `<div><h3>Impediments</h3>
    ${mine.length ? `<p class="muted small" style="margin:2px 0 0">${plural(mine.length, 'impediment')} : ${done} levé${done > 1 ? 's' : ''}, ${open} encore ouvert${open > 1 ? 's' : ''}.</p>
      <ul class="retro-list">${mine.map(x => `<li>${impKey(x, active())} ${esc(x.text)}${x.owner ? ` <span class="muted small">· ${esc(x.owner)}</span>` : ''}
        <div class="small">${impAgeChip(x)}${x.resolution ? ` <span class="muted">· ${esc(x.resolution)}</span>` : ''}</div></li>`).join('')}</ul>`
      : '<p class="muted small">Aucun impediment pendant ce sprint.</p>'}</div>`;
}

// Onglet « Suivi » de la rétrospective : actions (large) et impediments côte à côte.
function retroSuiviHTML(cur, isCurrentSprint) {
  return `<div class="rt-two rt-suivi">${retroActionsHTML(cur)}<div class="card">${retroImpedimentsHTML(cur, isCurrentSprint)}</div></div>`;
}

// Création du ticket Jira d'une action, après confirmation (Halo écrit dans Jira).
async function createActionTicket(x) {
  const cfg = active().actionJira || {};
  const where = cfg.project ? `le projet ${esc(cfg.project)}` : 'le projet du board de l’équipe';
  const ok = await confirmBox('Créer le ticket Jira',
    `Un ticket « ${esc(cfg.type || 'Task')} » sera créé dans ${where} pour « ${esc(x.text)} », avec les étiquettes <b>halo</b> et <b>retro</b>.<br>L’action passera à « Faite » quand le ticket sera terminé dans Jira.`, 'Créer le ticket');
  if (!ok) return;
  run(async () => { const r = await api('POST', `/actions/${x.id}/ticket`); await load(); toast(`Ticket ${r.key} créé dans Jira.`); });
}
// Rattacher un ticket Jira existant à une action, par sa clé.
function linkActionTicket(x, put) {
  const m = modal(`<h2>Rattacher un ticket Jira</h2>
    <p>${esc(x.text)}</p>
    <label class="field"><span>Clé du ticket</span><input type="text" id="actKey" maxlength="40" placeholder="Ex. : PAY-12"></label>
    <p class="muted small">L’action passera à « Faite » quand ce ticket sera terminé dans Jira.</p>
    <div class="actions"><button class="btn" data-close>Annuler</button><button class="btn primary" id="actKeyOk">Rattacher</button></div>`);
  const inp = $('#actKey', m.el);
  inp.focus();
  const go = () => { const key = inp.value.trim().toUpperCase(); if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) { toast('Indiquez une clé comme PAY-12', true); return inp.focus(); } m.close(); put({ key }); };
  $('#actKeyOk', m.el).addEventListener('click', go);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
}

// Saisies des deux cartes d'actions (appelé une fois la rétrospective affichée).
function bindRetroActions(cur) {
  const a = active(), root = $('#retro');
  if (!root) return;
  $$('textarea.autogrow', root).forEach(ta => { autoGrow(ta); ta.addEventListener('input', () => autoGrow(ta)); });
  $$('textarea[data-f="text"]', root).forEach(ta => ta.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ta.blur(); } }));
  $('#newAction', root)?.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    run(async () => {
      const v = f.elements;
      await api('POST', '/actions', { text: v.text.value, owner: v.owner.value, due: v.due.value, sprintId: cur.id, sprintName: cur.name });
      await load();
      toast('Action ajoutée.');
    });
  });
  $$('li[data-action]', root).forEach(li => {
    const id = li.dataset.action, x = (a.actions || []).find(y => y.id === id);
    const put = body => run(async () => { await api('PUT', `/actions/${id}`, body); await load(); });
    $$('[data-f]', li).forEach(el => el.addEventListener('change', e => put({ [el.dataset.f]: e.target.value })));
    $$('[data-act]', li).forEach(b => b.addEventListener('click', async () => {
      const k = b.dataset.act;
      if (k === 'ticket') return createActionTicket(x);
      if (k === 'link') return linkActionTicket(x, put);
      if (k === 'unlink') return put({ key: '' });
      if (k !== 'del') return put({ status: k });
      if (await confirmBox('Supprimer l’action', `« ${esc(x.text)} » sera retirée du suivi.`, 'Supprimer', true)) {
        run(async () => { await api('DELETE', `/actions/${id}`); await load(); });
      }
    }));
  });
}
