'use strict';
// Animation de rétrospective : le Scrum Master compose un déroulé minuté (étapes de texte, diapos de données du sprint,
// collectes de post-its avec vote, décision des actions), puis l'anime en plein écran (partage d'écran Teams).
//  - Déroulés : formats prédéfinis + modèles de l'équipe, réutilisables d'un sprint à l'autre.
//  - Séance : copie du déroulé pour un sprint ; ses post-its sont saisis en direct par le Scrum Master.
// Les règles (validation, votes, colonnes) sont côté serveur (server/retro.js) ; ici, affichage et saisies.
// Utilise les fonctions de app.js (api, run, modal, confirmBox, ico, esc…) et de suivi.js (NO_PDF) au moment des appels.

const RS_KINDS = { text: 'Texte', summary: 'Résumé de clôture', checkin: 'Check-in météo', roti: 'ROTI (utilité de la rétro)', icebreaker: 'Icebreaker (question du pool)', data: 'Données du sprint', postits: 'Collecte de post-its', actions: 'Décision des actions', draw: 'Tirage au sort', board: 'Tableau libre (post-its sur un décor)', group: 'Regroupement par thèmes', vote: 'Vote sur les post-its' };
const RS_SCENES = { route: 'La route du sprint', voilier: 'Voilier sur la mer', montagne: 'La montagne', ...Object.fromEntries(Object.entries(RS_SCENES_EXT).filter(([, v]) => v.name).map(([k, v]) => [k, v.name])), custom: 'Mon image' };
const RS_COLOR_NAMES = { '': 'Auto', yellow: '🟨 Jaune', pink: '🩷 Rose', blue: '🟦 Bleu', green: '🟩 Vert', orange: '🟧 Orange', purple: '🟪 Violet', red: '🟥 Rouge', teal: '🩵 Turquoise' };
const RS_THEMES = { sobre: 'Sobre (suit le mode clair ou sombre)', graphite: 'Graphite', papier: 'Papier (clair)', blueprint: 'Plan technique', zen: 'Zen', ocean: 'Océan', espace: 'Espace', aurore: 'Aurore boréale', jungle: 'Forêt', montagne: 'Montagnes', dunes: 'Dunes', sunset: 'Coucher de soleil', ville: 'Ville de nuit', volcan: 'Volcan', cinema: 'Cinéma' };
// Couleurs d'aperçu (fond, accent) de chaque décor, pour la pastille à côté de la liste ; mêmes valeurs que les .rs.th-* de style.css.
const RS_SWATCH = { sobre: ['#0f1219', '#6c8cff'], graphite: ['#16181b', '#a5b4fc'], papier: ['#f6f1e6', '#b45309'], blueprint: ['#0a2a4a', '#7dd3fc'], zen: ['#14161a', '#f87171'], ocean: ['#06202e', '#38bdf8'], espace: ['#0a0a1f', '#a78bfa'], aurore: ['#050f1a', '#4ade80'], jungle: ['#06190f', '#34d399'], montagne: ['#0a1220', '#60a5fa'], dunes: ['#1c130b', '#fbbf24'], sunset: ['#1a0f2e', '#fb923c'], ville: ['#0b0f1d', '#22d3ee'], volcan: ['#140808', '#f97316'], cinema: ['#120d0a', '#f59e0b'] };
const rsSwatchStyle = k => (RS_SWATCH[k] ? `--sw:linear-gradient(135deg,${RS_SWATCH[k][0]} 55%,${RS_SWATCH[k][1]})` : '');
function rsUpdateSwatch(root) { const sel = $('#rsTheme', root), sw = $('#rsSwatch', root); if (sel && sw) sw.setAttribute('style', rsSwatchStyle(sel.value)); }
const RS_COLORS = ['yellow', 'pink', 'blue', 'green', 'orange', 'purple', 'red', 'teal'];   // même ordre que server/retro.js
const RS_REACTS = ['👍', '🔥', '👏', '💡'];
const rsTheme = v => (v in RS_THEMES ? v : 'sobre');
const RS_SLIDES = {
  goal: 'Objectif du sprint', stats: 'Le sprint en chiffres', trend: 'Météo de l’équipe, jour après jour', journeys: 'Sujets passés par le brouillard ou l’orage',
  unfinished: 'Tickets non terminés', impediments: 'Impediments', lastActions: 'Actions des rétros précédentes',
};
const RS_NEW = {
  vote: { kind: 'vote', title: 'Vote', minutes: 5, icon: '🗳️', text: 'Chacun répartit ses voix sur les post-its qui comptent le plus pour lui.', source: '' },
  group: { kind: 'group', title: 'Regrouper par thèmes', minutes: 5, icon: '🧩', text: 'Faites glisser les post-its sous un thème, puis nommez-le.', source: '' },
  summary: { kind: 'summary', title: 'Clôture et résumé', minutes: 3, text: 'Un mot chacun sur cette rétro, puis relisez ensemble ce qui a été décidé.', icon: '🎉' },
  roti: { kind: 'roti', title: 'ROTI', minutes: 3, text: 'Cette rétro valait-elle le temps passé ? 1 = temps perdu · 5 = à refaire tel quel.', icon: '📈' },
  checkin: { kind: 'checkin', title: 'Check-in météo', minutes: 3, text: 'Chacun donne sa météo du moment, sans discours.', icon: '🌦️' },
  icebreaker: { kind: 'draw', draw: 'icebreaker', title: 'Icebreaker', minutes: 4, text: 'Une question pour libérer la parole.', icon: '🎲', categories: [], seconds: 30 },
  text: { kind: 'text', title: 'Nouvelle étape', minutes: 5, text: '', icon: '💬' },
  data: { kind: 'data', title: 'Données du sprint', minutes: 5, text: '', slide: 'stats', icon: '📊' },
  postits: { kind: 'postits', title: 'Collecte', minutes: 10, text: '', icon: '📝', vote: true, votes: 3, columns: [{ id: '', emoji: '👍', label: 'Ce qui va bien', color: 'green' }, { id: '', emoji: '👎', label: 'À améliorer', color: 'pink' }] },
  actions: { kind: 'actions', title: 'Décider des actions', minutes: 10, icon: '🎯', text: 'Retenez peu d’actions, concrètes, avec un responsable et une échéance.' },
  board: { kind: 'board', title: 'Sur la route', minutes: 12, text: 'Placez vos post-its sur le décor.', icon: '🗺️', scene: 'route', bgImage: '', vote: true, votes: 3,
    columns: [{ id: '', emoji: '🚀', label: 'Ce qui a fait avancer', color: 'green' }, { id: '', emoji: '🚧', label: 'Obstacles', color: 'red' }, { id: '', emoji: '💡', label: 'Idées', color: 'yellow' }] },
  draw: { kind: 'draw', title: 'Tirage au sort', minutes: 3, text: '', icon: '🎲', draw: 'question', questions: ['Quel est le meilleur moment du sprint ?', 'Un mot pour résumer ce sprint ?', 'Qui voulez-vous remercier, et pourquoi ?'] },
};
const rsMinutes = steps => steps.reduce((n, s) => n + (s.minutes || 0), 0);
const rsBr = t => esc(t).replace(/\n/g, '<br>');
// Nom du thème d'un post-it ('' s'il n'est rangé nulle part) ; `sess` : la séance, par défaut celle de l'animation.
const rsThemeName = (n, sess = RS.s) => { const t = ((sess && sess.themes || {})[n.stepId] || []).find(x => x.id === n.theme); return t ? t.name : ''; };
const rsNewId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
// Étape « Vote » rattachée à une collecte (c'est elle qui ouvre et ferme le vote), ou null.
const rsVoteOf = (steps, collectId) => steps.find(x => x.kind === 'vote' && x.source === collectId) || null;
const rsColorOf = (st, c) => c.color || RS_COLORS[st.columns.indexOf(c) % RS_COLORS.length];
const rsColsHTML = s => `<div class="rs-colrows"><span class="small muted">Colonnes (couleur, émoji, titre)</span>${s.columns.map((c, j) => `<div class="rs-colrow" data-id="${esc(c.id)}" data-j="${j}">
    <select data-c="color" aria-label="Couleur de la colonne">${Object.entries(RS_COLOR_NAMES).map(([k, l]) => `<option value="${k}" ${(c.color || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <input type="text" data-c="emoji" class="rs-icon-in" value="${esc(c.emoji || '')}" maxlength="8" placeholder="🙂" aria-label="Émoji de la colonne">
    <input type="text" data-c="label" value="${esc(c.label)}" maxlength="40" placeholder="Titre de la colonne" aria-label="Titre de la colonne">
    <button class="btn link" data-do="coldel" ${s.columns.length <= 1 ? 'disabled' : ''} aria-label="Supprimer la colonne" title="Supprimer la colonne">${ico('x')}</button></div>`).join('')}
  <button class="btn small" data-do="coladd" ${s.columns.length >= 6 ? 'disabled' : ''}>${ico('plus')}Ajouter une colonne</button></div>
  <div class="row"><label class="row small" style="gap:4px">Votes par personne (à l’étape de vote) <input type="number" data-f="votes" min="1" max="10" value="${s.votes || 3}" style="width:64px"></label></div>`;

/* ----------------------------- Décor : thème et image de fond ----------------------------- */

const rsLookHTML = (theme, img) => `<div class="rs-look"><label class="field" style="margin:0"><span>Décor de l’animation</span>
    <span class="rs-theme-pick"><select id="rsTheme">${Object.entries(RS_THEMES).map(([k, l]) => `<option value="${k}" ${rsTheme(theme) === k ? 'selected' : ''}>${l}</option>`).join('')}</select><span class="rs-swatch" id="rsSwatch" style="${rsSwatchStyle(rsTheme(theme))}" aria-hidden="true"></span></span></label>
  <div class="rs-img"><span class="rs-img-prev" id="rsImgPrev" ${img ? `style="background-image:url('${esc(img)}')"` : 'hidden'}></span>
    <label class="btn small">${ico('plus')}Image de fond<input type="file" id="rsImgFile" accept="image/png,image/jpeg,image/webp" hidden></label>
    <button type="button" class="btn link small" id="rsImgDel" ${img ? '' : 'hidden'}>Retirer l’image</button></div></div>`;

// Image choisie : réduite (1280 px au plus) et recompressée en JPEG avant envoi, pour rester légère dans les données.
function rsReadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.75, out = c.toDataURL('image/jpeg', q);
      while (out.length > 800000 && q > 0.3) { q -= 0.15; out = c.toDataURL('image/jpeg', q); }
      out.length > 800000 ? reject(new Error('Image trop lourde : choisissez-en une plus petite.')) : resolve(out);
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible.')); };
    im.src = url;
  });
}
// Branche les deux contrôles du décor ; `look` ({ theme, bgImage }) est mis à jour au fil des choix.
function rsBindLook(root, look) {
  $('#rsTheme', root).addEventListener('change', e => { look.theme = e.target.value; rsUpdateSwatch(root); });
  $('#rsImgFile', root).addEventListener('change', e => run(async () => {
    const f = e.target.files[0];
    if (!f) return;
    look.bgImage = await rsReadImage(f);
    const pv = $('#rsImgPrev', root);
    pv.hidden = false; pv.style.backgroundImage = `url("${look.bgImage}")`; $('#rsImgDel', root).hidden = false;
  }));
  $('#rsImgDel', root).addEventListener('click', () => { look.bgImage = ''; $('#rsImgPrev', root).hidden = true; $('#rsImgDel', root).hidden = true; });
}

/* ----------------------------- Carte « Animer la rétrospective » (page Rétrospective) ----------------------------- */

// Contexte du sprint affiché, posé par renderHistory : de quoi construire les diapos de données.
function retroAnimHTML(cur) {
  return `<div class="card" style="margin-bottom:12px" id="retroAnim" ${NO_PDF}><h3>${ico('present')} Animer la rétrospective</h3>
    <p class="muted small" style="margin:2px 0 8px">Composez un déroulé minuté, puis animez-le en plein écran (partage d’écran Teams) : vous saisissez les post-its de l’équipe en direct.</p>
    <div id="retroAnimBody"><p class="muted small">⏳ Chargement…</p></div>
    <h4 class="act-sub">Supports (pages à composer, export PDF ou PNG)</h4><div id="retroDecksBody"><p class="muted small">⏳ Chargement…</p></div></div><div id="retroReport"></div>`;
}

async function retroAnimFill(cur) {
  const body = $('#retroAnimBody');
  if (!body) return;
  let sessions;
  try { sessions = (await api('GET', `/retro/sessions?sprintId=${cur.id || 0}`)).filter(s => s.sprintId === (cur.id || 0)); } catch (e) { body.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; return; }
  if (!$('#retroAnimBody')) return;   // l'utilisateur a changé de sprint pendant le chargement
  // Séance terminée : son support « Bilan » existe. Il n'est créé d'office qu'à la clôture du déroulé (dkAuto) ; un support composé à la main n'a pas de sessionId.
  let finished = new Set();
  try { finished = new Set((await api('GET', `/retro/decks?sprintId=${cur.id || 0}`)).map(d => d.sessionId).filter(Boolean)); } catch (e) { /* sans support lisible, aucune séance n'est marquée terminée */ }
  if (!$('#retroAnimBody')) return;
  const row = s => `<li class="rs-session${finished.has(s.id) ? ' finished' : ''}" data-s="${esc(s.id)}"><div class="rs-session-main"><b>${esc(s.name)}</b>${finished.has(s.id) ? ' <span class="chip done">✓ Séance terminée</span>' : ''}
      <span class="muted small">${esc(s.templateName)} · ${plural(s.steps.length, 'étape')} · ${rsMinutes(s.steps)} min · ${plural(s.notes.length, 'post-it')} · ${fmtDate(s.createdAt.slice(0, 10))}</span></div>
    <span class="rs-session-btns"><button class="btn primary small" data-do="play">${ico('present')}Animer</button><button class="btn small" data-do="edit">Modifier le déroulé</button>
    <button class="btn link" data-do="del" title="Supprimer la séance" aria-label="Supprimer la séance">${ico('x')}</button></span></li>`;
  body.innerHTML = `${sessions.length ? `<ul class="rs-sessions">${sessions.map(row).join('')}</ul>` : '<p class="muted small">Aucune séance préparée pour ce sprint.</p>'}
    <div class="row" style="margin-top:8px"><button class="btn primary" id="rsNew">${ico('plus')}Nouvelle séance</button><button class="btn" id="rsTemplates">Mes déroulés</button><button class="btn" id="rsQuestions">Questions de l’icebreaker</button></div>`;
  $('#rsNew').addEventListener('click', () => retroNewSession(cur));
  $('#rsTemplates').addEventListener('click', () => retroTemplatesModal());
  $('#rsQuestions').addEventListener('click', () => retroQuestionsModal());
  $$('li[data-s]', body).forEach(li => {
    const s = sessions.find(x => x.id === li.dataset.s);
    $('[data-do="play"]', li).addEventListener('click', () => retroStage(s, cur));
    $('[data-do="edit"]', li).addEventListener('click', () => retroEditor({
      title: 'Déroulé de la séance', name: s.name, steps: s.steps, theme: s.theme, bgImage: s.bgImage, mode: 'session',
      onSave: async (name, steps, asTemplate, look) => {
        await api('PUT', `/retro/sessions/${s.id}`, { name, steps, ...look });
        if (asTemplate) await api('POST', '/retro/templates', { name: asTemplate, steps, ...look });
        toast('Séance enregistrée.'); retroAnimFill(cur); retroReportFill(cur);
      },
    }));
    $('[data-do="del"]', li).addEventListener('click', async () => {
      if (await confirmBox('Supprimer la séance', `« ${esc(s.name)} » et ses ${plural(s.notes.length, 'post-it')} seront supprimés.`, 'Supprimer', true)) {
        run(async () => { await api('DELETE', `/retro/sessions/${s.id}`); retroAnimFill(cur); retroReportFill(cur); });
      }
    });
  });
  retroReportFill(cur, sessions);
  dkFill(cur);
}

// Résultats des ateliers du sprint (post-its par colonne, les plus votés d'abord) : fait partie du PDF de la rétrospective.
async function retroReportFill(cur, sessions) {
  const box = $('#retroReport');
  if (!box) return;
  if (!sessions) { try { sessions = (await api('GET', `/retro/sessions?sprintId=${cur.id || 0}`)).filter(s => s.sprintId === (cur.id || 0)); } catch (e) { return; } }
  if (!$('#retroReport')) return;
  const withNotes = sessions.filter(s => s.notes.length);
  box.innerHTML = withNotes.map(s => `<div class="card" style="margin-bottom:12px"><h3>${ico('idea')} Atelier : ${esc(s.name)}</h3>
    ${s.steps.filter(st => st.kind === 'postits' || st.kind === 'board').map(st => {
      const notes = s.notes.filter(n => n.stepId === st.id);
      return `<h4 class="act-sub">${esc(st.title)}</h4><div class="rs-report-cols">${st.columns.map(c => {
        const list = notes.filter(n => n.col === c.id).sort((a, b) => b.votes - a.votes || (a.createdAt < b.createdAt ? -1 : 1));
        return `<div><b>${c.emoji ? esc(c.emoji) + ' ' : ''}${esc(c.label)}</b> <span class="muted small">(${list.length})</span>
          ${list.length ? `<ul class="retro-list">${list.map(n => `<li>${esc(n.text)}${st.vote && n.votes ? ` <span class="chip">${n.votes} vote${n.votes > 1 ? 's' : ''}</span>` : ''}${rsThemeName(n, s) ? ` <span class="chip">${esc(rsThemeName(n, s))}</span>` : ''}${n.author ? ` <span class="muted small">· ${esc(n.author)}</span>` : ''}${n.actionId ? ' <span class="chip done">→ action</span>' : ''}</li>`).join('')}</ul>` : '<p class="muted small">Aucun post-it.</p>'}</div>`;
      }).join('')}</div>`;
    }).join('')}</div>`).join('');
}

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

/* ----------------------------- Diaporama d'animation ----------------------------- */

const RS = { pop: '', s: null, cur: null, ctx: null, i: 0, secs: 0, running: false, tick: null, sort: false, author: '', touched: false, el: null, focus: '',
  closed: new Set(), drawn: {}, anim: false, rolling: false, audio: null };
const rsReduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rsSound = () => pref('retroSon', '1') === '1';
const RING = 2 * Math.PI * 19;   // circonférence de l'anneau du minuteur (rayon 19 dans un viewBox de 44)

function retroStage(session, cur) {
  if (RS.el) return;
  Object.assign(RS, { s: session, cur, ctx: S.retroCtx || { cur, ps: [], rows: [], objRows: [], isCurrentSprint: false, goal: '' }, i: 0, running: false, sort: false, touched: false, focus: '',
    closed: new Set(), drawn: {}, anim: false, rolling: false, pick: '', ice: {}, resp: 0, gmode: {}, gedit: '', gsug: {}, themeCat: undefined });
  session.checkins = session.checkins || {}; session.roti = session.roti || {};
  const back = (S.retroResume || {})[session.id];   // reprise : on revient à l'étape où l'on avait quitté
  if (Number.isInteger(back) && back > 0 && back < session.steps.length) RS.i = back;
  RS.secs = (session.steps[RS.i].minutes || 0) * 60;
  RS.el = document.createElement('div');
  RS.el.setAttribute('role', 'dialog');
  RS.el.setAttribute('aria-label', 'Animation de la rétrospective');
  document.body.appendChild(RS.el);
  document.body.classList.add('rs-open');
  document.addEventListener('keydown', rsKey);
  RS.tick = setInterval(() => {
    if (!RS.running) return;
    RS.secs--;
    rsTimerText();
    if (RS.secs === 0 && rsSound()) rsBeep();
  }, 1000);
  RS.tickResp = setInterval(rsRespTick, 1000);
  if (RS.el.requestFullscreen) RS.el.requestFullscreen().catch(() => {});
  rsRender();
  rlStart();   // séance déjà ouverte aux participants : reprise (retro-live.js)
}

async function retroStageClose() {
  if (!RS.el) return;
  const done = RS.i === RS.s.steps.length - 1 ? { s: RS.s, ctx: RS.ctx, cur: RS.cur } : null;   // déroulé mené jusqu'à la clôture
  clearInterval(RS.tick); clearInterval(RS.tickResp);
  S.retroResume = S.retroResume || {};
  if (done) delete S.retroResume[RS.s.id]; else S.retroResume[RS.s.id] = RS.i;   // quitté en cours de route : « Présenter » reprend ici
  await rlStop(!!done);   // terminé jusqu'à la clôture : la séance est fermée aux participants
  document.removeEventListener('keydown', rsKey);
  RS.el.remove(); RS.el = null;
  document.body.classList.remove('rs-open');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (done) { try { await api('POST', `/retro/sessions/${done.s.id}/themes/prune`); } catch (e) { /* thèmes vides conservés : sans conséquence */ } }
  if (done) { try { await dkAuto(done); } catch (e) { toast(`Support non créé : ${e.message}`, true); } }
  if (RS.touched) await load();   // des actions ont été créées : le reste de l'outil les relit
  else { retroAnimFill(RS.cur); }
}
// Sortie du plein écran par Échap : l'animation reste ouverte (le bouton « Terminer » la ferme).

function rsKey(e) {
  if (!RS.el) return;
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement && document.activeElement.tagName);
  if (e.key === 'Escape' && !typing && !document.querySelector('.overlay')) return void rsConfirmClose();
  if (typing || document.querySelector('.overlay')) return;
  const onBtn = document.activeElement && document.activeElement.closest && document.activeElement.closest('button, a, summary, [role=button]');
  if (e.key === 'ArrowRight' || e.key === 'PageDown') rsGo(1);
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') rsGo(-1);
  else if (e.key === ' ' && !onBtn) { e.preventDefault(); rsToggleTimer(); }   // sur un bouton, Espace garde son rôle habituel
}
// Échap ne quitte plus l'animation d'un coup : en direct devant l'équipe, une erreur coûterait la séance.
async function rsConfirmClose() {
  if (await confirmBox('Quitter l’animation ?', 'Vous pourrez la reprendre avec le bouton « Présenter ».', 'Quitter')) retroStageClose();
}

function rsGo(d) {
  const j = RS.i + d, n = RS.s.steps.length;
  if (j < 0 || j >= n || RS.rolling) return;
  RS.i = j; RS.running = false; RS.resp = 0; RS.pick = ''; RS.secs = (RS.s.steps[j].minutes || 0) * 60; RS.anim = d;
  rsRender();
  rlPushStep();
}
function rsToggleTimer() { RS.running = !RS.running; rsAudio(); const b = $('#rsPlay', RS.el); if (b) b.innerHTML = ico(RS.running ? 'pause' : 'play'); }

// Minuteur : anneau qui se vide (orange sous 25 %, rouge au dépassement) et temps restant.
function rsTimerText() {
  const t = $('#rsTime', RS.el), ring = $('#rsRing', RS.el);
  if (!t) return;
  const a = Math.abs(RS.secs), total = (RS.s.steps[RS.i].minutes || 0) * 60, frac = total ? Math.max(0, Math.min(1, RS.secs / total)) : 0;
  t.textContent = `${RS.secs < 0 ? '+' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
  t.classList.toggle('over', RS.secs < 0);
  ring.style.strokeDashoffset = String(RING * (1 - frac));
  ring.classList.toggle('warn', frac < 0.25 && RS.secs >= 0);
  ring.classList.toggle('over', RS.secs < 0);
}

