/* ----------------------------- Nouvelle séance, déroulés ----------------------------- */

const rsTplSummary = t => `${plural(t.steps.length, 'étape')} · ${rsMinutes(t.steps)} min`;

const RS_FMT_TABS = [['classique', 'Classiques'], ['creatif', 'Créatifs'], ['donnees', 'Données du sprint'], ['custom', 'Mes ateliers']];

// Vignette 16/9 d'un atelier du catalogue : le décor illustré, ou des colonnes de post-its, avec une pastille qui dit lequel des deux.
function rsFmtThumb(f) {
  const svg = f.scene && f.scene !== 'custom' ? RS_SCENE_SVG[f.scene] || (RS_SCENES_EXT[f.scene] || {}).svg : '';
  const colors = f.columns.map((c, j) => c.color || RS_COLORS[j % RS_COLORS.length]);
  return svg
    ? `<span class="rs-pv scn" aria-hidden="true"><svg viewBox="0 0 1200 675" preserveAspectRatio="xMidYMid slice">${svg}</svg><em>Illustration</em></span>`
    : `<span class="rs-pv cols" aria-hidden="true" style="--n:${f.columns.length}">${f.columns.map((c, j) => `<span class="pc-${colors[j]}" title="${esc(c.label)}"><b>${esc(c.label)}</b><i></i><i></i></span>`).join('')}<em>Colonnes</em></span>`;
}

// Palette de commandes : ouvre l'onglet Atelier de la Rétrospective et lance « Nouvelle séance » dès que le bouton est affiché.
paletteRegister(() => [{ id: 'retro-new', label: 'Nouvelle séance de rétrospective', group: 'Action', keywords: 'retro atelier animer', run: async () => {
  S.retroTab = 'atelier'; savePref('retroTab', 'atelier'); S.view = 'retro'; render();
  for (let i = 0; i < 40; i++) { const b = $('#rsNew'); if (b) return b.click(); await new Promise(r => setTimeout(r, 100)); }
  toast('Le bouton « Nouvelle séance » n’est pas disponible pour le moment.', true);
} }]);

