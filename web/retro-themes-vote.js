'use strict';
// Étapes « Regrouper par thèmes » et « Vote » de l'animation, avec leurs post-its (rsNoteHTML, rsBindNotes),
// l'insertion de ces étapes après une collecte et les aides associées. Sorti de retro.js sans changement de comportement.
// Chargé avant retro.js ; utilise RS (retro-diaporama.js), rsRender/rsApi et le socle à l'exécution.

// Nom du thème d'un post-it ('' s'il n'est rangé nulle part) ; `sess` : la séance, par défaut celle de l'animation.
const rsThemeName = (n, sess = RS.s) => { const t = ((sess && sess.themes || {})[n.stepId] || []).find(x => x.id === n.theme); return t ? t.name : ''; };

// Étape « Vote » rattachée à une collecte (c'est elle qui ouvre et ferme le vote), ou null.
const rsVoteOf = (steps, collectId) => steps.find(x => x.kind === 'vote' && x.source === collectId) || null;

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
