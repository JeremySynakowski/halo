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

function renderImpediments() {
  const a = active(), today = S.state.today;
  const all = a.impediments || [], open = all.filter(x => !x.resolvedAt), done = all.filter(x => x.resolvedAt);
  // Un impediment levé est figé : texte, responsable et résolution en lecture seule, seule la réouverture reste possible.
  const doneRow = x => `<tr data-imp="${esc(x.id)}" class="frozen">
    <td><div class="frozen-text">${esc(x.text)}</div>
      <div class="imp-sub">${impKey(x, a)}${x.resolution ? `<span class="muted small">Résolution : ${esc(x.resolution)}</span>` : ''}</div></td>
    <td>${x.owner ? esc(x.owner) : '<span class="muted">—</span>'}</td>
    <td>${fmtDate(x.openedAt)}<div>${impAgeChip(x)}</div></td>
    <td class="cfg" style="white-space:nowrap;text-align:right"><button class="btn small" data-do="reopen" title="Rouvrir l’impediment pour pouvoir le modifier">↺ Rouvrir</button></td></tr>`;
  const row = x => `<tr data-imp="${esc(x.id)}">
    <td><textarea class="inline autogrow" data-f="text" rows="1" aria-label="Impediment">${esc(x.text)}</textarea>
      <div class="imp-sub">${impKey(x, a)}${x.resolution ? `<span class="muted small">Résolution : ${esc(x.resolution)}</span>` : ''}</div></td>
    <td><input type="text" class="inline" data-f="owner" value="${esc(x.owner)}" placeholder="Qui s’en occupe ?" aria-label="Responsable" maxlength="80"></td>
    <td>${fmtDate(x.openedAt)}<div>${impAgeChip(x)}</div></td>
    <td class="cfg" style="white-space:nowrap;text-align:right"><button class="btn small ach-btn" data-do="resolve" title="Marquer l’impediment comme levé">${ico('check')}Levé</button>
      <button class="btn link" data-do="del" title="Supprimer l’impediment" aria-label="Supprimer l’impediment">${ico('x')}</button></td></tr>`;
  const head = '<thead><tr><th>Impediment</th><th style="width:200px">Responsable</th><th style="width:190px">Ouvert depuis</th><th class="cfg" style="width:170px"></th></tr></thead>';
  $('#main').innerHTML = `
    <div class="card">
      <div class="row" style="margin-bottom:6px"><h2>Impediments</h2>
        <span class="muted small">Les obstacles qui freinent l’équipe : ouverts tant qu’ils ne sont pas levés, avec leur âge en jours ouvrés (en rouge dès ${STALE_DAYS_UI} jours).</span></div>
      <form id="newImp" class="row cfg" style="align-items:flex-end;margin:12px 0 16px">
        <label class="field" style="margin:0;flex:3;min-width:240px"><span>Impediment</span><input type="text" name="text" required maxlength="300" placeholder="Ex. : Environnement de recette indisponible depuis lundi"></label>
        <label class="field" style="margin:0;flex:1;min-width:140px"><span>Responsable</span><input type="text" name="owner" maxlength="80" placeholder="Qui s’en occupe ?"></label>
        <label class="field" style="margin:0;width:130px"><span>Ticket (facultatif)</span><input type="text" name="key" maxlength="40" placeholder="PAY-12"></label>
        <label class="field" style="margin:0"><span>Ouvert le</span><input type="date" name="openedAt" value="${today}" max="${today}" required></label>
        <button class="btn primary">${ico('plus')}Ajouter</button>
      </form>
      ${open.length ? `<table class="subjects imp">${head}<tbody>${open.map(row).join('')}</tbody></table>`
        : emptyHTML(all.length ? 'Aucun impediment ouvert. 🎉' : 'Aucun impediment pour l’instant : ajoutez le premier avec le formulaire ci-dessus.')}
      ${done.length ? `<details class="imp-done"${S.impDoneOpen !== false ? ' open' : ''}><summary><b>Impediments levés</b> <span class="muted">(${done.length})</span></summary>
        <table class="subjects imp">${head}<tbody>${done.map(doneRow).join('')}</tbody></table></details>` : ''}
    </div>`;
  $$('textarea.autogrow').forEach(ta => { autoGrow(ta); ta.addEventListener('input', () => autoGrow(ta)); });
  $$('textarea[data-f="text"]').forEach(ta => ta.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ta.blur(); } }));
  const det = $('.imp-done');
  if (det) det.addEventListener('toggle', () => { S.impDoneOpen = det.open; });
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
  $$('tr[data-imp]').forEach(tr => {
    const id = tr.dataset.imp, x = all.find(y => y.id === id);
    const put = body => run(async () => { await api('PUT', `/impediments/${id}`, body); await load(); });
    $$('[data-f]', tr).forEach(el => el.addEventListener('change', e => put({ [el.dataset.f]: e.target.value })));
    $('[data-do="resolve"]', tr)?.addEventListener('click', () => resolveImpediment(x, put));
    $('[data-do="reopen"]', tr)?.addEventListener('click', () => put({ resolved: false }));
    $('[data-do="del"]', tr).addEventListener('click', async () => {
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

function actionRow(x, today) {
  const late = x.status === 'open' && x.due && x.due < today;
  const buttons = `<button class="btn small ach-btn" data-act="done" title="Marquer l’action comme faite">${ico('check')}Faite</button><button class="btn small" data-act="dropped" title="Abandonner l’action">Abandonner</button>`;
  return `<li class="act" data-action="${esc(x.id)}">
    <div class="act-main"><textarea class="inline autogrow" data-f="text" rows="1" aria-label="Action">${esc(x.text)}</textarea>
      <div class="act-meta">
        ${x.sprintName ? `<span class="muted small">décidée à la rétro du ${esc(x.sprintName)}</span>` : ''}
        ${late ? `<span class="chip late">${ico('warn')}Échéance dépassée</span>` : ''}</div></div>
    <input type="text" class="inline act-owner" data-f="owner" value="${esc(x.owner)}" placeholder="Qui ?" aria-label="Responsable" maxlength="80">
    <input type="date" class="inline act-due" data-f="due" value="${esc(x.due)}" aria-label="Échéance">
    <span class="act-btns cfg" ${NO_PDF}>${buttons}<button class="btn link" data-act="del" title="Supprimer l’action" aria-label="Supprimer l’action">${ico('x')}</button></span></li>`;
}
// Une action close (faite ou abandonnée) est figée : tout en lecture seule, seule la réouverture reste possible.
function closedActionRow(x) {
  return `<li class="act closed frozen" data-action="${esc(x.id)}">
    <div class="act-main"><div class="frozen-text">${esc(x.text)}</div>
      <div class="act-meta">${ACTION_CHIP[x.status] || ''}
        ${x.sprintName ? `<span class="muted small">décidée à la rétro du ${esc(x.sprintName)}</span>` : ''}
        ${x.closedAt ? `<span class="muted small">· ${x.status === 'done' ? 'faite' : 'abandonnée'} le ${fmtDate(x.closedAt)}</span>` : ''}</div></div>
    <span class="act-owner">${x.owner ? esc(x.owner) : '<span class="muted">—</span>'}</span>
    <span class="act-due">${x.due ? fmtDate(x.due) : '<span class="muted">—</span>'}</span>
    <span class="act-btns cfg" ${NO_PDF}><button class="btn small" data-act="open" title="Rouvrir l’action pour pouvoir la modifier">↺ Rouvrir</button></span></li>`;
}
function actionList(list, today, empty) {
  return list.length ? `<ul class="act-list">${list.map(x => actionRow(x, today)).join('')}</ul>` : `<p class="muted small">${empty}</p>`;
}

// Ouverture de la rétrospective : ce qui avait été décidé aux rétros précédentes et où ça en est.
function retroPrevActionsHTML(cur) {
  const today = S.state.today, prev = (active().actions || []).filter(x => x.sprintId !== cur.id && (!x.sprintId || !cur.id || x.sprintId < cur.id));
  const sorted = [...prev].filter(x => x.status === 'open').sort((p, q) => ((q.status === 'open') - (p.status === 'open')) || (p.due || '9999').localeCompare(q.due || '9999') || (p.createdAt < q.createdAt ? -1 : 1));
  const total = prev.length, open = sorted.length;
  const none = !total ? 'Aucune action décidée aux rétrospectives précédentes.' : 'Toutes les actions des rétrospectives précédentes sont réalisées. 🎉';
  return `<div class="card" style="margin-bottom:12px" id="retroPrevActions"><h3>${ico('idea')} Ce qu’on avait décidé</h3>
    ${open ? `<p class="muted small" style="margin:2px 0 6px">${plural(open, 'action')} encore ouverte${open > 1 ? 's' : ''} sur ${total} décidée${total > 1 ? 's' : ''} aux rétrospectives précédentes.</p>` : ''}
    ${actionList(sorted, today, none)}</div>`;
}

// Conclusion de la rétrospective : les actions décidées pour ce sprint, et le formulaire pour en ajouter.
function retroNewActionsHTML(cur) {
  const today = S.state.today, mine = (active().actions || []).filter(x => x.sprintId === cur.id && x.status === 'open');
  return `<div class="card" style="margin-top:12px" id="retroNewActions"><h3>${ico('idea')} Nos actions pour le prochain sprint</h3>
    ${actionList(mine, today, 'Aucune action en cours pour ce sprint : ajoutez celles que l’équipe retient.')}
    <form id="newAction" class="row cfg" ${NO_PDF} style="align-items:flex-end;margin-top:12px">
      <label class="field" style="margin:0;flex:3;min-width:240px"><span>Action</span><input type="text" name="text" required maxlength="300" placeholder="Ex. : Relire les PR sous 24 h"></label>
      <label class="field" style="margin:0;flex:1;min-width:140px"><span>Responsable</span><input type="text" name="owner" maxlength="80" placeholder="Qui ?"></label>
      <label class="field" style="margin:0"><span>Échéance</span><input type="date" name="due" min="${today}"></label>
      <button class="btn primary">${ico('plus')}Ajouter l’action</button></form></div>`;
}

// Actions terminées (réalisées ou abandonnées), de tous les sprints : rangées ici, figées, les plus récentes d'abord.
function retroDoneActionsHTML() {
  const done = (active().actions || []).filter(x => x.status !== 'open').sort((p, q) => (q.closedAt || '').localeCompare(p.closedAt || '') || (p.createdAt < q.createdAt ? 1 : -1));
  if (!done.length) return '';
  const made = done.filter(x => x.status === 'done').length, dropped = done.length - made;
  return `<details class="card act-done" id="retroDoneActions" style="margin-top:12px"${S.actDoneOpen !== false ? ' open' : ''}>
    <summary><b>Actions réalisées</b> <span class="muted">(${made}${dropped ? `, + ${dropped} abandonnée${dropped > 1 ? 's' : ''}` : ''})</span></summary>
    <ul class="act-list">${done.map(closedActionRow).join('')}</ul></details>`;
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

// Saisies des deux cartes d'actions (appelé une fois la rétrospective affichée).
function bindRetroActions(cur) {
  const a = active(), root = $('#retro');
  if (!root) return;
  $$('textarea.autogrow', root).forEach(ta => { autoGrow(ta); ta.addEventListener('input', () => autoGrow(ta)); });
  $$('textarea[data-f="text"]', root).forEach(ta => ta.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ta.blur(); } }));
  const det = $('#retroDoneActions', root);
  if (det) det.addEventListener('toggle', () => { S.actDoneOpen = det.open; });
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
      if (k !== 'del') return put({ status: k });
      if (await confirmBox('Supprimer l’action', `« ${esc(x.text)} » sera retirée du suivi.`, 'Supprimer', true)) {
        run(async () => { await api('DELETE', `/actions/${id}`); await load(); });
      }
    }));
  });
}