// Nouvelle séance : choix de l'atelier dans le catalogue (onglets, aperçu des colonnes, usage récent), avec la suggestion de Halo.
async function retroNewSession(cur) {
  let tpl, fm, sug = {};
  try { [tpl, fm] = await Promise.all([api('GET', '/retro/templates'), api('GET', '/retro/formats')]); } catch (e) { return toast(e.message, true); }
  try { sug = await api('POST', '/retro/suggest', retroSignals(S.retroCtx)); } catch (e) { /* pas de suggestion : le catalogue reste utilisable */ }
  const colsOf = t => (t.steps.find(x => x.columns) || { columns: [] }).columns;
  const items = [...fm.formats.map(f => ({ ...f, tab: f.category })),
    ...tpl.custom.map(t => ({ id: t.id, name: t.name, tab: 'custom', description: 'Votre déroulé enregistré.', minutes: rsMinutes(t.steps), columns: colsOf(t), scene: (t.steps.find(x => x.kind === 'board') || {}).scene || '', usage: null, theme: t.theme }))];
  let sel = (items.find(x => x.id === sug.formatId) || items[0]).id, tab = items.find(x => x.id === sel).tab;
  const m = modal(`<h2>${ico('present')} Nouvelle séance de rétrospective</h2>
    <div class="row" style="align-items:flex-end"><label class="field" style="margin:0;flex:2;min-width:220px"><span>Nom de la séance</span><input type="text" id="rsName" maxlength="100" value="Rétro ${esc(cur.name)}"></label>
      <label class="field" style="margin:0;flex:1;min-width:160px"><span>Décor de l’animation</span><span class="rs-theme-pick"><select id="rsTheme">${Object.entries(RS_THEMES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><span class="rs-swatch" id="rsSwatch" aria-hidden="true"></span></span></label></div>
    ${sug.formatId ? `<div class="rs-why">${ico('idea')} <span><b>Suggestion :</b> ${esc(sug.reason)}</span></div>` : ''}
    <nav class="rs-fmt-tabs" role="tablist" aria-label="Familles d’ateliers">${RS_FMT_TABS.map(([k, l]) => `<button class="rs-fmt-tab" role="tab" data-tab="${k}">${l}</button>`).join('')}</nav>
    <div class="rs-fmts" role="radiogroup" aria-label="Atelier" id="rsFmts"></div>
    <p class="muted small">Le fil conducteur (check-in, icebreaker, actions précédentes, décision des actions, clôture) est ajouté autour des ateliers du catalogue. Vous pourrez ajuster le déroulé de la séance sans changer le modèle.</p>
    <div class="actions"><button class="btn" data-close>Annuler</button><button class="btn primary" id="rsCreate">Créer la séance</button></div>`, { wide: true });
  const draw = () => {
    $$('.rs-fmt-tab', m.el).forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    const list = items.filter(x => x.tab === tab);
    $('#rsFmts', m.el).innerHTML = list.map(f => `<button class="rs-fmt${f.id === sel ? ' sel' : ''}" role="radio" aria-checked="${f.id === sel}" data-id="${esc(f.id)}">
      ${f.id === sug.formatId ? '<span class="rs-rec">Suggéré</span>' : ''}<b>${esc(f.name)}</b>
      ${rsFmtThumb(f)}
      <small>${esc(f.description || '')}</small>
      <span class="rs-fmeta">${f.minutes} min · ${f.scene ? 'décor illustré' : plural(f.columns.length, 'colonne')}${f.usage ? ` · <span class="used">utilisé au ${esc(f.usage.sprintName || 'sprint précédent')}</span>` : ''}</span></button>`).join('')
      || '<p class="muted small">Aucun atelier enregistré : personnalisez-en un depuis « Mes déroulés ».</p>';
    $$('.rs-fmt', m.el).forEach(b => b.addEventListener('click', () => { sel = b.dataset.id; $('#rsTheme', m.el).value = rsTheme(items.find(x => x.id === sel).theme); rsUpdateSwatch(m.el); draw(); }));
  };
  $$('.rs-fmt-tab', m.el).forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; draw(); }));
  $('#rsTheme', m.el).value = rsTheme(items.find(x => x.id === sel).theme);
  $('#rsTheme', m.el).addEventListener('change', () => rsUpdateSwatch(m.el));
  rsUpdateSwatch(m.el);
  draw();
  $('#rsCreate', m.el).addEventListener('click', () => run(async () => {
    const s = await api('POST', '/retro/sessions', { templateId: sel, name: $('#rsName', m.el).value, sprintId: cur.id || 0, sprintName: cur.name, theme: $('#rsTheme', m.el).value });
    m.close();
    await retroAnimFill(cur);
    retroStage(s, cur);
  }));
}

