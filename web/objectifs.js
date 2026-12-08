'use strict';

// Écran Objectifs de l'équipe, avec export et import des objectifs via le PDF.
// Utilise le socle (esc, modal, ico…) et app.js (S, api, active, load, render…) au moment des appels, jamais au chargement.

// ---------- Tour de table ----------
// ---------- Objectifs de l'équipe ----------
// Évolution de la météo d'un objectif depuis la photo précédente : ▲ vert, ▼ rouge, = gris.
function evoHTML(e) {
  if (e === 'up') return '<span class="evo up" title="Météo en amélioration depuis la photo précédente">▲</span>';
  if (e === 'down') return '<span class="evo down" title="Météo en baisse depuis la photo précédente">▼</span>';
  return '<span class="evo same" title="Météo inchangée depuis la photo précédente">=</span>';
}

// Petite flèche d'évolution (vue d'ensemble, PDF des objectifs).
function evoMini(e) {
  if (e === 'up') return '<span class="evo-mini up" title="En amélioration">▲</span>';
  if (e === 'down') return '<span class="evo-mini down" title="En baisse">▼</span>';
  return '<span class="evo-mini same" title="Inchangée">=</span>';
}
// Objectif atteint : pastille verte avec la date, et 🏆 à la place de la flèche d'évolution.
const achievedChip = o => (o.achievedAt || o.achieved ? `<span class="ach-chip">🏆 Atteint${o.achievedAt ? ' le ' + fmtShort(o.achievedAt) : ''}</span>`
  : o.missedAt || o.missed ? `<span class="miss-chip">✖ Non atteint${o.missedAt ? ' le ' + fmtShort(o.missedAt) : ''}</span>` : '');
const evoCell = o => (o.achievedAt || o.achieved ? '<span class="evo ach" title="Objectif atteint">🏆</span>' : o.missedAt || o.missed ? '<span class="evo" title="Objectif non atteint">✖</span>' : evoHTML(o.evolution));
const evoBetween = (w, prev) => (!prev || !W[prev] ? 'same' : GRAV[w] > GRAV[prev] ? 'up' : GRAV[w] < GRAV[prev] ? 'down' : 'same');

// Cellules jour par jour d'un objectif : météo de chaque photo et flèche par rapport au jour précédent affiché.
function objectiveCells(o, dates, byDate) {
  let prev = null;
  return dates.map(d => {
    const p = byDate[d];
    if (!p) return '<td><span class="empty" title="Pas de photo ce jour">–</span></td>';
    const x = (p.objectives || []).find(y => y.id === o.id);
    if (!x) return '<td><span class="empty">·</span></td>';
    const html = x.achieved ? '<span title="Objectif atteint">🏆</span>' : x.missed ? '<span title="Objectif non atteint">✖</span>'
      : `<span title="${W[x.weather].l}">${W[x.weather].i}</span>${prev ? evoMini(evoBetween(x.weather, prev)) : ''}`;
    prev = x.weather;
    return `<td>${html}</td>`;
  });
}