// Son discret (deux petites notes) à la fin du temps ; le contexte audio naît d'un geste de l'utilisateur.
function rsAudio() { try { RS.audio = RS.audio || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* son indisponible */ } }
function rsBeep() {
  if (!RS.audio) return;
  [660, 880].forEach((f, k) => {
    const o = RS.audio.createOscillator(), g = RS.audio.createGain(), t = RS.audio.currentTime + k * 0.18;
    o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g); g.connect(RS.audio.destination); o.start(t); o.stop(t + 0.18);
  });
}

// Confettis : une courte pluie de papiers colorés sur l'écran d'animation (rien si l'utilisateur limite les animations).
function rsConfetti() {
  if (!RS.el || rsReduced()) return;
  const c = document.createElement('canvas');
  c.className = 'rs-confetti';
  c.width = RS.el.clientWidth; c.height = RS.el.clientHeight;
  RS.el.appendChild(c);
  const g = c.getContext('2d'), colors = ['#f6c945', '#ef6f8e', '#4d9de0', '#4caf7d', '#f28c38', '#8e6bd8'];
  const ps = Array.from({ length: 140 }, () => ({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * 0.4, w: 6 + Math.random() * 8, h: 4 + Math.random() * 6,
    vx: -2 + Math.random() * 4, vy: 2 + Math.random() * 4, a: Math.random() * 6.3, va: -0.2 + Math.random() * 0.4, c: colors[Math.floor(Math.random() * colors.length)] }));
  const t0 = performance.now();
  (function frame(now) {
    const t = now - t0;
    g.clearRect(0, 0, c.width, c.height);
    for (const p of ps) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.a += p.va;
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.globalAlpha = Math.max(0, 1 - Math.max(0, t - 1800) / 1200); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore();
    }
    if (t < 3000 && c.isConnected) requestAnimationFrame(frame); else c.remove();
  })(t0);
}