// Pool de questions de l’icebreaker : on voit toutes les questions par catégorie, on masque celles qu'on ne veut plus, on ajoute les siennes.
async function retroQuestionsModal() {
  let data;
  try { data = await api('GET', '/retro/questions'); } catch (e) { return toast(e.message, true); }
  let cat = data.categories[0].key;
  const m = modal(`<h2>Questions de l’icebreaker</h2><p class="muted small" id="rqCount"></p>
    <div class="rs-ed-cats" id="rqTabs" role="tablist"></div><ul class="rs-qlist" id="rqList"></ul>
    <form class="row" id="rqAdd" style="align-items:flex-end;margin-top:10px"><label class="field" style="margin:0;flex:1;min-width:240px"><span>Ajouter une question (catégorie affichée)</span><input type="text" name="text" maxlength="200" placeholder="Ex. : Quel est votre mot du sprint ?" required></label>
      <button class="btn primary">${ico('plus')}Ajouter</button></form>
    <div class="actions"><button class="btn primary" data-close>Fermer</button></div>`, { wide: true });
  const draw = () => {
    const list = data.questions.filter(q => q.category === cat);
    const avail = data.questions.filter(q => !q.hidden).length;
    $('#rqCount', m.el).textContent = `${avail} question${avail > 1 ? 's' : ''} disponible${avail > 1 ? 's' : ''} sur ${data.questions.length}. Une question masquée n’est jamais tirée.`;
    $('#rqTabs', m.el).innerHTML = data.categories.map(c => `<button class="chip rs-cat${c.key === cat ? ' on' : ''}" data-k="${c.key}">${esc(c.label)} (${data.questions.filter(q => q.category === c.key).length})</button>`).join('');
    $('#rqList', m.el).innerHTML = list.map(q => `<li data-id="${esc(q.id)}"><label class="row small" style="gap:6px;flex:1"><input type="checkbox" data-do="hide" ${q.hidden ? 'checked' : ''}> <span${q.hidden ? ' class="muted"' : ''}>${esc(q.text)}</span></label>
      ${q.custom ? `<span class="chip">à vous</span><button class="btn link" data-do="del" aria-label="Supprimer la question" title="Supprimer la question">${ico('x')}</button>` : ''}</li>`).join('') || '<li class="muted small">Aucune question.</li>';
    $$('[data-k]', m.el).forEach(b => b.addEventListener('click', () => { cat = b.dataset.k; draw(); }));
    $$('li[data-id]', m.el).forEach(li => {
      const id = li.dataset.id, q = data.questions.find(x => x.id === id);
      $('[data-do="hide"]', li).addEventListener('change', e => run(async () => { await api('PUT', `/retro/questions/${id}`, { hidden: e.target.checked }); q.hidden = e.target.checked; draw(); }));
      $('[data-do="del"]', li)?.addEventListener('click', () => run(async () => { await api('DELETE', `/retro/questions/${id}`); data.questions = data.questions.filter(x => x.id !== id); draw(); }));
    });
  };
  $('#rqAdd', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const text = e.target.elements.text.value.trim();
    if (!text) return;
    run(async () => { const q = await api('POST', '/retro/questions', { text, category: cat }); data.questions.push({ ...q, custom: true, hidden: false }); e.target.reset(); draw(); });
  });
  draw();
}

// Thèmes courants de l'équipe : proposés pour nommer les groupes de post-its (masquer un thème intégré, ajouter les siens).
async function retroThemesModal(onClose) {
  let data;
  try { data = await api('GET', '/retro/themes'); } catch (e) { return toast(e.message, true); }
  const m = modal(`<h2>Thèmes courants</h2><p class="muted small" id="rtCount"></p><ul class="rs-qlist" id="rtList"></ul>
    <form class="row" id="rtAdd" style="align-items:flex-end;margin-top:10px"><label class="field" style="margin:0;flex:1;min-width:240px"><span>Ajouter un thème</span><input type="text" name="name" maxlength="60" placeholder="Ex. : Onboarding" required></label>
      <button class="btn primary">${ico('plus')}Ajouter</button></form>
    <div class="actions"><button class="btn primary" data-close>Fermer</button></div>`, { wide: true, onClose });
  const draw = () => {
    const avail = data.themes.filter(t => !t.hidden).length;
    $('#rtCount', m.el).textContent = `${avail} thème${avail > 1 ? 's' : ''} proposé${avail > 1 ? 's' : ''} sur ${data.themes.length}. Un thème masqué n’est jamais proposé ni suggéré.`;
    $('#rtList', m.el).innerHTML = data.themes.map(t => `<li data-id="${esc(t.id)}"><label class="row small" style="gap:6px;flex:1"><input type="checkbox" data-do="hide" ${t.hidden ? 'checked' : ''}> <span${t.hidden ? ' class="muted"' : ''}>${esc(t.name)}</span> <span class="muted small">${t.hidden ? 'masqué' : ''}</span></label>
      ${t.custom ? `<span class="chip">à vous</span><button class="btn link" data-do="del" aria-label="Supprimer le thème ${esc(t.name)}" title="Supprimer le thème">${ico('x')}</button>` : ''}</li>`).join('');
    $$('li[data-id]', m.el).forEach(li => {
      const id = li.dataset.id, t = data.themes.find(x => x.id === id);
      $('[data-do="hide"]', li).addEventListener('change', e => run(async () => { await api('PUT', `/retro/themes/${id}`, { hidden: e.target.checked }); t.hidden = e.target.checked; draw(); }));
      $('[data-do="del"]', li)?.addEventListener('click', () => run(async () => { await api('DELETE', `/retro/themes/${id}`); data.themes = data.themes.filter(x => x.id !== id); draw(); }));
    });
  };
  $('#rtAdd', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim();
    if (!name) return;
    run(async () => { const t = await api('POST', '/retro/themes', { name }); data.themes.push({ ...t, keywords: [], custom: true, hidden: false }); e.target.reset(); draw(); });
  });
  draw();
}