// PDF des objectifs : situation du jour, puis évolution jour après jour (photos des jours précédents).
async function objectivesPDF() {
  const a = active();
  const objs = a.objectives || [];
  if (!objs.length) return toast('Aucun objectif à exporter.', true);
  const photos = await api('GET', '/photos');
  const today = S.state.today;
  const byDate = {};
  photos.forEach(p => { if (p.date < today && (p.objectives || []).length) byDate[p.date] = p; });
  const dates = Object.keys(byDate).sort().slice(-10);
  const html = `<div class="synthese" id="objPdf">
    <div class="s-head">
      <div><h1>🎯 Objectifs — ${esc(a.teamInfo.boardName)}</h1><div style="margin-top:4px;font-size:16px">${esc(a.client.name)}${a.sprint ? ' · ' + esc(a.sprint.name) : ''}</div></div>
      <div class="meta"><b style="font-size:16px;color:#1c2433">${fmtLong(today)}</b><br>${objs.length} objectif(s)</div>
    </div>
    <div class="s-card objs"><h3>Situation au ${fmtDate(today)}</h3><table>
      <thead><tr><th>Objectif</th><th>Météo</th><th>Échéance</th><th class="evo-col">Évolution</th></tr></thead>
      <tbody>${objs.map(o => `<tr${o.achievedAt ? ' class="achieved"' : o.missedAt ? ' class="missed"' : ''}><td>${esc(o.title)} ${achievedChip(o)}${o.todayComment ? `<div class="obj-comment">${esc(o.todayComment)}</div>` : ''}</td>
        <td class="w">${W[o.weather].i} ${W[o.weather].l}</td>
        <td>${fmtDate(o.dueDate)}${!o.achievedAt && !o.missedAt && o.dueDate && o.dueDate < today ? ' <span class="late">Échéance dépassée</span>' : ''}</td>
        <td class="evo-col">${evoCell(o)}</td></tr>`).join('')}</tbody></table></div>
    <div class="s-card objs"><h3>Évolution jour après jour</h3>
      ${dates.length ? `<div class="timeline"><table>
        <thead><tr><th>Objectif</th>${dates.map(d => `<th>${fmtShort(d)}</th>`).join('')}<th>Aujourd'hui</th></tr></thead>
        <tbody>${objs.map(o => `<tr><td>${esc(o.title)}</td>${objectiveCells(o, dates, byDate).join('')}
          <td>${o.achievedAt ? '<span title="Objectif atteint">🏆</span>' : o.missedAt ? '<span title="Objectif non atteint">✖</span>' : `<span title="${W[o.weather].l}">${W[o.weather].i}</span>${evoMini(o.evolution)}`}</td></tr>`).join('')}</tbody></table></div>`
      : '<p>Pas encore de photo du jour d\'un jour précédent : l\'évolution apparaîtra à partir de la prochaine photo.</p>'}
    </div>
    <div class="foot"><span>▲ météo en amélioration · ▼ en baisse · = inchangée (par rapport à la photo précédente) · 🏆 objectif atteint</span><span>Halo</span></div>
  </div>`;
  const m = modal(`<div class="row" style="margin-bottom:12px"><h2 style="margin:0">PDF des objectifs</h2><span class="spacer"></span>
      <button class="btn primary" id="objPdfDl">${ico('download')}Télécharger le PDF</button><button class="btn" data-close>Fermer</button></div>
    <div class="synth-wrap">${html}</div>`, { wide: true });
  $('#objPdfDl', m.el).addEventListener('click', () => run(() => exportPDF($('#objPdf', m.el), `objectifs-${slug(a.teamInfo.boardName)}-${today}.pdf`, objectivesExport(a))));
}

// ---------- Export / import des objectifs via le PDF ----------
const OBJ_PDF_MARK = 'METEO-OBJECTIFS-V1:';
function toBase64(text) { const b = new TextEncoder().encode(text); let s = ''; b.forEach(x => { s += String.fromCharCode(x); }); return btoa(s); }
function fromBase64(b64) { const s = atob(b64); return new TextDecoder().decode(Uint8Array.from(s, c => c.charCodeAt(0))); }

function objectivesExport(a) {
  return {
    format: 'meteo-equipe/objectifs', version: 1, exportedAt: new Date().toISOString(),
    source: { client: a.client.name, team: a.teamInfo.boardName, date: S.state.today },
    objectives: (a.objectives || []).map(o => ({ id: o.id, title: o.title, weather: o.weather, initialWeather: o.initialWeather || '',
      dueDate: o.dueDate, achievedAt: o.achievedAt || '', missedAt: o.missedAt || '', comments: (o.comments || []).map(c => ({ date: c.date, text: c.text })) })),
  };
}