// Données du sprint affichées dans une diapo « données ».
// `ctx` : contexte du sprint (S.retroCtx) ; `light` : palette claire fixe, pour les supports exportés en PDF ou PNG.
function rsSlide(kind, ctx = RS.ctx, light = false) {
  const { cur, ps, rows, objRows, isCurrentSprint, goal } = ctx;
  const none = t => `<p class="muted">${t}</p>`;
  const noPhoto = '<p class="muted">Pas de photo du jour pendant ce sprint : cette donnée n’est pas disponible.</p>';
  const tile = (title, big, sub) => `<div class="card"><h3>${title}</h3><div class="big">${big}</div><div class="muted small">${sub}</div></div>`;
  if (kind === 'goal') {
    if (isKanban()) return none('Pas d’objectif de sprint pour une équipe suivie en Kanban.');
    const norm = t => String(t || '').trim().toLowerCase();
    const lines = String(goal || '').split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, '').trim()).filter(Boolean);
    if (!lines.length) return none('Aucun objectif saisi dans Jira pour ce sprint.');
    return `<ul class="retro-list rs-big-list">${lines.map(l => { const o = objRows.find(x => norm(x.title) === norm(l)); return `<li>${esc(l)} ${o ? achievedChip(o) || '<span class="muted small">en cours</span>' : ''}</li>`; }).join('')}</ul>`;
  }
  // Story points : fermés, restants, burndown et vélocité comparée aux sprints précédents (valeurs mémorisées à la synchronisation Jira).
  const pointsParts = () => {
    const bd = isCurrentSprint ? active().burndown : null, vels = active().sprintVelocities || {};
    const closed = bd ? bd.total - bd.remaining : vels[cur.id];
    if (!bd && closed == null) return null;
    const f = n => String(n).replace('.', ',');
    const past = (ctx.sprintList || []).filter(s => s.id && s.id !== cur.id && vels[s.id] != null).sort((p, q) => Number(p.id) - Number(q.id)).slice(-3)
      .map(s => ({ name: s.name, v: vels[s.id] }));
    const avg = past.length ? Math.round(10 * past.reduce((n, x) => n + x.v, 0) / past.length) / 10 : null;
    const bars = [...past, ...(closed != null ? [{ name: cur.name, v: closed, cur: true }] : [])], max = Math.max(1, ...bars.map(x => x.v));
    const col = light ? '#2f5bd8' : 'var(--accent)', dim = light ? '#9aa5b8' : 'var(--muted)';
    const cmp = bars.length > 1 ? `<div class="card"><h3>Vélocité comparée aux sprints précédents</h3>
      <div class="rs-vel" role="img" aria-label="Story points terminés par sprint">${bars.map(x => `<div class="rs-vel-col"><div class="small"><b>${f(x.v)}</b></div><div class="rs-vel-bar" style="height:${Math.max(4, Math.round(110 * x.v / max))}px;background:${x.cur ? col : dim}"></div><div class="muted small">${esc(x.name)}</div></div>`).join('')}</div>
      ${avg != null ? `<p class="small" style="margin:8px 0 0">Moyenne des ${past.length} sprint(s) précédent(s) : <b>${f(avg)} pts</b>${closed != null ? ` · ce sprint : <b>${f(closed)} pts</b> (${closed >= avg ? '+' : ''}${f(Math.round(10 * (closed - avg)) / 10)})` : ''}</p>` : ''}</div>` : '';
    const tiles = `<div class="summary retro-tiles" style="margin-top:12px">
      ${tile('Story points fermés', `${f(closed)} <span class="muted small">pts</span>`, bd ? `sur ${bd.total} pts estimés dans le sprint` : 'points terminés (Jira)')}
      ${bd ? tile('Story points restants', `${f(bd.remaining)} <span class="muted small">pts</span>`, bd.unestimated ? `${bd.unestimated} ticket(s) sans estimation, non comptés` : 'à terminer avant la fin du sprint') : ''}
      ${past.length ? tile('Vélocité', `${f(closed ?? 0)} <span class="muted small">pts</span>`, avg != null ? `moyenne précédente : ${f(avg)} pts` : '') : ''}</div>`;
    const burn = bd ? `<div class="card" style="margin-top:12px"><h3>Burndown du sprint</h3>${burndownHTML(bd, active().velocity, light)}</div>` : '';
    return { tiles, burn, cmp: cmp ? `<div style="margin-top:12px">${cmp}</div>` : '' };
  };
  // Dans l'animation tout tient sur un écran défilant ; dans un support, chaque partie a sa page (kinds « points » et « velocity »).
  // Équipe Kanban : le débit tient lieu de story points, burndown et vélocité (période affichée seulement).
  const flow = () => (isCurrentSprint ? throughputHTML(active().throughput, light) : none('Le débit n’est disponible que pour la période en cours.'));
  const pointsBlock = () => {
    if (isKanban()) return `${isCurrentSprint && active().throughput ? `<div class="card" style="margin-top:12px"><h3>Débit de l’équipe</h3>${flow()}</div>` : ''}
      ${ctx.cycle ? `<div class="card" style="margin-top:12px"><h3>Cycle time</h3>${cycleHTML(ctx.cycle, light)}</div>` : ''}`;
    const p = pointsParts(); return p ? p.tiles + p.burn + p.cmp : '';
  };
  if (kind === 'throughput' || (isKanban() && kind === 'burndown')) return flow();
  if (kind === 'cycle') return isKanban() ? cycleHTML(ctx.cycle, light) : none('Le cycle time n’est suivi que pour les équipes Kanban.');
  if (kind === 'points') { const p = pointsParts(); return p ? p.tiles + p.burn : none('Les story points ne sont pas disponibles pour ce sprint (synchronisation Jira).'); }
  if (kind === 'velocity') { const p = pointsParts(); return p && p.cmp ? p.cmp : none('Pas assez de sprints précédents avec une vélocité enregistrée.'); }
  if (kind === 'stats') {
    if (ps.length) {
      const st = sprintStats(ps, rows), delta = st.avgs.length > 1 ? st.avgs[st.avgs.length - 1].avg - st.avgs[0].avg : null;
      return `<div class="summary retro-tiles">
        ${tile('Météo de l’équipe', st.mean == null ? '—' : `${W[avgWeather(st.mean)].i} ${fmtAvg(st.mean)} <span class="muted small">/ 4</span>`, st.mean == null ? 'Aucune météo personnelle saisie.' : `moyenne du sprint${delta != null ? ` · ${delta > 0 ? '↗ +' : delta < 0 ? '↘ ' : '→ '}${fmtAvg(delta)}` : ''}`)}
        ${isKanban() ? tile('Sujets terminés', st.done, 'terminés pendant la période') : tile('Sujets terminés', `${st.done} <span class="muted small">/ ${st.tracked}</span>`, `${st.tracked ? Math.round((100 * st.done) / st.tracked) : 0} % des sujets suivis`)}
        ${tile('Dates cibles révisées', st.revised, st.revised ? `décalage cumulé : ${st.shift > 0 ? '+' : ''}${st.shift} jour(s)` : 'aucune révision')}
        ${tile('Alertes levées', st.alerts, `sur ${st.photos} photo(s)`)}</div>${ctx.noPoints ? '' : pointsBlock()}`;
    }
    const done = rows.filter(s => s.done).length;
    return rows.length ? `<div class="summary retro-tiles">${isKanban() ? tile('Tickets terminés', done, 'terminés pendant la période') : tile('Tickets terminés', `${done} <span class="muted small">/ ${rows.length}</span>`, `${Math.round((100 * done) / rows.length)} % des tickets du sprint`)}</div>${ctx.noPoints ? '' : pointsBlock()}` : none('Aucun ticket enregistré pour ce sprint.');
  }
  if (kind === 'trend') return ps.length ? teamTrendSVG(sprintStats(ps).avgs, light) : noPhoto;
  if (kind === 'burndown') return isCurrentSprint ? burndownHTML(active().burndown, active().velocity, light) : none('Le burndown n’est disponible que pour le sprint en cours.');
  if (kind === 'actions') {
    const mine = (active().actions || []).filter(x => x.sprintId === (cur.id || 0)).sort((p, q) => (p.createdAt < q.createdAt ? -1 : 1));
    return mine.length ? `<ul class="retro-list rs-big-list">${mine.map(x => `<li>${esc(x.text)}${x.owner ? ` <span class="muted">· ${esc(x.owner)}</span>` : ''}${x.due ? ` <span class="muted small">· pour le ${fmtShort(x.due)}</span>` : ''}</li>`).join('')}</ul>` : none('Aucune action décidée pour ce sprint.');
  }
  if (kind === 'journeys') {
    if (!ps.length) return noPhoto;
    const js = subjectJourneys(ps).slice(0, 8);
    return js.length ? `<ul class="retro-list rs-big-list">${js.map(j => `<li>${j.s.jiraKey ? keyBadge(j.s.jiraKey, j.s.jiraType) + ' ' : ''}${esc(j.s.title)}
      <div class="small">${j.path.map(w => `<span title="${W[w].l}">${W[w].i}</span>`).join(' → ')}${j.done ? ' → ✅' : ''} <span class="muted">· ${j.bad} jour(s) en brouillard ou orage</span></div></li>`).join('')}</ul>` : none('Aucun sujet n’est passé par le brouillard ou l’orage. 🎉');
  }
  if (kind === 'unfinished') {
    const open = rows.filter(s => !s.done);
    return open.length ? `<ul class="retro-list rs-big-list">${open.map(s => `<li>${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType, s.jiraUrl) + ' ' : ''}${esc(s.title)}${s.points != null ? ` <span class="muted small">· ${s.points} pt${s.points > 1 ? 's' : ''}</span>` : ''}</li>`).join('')}</ul>` : none('Tous les tickets ont été terminés. 🎉');
  }
  if (kind === 'impediments') return retroImpedimentsHTML(cur, isCurrentSprint);
  if (kind === 'lastActions') {
    const today = S.state.today, all = (active().actions || []).filter(x => !cur.id || !x.sprintId || x.sprintId < cur.id);
    const open = all.filter(x => x.status === 'open').sort((p, q) => (p.due || '9999').localeCompare(q.due || '9999'));
    const made = all.filter(x => x.status === 'done').length, dropped = all.filter(x => x.status === 'dropped').length;
    if (!all.length) return none('Aucune action décidée aux rétrospectives précédentes.');
    return `${open.length ? `<ul class="retro-list rs-big-list">${open.map(x => `<li>${esc(x.text)}${x.owner ? ` <span class="muted">· ${esc(x.owner)}</span>` : ''}
      ${x.due ? (x.due < today ? `<span class="chip late">${ico('warn')}échéance ${fmtShort(x.due)}</span>` : `<span class="muted small">· pour le ${fmtShort(x.due)}</span>`) : ''}</li>`).join('')}</ul>` : none('Plus aucune action en cours. 🎉')}
      <p class="muted">${plural(made, 'action réalisée')}${dropped ? ` · ${plural(dropped, 'abandonnée')}` : ''}.</p>`;
  }
  return '';
}

// Voix qu'il reste au Scrum Master sur une collecte (même plafond que les participants).
const rsVotesLeft = src => Math.max(0, (src.votes || 3) - RS.s.notes.filter(x => x.stepId === src.id).reduce((t, x) => t + (x.smVotes || 0), 0));
function rsNoteHTML(n, st, win, voteCtx) {   // voteCtx : { closed } quand le post-it est voté, depuis l'étape « Vote » ; la collecte, elle, ne porte aucun vote
  const closed = !!(voteCtx && voteCtx.closed), left = voteCtx ? rsVotesLeft(st) : 0, react = n.reactions || {}, free = st.kind === 'board' && !voteCtx;
  const col = free ? st.columns.find(c => c.id === n.col) || st.columns[0] : null;
  return `<div class="rs-note${win ? ' win' : ''}${free ? ` rs-bnote pc-${rsColorOf(st, col)}` : ''}" data-note="${esc(n.id)}" style="--tilt:${(parseInt(n.id.slice(0, 2), 16) % 5 - 2) * 0.45}deg${free ? `;left:${n.x ?? 10}%;top:${n.y ?? 10}%` : ''}">${win ? '<span class="rs-best">Le plus voté</span>' : ''}<div class="rs-note-text">${esc(n.text)}</div>
    <div class="rs-reacts">${Object.entries(react).map(([e, k]) => `<button class="rs-chip${RS.pop === n.id + e ? ' pop' : ''}" data-do="unreact" data-e="${e}" title="Retirer une réaction" aria-label="Retirer une réaction ${e}">${e} ${k}</button>`).join('')}
      <span class="rs-palette">${RS_REACTS.map(e => `<button data-do="react" data-e="${e}" aria-label="Réagir ${e}">${e}</button>`).join('')}</span></div>
    <div class="rs-note-meta">${n.author ? `<span class="small">${esc(n.author)}</span>` : ''}<span class="spacer"></span>
      ${voteCtx ? `<span class="rs-votes">${closed ? '' : `<button class="btn small" data-do="unvote" aria-label="Retirer un vote" ${n.smVotes ? '' : 'disabled'}>−</button>`}<span class="rs-dotsv" role="img" aria-label="${plural(n.votes, 'vote')}" title="${plural(n.votes, 'vote')}">${n.votes ? Array.from({ length: Math.min(n.votes, 10) }, () => '<i></i>').join('') + (n.votes > 10 ? `<small>+${n.votes - 10}</small>` : '') : '<i class="e"></i>'}</span>${closed ? '' : `<button class="btn small" data-do="vote" aria-label="Ajouter un vote" ${left > 0 ? '' : 'disabled'}>+</button>`}</span>` : ''}
      ${st.columns.length > 1 && !voteCtx ? '<button class="btn link small" data-do="move" title="Déplacer dans la colonne suivante" aria-label="Déplacer dans la colonne suivante">⇥</button>' : ''}
      <button class="btn link small" data-do="del" title="Supprimer le post-it" aria-label="Supprimer le post-it">${ico('x')}</button></div></div>`;
}