async function retroTemplatesModal() {
  let tpl;
  try { tpl = await api('GET', '/retro/templates'); } catch (e) { return toast(e.message, true); }
  const row = (t, builtin) => `<li data-t="${esc(t.id)}"><div class="rs-session-main"><b>${esc(t.name)}</b> <span class="muted small">· ${rsTplSummary(t)}</span>${builtin ? `<br><span class="muted small">${esc(t.description)}</span>` : ''}</div>
    <span class="rs-session-btns">${builtin ? '<button class="btn small" data-do="perso">Personnaliser</button>'
      : '<button class="btn small" data-do="edit">Modifier</button><button class="btn link" data-do="del" aria-label="Supprimer le déroulé" title="Supprimer le déroulé">' + ico('x') + '</button>'}</span></li>`;
  const m = modal(`<h2>Mes déroulés</h2>
    <p class="muted small">Les déroulés enregistrés ici se réutilisent à chaque rétrospective de l’équipe. « Personnaliser » crée votre copie d’un format prédéfini.</p>
    <h4 class="act-sub">Vos déroulés <span class="muted">(${tpl.custom.length})</span></h4>
    ${tpl.custom.length ? `<ul class="rs-sessions">${tpl.custom.map(t => row(t, false)).join('')}</ul>` : '<p class="muted small">Aucun pour l’instant.</p>'}
    <h4 class="act-sub">Formats prédéfinis</h4><ul class="rs-sessions">${tpl.builtin.map(t => row(t, true)).join('')}</ul>
    <div class="actions"><button class="btn" id="rsTplNew">${ico('plus')}Nouveau déroulé</button><button class="btn primary" data-close>Fermer</button></div>`, { wide: true });
  const save = (id) => async (name, steps, _t, look) => {
    if (id) await api('PUT', `/retro/templates/${id}`, { name, steps, ...look }); else await api('POST', '/retro/templates', { name, steps, ...look });
    toast('Déroulé enregistré.'); retroTemplatesModal();
  };
  $('#rsTplNew', m.el).addEventListener('click', () => { m.close(); retroEditor({ title: 'Nouveau déroulé', name: '', steps: tpl.builtin[0].steps, theme: tpl.builtin[0].theme, mode: 'template', onSave: save(null) }); });
  $$('li[data-t]', m.el).forEach(li => {
    const id = li.dataset.t, mine = tpl.custom.find(t => t.id === id), b = tpl.builtin.find(t => t.id === id);
    $('[data-do="edit"]', li)?.addEventListener('click', () => { m.close(); retroEditor({ title: 'Modifier le déroulé', name: mine.name, steps: mine.steps, theme: mine.theme, bgImage: mine.bgImage, mode: 'template', onSave: save(id) }); });
    $('[data-do="perso"]', li)?.addEventListener('click', () => { m.close(); retroEditor({ title: 'Personnaliser le format', name: `${b.name} (perso)`, steps: b.steps, theme: b.theme, mode: 'template', onSave: save(null) }); });
    $('[data-do="del"]', li)?.addEventListener('click', async () => {
      if (await confirmBox('Supprimer le déroulé', `« ${esc(mine.name)} » sera supprimé. Les séances déjà créées ne changent pas.`, 'Supprimer', true)) {
        run(async () => { await api('DELETE', `/retro/templates/${id}`); m.close(); retroTemplatesModal(); });
      }
    });
  });
}