// Lit les objectifs glissés dans un PDF généré par « PDF des objectifs ».
async function readObjectivesPDF(file) {
  const text = new TextDecoder('latin1').decode(await file.arrayBuffer());
  const m = new RegExp(OBJ_PDF_MARK.replace(/[-]/g, '\\-') + '([A-Za-z0-9+/=]+)').exec(text);
  if (!m) throw new Error("Ce PDF ne contient pas d'objectifs importables. Utilisez un « PDF des objectifs » généré depuis l'onglet Objectifs (version du 16/10/2026 ou plus récente).");
  const data = JSON.parse(fromBase64(m[1]));
  if (data.format !== 'meteo-equipe/objectifs') throw new Error('Format de PDF non reconnu.');
  return data;
}

async function importObjectivesPDF(file) {
  const data = await readObjectivesPDF(file);
  const body = { objectives: data.objectives, source: data.source };
  const plan = await api('POST', '/objectives/import', body);
  const effect = it => it.action === 'nouveau' ? '<span class="chip">Nouveau</span>'
    : it.action === 'identique' ? '<span class="chip">Identique</span>'
    : `<span class="chip worse">Mise à jour : ${esc(it.changes.join(', ').replace(/(soleil|nuage|brouillard|orage)/g, w => W[w].i))}</span>`;
  const todo = plan.items.filter(it => it.action !== 'identique').length;
  const src = data.source || {};
  const m = modal(`<h2>${ico('download')} Import d'objectifs</h2>
    <p class="muted small">PDF exporté le ${fmtTime(data.exportedAt)}${src.team ? ` depuis « ${esc(src.team)} »${src.client ? ' (' + esc(src.client) + ')' : ''}` : ''}. Import dans l'équipe « ${esc(active().teamInfo.boardName)} ».</p>
    <table class="subjects"><thead><tr><th>Objectif</th><th>Météo</th><th>Échéance</th><th>Effet</th></tr></thead>
    <tbody>${plan.items.map(it => `<tr><td>${esc(it.title)}</td><td>${W[it.weather].i} ${W[it.weather].l}</td><td>${fmtDate(it.dueDate)}</td><td>${effect(it)}</td></tr>`).join('')}</tbody></table>
    ${plan.invalid ? `<div class="banner" style="margin-top:10px">${plan.invalid} objectif(s) illisible(s) ignoré(s).</div>` : ''}
    <p class="muted small">Les objectifs existants sont reconnus par leur identifiant ou leur libellé. Leurs commentaires sont complétés, jamais effacés.</p>
    <div class="actions"><button class="btn" data-close>Annuler</button>${todo ? `<button class="btn primary" id="doObjImport">Importer ${todo} objectif(s)</button>` : ''}</div>`, { wide: true });
  $('#doObjImport', m.el)?.addEventListener('click', () => run(async () => {
    const r = await api('POST', '/objectives/import?apply=1', body);
    m.close();
    toast(`📥 ${r.imported} objectif(s) importé(s).`);
    await load();
  }));
}

function autoGrow(ta) {
  ta.style.height = 'auto';
  ta.style.height = ta.scrollHeight + 2 + 'px';
}