const rsToVoteBtn = st => (rsVoteOf(RS.s.steps, st.id) ? '' : `<button class="btn" id="rsVoteAdd" title="Ajouter une étape pour voter sur ces post-its">${ico('flag')}Passer au vote</button>`);
function rsPostitsHTML(st) {
  const notes = RS.s.notes.filter(n => n.stepId === st.id);
  const grouped = RS.s.steps.some(x => x.kind === 'group' && x.source === st.id);
  return `${st.text ? `<p class="rs-hint">${rsBr(st.text)}</p>` : ''}
    <div class="rs-tools"><span class="muted">${plural(notes.length, 'post-it')} · collecte seule : le vote se fait à l’étape « Vote »</span>
      <span class="row" style="gap:12px">${!grouped && notes.length ? `<button class="btn ${notes.length >= 10 ? 'primary' : ''}" id="rsGroupAdd" title="Ajouter une étape pour ranger ces post-its par thèmes">${ico('plus')}Regrouper</button>` : ''}${notes.length ? rsToVoteBtn(st) : ''}</span></div>
    <div class="rs-cols" style="--n:${st.columns.length}">${st.columns.map(c => `<section class="rs-col pc-${rsColorOf(st, c)}" data-col="${esc(c.id)}">
      <h3>${c.emoji ? `<span class="rs-emoji">${esc(c.emoji)}</span> ` : ''}${esc(c.label)} <span class="count">${notes.filter(n => n.col === c.id).length}</span></h3>
      <div class="rs-notes">${notes.filter(n => n.col === c.id).map(n => rsNoteHTML(n, st, false)).join('')}</div>
      <form class="rs-add" data-col="${esc(c.id)}"><input type="text" name="text" maxlength="300" placeholder="Nouveau post-it…" autocomplete="off" aria-label="Nouveau post-it, colonne ${esc(c.label)}" data-col-input="${esc(c.id)}">
        <input type="text" name="author" maxlength="60" placeholder="Qui ? (facultatif)" value="${esc(RS.author)}" aria-label="Auteur du post-it" class="rs-author"><button class="btn primary">${ico('plus')}</button></form></section>`).join('')}</div>`;
}

// Décors du tableau libre : illustrations SVG sur une grille 1200 × 675 (le tableau garde ce rapport 16/9).
const RS_SCENE_SVG = {
  route: `<defs><linearGradient id="gsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd8ff"/><stop offset="1" stop-color="#fff2cc"/></linearGradient></defs>
    <rect width="1200" height="675" fill="url(#gsky)"/><circle cx="1050" cy="95" r="110" fill="#ffe9a3" opacity=".6"/><circle cx="1050" cy="95" r="58" fill="#ffd54a"/>
    <g fill="#fff" opacity=".9"><ellipse cx="220" cy="90" rx="90" ry="28"/><ellipse cx="290" cy="76" rx="62" ry="26"/><ellipse cx="640" cy="130" rx="80" ry="24"/><ellipse cx="700" cy="118" rx="54" ry="22"/></g>
    <path d="M0 330 Q220 230 440 320 T860 300 T1200 280 V675 H0Z" fill="#a8dc93"/><path d="M0 430 Q300 340 620 430 T1200 400 V675 H0Z" fill="#7cc77a"/><path d="M0 540 Q400 470 800 550 T1200 520 V675 H0Z" fill="#58b36a"/>
    <path d="M90 650 C380 650 430 520 300 470 S320 360 610 350 S880 310 800 235 S930 150 1090 150" fill="none" stroke="#5b6472" stroke-width="84" stroke-linecap="round"/>
    <path d="M90 650 C380 650 430 520 300 470 S320 360 610 350 S880 310 800 235 S930 150 1090 150" fill="none" stroke="#8b95a5" stroke-width="70" stroke-linecap="round"/>
    <path d="M90 650 C380 650 430 520 300 470 S320 360 610 350 S880 310 800 235 S930 150 1090 150" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="20 18" stroke-linecap="round"/>
    <g font-size="64"><text x="40" y="600">🏁</text><text x="1090" y="130">🎯</text><text x="120" y="360">🌳</text><text x="940" y="420">🌲</text><text x="520" y="250">🌳</text><text x="1040" y="560">🌲</text><text x="360" y="640">🌷</text></g>
    <g font-family="sans-serif" font-weight="700" font-size="30" fill="#1f2937" opacity=".65"><text x="40" y="640">Départ</text><text x="990" y="215">Arrivée</text></g>`,
  voilier: `<defs><linearGradient id="gsky2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b6e3ff"/><stop offset="1" stop-color="#fff6dc"/></linearGradient>
    <linearGradient id="gsea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4cc9f0"/><stop offset="1" stop-color="#1e5fa8"/></linearGradient></defs>
    <rect width="1200" height="675" fill="url(#gsky2)"/><circle cx="1080" cy="100" r="70" fill="#ffd54a"/>
    <g fill="#fff" opacity=".92"><ellipse cx="260" cy="110" rx="100" ry="30"/><ellipse cx="340" cy="95" rx="66" ry="26"/><ellipse cx="760" cy="150" rx="90" ry="26"/></g>
    <rect y="330" width="1200" height="345" fill="url(#gsea)"/>
    <g fill="none" stroke="#fff" stroke-width="4" opacity=".55" stroke-linecap="round"><path d="M60 400q30-20 60 0t60 0t60 0"/><path d="M700 380q30-20 60 0t60 0t60 0"/><path d="M300 560q30-20 60 0t60 0t60 0"/><path d="M880 590q30-20 60 0t60 0t60 0"/><path d="M80 620q30-20 60 0t60 0"/></g>
    <path d="M930 340 Q1010 250 1100 340 Z" fill="#e8c27a"/><path d="M900 345 H1160 Q1130 375 1040 372 Q950 375 900 345Z" fill="#d9a95b"/>
    <g font-size="86"><text x="975" y="320">🌴</text></g>
    <g><path d="M420 430 H640 L600 490 H460Z" fill="#8b5a2b"/><rect x="528" y="190" width="9" height="245" fill="#5b3a1a"/><path d="M540 200 Q640 300 640 410 H540Z" fill="#fffdf5"/><path d="M522 215 Q440 310 430 410 H522Z" fill="#ffe9ad"/><path d="M537 192 l50 16 -50 16z" fill="#ef4444"/></g>
    <g font-size="60"><text x="110" y="220">🌬️</text><text x="230" y="300">🌬️</text><text x="500" y="560">⚓</text><text x="70" y="640">🪨</text><text x="170" y="655">🪨</text><text x="760" y="640">🪨</text></g>
    <g font-family="sans-serif" font-weight="700" font-size="28" fill="#1f2937" opacity=".6"><text x="90" y="170">Le vent</text><text x="480" y="615">L’ancre</text><text x="70" y="600">Les rochers</text><text x="935" y="415">L’île</text></g>`,
  montagne: `<defs><linearGradient id="gsky3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd0ff"/><stop offset="1" stop-color="#eef8ff"/></linearGradient></defs>
    <rect width="1200" height="675" fill="url(#gsky3)"/><g fill="#fff" opacity=".95"><ellipse cx="180" cy="110" rx="100" ry="28"/><ellipse cx="260" cy="95" rx="64" ry="24"/><ellipse cx="980" cy="150" rx="90" ry="26"/></g>
    <path d="M700 675 L930 330 L1200 675Z" fill="#9db4cc"/><path d="M180 675 L560 80 L960 675Z" fill="#74839c"/><path d="M560 80 L470 235 L525 215 L560 260 L610 205 L655 235Z" fill="#fff"/>
    <path d="M0 600 Q250 520 500 610 T1000 590 T1200 620 V675 H0Z" fill="#6fbf73"/><path d="M0 650 Q300 600 600 655 T1200 640 V675 H0Z" fill="#4da35c"/>
    <path d="M150 625 C300 600 330 540 450 520 S430 430 520 400 S560 320 570 250 S560 175 560 130" fill="none" stroke="#b45309" stroke-width="6" stroke-dasharray="4 14" stroke-linecap="round"/>
    <g font-size="64"><text x="520" y="105">🚩</text><text x="95" y="640">⛺</text><text x="990" y="650">🌲</text><text x="1060" y="640">🌲</text></g>
    <g font-family="sans-serif" font-weight="700" font-size="30" fill="#1f2937" opacity=".65"><text x="610" y="95">Le sommet</text><text x="60" y="665">Camp de base</text></g>`,
};
function rsBoardHTML(st) {
  const notes = RS.s.notes.filter(n => n.stepId === st.id);
  const scene = st.scene === 'custom' ? `<div class="rs-board-img" style="${st.bgImage ? `background-image:url('${esc(st.bgImage)}')` : ''}"></div>`
    : `<svg viewBox="0 0 1200 675" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${RS_SCENE_SVG[st.scene] || (RS_SCENES_EXT[st.scene] || {}).svg || ''}</svg>`;
  const zones = st.scene === 'custom' ? [] : (RS_SCENES_EXT[st.scene] || {}).zones || [];
  const zonesHTML = st.columns.map((c, j) => zones[j] ? `<div class="rs-zone pc-${rsColorOf(st, c)}" style="left:${zones[j].x}%;top:${zones[j].y}%;width:${zones[j].w}%;height:${zones[j].h}%"><span>${c.emoji ? esc(c.emoji) + ' ' : ''}${esc(c.label)}</span></div>` : '').join('');
  return `${st.text ? `<p class="rs-hint">${rsBr(st.text)}</p>` : ''}
    <div class="rs-tools"><form class="rs-board-add" id="rsBoardAdd"><span class="rs-kinds" role="radiogroup" aria-label="Type de post-it">${st.columns.map((c, j) => `<label class="rs-kind pc-${rsColorOf(st, c)}" title="${esc(c.label)}"><input type="radio" name="col" value="${esc(c.id)}" ${j === 0 ? 'checked' : ''}><span>${c.emoji ? esc(c.emoji) + ' ' : ''}${esc(c.label)}</span></label>`).join('')}</span>
        <input type="text" name="text" maxlength="300" placeholder="Nouveau post-it…" autocomplete="off" aria-label="Nouveau post-it">
        <input type="text" name="author" maxlength="60" placeholder="Qui ?" value="${esc(RS.author)}" aria-label="Auteur du post-it" class="rs-author"><button class="btn primary">${ico('plus')}</button></form>
      <span class="row" style="gap:12px"><span class="muted">${plural(notes.length, 'post-it')} · collecte seule</span>
        ${notes.length ? rsToVoteBtn(st) : ''}</span></div>
    <div class="rs-board" id="rsBoard">${scene}${zonesHTML}${notes.map(n => rsNoteHTML(n, st, false)).join('')}</div>
    <p class="muted small" style="text-align:center;margin:6px 0 0">Glissez les post-its pour les placer sur le décor.</p>`;
}
// Glisser-déposer d'un post-it sur le tableau : la position (en %) est enregistrée au relâchement, sans redessiner.
function rsDragNote(div, note, api2) {
  div.addEventListener('pointerdown', ev => {
    if (ev.target.closest('button, input, select, textarea, a')) return;
    const board = $('#rsBoard', RS.el), r = board.getBoundingClientRect(), nr = div.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dx = ev.clientX - nr.left, dy = ev.clientY - nr.top, wPct = (nr.width / r.width) * 100, hPct = (nr.height / r.height) * 100;
    const clamp = (v, hi) => Math.max(0, Math.min(Math.min(95, hi), v));
    let pos = { x: note.x, y: note.y };
    div.classList.add('drag');
    ev.preventDefault();
    const mv = e => {
      pos = { x: clamp(((e.clientX - dx - r.left) / r.width) * 100, 100 - wPct), y: clamp(((e.clientY - dy - r.top) / r.height) * 100, 100 - hPct) };
      div.style.left = pos.x + '%'; div.style.top = pos.y + '%';
    };
    const up = () => {
      document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
      div.classList.remove('drag');
      if (pos.x !== note.x || pos.y !== note.y) run(async () => { Object.assign(note, await api2('PUT', `/notes/${note.id}`, pos)); });
    };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
  });
}