/* ----------------------------- Éditeur de déroulé ----------------------------- */

// mode : 'template' (nom + étapes) ou 'session' (idem, avec option d'enregistrer aussi comme modèle).
function retroEditor({ title, name, steps, theme, bgImage, mode, onSave }) {
  const work = JSON.parse(JSON.stringify(steps)), look = { theme: rsTheme(theme), bgImage: bgImage || '' };
  let m;
  const stepHTML = (s, i) => `<div class="rs-ed-step" data-i="${i}">
    <div class="rs-ed-head"><span class="chip">${i + 1}. ${s.kind === 'draw' && s.draw === 'icebreaker' ? RS_KINDS.icebreaker : RS_KINDS[s.kind]}</span>
      <input type="text" data-f="icon" class="rs-icon-in" value="${esc(s.icon || '')}" maxlength="8" placeholder="🙂" aria-label="Pictogramme (émoji)" title="Pictogramme (émoji)">
      <input type="text" data-f="title" value="${esc(s.title)}" maxlength="100" placeholder="Titre de l’étape" aria-label="Titre de l’étape">
      <label class="rs-min"><input type="number" data-f="minutes" min="0" max="180" value="${s.minutes}" aria-label="Durée en minutes"> min</label>
      <span class="rs-ed-btns"><button class="btn small" data-do="up" ${i === 0 ? 'disabled' : ''} aria-label="Monter" title="Monter">↑</button><button class="btn small" data-do="down" ${i === work.length - 1 ? 'disabled' : ''} aria-label="Descendre" title="Descendre">↓</button>
      <button class="btn link" data-do="del" aria-label="Supprimer l’étape" title="Supprimer l’étape">${ico('x')}</button></span></div>
    <div class="rs-ed-body">
      ${s.kind === 'data' ? `<label class="field"><span>Diapo affichée</span><select data-f="slide">${Object.entries(RS_SLIDES).map(([k, l]) => `<option value="${k}" ${s.slide === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      ${s.kind === 'draw' ? `<label class="field"><span>Que tirer au sort ?</span><select data-f="draw"><option value="icebreaker" ${s.draw === 'icebreaker' ? 'selected' : ''}>Icebreaker : une question du pool de l’équipe</option><option value="question" ${s.draw === 'question' ? 'selected' : ''}>Une question de ma liste</option><option value="member" ${s.draw === 'member' ? 'selected' : ''}>Un membre de l’équipe (qui commence ?)</option></select></label>
        ${s.draw === 'icebreaker' ? `<div class="field"><span>Catégories de questions (aucune cochée : toutes)</span><div class="rs-ed-cats">${Object.entries(RS_QCATS).map(([k, l]) => `<label class="row small" style="gap:4px"><input type="checkbox" data-f="cat" value="${k}" ${(s.categories || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
          <div class="row" style="align-items:flex-end"><label class="field" style="margin:0"><span>Temps de réponse (secondes)</span><input type="number" data-f="seconds" min="10" max="120" value="${s.seconds || 30}" style="width:90px"></label>
            <button class="btn link" type="button" data-do="questions">Gérer les questions de l’icebreaker</button></div>` : ''}
        ${s.draw === 'question' ? `<label class="field"><span>Questions (une par ligne)</span><textarea data-f="questions" rows="${Math.min(8, Math.max(3, (s.questions || []).length))}">${esc((s.questions || []).join('\n'))}</textarea></label>` : ''}` : ''}
      ${s.kind === 'board' ? `<div class="row" style="align-items:flex-end"><label class="field" style="margin:0"><span>Décor</span><select data-f="scene">${Object.entries(RS_SCENES).map(([k, l]) => `<option value="${k}" ${s.scene === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${s.scene === 'custom' ? `<div class="rs-img"><span class="rs-img-prev" ${s.bgImage ? `style="background-image:url('${esc(s.bgImage)}')"` : 'hidden'}></span><label class="btn small">${ico('plus')}Choisir l’image<input type="file" data-f="boardimg" accept="image/png,image/jpeg,image/webp" hidden></label></div>` : ''}</div>` : ''}
      ${s.kind === 'group' ? `<label class="field"><span>Collecte à regrouper</span><select data-f="source">${(cands => (cands.some(x => x.id === s.source) ? '' : `<option value="" selected>${cands.length ? '(collecte introuvable ou placée après : choisissez-en une)' : '(ajoutez d’abord une collecte avant cette étape)'}</option>`) + cands.map(x => `<option value="${esc(x.id)}" ${s.source === x.id ? 'selected' : ''}>${esc(x.title)}</option>`).join(''))(work.slice(0, i).filter(x => x.kind === 'postits'))}</select></label>
        <p class="small muted">Les post-its rangés par thème sont ensuite votés à l’étape « Vote ». <button class="btn link small" type="button" data-do="themes">Gérer les thèmes courants</button></p>` : ''}
      ${s.kind === 'vote' ? `<label class="field"><span>Collecte à voter</span><select data-f="source">${(cands => (cands.some(x => x.id === s.source) ? '' : `<option value="" selected>${cands.length ? '(collecte introuvable ou placée après : choisissez-en une)' : '(ajoutez d’abord une collecte avant cette étape)'}</option>`) + cands.map(x => `<option value="${esc(x.id)}" ${s.source === x.id ? 'selected' : ''}>${esc(x.title)}</option>`).join(''))(work.slice(0, i).filter(x => x.kind === 'postits' || x.kind === 'board'))}</select></label>
        <p class="small muted">Le vote s’ouvre et se ferme dans cette étape ; la collecte, elle, ne sert qu’à recueillir les post-its.</p>` : ''}
      ${s.kind === 'postits' || s.kind === 'board' ? rsColsHTML(s) : ''}
      <label class="field"><span>${s.kind === 'text' ? 'Texte affiché' : 'Consigne affichée (facultative)'}</span><textarea data-f="text" rows="2" maxlength="2000">${esc(s.text)}</textarea></label>
    </div></div>`;
  // Reporte les saisies de la fenêtre dans `work` (avant de modifier la structure ou d'enregistrer).
  const read = () => $$('.rs-ed-step', m.el).forEach(el => {
    const s = work[Number(el.dataset.i)], f = k => $(`[data-f="${k}"]`, el);
    s.title = f('title').value; s.minutes = Number(f('minutes').value) || 0; s.text = f('text').value; s.icon = f('icon').value.trim();
    if (s.kind === 'draw' && f('draw').value === 'icebreaker') {
      s.draw = 'icebreaker';
      if (f('seconds')) { s.categories = $$('[data-f="cat"]', el).filter(c => c.checked).map(c => c.value); s.seconds = Math.min(120, Math.max(10, Number(f('seconds').value) || 30)); }   // absent juste après un changement de type de tirage
    } else if (s.kind === 'draw') { s.draw = f('draw').value; if (s.draw === 'question') s.questions = f('questions') ? f('questions').value.split('\n').map(q => q.trim()).filter(Boolean) : (s.questions || []); }
    if (s.kind === 'data') s.slide = f('slide').value;
    if (s.kind === 'group' || s.kind === 'vote') s.source = f('source').value;
    if (s.kind === 'board') s.scene = f('scene').value;
    if (s.kind === 'postits' || s.kind === 'board') {
      s.columns = $$('.rs-colrow', el).map(r => ({ id: r.dataset.id, color: $('[data-c="color"]', r).value, emoji: $('[data-c="emoji"]', r).value.trim(), label: $('[data-c="label"]', r).value }));
      s.vote = true; s.votes = Number(f('votes').value) || 3;
    }
  });
  const draw = () => {
    work.forEach(x => { if ((x.kind === 'postits' || x.kind === 'board') && !x.id) x.id = rsNewId(); });   // une étape Regrouper doit pouvoir désigner sa collecte avant l'enregistrement
    $('#rsSteps', m.el).innerHTML = work.map(stepHTML).join('');
    $('#rsTotal', m.el).textContent = `${plural(work.length, 'étape')} · ${rsMinutes(work)} min`;
    $$('.rs-ed-step', m.el).forEach(el => {
      const i = Number(el.dataset.i);
      $$('[data-do]', el).forEach(b => b.addEventListener('click', () => {
        read();
        const k = b.dataset.do;
        if (k === 'questions') return void retroQuestionsModal();
        if (k === 'themes') return void retroThemesModal();
        if (k === 'coladd') work[i].columns.push({ id: '', emoji: '', label: 'Nouvelle colonne', color: '' });
        else if (k === 'coldel') work[i].columns.splice(Number(b.closest('.rs-colrow').dataset.j), 1);
        else if (k === 'del') work.splice(i, 1);
        else { const j = i + (k === 'up' ? -1 : 1); [work[i], work[j]] = [work[j], work[i]]; }
        draw();
      }));
      $('[data-f="scene"]', el)?.addEventListener('change', () => { read(); draw(); });
      $('[data-f="boardimg"]', el)?.addEventListener('change', e => run(async () => { const f = e.target.files[0]; if (!f) return; read(); work[i].bgImage = await rsReadImage(f); draw(); }));
      $('[data-f="draw"]', el)?.addEventListener('change', () => { read(); if (work[i].draw === 'question' && !(work[i].questions || []).length) work[i].questions = [...RS_NEW.draw.questions]; if (work[i].draw === 'icebreaker') { work[i].categories = work[i].categories || []; work[i].seconds = work[i].seconds || 30; } draw(); });
      $$('[data-f="minutes"]', el).forEach(inp => inp.addEventListener('input', () => { read(); $('#rsTotal', m.el).textContent = `${plural(work.length, 'étape')} · ${rsMinutes(work)} min`; }));
    });
  };
  m = modal(`<h2>${esc(title)}</h2>
    <label class="field"><span>${mode === 'session' ? 'Nom de la séance' : 'Nom du déroulé'}</span><input type="text" id="rsEdName" maxlength="100" value="${esc(name)}"></label>
    <div class="row" style="margin:4px 0 8px"><b id="rsTotal"></b><span class="spacer"></span>
      <select id="rsAddKind" aria-label="Type d’étape">${Object.entries(RS_KINDS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <button class="btn" id="rsAdd">${ico('plus')}Ajouter une étape</button></div>
    ${rsLookHTML(look.theme, look.bgImage)}
    <div id="rsSteps" class="rs-ed-steps"></div>
    ${mode === 'session' ? `<label class="field"><span>Enregistrer aussi ce déroulé comme modèle sous le nom (facultatif)</span><input type="text" id="rsAsTpl" maxlength="80" placeholder="Ex. : Ma rétro Voilier"></label>` : ''}
    <div class="actions"><button class="btn" data-close>Annuler</button><button class="btn primary" id="rsEdSave">Enregistrer</button></div>`, { wide: true });
  draw();
  rsBindLook(m.el, look);
  $('#rsAdd', m.el).addEventListener('click', () => { read(); const st = JSON.parse(JSON.stringify(RS_NEW[$('#rsAddKind', m.el).value])); work.push(st);
    if (st.kind === 'group') { const c = [...work].reverse().find(x => x.kind === 'postits'); st.source = c ? (c.id = c.id || rsNewId()) : ''; }
    if (st.kind === 'vote') { const c = [...work].reverse().find(x => x.kind === 'postits' || x.kind === 'board'); st.source = c ? (c.id = c.id || rsNewId()) : ''; }
    draw(); $$('.rs-ed-step', m.el).pop().scrollIntoView({ block: 'nearest' }); });
  $('#rsEdSave', m.el).addEventListener('click', () => run(async () => {
    read();
    await onSave($('#rsEdName', m.el).value, work, mode === 'session' ? $('#rsAsTpl', m.el).value.trim() : '', { ...look });
    m.close();
  }));
}