// Objectifs rattachés à un ticket Jira : affichés sous le ticket (clé + libellé, lien Jira), indentés, les uns sous les autres ; le ticket se replie.
function objectiveRowsHTML(objs, a, today) {
  const row = (o, kind) => `<tr data-o="${o.id}"${o.achievedAt ? ' class="achieved"' : o.missedAt ? ' class="missed"' : ''}>
          <td><textarea class="inline autogrow obj-title" data-title rows="1"${o.jiraSprintId ? ' readonly title="Libellé repris de l\'objectif du sprint Jira : modifiez-le dans Jira"' : ''} aria-label="Libellé de l'objectif">${esc(o.title)}</textarea>${o.achievedAt || o.missedAt ? `<div>${achievedChip(o)}</div>` : ''}
            ${o.jiraSprintId ? `<div class="row" style="gap:4px;margin-top:2px"><span class="chip sprint-goal-chip" title="Importé de l'objectif du sprint saisi dans Jira">🎯 Objectif du sprint Jira</span>${o.jiraGoalRemoved ? '<span class="chip worse" title="Cette ligne ne figure plus dans l\'objectif du sprint Jira ; l\'objectif est conservé car vous l\'avez modifié">Retiré dans Jira</span>' : ''}</div>` : ''}</td>
          <td><textarea class="inline autogrow" data-comment rows="2" placeholder="Commentaire du jour…" aria-label="Commentaire du jour">${esc(o.todayComment)}</textarea>
            ${o.prevComment ? `<div class="prev">Précédent (${fmtShort(o.prevComment.date)}) : ${esc(o.prevComment.text)}</div>` : ''}
            ${(o.comments || []).length ? `<details class="small"><summary class="muted">Historique des commentaires (${o.comments.length})</summary>
              <ul>${[...o.comments].sort((x, y) => (x.date < y.date ? 1 : -1)).map(c => `<li><b>${fmtDate(c.date)}</b> : ${esc(c.text)}</li>`).join('')}</ul></details>` : ''}</td>
          <td><div class="wpicker" role="group" aria-label="Météo de l'objectif">${ORDER.map(w =>
            `<button data-w="${w}" class="${o.weather === w ? 'on' : ''}" title="${W[w].l}" aria-label="${W[w].l}" aria-pressed="${o.weather === w}">${W[w].i}</button>`).join('')}</div>
            <div class="wlabel">${W[o.weather].l}</div></td>
          <td><input type="date" class="inline" data-due value="${esc(o.dueDate)}" aria-label="Échéance">
            ${!o.achievedAt && !o.missedAt && o.dueDate && o.dueDate < today ? '<div><span class="chip late">Échéance dépassée</span></div>' : ''}</td>
          <td class="obj-evo">${evoCell(o)}${!o.achievedAt && W[o.prevWeather] ? `<div class="muted small" title="${({ change: 'Météo avant le dernier changement', photo: 'Météo à la dernière photo du jour', creation: 'Météo saisie à la création' })[o.refSource] || ''}">depuis ${W[o.prevWeather].i}${o.refSource === 'creation' ? ' (création)' : ''}</div>` : ''}</td>
          <td class="cfg"><div class="obj-actions">${o.achievedAt || o.missedAt
            ? '<button class="btn small" data-ach="0" title="Remettre l\'objectif en cours">↺ Rouvrir</button>'
            : `<button class="btn small ach-btn" data-ach="1" title="Marquer l'objectif comme atteint">${ico('trophy')}Atteint</button>
            <button class="btn small miss-btn" data-miss="1" title="Marquer l'objectif comme non atteint">✖ Non atteint</button>`}
            ${o.jiraSprintId ? '' : `<button class="btn link" data-del title="Supprimer l'objectif" aria-label="Supprimer l'objectif">${ico('x')}</button>`}</div></td>
        </tr>`.replace('<tr data-o', `<tr${kind !== undefined ? ` data-child="1" data-kind="${kind}"` : ''}${o.jiraSprintId ? ' data-sprint="1"' : ''} data-o`);
  objs = [...objs.filter(o => o.jiraSprintId), ...objs.filter(o => !o.jiraSprintId)];   // l'objectif du sprint (Jira) en tête
  const byKey = new Map();
  for (const o of objs) if (o.jiraKey) byKey.set(o.jiraKey, [...(byKey.get(o.jiraKey) || []), o]);
  const collapsed = collapsedKeys('objGroups'), done = new Set();
  return objs.map(o => {
    if (!o.jiraKey) return row(o);
    if (done.has(o.jiraKey)) return '';          // déjà affiché sous son ticket
    done.add(o.jiraKey);
    const kids = byKey.get(o.jiraKey), folded = collapsed.has(o.jiraKey);
    const subj = a.subjects.find(x => x.jiraKey === o.jiraKey);
    const label = kids.map(x => x.jiraSummary).find(Boolean) || subj?.title || '', type = kids.map(x => x.jiraType).find(Boolean) || subj?.jiraType || '';
    const url = a.client?.jiraUrl ? `${a.client.jiraUrl}/browse/${o.jiraKey}` : '', kind = ticketKind(type);
    return `<tr class="epic obj-parent" data-kind="${kind}" data-grp="${esc(o.jiraKey)}" title="Cliquez pour ${folded ? 'déplier' : 'replier'} les objectifs de ce ticket"><td colspan="6">
      <span class="fold-icon" aria-hidden="true">${folded ? '▸' : '▾'}</span> ${keyBadge(o.jiraKey, type, url)}${label ? ` ${url ? `<a class="obj-ticket-label" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>` : `<b>${esc(label)}</b>`}` : ''}
      ${kids.length > 1 ? `<span class="muted small">· ${kids.length} objectifs</span>` : ''}</td></tr>`
      + (folded ? '' : kids.map(x => row(x, kind)).join(''));
  }).join('');
}