// Tirage au sort : une question d’icebreaker ou un membre de l'équipe, sans répétition tant que la liste n'est pas épuisée.
// ---- Check-in : chacun donne sa météo du moment (le Scrum Master pointe : un membre, puis sa météo) ----
const rsMembers = () => (active().members || []).filter(m => m.active !== false).map(m => m.name);
const rsInitials = n => String(n).trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
function rsCheckinHTML(st) {
  const members = rsMembers(), answers = RS.s.checkins[st.id] || {}, pending = members.filter(m => !answers[m]), done = Object.keys(answers).length;
  const hint = st.text ? `<p class="rs-hint" style="text-align:center">${rsBr(st.text)}</p>` : '';
  if (!members.length && !done) return `${hint}<p class="muted" style="text-align:center">Aucun membre actif dans l’équipe.</p>`;
  return `${hint}<div class="rs-wx-row">${ORDER.map(k => {
    const who = Object.entries(answers).filter(([, w]) => w === k).map(([n]) => n);
    return `<div class="rs-wx${RS.pick ? ' ready' : ''}" data-w="${k}" role="button" tabindex="0" aria-label="${W[k].l}${RS.pick ? ` pour ${esc(RS.pick)}` : ''}"><span class="rs-wx-i" aria-hidden="true">${W[k].i}</span><b>${W[k].l}</b><small>${esc(W[k].perso)}</small>
      <span class="rs-wx-who">${who.map(n => `<span class="rs-av" data-unset="${esc(n)}" role="button" tabindex="0" title="Retirer la réponse de ${esc(n)}" aria-label="Retirer la réponse de ${esc(n)}">${esc(rsInitials(n))}</span>`).join('')}</span></div>`;
  }).join('')}</div>
    <div class="rs-tray"><span class="muted">${pending.length ? 'Choisissez un membre, puis sa météo :' : 'Tout le monde a répondu.'}</span>
      ${pending.map(n => `<button class="chip rs-pick${RS.pick === n ? ' on' : ''}" data-pick="${esc(n)}">${esc(n)}</button>`).join('')}</div>
    <p class="muted small" style="text-align:center">${done} sur ${Math.max(members.length, done)} pointé${done > 1 ? 's' : ''}</p>`;
}

// ---- ROTI : « cette rétro valait-elle le temps passé ? » Un vote de 1 à 5 par personne présente (celles du check-in, sinon l'équipe) ;
// le Scrum Master choisit la personne, puis sa note. L'histogramme est anonyme, la liste montre qui a voté et qui reste à voter. ----
const RS_ROTI = ['Temps perdu', 'Peu utile', 'Correct', 'Utile', 'À refaire'];
function rsRotiPresent() {
  const names = new Set();
  RS.s.steps.filter(x => x.kind === 'checkin').forEach(c => Object.keys(RS.s.checkins[c.id] || {}).forEach(n => names.add(n)));
  return names.size ? [...names] : rsMembers();
}
function rsRotiHTML(st) {
  let votes = RS.s.roti[st.id] || {};
  if ('1' in votes && '5' in votes) votes = {};   // ancien format par comptage
  const present = rsRotiPresent(), pending = present.filter(n => !votes[n]), total = Object.keys(votes).length, ks = [1, 2, 3, 4, 5];
  const counts = Object.fromEntries(ks.map(k => [k, Object.values(votes).filter(v => v === k).length]));
  const avg = total ? Object.values(votes).reduce((n, v) => n + v, 0) / total : null, max = Math.max(1, ...ks.map(k => counts[k]));
  if (!present.length && !total) return `${st.text ? `<p class="rs-hint">${rsBr(st.text)}</p>` : ''}<p class="muted" style="text-align:center">Aucune personne présente : faites d’abord le check-in.</p>`;
  return `${st.text ? `<p class="rs-hint">${rsBr(st.text)}</p>` : ''}
    <div class="rs-roti">${ks.map(k => `<div class="rs-rcol${counts[k] && counts[k] === max ? ' top' : ''}"><b class="rs-rn">${counts[k]}</b>
      <div class="rs-rbar"><i style="height:${Math.round((counts[k] / max) * 100)}%"></i></div>
      <button class="btn rs-rscorebtn${RS.pick ? ' primary' : ''}" data-roti="${k}" ${RS.pick ? '' : 'disabled'} aria-label="Note ${k}${RS.pick ? ` pour ${esc(RS.pick)}` : ''}">${k}</button>
      <small class="muted">${RS_ROTI[k - 1]}</small></div>`).join('')}</div>
    <p class="rs-rscore">${avg == null ? '<span class="muted">Aucun vote pour l’instant.</span>' : `<b>${fmtAvg(avg)}</b> <span class="muted">/ 5</span>`}</p>
    <div class="rs-rwho">
      <div class="rs-tray"><span class="muted">${pending.length ? 'Reste à voter · choisissez une personne, puis sa note :' : 'Tout le monde a voté.'}</span>
        ${pending.map(n => `<button class="chip rs-pick${RS.pick === n ? ' on' : ''}" data-pick="${esc(n)}">${esc(n)}</button>`).join('')}</div>
      <div class="rs-tray"><span class="muted">${total} sur ${Math.max(present.length, total)} ont voté :</span>
        ${Object.keys(votes).map(n => `<button class="chip rs-voted" data-unvote="${esc(n)}" title="Retirer le vote de ${esc(n)}" aria-label="Retirer le vote de ${esc(n)}">${ico('check')}${esc(n)}</button>`).join('') || '<span class="muted small">personne pour l’instant</span>'}</div></div>`;
}

// ---- Actions des rétros précédentes : où en est-on ? Chiffres, actions encore ouvertes (en retard d'abord), dernières réalisées ----
function rsLastActionsHTML() {
  const cur = RS.ctx.cur, today = S.state.today;
  const all = (active().actions || []).filter(x => !cur.id || !x.sprintId || x.sprintId < cur.id);
  if (!all.length) return `<div class="rs-empty">${ico('check')}<p>Aucune action décidée aux rétrospectives précédentes.</p><small>Vous en déciderez de nouvelles à la fin de la séance.</small></div>`;
  const open = all.filter(x => x.status === 'open').sort((p, q) => (p.due || '9999').localeCompare(q.due || '9999'));
  const made = all.filter(x => x.status === 'done').sort((p, q) => (q.closedAt || '').localeCompare(p.closedAt || ''));
  const dropped = all.filter(x => x.status === 'dropped');
  const late = open.filter(x => x.due && x.due < today).length;
  const stat = (n, label, cls = '') => `<div class="rs-stat ${cls}"><b>${n}</b><span class="muted">${label}</span></div>`;
  const card = x => {
    const isLate = x.due && x.due < today;
    return `<li class="rs-ac${isLate ? ' late' : ''}"><span class="rs-ac-text">${esc(x.text)}</span>
      <span class="rs-idea-meta">${x.owner ? `<span class="chip"><span class="rs-av tiny" aria-hidden="true">${esc(rsInitials(x.owner))}</span>${esc(x.owner)}</span>` : '<span class="chip">sans responsable</span>'}
        ${x.due ? (isLate ? `<span class="chip late">${ico('warn')}En retard · ${fmtShort(x.due)}</span>` : `<span class="chip">${ico('sprint')}pour le ${fmtShort(x.due)}</span>`) : '<span class="chip">sans échéance</span>'}</span></li>`;
  };
  return `<div class="rs-stats rs-la-stats">${stat(open.length, open.length > 1 ? 'en cours' : 'en cours')}${stat(late, 'en retard', late ? 'warn' : '')}${stat(made.length, made.length > 1 ? 'réalisées' : 'réalisée', 'ok')}${dropped.length ? stat(dropped.length, dropped.length > 1 ? 'abandonnées' : 'abandonnée') : ''}</div>
    ${open.length ? `<h3 class="rs-sub">À suivre</h3><ul class="rs-alist">${open.map(card).join('')}</ul>`
      : `<div class="rs-empty">${ico('check')}<p>Plus aucune action en cours.</p><small>Tout ce qui avait été décidé est réglé.</small></div>`}
    ${made.length ? `<h3 class="rs-sub">Dernières réalisées</h3><ul class="rs-adone">${made.slice(0, 4).map(x => `<li>${ico('check')}<span>${esc(x.text)}</span>${x.owner ? `<span class="muted small">${esc(x.owner)}</span>` : ''}</li>`).join('')}</ul>` : ''}`;
}

// ---- Résumé de clôture : ce que la séance a produit (météo du jour, idées votées, actions, ROTI, questions posées) ----
function rsSummaryData() {
  const s = RS.s, notes = s.notes, votes = notes.reduce((n, x) => n + (x.votes || 0), 0);
  const colOf = n => { const sp = s.steps.find(x => x.id === n.stepId); const c = sp && sp.columns && sp.columns.find(x => x.id === n.col); return c ? `${c.emoji || ''} ${c.label}`.trim() : ''; };
  const top = notes.filter(n => n.votes > 0).sort((a, b) => b.votes - a.votes || (a.createdAt < b.createdAt ? -1 : 1)).slice(0, 5).map(n => ({ text: n.text, col: colOf(n), theme: rsThemeName(n), votes: n.votes }));
  const weather = {};
  s.steps.filter(x => x.kind === 'checkin').forEach(c => Object.values(s.checkins[c.id] || {}).forEach(w => { weather[w] = (weather[w] || 0) + 1; }));
  const rotiStep = s.steps.find(x => x.kind === 'roti'), rv = rotiStep ? Object.values(s.roti[rotiStep.id] || {}).filter(v => typeof v === 'number' && v >= 1 && v <= 5) : [];
  const roti = rv.length ? { avg: rv.reduce((n, v) => n + v, 0) / rv.length, total: rv.length, counts: [1, 2, 3, 4, 5].map(k => rv.filter(v => v === k).length) } : null;
  const actions = (active().actions || []).filter(x => x.sprintId === (RS.cur.id || 0) && x.createdAt >= s.createdAt).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const asked = [...new Set((s.asked || []).map(a => a.text))];
  return { notes: notes.length, votes, top, weather, roti, actions, asked };
}
function rsSummaryText(d) {
  const L = [`Rétrospective : ${RS.s.name}`, `Sprint : ${RS.cur.name}`, ''];
  L.push(`${plural(d.notes, 'post-it')}, ${plural(d.votes, 'vote')}, ${plural(d.actions.length, 'action')} décidée${d.actions.length > 1 ? 's' : ''}.`);
  const w = ORDER.filter(k => d.weather[k]).map(k => `${W[k].i} ${W[k].l} ×${d.weather[k]}`);
  if (w.length) L.push('', `Météo du jour : ${w.join(', ')}`);
  if (d.top.length) L.push('', 'Idées les plus votées :', ...d.top.map(t => `- ${t.text}${t.col || t.theme ? ` (${[t.col, t.theme].filter(Boolean).join(' · ')})` : ''} : ${plural(t.votes, 'vote')}`));
  L.push('', 'Actions décidées :', ...(d.actions.length ? d.actions.map(x => `- ${x.text}${x.owner ? ` · ${x.owner}` : ''}${x.due ? ` · pour le ${fmtShort(x.due)}` : ''}`) : ['- aucune']));
  if (d.roti) L.push('', `ROTI : ${fmtAvg(d.roti.avg)} / 5 (${plural(d.roti.total, 'vote')})`);
  return L.join('\n');
}
function rsSummaryHTML(st) {
  const d = rsSummaryData();
  const tile = (big, label) => `<div class="rs-stat"><b>${big}</b><span class="muted">${label}</span></div>`;
  const weather = ORDER.filter(k => d.weather[k]);
  return `${st.text ? `<p class="rs-hint">${rsBr(st.text)}</p>` : ''}
    <div class="rs-sum">
      <section class="rs-acard wide"><header><h3>${esc(RS.s.name)}</h3><span class="muted">${esc(RS.cur.name)}</span></header>
        <div class="rs-stats">${tile(d.notes, 'post-its')}${tile(d.votes, 'votes')}${tile(d.actions.length, d.actions.length > 1 ? 'actions décidées' : 'action décidée')}${tile(d.roti ? fmtAvg(d.roti.avg) + ' / 5' : '—', 'ROTI')}</div>
        ${weather.length ? `<div class="rs-sumwx">${weather.map(k => `<span class="chip">${W[k].i} ${esc(W[k].l)} · ${d.weather[k]}</span>`).join('')}</div>` : ''}</section>
      <section class="rs-acard"><header><h3>Idées les plus votées</h3></header>
        ${d.top.length ? `<ul class="rs-ideas">${d.top.map(t => `<li><span class="rs-idea-main"><span class="rs-idea-text">${esc(t.text)}</span><span class="rs-idea-meta">${t.col ? `<span class="chip">${esc(t.col)}</span>` : ''}${t.theme ? `<span class="chip">${esc(t.theme)}</span>` : ''}<span class="chip">${plural(t.votes, 'vote')}</span></span></span></li>`).join('')}</ul>`
          : `<div class="rs-empty">${ico('idea')}<p>Aucun vote.</p></div>`}</section>
      <section class="rs-acard main"><header><h3>Actions décidées</h3><span class="rs-acount">${d.actions.length}</span></header>
        ${d.actions.length ? `<ul class="rs-ideas done">${d.actions.map(x => `<li><span class="rs-idea-main"><span class="rs-idea-text">${ico('check')}${esc(x.text)}</span><span class="rs-idea-meta">${x.owner ? `<span class="chip">${esc(x.owner)}</span>` : ''}${x.due ? `<span class="chip">${ico('sprint')}pour le ${fmtShort(x.due)}</span>` : ''}</span></span></li>`).join('')}</ul>`
          : `<div class="rs-empty">${ico('check')}<p>Aucune action décidée.</p></div>`}</section>
      ${d.asked.length ? `<section class="rs-acard wide"><header><h3>Icebreaker</h3></header><ul class="rs-asked">${d.asked.map(q => `<li>${esc(q)}</li>`).join('')}</ul></section>` : ''}
    </div>
    <div class="row" style="justify-content:center;margin-top:14px"><button class="btn big" id="rsCopySum">${ico('copy')}Copier le résumé</button></div>`;
}

// ---- Icebreaker : une question tirée dans le pool de l'équipe, puis la personne qui répond ----
const RS_QCATS = { culture: 'Culture générale', fun: 'Fun', humour: 'Humour', equipe: 'Équipe', sprint: 'Sprint', connaitre: 'Pour se connaître' };   // même clés que server/retro-questions.js
const rsIce = st => (RS.ice[st.id] = RS.ice[st.id] || { q: null, cats: null, used: [], who: '', msg: '' });
const rsIceCats = (st, ice) => ice.cats || st.categories || [];
function rsRespText() { const a = Math.max(0, RS.resp); return `${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`; }
function rsRespTick() {
  if (!RS.el || RS.resp <= 0) return;
  RS.resp--;
  const e = $('#rsResp', RS.el);
  if (e) e.textContent = rsRespText();
  if (RS.resp === 0 && rsSound()) rsBeep();
}
function rsIcebreakerHTML(st) {
  const ice = rsIce(st), cats = rsIceCats(st, ice), members = rsMembers();
  return `${st.text ? `<p class="rs-hint" style="text-align:center">${rsBr(st.text)}</p>` : ''}
    <div class="rs-ice">
      <div class="rs-ice-cats" role="group" aria-label="Catégories de questions">${Object.entries(RS_QCATS).map(([k, l]) => `<button class="chip rs-cat${!cats.length || cats.includes(k) ? ' on' : ''}" data-cat="${k}" aria-pressed="${!cats.length || cats.includes(k)}">${l}</button>`).join('')}</div>
      <div class="rs-qcard" id="rsQCard" aria-live="polite">${ice.q ? esc(ice.q.text) : '<span>Prêts ? Tirez une question !</span>'}</div>
      ${ice.msg ? `<p class="muted" style="text-align:center">${esc(ice.msg)}</p>` : ice.q ? `<p class="muted small" style="text-align:center">${RS_QCATS[ice.q.category] || ''}</p>` : ''}
      ${ice.who ? `<div class="rs-turn"><span class="rs-av big">${esc(rsInitials(ice.who))}</span><span>C’est à <b>${esc(ice.who)}</b> de répondre · <b id="rsResp">${rsRespText()}</b></span></div>` : ''}
      <div class="row" style="justify-content:center;gap:10px"><button class="btn primary big" id="rsIceQ">${ico('dice')}${ice.q ? 'Question suivante' : 'Tirer une question'}</button>
        <button class="btn big" id="rsIceWho" ${members.length ? '' : 'disabled'}>${ico('target')}Personne suivante</button></div>
      <p class="muted small" style="text-align:center">${members.length ? `${ice.used.length} sur ${members.length} ont répondu` : 'Aucun membre actif dans l’équipe.'}</p></div>`;
}

function rsDrawItems(st) {
  return st.draw === 'member' ? (active().members || []).filter(m => m.active !== false).map(m => m.name) : (st.questions || []);
}
function rsDrawHTML(st) {
  const d = RS.drawn[st.id] || { current: '', used: [] }, items = rsDrawItems(st), member = st.draw === 'member';
  return `${st.text ? `<p class="rs-hint">${rsBr(st.text)}</p>` : ''}
    <div class="rs-draw"><div class="rs-draw-card" id="rsDrawCard" aria-live="polite">${d.current ? esc(d.current) : `<span class="muted">${member ? 'Qui commence ?' : 'Prêts ? Tirez une question !'}</span>`}</div>
      ${items.length ? `<div class="row" style="justify-content:center;gap:10px"><button class="btn primary big" id="rsDraw">${member ? `${ico('target')}Tirer un membre` : `${ico('dice')}Tirer une question`}</button>
        ${d.used.length ? '<button class="btn" id="rsDrawReset">Remettre à zéro</button>' : ''}</div>
        <p class="muted small" style="text-align:center">${d.used.length} / ${items.length} ${member ? 'déjà tiré(s)' : 'déjà tirée(s)'}</p>
        ${member && d.used.length ? `<div class="rs-drawn">${d.used.map(n => `<span class="chip">${esc(n)}</span>`).join('')}</div>` : ''}`
        : `<p class="muted" style="text-align:center">${member ? 'Aucun membre actif dans l’équipe.' : 'Aucune question : ajoutez-en dans le déroulé.'}</p>`}</div>`;
}
function rsDoDraw(st) {
  const items = rsDrawItems(st);
  if (!items.length || RS.rolling) return;
  const d = RS.drawn[st.id] = RS.drawn[st.id] || { current: '', used: [] };
  if (d.used.length >= items.length) d.used = [];
  const pool = items.filter(x => !d.used.includes(x));
  const pick = pool[Math.floor(Math.random() * pool.length)];
  const card = $('#rsDrawCard', RS.el);
  const done = () => { RS.rolling = false; d.current = pick; d.used.push(pick); rsRender(); if (typeof rlPushStep === 'function') rlPushStep(); };
  if (rsReduced() || !card) return done();
  RS.rolling = true; rsAudio();
  card.classList.add('rolling');
  let n = 0;
  const t = setInterval(() => {
    card.textContent = items[Math.floor(Math.random() * items.length)];
    if (++n >= 14) { clearInterval(t); done(); }
  }, 85);
}

function rsActionsHTML(st) {
  const ideas = RS.s.notes.filter(n => !n.actionId).sort((a, b) => b.votes - a.votes || (a.createdAt < b.createdAt ? -1 : 1)).slice(0, 8);
  const colOf = n => { const sp = RS.s.steps.find(x => x.id === n.stepId); const c = sp && sp.columns.find(x => x.id === n.col); return c ? `${c.emoji || ''} ${c.label}`.trim() : ''; };
  const mine = (active().actions || []).filter(x => x.sprintId === (RS.cur.id || 0) && x.createdAt >= RS.s.createdAt).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const dueOf = x => x.due ? `<span class="chip">${ico('sprint')}pour le ${fmtShort(x.due)}</span>` : '';
  return `${st.text ? `<p class="rs-hint">${rsBr(st.text)}</p>` : ''}
    <div class="rs-actions">
      <section class="rs-acard">
        <header><h3>Idées de l’atelier</h3><span class="rs-acount" aria-label="${plural(ideas.length, 'idée')}">${ideas.length}</span></header>
        <p class="rs-asub">Les plus votées d’abord</p>
        ${ideas.length ? `<ul class="rs-ideas">${ideas.map(n => `<li data-note="${esc(n.id)}"><span class="rs-idea-main"><span class="rs-idea-text">${esc(n.text)}</span>
          <span class="rs-idea-meta">${colOf(n) ? `<span class="chip">${esc(colOf(n))}</span>` : ''}${rsThemeName(n) ? `<span class="chip">${esc(rsThemeName(n))}</span>` : ''}${n.votes ? `<span class="chip">${plural(n.votes, 'vote')}</span>` : ''}</span></span>
          <button class="btn small" data-do="toaction">En faire une action</button></li>`).join('')}</ul>`
          : `<div class="rs-empty">${ico('idea')}<p>Aucune idée en attente.</p><small>Saisissez directement l’action dans la colonne de droite.</small></div>`}</section>
      <section class="rs-acard main">
        <header><h3>Actions décidées</h3><span class="rs-acount" aria-label="${plural(mine.length, 'action')}">${mine.length}</span></header>
        <form id="rsAction" class="rs-action-form"><input type="text" name="text" required maxlength="300" placeholder="Que décidez-vous de faire ?" aria-label="Libellé de l’action">
          <input type="text" name="owner" maxlength="80" placeholder="Responsable" aria-label="Responsable"><input type="date" name="due" min="${S.state.today}" aria-label="Échéance"><input type="hidden" name="note">
          <button class="btn primary">${ico('plus')}Ajouter</button></form>
        ${mine.length ? `<ul class="rs-ideas done">${mine.map(x => `<li><span class="rs-idea-main"><span class="rs-idea-text">${ico('check')}${esc(x.text)}</span>
          <span class="rs-idea-meta">${x.owner ? `<span class="chip">${esc(x.owner)}</span>` : ''}${dueOf(x)}</span></span></li>`).join('')}</ul>`
          : `<div class="rs-empty">${ico('check')}<p>Aucune action décidée pour l’instant.</p><small>Retenez-en peu, concrètes, avec un responsable et une échéance.</small></div>`}</section></div>`;
}

function rsRender() {
  const s = RS.s, st = s.steps[RS.i], n = s.steps.length;
  const ic = st.icon ? `${esc(st.icon)} ` : '';
  const left = s.steps.slice(RS.i).reduce((m, x) => m + (x.minutes || 0), 0), nextTitle = RS.i < n - 1 ? `Suite : ${esc(s.steps[RS.i + 1].title)}` : 'Dernière étape';
  const body = st.kind === 'text' ? `<div class="rs-text">${st.icon ? `<div class="rs-bigicon" aria-hidden="true">${esc(st.icon)}</div>` : ''}<h1>${esc(st.title)}</h1><p>${rsBr(st.text)}</p></div>`
    : st.kind === 'data' ? `<h1 class="rs-h1">${ic}${esc(st.title)}</h1>${st.text ? `<p class="rs-hint">${rsBr(st.text)}</p>` : ''}<div class="rs-data">${st.slide === 'lastActions' ? rsLastActionsHTML() : rsSlide(st.slide)}</div>`
    : st.kind === 'postits' ? rsPostitsHTML(st)
    : st.kind === 'board' ? rsBoardHTML(st)
    : st.kind === 'group' ? rsGroupHTML(st)
    : st.kind === 'vote' ? rsVoteHTML(st)
    : st.kind === 'draw' ? `<h1 class="rs-h1" style="text-align:center">${ic}${esc(st.title)}</h1>${st.draw === 'icebreaker' ? rsIcebreakerHTML(st) : rsDrawHTML(st)}`
    : st.kind === 'checkin' ? `<h1 class="rs-h1" style="text-align:center">${ic}${esc(st.title)}</h1>${rsCheckinHTML(st)}`
    : st.kind === 'roti' ? `<h1 class="rs-h1" style="text-align:center">${ic}${esc(st.title)}</h1>${rsRotiHTML(st)}`
    : st.kind === 'summary' ? `<h1 class="rs-h1">${ic}${esc(st.title)}</h1>${rsSummaryHTML(st)}` : `<h1 class="rs-h1">${ic}${esc(st.title)}</h1>${rsActionsHTML(st)}`;
  const overlays = $$('.overlay', RS.el);   // une fenêtre ouverte par-dessus l'animation survit au redessin
  RS.el.className = `rs th-${rsTheme(s.theme)}${s.bgImage ? ' has-img' : ''}`;
  RS.el.innerHTML = `<div class="rs-bgimg" aria-hidden="true"></div><header class="rs-top">
      <div class="rs-title"><span class="muted">${RS.i + 1} / ${n}</span> <b>${ic}${esc(st.kind === 'text' ? s.name : st.title)}</b></div>
      <nav class="rs-steps" aria-label="Étapes">${s.steps.map((x, j) => `<button class="rs-seg${j === RS.i ? ' on' : j < RS.i ? ' past' : ''}" data-go="${j}" title="${esc(x.title)}${x.minutes ? ` · ${x.minutes} min` : ''}" aria-label="Étape ${j + 1} : ${esc(x.title)}" ${j === RS.i ? 'aria-current="step"' : ''}><span>${esc(x.title)}</span>${x.minutes ? `<small>${x.minutes} min</small>` : ''}</button>`).join('')}</nav>
      <div class="rs-timer ${st.minutes ? '' : 'off'}" aria-label="Minuteur"><span class="rs-ring"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="bg" cx="22" cy="22" r="19"/><circle class="fg" id="rsRing" cx="22" cy="22" r="19" style="stroke-dasharray:${RING}"/></svg><span id="rsTime">0:00</span></span>
        <button class="btn small" id="rsPlay" aria-label="Démarrer ou mettre en pause">${ico(RS.running ? 'pause' : 'play')}</button><button class="btn small" id="rsReset" title="Remettre la durée prévue" aria-label="Remettre la durée prévue">${ico('reset')}</button><button class="btn small" id="rsPlus" title="Ajouter une minute" aria-label="Ajouter une minute">+1</button>
        <button class="btn small" id="rsSound" title="${rsSound() ? 'Couper le son de fin de temps' : 'Activer le son de fin de temps'}" aria-label="Son de fin de temps">${ico(rsSound() ? 'bell' : 'bellOff')}</button></div>
${rlButtonHTML()}<button class="btn" id="rsParty" title="Lancer des confettis" aria-label="Lancer des confettis">${ico('party')}</button>
      <button class="btn" id="rsExit">Terminer</button></header>
    <main class="rs-body${['text', 'draw', 'checkin', 'roti', 'data', 'actions', 'summary', 'group'].includes(st.kind) ? ' rs-center' : ''}${RS.anim ? (RS.anim > 0 ? ' rs-in-next' : ' rs-in-prev') : ''}">${body}</main>
    <footer class="rs-nav"><button class="btn" id="rsPrev" ${RS.i === 0 ? 'disabled' : ''}>← Précédent</button><span class="muted small rs-foot">Séance : ${left} min restantes · ${nextTitle}<br>Flèches ← → · Espace : minuteur · Échap : terminer</span>
      <button class="btn primary" id="rsNext" ${RS.i === n - 1 ? 'disabled' : ''}>Suivant →</button></footer>`;
  overlays.forEach(o => RS.el.appendChild(o));
  RS.anim = false; RS.pop = '';
  if (s.bgImage) $('.rs-bgimg', RS.el).style.backgroundImage = `url("${s.bgImage}")`;
  rsTimerText();
  rsBind(st);
  rlBind(st);
  if (RS.focus) { const f = $(`[data-col-input="${RS.focus}"]`, RS.el); if (f) f.focus(); RS.focus = ''; }
}