function renderObjectives() {
  const a = active();
  const today = S.state.today;
  const objs = a.objectives || [];
  $('#main').innerHTML = `
    <div class="card">
      <div class="row" style="margin-bottom:6px"><h2>Objectifs</h2><span class="muted small">Ils figurent dans la synthèse du jour, avec leur météo et leur échéance. L'objectif du sprint saisi dans Jira est importé ici (une ligne = un objectif).</span>
        <span class="spacer"></span>
        <button class="btn cfg" id="objImportBtn" title="Reprendre les objectifs d'un « PDF des objectifs » généré sur un autre poste">${ico('download')}Importer un PDF d'objectifs</button>
        <input type="file" id="objPdfFile" accept=".pdf,application/pdf" hidden>
        ${objs.length ? `<button class="btn" id="objPdfBtn">${ico('download')}PDF des objectifs</button>` : ''}</div>
      <form id="newObj" class="row cfg" style="align-items:flex-end;margin:12px 0 16px">
        <label class="field" style="margin:0;flex:3;min-width:240px"><span>Objectif</span><input type="text" name="title" required placeholder="Ex. : Livrer le parcours de paiement en recette"></label>
        <div class="field" style="margin:0"><span>Météo</span><div class="wpicker" id="newObjW" role="group" aria-label="Météo de l'objectif">${ORDER.map(w =>
          `<button type="button" data-w="${w}" class="${w === 'soleil' ? 'on' : ''}" title="${W[w].l}" aria-label="${W[w].l}" aria-pressed="${w === 'soleil'}">${W[w].i}</button>`).join('')}</div></div>
        <label class="field" style="margin:0"><span>Ticket Jira</span><input type="text" name="jiraKey" placeholder="SCRUM-51 (facultatif)" pattern="[A-Za-z][A-Za-z0-9_]*-[0-9]+" title="Facultatif : clé d'un ticket Jira, ex. SCRUM-51" style="width:150px;text-transform:uppercase" autocomplete="off"></label>
        <label class="field" style="margin:0"><span>Échéance</span><input type="date" name="dueDate" required></label>
        <button class="btn primary">${ico('plus')}Ajouter l'objectif</button>
      </form>
      <div id="newObjKeyLbl" class="obj-key-lbl muted small" aria-live="polite"></div>
      ${objs.length ? `<table class="subjects objectives"><thead><tr>
          <th style="width:26%">Objectif</th><th>Commentaire du jour</th><th style="width:180px">Météo</th><th style="width:170px">Échéance</th><th style="width:150px;text-align:right">Évolution</th><th class="cfg" style="width:150px"></th>
        </tr></thead><tbody>${objectiveRowsHTML(objs, a, today)}</tbody></table>
        <p class="muted small" style="margin-top:8px">L'évolution indique le sens du dernier changement de météo depuis la dernière photo du jour d'un jour précédent (ou depuis la création de l'objectif) ; sans changement, elle compare à cette photo (ou à la météo de création).</p>`
      : emptyHTML('Aucun objectif pour l\'instant : ajoutez le premier avec le formulaire ci-dessus.')}
    </div>`;

  $('#objPdfBtn')?.addEventListener('click', () => run(objectivesPDF));
  $('#objImportBtn').addEventListener('click', () => $('#objPdfFile').click());
  $('#objPdfFile').addEventListener('change', e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) run(() => importObjectivesPDF(f));
  });
  // Les zones de texte s'agrandissent pour afficher tout le libellé ou tout le commentaire.
  $$('textarea.autogrow').forEach(ta => { autoGrow(ta); ta.addEventListener('input', () => autoGrow(ta)); });
  // Le libellé reste sur un seul paragraphe : Entrée valide la saisie.
  $$('textarea[data-title]').forEach(ta => ta.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ta.blur(); } }));
  let newWeather = 'soleil';
  $$('#newObjW button').forEach(b => b.addEventListener('click', () => {
    newWeather = b.dataset.w;
    $$('#newObjW button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
  }));
  // À la saisie d'une clé : le libellé du ticket s'affiche pour la vérifier.
  const keyIn = $('#newObj [name=jiraKey]'), keyLbl = $('#newObjKeyLbl');
  keyIn.addEventListener('change', async () => {
    const key = keyIn.value.trim().toUpperCase();
    keyLbl.textContent = '';
    if (!key) return;
    if (!keyIn.checkValidity()) { keyLbl.textContent = 'Clé invalide (ex. SCRUM-51)'; return; }
    keyLbl.textContent = 'Recherche…';
    try {
      const r = await api('GET', `/jira/issue?key=${encodeURIComponent(key)}`);
      if (keyIn.value.trim().toUpperCase() !== key) return;
      keyLbl.textContent = r.summary || 'Ticket trouvé (sans libellé)';
     
    } catch (err) { keyLbl.textContent = err.message || 'Ticket introuvable'; }
  });
  $('#newObj').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    run(async () => { await api('POST', '/objectives', { title: f.title.value, weather: newWeather, dueDate: f.dueDate.value, jiraKey: f.jiraKey.value }); await load(); });
  });
  $$('tr[data-grp]').forEach(tr => tr.addEventListener('click', e => {
    if (e.target.closest('a')) return;
    toggleCollapsed(tr.dataset.grp, 'objGroups'); renderObjectives();
  }));
  $$('tr[data-o]').forEach(tr => {
    const id = tr.dataset.o;
    const put = body => run(async () => { await api('PUT', `/objectives/${id}`, body); await load(); });
    $$('.wpicker button', tr).forEach(b => b.addEventListener('click', () => put({ weather: b.dataset.w })));
    $('[data-title]', tr).addEventListener('change', e => put({ title: e.target.value }));
    $('[data-comment]', tr).addEventListener('change', e => put({ comment: e.target.value }));
    $('[data-ach]', tr).addEventListener('click', e => put({ achieved: e.currentTarget.dataset.ach === '1', ...(e.currentTarget.dataset.ach === '0' ? { missed: false } : {}) }));
    const miss = $('[data-miss]', tr); if (miss) miss.addEventListener('click', () => put({ missed: true }));
    $('[data-due]', tr).addEventListener('change', e => put({ dueDate: e.target.value }));
    $('[data-del]', tr)?.addEventListener('click', async () => {
      const o = objs.find(x => x.id === id);
      if (await confirmBox('Supprimer l\'objectif', `L'objectif « ${esc(o.title)} » sera retiré des prochaines synthèses.`, 'Supprimer', true)) {
        run(async () => { await api('DELETE', `/objectives/${id}`); await load(); });
      }
    });
  });
}