// Insère, juste après une collecte, l'étape « Regrouper par thèmes » ou « Vote » et s'y rend (les post-its déjà saisis restent en place).
function rsInsertStep(st, kind) {
  const steps = RS.s.steps.map(x => ({ ...x }));
  let at = steps.findIndex(x => x.id === st.id) + 1;
  if (kind === 'vote' && steps[at] && steps[at].kind === 'group' && steps[at].source === st.id) at++;   // le vote suit le regroupement
  steps.splice(at, 0, { ...RS_NEW[kind], source: st.id });
  run(async () => {
    const saved = await api('PUT', `/retro/sessions/${RS.s.id}`, { steps });
    RS.s.steps = saved.steps; RS.s.themes = saved.themes || {};
    RS.i = at; RS.running = false; RS.secs = (RS.s.steps[at].minutes || 0) * 60; RS.anim = 1;
    rsRender();
  });
}

/* ----------------------------- Étape « Regrouper par thèmes » ----------------------------- */

const rsApi = (m, p, b) => api(m, `/retro/sessions/${RS.s.id}${p}`, b);
const rsNorm = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const rsThemesOf = src => ((RS.s.themes = RS.s.themes || {})[src.id] = RS.s.themes[src.id] || []);

// Thèmes courants de l'équipe (visibles), chargés une fois à la première ouverture d'une étape Regrouper.
function rsLoadThemeCat() {
  if (RS.themeCat !== undefined) return;
  RS.themeCat = null;
  api('GET', '/retro/themes').then(r => { RS.themeCat = r.themes.filter(t => !t.hidden); if (RS.el) rsRender(); }).catch(() => { RS.themeCat = []; });
}

function rsGNoteHTML(n, src, themes) {
  const col = src.columns.find(c => c.id === n.col) || src.columns[0];
  return `<div class="rs-gnote pc-${rsColorOf(src, col)}" draggable="true" data-note="${esc(n.id)}"><span class="rs-gtext">${esc(n.text)}</span>${n.author ? `<span class="small">${esc(n.author)}</span>` : ''}
    <select class="rs-gmove" data-do="gmove" aria-label="Ranger ce post-it dans un thème"><option value="">Ranger dans…</option>${n.theme ? '<option value="-">À ranger</option>' : ''}${themes.filter(t => t.id !== n.theme).map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></div>`;
}

function rsGThemeHTML(t, notes, src, themes) {
  const sug = RS.gsug[t.id], editing = RS.gedit === t.id;
  const used = new Set(themes.map(x => rsNorm(x.name)));
  const picker = editing ? `<div class="rs-gpick">
      ${sug && sug.name ? `<button class="rs-chip sug" data-do="gname" data-name="${esc(sug.name)}" title="Nom suggéré d’après les post-its">💡 ${esc(sug.name)}</button>` : ''}
      <div class="rs-gchips">${(RS.themeCat || []).filter(c => !used.has(rsNorm(c.name)) && !(sug && rsNorm(sug.name) === rsNorm(c.name))).map(c => `<button class="rs-chip" data-do="gname" data-name="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div>
      <form class="rs-grename"><input type="text" name="name" maxlength="60" value="${esc(t.name)}" aria-label="Nom du thème"><button class="btn primary">OK</button></form>
      <button class="btn link small" type="button" data-do="gmanage">Gérer les thèmes courants</button></div>`
    : sug && sug.name && rsNorm(sug.name) !== rsNorm(t.name) ? `<button class="rs-chip sug" data-do="gname" data-name="${esc(sug.name)}" title="Nom suggéré d’après les post-its">💡 ${esc(sug.name)}</button>` : '';
  return `<section class="rs-gtheme" data-drop="${esc(t.id)}" data-theme="${esc(t.id)}">
    <header><h3>${esc(t.name)}</h3><span class="count">${notes.length}</span>
      <button class="btn link small" data-do="gedit" aria-label="Nommer le thème ${esc(t.name)}" title="Nommer">✎</button>
      <button class="btn link small" data-do="gdel" aria-label="Supprimer le thème ${esc(t.name)}" title="Supprimer le thème (ses post-its repassent à ranger)">${ico('x')}</button></header>
    ${picker}
    <div class="rs-gdrop">${notes.map(n => rsGNoteHTML(n, src, themes)).join('') || '<p class="muted small">Glissez des post-its ici.</p>'}</div></section>`;
}


// Mode « Voter » : post-its rangés par thème, total des votes dans l'en-tête de chaque thème, « Sans thème » en dernier.
function rsGVoteHTML(st, src, notes, themes) {
  const live = typeof rlOpen === 'function' && rlOpen();   // séance ouverte : un seul bouton, celui de la barre « participants »
  const closed = live ? !RL.info.voteOpen[src.id] : RS.closed.has(st.id), byVotes = RS.sort || closed, total = g => g.notes.reduce((n, x) => n + (x.votes || 0), 0);
  const sortN = list => byVotes ? [...list].sort((a, b) => b.votes - a.votes || (a.createdAt < b.createdAt ? -1 : 1)) : list;
  const themed = themes.some(t => notes.some(n => n.theme === t.id));
  let groups = themed ? themes.map(t => ({ name: t.name, notes: notes.filter(n => n.theme === t.id) })).filter(g => g.notes.length)
    : src.columns.map(c => ({ name: `${c.emoji ? c.emoji + ' ' : ''}${c.label}`, notes: notes.filter(n => n.col === c.id) })).filter(g => g.notes.length);   // sans thèmes : par colonne
  if (byVotes) groups.sort((a, b) => total(b) - total(a));
  const free = themed ? notes.filter(n => !n.theme || !themes.some(t => t.id === n.theme)) : [];
  if (free.length) groups.push({ name: 'Sans thème', notes: free });
  const max = Math.max(0, ...notes.map(n => n.votes));
  return `<div class="rs-tools"><span class="muted">${plural(notes.length, 'post-it')} · ${closed ? 'vote clos' : `${plural(src.votes || 3, 'vote')} par personne · il vous en reste ${rsVotesLeft(src)}`}</span>
      <span class="row" style="gap:12px">${closed ? '' : `<label class="row small" style="gap:6px"><input type="checkbox" id="rsSort" ${RS.sort ? 'checked' : ''}> Trier par votes</label>`}
        ${live ? '' : `<button class="btn ${closed ? '' : 'primary'}" id="rsCloseVote">${closed ? 'Rouvrir le vote' : ico('flag') + 'Clore le vote'}</button>`}</span></div>
    <div class="rs-gvote">${groups.map(g => `<section class="rs-gvgroup"><header><h3>${esc(g.name)}</h3><span class="rs-gtotal" aria-label="${plural(total(g), 'vote')} pour ce thème">${plural(total(g), 'vote')}</span></header>
      <div class="rs-notes">${sortN(g.notes).map(n => rsNoteHTML(n, src, closed && max > 0 && n.votes === max, { closed })).join('')}</div></section>`).join('')}</div>`;
}

// Étape « Vote » : les post-its de la collecte, rangés par thème s'il y en a, par colonne sinon ; le Scrum Master y ouvre et ferme le vote.
function rsVoteHTML(st) {
  const src = RS.s.steps.find(x => x.id === st.source);
  const head = `<h1 class="rs-h1">${esc(st.icon || '')} ${esc(st.title)}</h1>${st.text ? `<p class="rs-hint">${rsBr(st.text)}</p>` : ''}`;
  if (!src) return `${head}<div class="rs-empty"><p>La collecte à voter n’existe plus : corrigez le déroulé.</p></div>`;
  const notes = RS.s.notes.filter(n => n.stepId === src.id);
  if (!notes.length) return `${head}<div class="rs-empty"><p>Aucun post-it à voter : retournez à la collecte.</p></div>`;
  return `${head}${rsGVoteHTML(st, src, notes, rsThemesOf(src))}`;
}
function rsVoteBind(st) {
  const el = RS.el, src = RS.s.steps.find(x => x.id === st.source);
  if (!src || !RS.s.notes.some(n => n.stepId === src.id)) return;
  $('#rsSort', el)?.addEventListener('change', e => { RS.sort = e.target.checked; rsRender(); });
  $('#rsCloseVote', el)?.addEventListener('click', () => {
    const closing = !RS.closed.has(st.id);
    if (closing) RS.closed.add(st.id); else RS.closed.delete(st.id);
    rsRender();
    if (closing && RS.s.notes.some(n => n.stepId === src.id && n.votes > 0)) rsConfetti();
  });
  rsBindNotes(el, src);
}

function rsGroupHTML(st) {
  rsLoadThemeCat();
  const src = RS.s.steps.find(x => x.id === st.source);
  const head = `<h1 class="rs-h1">${esc(st.icon || '')} ${esc(st.title)}</h1>${st.text ? `<p class="rs-hint">${rsBr(st.text)}</p>` : ''}`;
  if (!src) return `${head}<div class="rs-empty"><p>La collecte à regrouper n’existe plus : corrigez le déroulé.</p></div>`;
  const notes = RS.s.notes.filter(n => n.stepId === src.id), themes = rsThemesOf(src);
  if (!notes.length) return `${head}<div class="rs-empty"><p>Aucun post-it à regrouper : retournez à la collecte.</p></div>`;
  const free = notes.filter(n => !n.theme || !themes.some(t => t.id === n.theme));
  return `${head}<div class="rs-grp">
    <section class="rs-grp-pool" data-drop=""><h3>À ranger <span class="count">${free.length}</span></h3>
      <div class="rs-gdrop">${free.map(n => rsGNoteHTML(n, src, themes)).join('') || '<p class="muted small">Tout est rangé.</p>'}</div></section>
    <div class="rs-gthemes">${themes.map(t => rsGThemeHTML(t, notes.filter(n => n.theme === t.id), src, themes)).join('')}
      <button class="rs-gnew" data-do="gnew" data-drop="__new">${ico('plus')} Nouveau thème<small>ou déposez un post-it ici</small></button></div></div>`;
}

// Crée un thème au nom provisoire et ouvre sa saisie de nom.
async function rsNewTheme(src) {
  const used = new Set(rsThemesOf(src).map(t => rsNorm(t.name)));
  let k = rsThemesOf(src).length + 1;
  while (used.has(rsNorm(`Nouveau thème ${k}`))) k++;
  const t = await rsApi('POST', '/themes', { stepId: src.id, name: `Nouveau thème ${k}` });
  rsThemesOf(src).push(t);
  RS.gedit = t.id;
  return t;
}

async function rsRefreshSuggest(themeId) {
  if (!themeId) return;
  const r = await rsApi('POST', `/themes/${themeId}/suggest`);
  if (r && r.name) RS.gsug[themeId] = r; else delete RS.gsug[themeId];
}

// Range un post-it : `target` = id de thème, '' (à ranger) ou '__new' (nouveau thème).
function rsAssign(src, noteId, target) {
  run(async () => {
    const n = RS.s.notes.find(x => x.id === noteId);
    if (!n) return;
    const before = n.theme || '';
    const theme = target === '__new' ? (await rsNewTheme(src)).id : target;
    if (theme === before) return;
    Object.assign(n, await rsApi('PUT', `/notes/${noteId}`, { theme }));
    await Promise.all([rsRefreshSuggest(theme), rsRefreshSuggest(before)]);
    rsRender();
  });
}

function rsGroupBind(st) {
  const el = RS.el, src = RS.s.steps.find(x => x.id === st.source);
  if (!src) return;
  const themes = rsThemesOf(src);
  $$('.rs-gnote', el).forEach(d => {
    d.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', d.dataset.note); e.dataTransfer.effectAllowed = 'move'; d.classList.add('drag'); });
    d.addEventListener('dragend', () => d.classList.remove('drag'));
    $('[data-do="gmove"]', d).addEventListener('change', e => { const v = e.target.value; if (v) rsAssign(src, d.dataset.note, v === '-' ? '' : v); });
  });
  $$('[data-drop]', el).forEach(z => {
    z.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; z.classList.add('over'); });
    z.addEventListener('dragleave', e => { if (!z.contains(e.relatedTarget)) z.classList.remove('over'); });
    z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('over'); const id = e.dataTransfer.getData('text/plain'); if (id) rsAssign(src, id, z.dataset.drop); });
  });
  const rename = (t, name) => run(async () => {
    Object.assign(t, await rsApi('PUT', `/themes/${t.id}`, { name }));
    RS.gedit = ''; rsRender();
  });
  $('[data-do="gnew"]', el)?.addEventListener('click', () => run(async () => { await rsNewTheme(src); rsRender(); }));
  $$('.rs-gtheme', el).forEach(card => {
    const t = themes.find(x => x.id === card.dataset.theme);
    $('[data-do="gedit"]', card).addEventListener('click', () => run(async () => { RS.gedit = RS.gedit === t.id ? '' : t.id; if (RS.gedit) await rsRefreshSuggest(t.id); rsRender(); }));
    $('[data-do="gdel"]', card).addEventListener('click', () => run(async () => {
      await rsApi('DELETE', `/themes/${t.id}`);
      RS.s.themes[src.id] = themes.filter(x => x.id !== t.id);
      RS.s.notes.forEach(n => { if (n.theme === t.id) n.theme = ''; });
      delete RS.gsug[t.id]; if (RS.gedit === t.id) RS.gedit = '';
      rsRender();
    }));
    $('[data-do="gmanage"]', card)?.addEventListener('click', () => retroThemesModal(() => { RS.themeCat = undefined; if (RS.el) rsRender(); }));
    $$('[data-do="gname"]', card).forEach(b => b.addEventListener('click', () => rename(t, b.dataset.name)));
    $('.rs-grename', card)?.addEventListener('submit', e => { e.preventDefault(); rename(t, e.target.elements.name.value); });
  });
}

function rsBindNotes(el, st) {
  const api2 = (m, p, b) => rsApi(m, p, b);
  $$('.rs-note', el).forEach(div => {
    const id = div.dataset.note, note = RS.s.notes.find(x => x.id === id);
    $$('[data-do]', div).forEach(b => b.addEventListener('click', () => run(async () => {
      const k = b.dataset.do, e = b.dataset.e;
      if (k === 'del') { await api2('DELETE', `/notes/${id}`); RS.s.notes = RS.s.notes.filter(x => x.id !== id); }
      else {
        const body = k === 'vote' ? { vote: 1 } : k === 'unvote' ? { vote: -1 } : k === 'react' ? (RS.pop = id + e, { react: e }) : k === 'unreact' ? { unreact: e }
          : { col: st.columns[(st.columns.findIndex(c => c.id === note.col) + 1) % st.columns.length].id };
        Object.assign(note, await api2('PUT', `/notes/${id}`, body));
      }
      rsRender();
    })));
  });
}

function rsBind(st) {
  const el = RS.el;
  $('#rsExit', el).addEventListener('click', retroStageClose);
  $('#rsParty', el).addEventListener('click', rsConfetti);
  $('#rsSound', el).addEventListener('click', () => { savePref('retroSon', rsSound() ? '0' : '1'); rsAudio(); rsRender(); });
  $('#rsPrev', el).addEventListener('click', () => rsGo(-1));
  $('#rsNext', el).addEventListener('click', () => rsGo(1));
  $$('[data-go]', el).forEach(b => b.addEventListener('click', () => rsGo(Number(b.dataset.go) - RS.i)));
  $('#rsPlay', el).addEventListener('click', rsToggleTimer);
  $('#rsReset', el).addEventListener('click', () => { RS.secs = (st.minutes || 0) * 60; rsTimerText(); });
  $('#rsPlus', el).addEventListener('click', () => { RS.secs += 60; rsTimerText(); });
  const sid = RS.s.id, api2 = (m, p, b) => api(m, `/retro/sessions/${sid}${p}`, b);
  if (st.kind === 'group') rsGroupBind(st);
  if (st.kind === 'vote') rsVoteBind(st);
  if (st.kind === 'summary') {
    $('#rsCopySum', el).addEventListener('click', async e => {
      const b = e.currentTarget;
      try { await navigator.clipboard.writeText(rsSummaryText(rsSummaryData())); b.innerHTML = `${ico('check')}Résumé copié`; }
      catch (err) { b.textContent = 'Copie impossible : sélectionnez le texte à la main'; }
    });
  }
  if (st.kind === 'roti') {
    const vote = (member, score) => run(async () => {
      const r = await api2('PUT', '/roti', { stepId: st.id, member, score });
      RS.s.roti[st.id] = r.roti; RS.pick = ''; rsRender();
    });
    $$('[data-pick]', el).forEach(b => b.addEventListener('click', () => { RS.pick = RS.pick === b.dataset.pick ? '' : b.dataset.pick; rsRender(); }));
    $$('[data-roti]', el).forEach(b => b.addEventListener('click', () => { if (RS.pick) vote(RS.pick, Number(b.dataset.roti)); }));
    $$('[data-unvote]', el).forEach(b => b.addEventListener('click', () => vote(b.dataset.unvote, 0)));
  }
  if (st.kind === 'checkin') {
    $$('[data-pick]', el).forEach(b => b.addEventListener('click', () => { RS.pick = RS.pick === b.dataset.pick ? '' : b.dataset.pick; rsRender(); }));
    const setWeather = (member, weather) => run(async () => {
      const r = await api2('PUT', '/checkin', { stepId: st.id, member, weather });
      RS.s.checkins[st.id] = r.checkin; RS.pick = ''; rsRender();
    });
    const onWx = (b, e) => {
      const av = e.target.closest('[data-unset]');
      if (av) return void setWeather(av.dataset.unset, '');
      if (RS.pick) setWeather(RS.pick, b.dataset.w); else toast('Choisissez d’abord un membre dans la liste.');
    };
    $$('.rs-wx', el).forEach(b => {
      b.addEventListener('click', e => onWx(b, e));
      b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onWx(b, e); } });
    });
  }
  if (st.kind === 'draw' && st.draw === 'icebreaker') {
    const ice = rsIce(st);
    $$('[data-cat]', el).forEach(b => b.addEventListener('click', () => {
      const all = Object.keys(RS_QCATS), cur = rsIceCats(st, ice).length ? rsIceCats(st, ice) : all, k = b.dataset.cat;
      const next = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k];
      ice.cats = next.length === all.length ? [] : next.length ? next : [];
      rsRender();
    }));
    $('#rsIceQ', el).addEventListener('click', () => run(async () => {
      try { ice.q = (await api2('POST', '/draw', { categories: rsIceCats(st, ice) })).question; ice.msg = ''; (RS.s.asked = RS.s.asked || []).push({ q: ice.q.id, text: ice.q.text }); }
      catch (err) { if (!/Aucune question/.test(err.message)) throw err; ice.msg = 'Aucune question disponible : réactivez des questions ou changez de catégorie.'; }
      rsRender(); if (typeof rlPushStep === 'function') rlPushStep();
    }));
    $('#rsIceWho', el).addEventListener('click', () => {
      const members = rsMembers();
      if (!members.length) return;
      if (ice.used.length >= members.length) ice.used = [];
      const pool = members.filter(m => !ice.used.includes(m));
      ice.who = pool[Math.floor(Math.random() * pool.length)]; ice.used.push(ice.who);
      RS.resp = st.seconds || 30; rsAudio(); rsRender(); if (typeof rlPushStep === 'function') rlPushStep();
    });
  } else if (st.kind === 'draw') {
    $('#rsDraw', el)?.addEventListener('click', () => rsDoDraw(st));
    $('#rsDrawReset', el)?.addEventListener('click', () => { RS.drawn[st.id] = { current: '', used: [] }; rsRender(); });
  }
  if (st.kind === 'board') {
    $('#rsBoardAdd', el).addEventListener('submit', e => {
      e.preventDefault();
      const f = e.target, text = f.elements.text.value.trim();
      RS.author = f.elements.author.value;
      if (!text) return;
      const col = f.elements.col.value, k = RS.s.notes.filter(n => n.stepId === st.id && n.col === col).length;
      const z = st.scene === 'custom' ? null : ((RS_SCENES_EXT[st.scene] || {}).zones || [])[st.columns.findIndex(c => c.id === col)];
      // Le post-it arrive dans la zone de sa colonne (décor illustré), sinon à un endroit libre ; prêt à être glissé.
      const per = z ? Math.max(1, Math.floor(z.w / 17)) : 6, pos = z ? { x: z.x + 1 + (k % per) * 17, y: z.y + 9 + (Math.floor(k / per) % 4) * 12 } : { x: 5 + (k % 6) * 12, y: 6 + (Math.floor(k / 6) % 5) * 14 };
      run(async () => {
        RS.s.notes.push(await api2('POST', '/notes', { stepId: st.id, col: f.elements.col.value, text, author: RS.author, x: pos.x, y: pos.y }));
        rsRender();
        const t = $('#rsBoardAdd input[name="text"]', RS.el); if (t) t.focus();
      });
    });
    $$('.rs-bnote', el).forEach(div => rsDragNote(div, RS.s.notes.find(x => x.id === div.dataset.note), api2));
  }
  if (st.kind === 'postits' || st.kind === 'board') {
    $('#rsGroupAdd', el)?.addEventListener('click', () => rsInsertStep(st, 'group'));
    $('#rsVoteAdd', el)?.addEventListener('click', () => rsInsertStep(st, 'vote'));
    $$('form.rs-add', el).forEach(f => f.addEventListener('submit', e => {
      e.preventDefault();
      const text = f.elements.text.value.trim(), col = f.dataset.col;
      RS.author = f.elements.author.value;
      if (!text) return;
      run(async () => { RS.s.notes.push(await api2('POST', '/notes', { stepId: st.id, col, text, author: RS.author })); RS.focus = col; rsRender(); });
    }));
    rsBindNotes(el, st);
  }
  if (st.kind === 'actions') {
    const f = $('#rsAction', el);
    $$('[data-do="toaction"]', el).forEach(b => b.addEventListener('click', () => {
      const id = b.closest('li').dataset.note, note = RS.s.notes.find(x => x.id === id);
      f.elements.text.value = note.text; f.elements.note.value = id; f.elements.text.focus();
    }));
    f.addEventListener('submit', e => {
      e.preventDefault();
      const v = f.elements;
      run(async () => {
        const a = await api('POST', '/actions', { text: v.text.value, owner: v.owner.value, due: v.due.value, sprintId: RS.cur.id || 0, sprintName: RS.cur.name });
        if (v.note.value) { const note = RS.s.notes.find(x => x.id === v.note.value); if (note) Object.assign(note, await api2('PUT', `/notes/${note.id}`, { actionId: a.id })); }
        S.state = await api('GET', '/state');   // relu sans redessiner la page derrière le diaporama
        RS.touched = true;
        rsRender();
        toast('Action ajoutée.');
      });
    });
  }
}

// Bouton « Présenter » de la page Rétrospective : lance (ou rouvre) l'animation de la séance la plus récente du sprint affiché, à l'étape où on l'avait quittée ; sans séance, mène à l'Atelier pour en créer une.
async function retroPresent(cur) {
  if (RS.el) return;
  let list;
  try { list = (await api('GET', `/retro/sessions?sprintId=${cur.id || 0}`)).filter(s => s.sprintId === (cur.id || 0)); } catch (e) { toast(e.message, true); return; }
  if (!list.length) { toast('Pas encore de séance pour ce sprint : créez-en une ici.', true); retroSetTab('atelier'); return; }
  list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  retroStage(list[0], cur);
}
