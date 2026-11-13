'use strict';
// Page participant : prénom → écran qui suit l'étape pilotée par le Scrum Master. Autonome (aucun fichier de l'application du SM).
// Les chemins sont relatifs à /p/{code}/ : `api/...` et `static/...`.

const CODE = location.pathname.split('/')[2] || '';
const KEY = 'halo.participant.' + CODE;
const WX = { soleil: ['☀️', 'Soleil'], nuage: ['☁️', 'Nuage'], brouillard: ['🌫️', 'Brouillard'], orage: ['⛈️', 'Orage'] };
const ROTI = ['Temps perdu', 'Peu utile', 'Correct', 'Utile', 'À refaire'];
const COLORS = { yellow: '#e0b100', pink: '#d6336c', blue: '#3b82f6', green: '#2f9e44', orange: '#f76707', purple: '#7048e8', red: '#e03131', teal: '#0c8599' };

const app = document.getElementById('app');
const live = document.getElementById('live');   // annonce discrète du changement d'étape aux lecteurs d'écran
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const br = v => esc(v).replace(/\n/g, '<br>');
const store = {
  get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } },
  del() { try { localStorage.removeItem(KEY); } catch (e) { /* rien */ } },
};

let shownStep = null, me = null, state = null, last = '', timer = null, draft = {}, errorMsg = '', lostConnection = false, fails = 0;

async function call(method, path, body) {
  const r = await fetch('api/' + path, { method, headers: { 'Content-Type': 'application/json', ...(me ? { 'X-Participant': me.token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = {}; try { json = JSON.parse(text); } catch (e) { /* texte brut */ }
  if (!r.ok) { const e = new Error(json.error || 'Erreur ' + r.status); e.status = r.status; e.similar = json.similar; throw e; }
  return json;
}

/* ---------- accueil ---------- */

async function welcome(note = '', extra = {}) {
  stop();
  let meta;
  try { meta = await call('GET', 'meta'); } catch (e) {
    if (e.status === 429) { app.innerHTML = `<div class="card"><h1>Un instant…</h1><p>Beaucoup de monde arrive en même temps. Nouvelle tentative dans quelques secondes.</p></div>`; setTimeout(() => welcome(note, extra), 3000); return; }
    app.innerHTML = `<div class="card"><h1>Lien expiré</h1><p>Cette séance n'est plus ouverte. Demandez le nouveau lien au Scrum Master.</p></div>`; return; }
  const adding = !!extra.adding;
  app.innerHTML = `<div class="card"><h1>${esc(meta.session.name)}</h1><p class="muted">Bienvenue ! Indiquez qui vous êtes pour ${meta.kind === 'daily' ? 'donner votre météo du matin' : 'rejoindre la rétrospective'}.</p>
    ${note ? `<div class="err" role="alert">${note}</div>` : ''}
    ${adding ? `<label for="newname">Votre prénom</label><input type="text" id="newname" maxlength="60" autocomplete="given-name" value="${esc(extra.name || '')}">
      <div class="row"><button class="primary" data-act="add">Ajouter et entrer</button><button data-act="back">Retour à la liste</button></div>`
    : `<label for="who">Mon prénom</label><select id="who"><option value="">Choisissez…</option>${meta.members.map(n => `<option>${esc(n)}</option>`).join('')}</select>
      <div class="row"><button class="primary" data-act="enter">Entrer</button><button data-act="other">Je ne suis pas dans la liste</button></div>`}</div>`;
}

async function join(body) {
  try {
    const r = await call('POST', 'join', { ...body, token: (store.get() || {}).token });
    me = { token: r.token, name: r.name }; store.set(me); errorMsg = '';
    start();
  } catch (e) {
    if (e.status === 409 && e.similar) {
      const names = e.similar.map(n => `<button data-act="same" data-name="${esc(n)}">C'est moi : ${esc(n)}</button>`).join(' ');
      await welcome(`Un prénom proche existe déjà. ${names} <button data-act="force" data-name="${esc(body.name)}">Non, ajouter « ${esc(body.name)} »</button>`, { adding: true, name: body.name });
    } else await welcome(esc(e.message), { adding: !!body.add, name: body.name });
  }
}

/* ---------- suivi de l'étape ---------- */

function start() { stop(); tick(); timer = setInterval(() => { if (!document.hidden) tick(); }, 2000); }
function stop() { if (timer) clearInterval(timer); timer = null; }

async function tick() {
  try {
    const s = await call('GET', 'state');
    lostConnection = false; fails = 0; state = s;
    const sig = JSON.stringify(s) + errorMsg;
    const typing = app.contains(document.activeElement) && ['TEXTAREA', 'INPUT'].includes(document.activeElement.tagName);
    if (sig !== last && !typing) { last = sig; render(); }
    else if (typing && shownStep !== null && s.stepId !== shownStep) stepNotice();
  } catch (e) {
    if (e.status === 401 || e.status === 404) { store.del(); me = null; await welcome(e.status === 404 ? 'La séance est fermée.' : 'Rejoignez à nouveau la séance.'); return; }
    fails++;
    if (!lostConnection || fails === 5) { lostConnection = true; last = ''; render(); }
  }
}

// Le Scrum Master est passé à une autre étape pendant qu'on saisit : on prévient sans écraser le brouillon.
function stepNotice() {
  if (document.getElementById('stepNotice')) return;
  const d = document.createElement('div');
  d.id = 'stepNotice'; d.className = 'err'; d.setAttribute('role', 'status');
  d.innerHTML = 'Le Scrum Master est passé à l’étape suivante. <button data-act="refresh">Voir</button>';
  app.prepend(d);
}

function header(s) {
  const i = Math.max(0, s.steps.findIndex(x => x.id === s.stepId));
  return `<div class="head"><div><h1>${esc(s.session.name)}</h1><span class="muted small">Vous êtes ${esc(s.me.name)}</span></div>
    <span class="muted small">Étape ${i + 1} sur ${s.steps.length}</span></div>
    <ul class="steps" aria-hidden="true">${s.steps.map((x, j) => `<li class="${j < i ? 'done' : j === i ? 'on' : ''}"></li>`).join('')}</ul>`;
}

function render() {
  const s = state;
  if (!s) return;
  if (s.kind === 'daily') return renderDaily(s);
  if (shownStep !== s.stepId && live) { const k = Math.max(0, s.steps.findIndex(x => x.id === s.stepId)); live.textContent = `Étape ${k + 1} sur ${s.steps.length} : ${(s.step && s.step.title) || ''}`; }
  shownStep = s.stepId;
  const st = s.step || { kind: 'text', title: '', text: '' };
  let body;
  if (st.kind === 'checkin') body = checkinHTML(s, st);
  else if (st.kind === 'roti') body = rotiHTML(s, st);
  else if ((st.kind === 'postits' || st.kind === 'board' || st.kind === 'group' || st.kind === 'vote') && s.step && (s.notes.length || st.kind !== 'group' || s.revealed || s.themes.length)) body = notesHTML(s, st);
  else if (st.kind === 'draw') body = `<div class="card wait"><div class="ico" aria-hidden="true">${esc(st.icon || '🎲')}</div><h2>${esc(st.title)}</h2>${s.shown.q ? `<p class="drawn">${esc(s.shown.q)}</p>` : ''}${s.shown.who ? `<p>C’est à <strong>${esc(s.shown.who)}</strong></p>` : ''}${s.shown.q || s.shown.who ? '' : '<p class="muted">En attente du tirage au sort…</p>'}</div>`;
  else body = `<div class="card wait"><div class="ico" aria-hidden="true">${esc(st.icon || '⏳')}</div><h2>${esc(st.title)}</h2>${st.text ? `<p>${br(st.text)}</p>` : '<p class="muted">Suivez l’animation, rien à faire pour le moment.</p>'}</div>`;
  app.innerHTML = (lostConnection ? `<div class="err" role="alert">${fails >= 5 ? 'La connexion est perdue : la séance est peut-être terminée. Demandez le nouveau lien au Scrum Master.' : 'Connexion perdue, nouvelle tentative…'}</div>` : '') + header(s) + (errorMsg ? `<div class="err" role="alert">${esc(errorMsg)}</div>` : '') + body;
  app.querySelectorAll('[data-col-input]').forEach(i => { i.value = draft[i.dataset.colInput] || ''; });
}

/* ---------- météo du matin : chacun ne voit et ne saisit que la sienne ---------- */

function renderDaily(s) {
  shownStep = null;
  const mine = s.mine, answered = !!(mine && (mine.absent || mine.weather));
  const w = draft.dw !== undefined ? draft.dw : (mine && mine.weather) || '';
  const comment = draft.dc !== undefined ? draft.dc : (mine ? mine.comment : '');
  const help = draft.dh !== undefined ? draft.dh : !!(mine && mine.needHelp);
  app.innerHTML = (lostConnection ? `<div class="err" role="alert">${fails >= 5 ? 'La connexion est perdue : le lien est peut-être fermé. Demandez le nouveau lien au Scrum Master.' : 'Connexion perdue, nouvelle tentative…'}</div>` : '')
    + `<div class="head"><div><h1>Météo du matin</h1><span class="muted small">Vous êtes ${esc(s.me.name)}</span></div></div>`
    + (errorMsg ? `<div class="err" role="alert">${esc(errorMsg)}</div>` : '')
    + `<div class="card">
      ${answered ? `<p class="ok" role="status">✅ Merci, c’est enregistré${mine.absent ? ' : vous êtes déclaré(e) absent(e) aujourd’hui' : ''}. Vous pouvez encore modifier jusqu’au daily.</p>` : ''}
      <p>Quelle est votre météo du moment ?</p>
      <div class="big">${Object.entries(WX).map(([k, [i, l]]) => `<button data-act="dw" data-w="${k}" class="${w === k ? 'on' : ''}" aria-pressed="${w === k}" aria-label="${l}"><span aria-hidden="true">${i}</span><small>${l}</small></button>`).join('')}</div>
      <label for="dc">Un commentaire ? (facultatif)</label>
      <textarea id="dc" maxlength="500" rows="3">${esc(comment)}</textarea>
      ${w === 'orage' ? `<label class="check"><input type="checkbox" id="dh" ${help ? 'checked' : ''}> J’ai besoin d’aide</label>` : ''}
      <div class="row"><button class="primary" data-act="dsend" ${w ? '' : 'disabled'}>${answered && !mine.absent ? 'Mettre à jour ma météo' : 'Envoyer ma météo'}</button>
        <button data-act="dabs">🏖️ Absent(e) aujourd’hui</button></div>
    </div>`;
}

function checkinHTML(s, st) {
  const mine = s.checkins[s.me.name];
  return `<div class="card"><h2>${esc(st.title)}</h2>${st.text ? `<p class="muted">${br(st.text)}</p>` : ''}<p>Quelle est votre météo du moment ?</p>
    <div class="big">${Object.entries(WX).map(([k, [i, l]]) => `<button data-act="weather" data-w="${k}" class="${mine === k ? 'on' : ''}" aria-pressed="${mine === k}" aria-label="${l}"><span aria-hidden="true">${i}</span><small>${l}</small></button>`).join('')}</div>
    ${answers(s.checkins, v => (WX[v] || ['', ''])[0])}</div>`;
}

function rotiHTML(s, st) {
  const mine = s.roti[s.me.name];
  return `<div class="card"><h2>${esc(st.title)}</h2>${st.text ? `<p class="muted">${br(st.text)}</p>` : ''}<p>Cette rétrospective valait-elle le temps passé ?</p>
    <div class="big">${ROTI.map((l, j) => `<button data-act="roti" data-score="${j + 1}" class="${mine === j + 1 ? 'on' : ''}" aria-pressed="${mine === j + 1}" aria-label="${j + 1} : ${l}">${j + 1}<small>${esc(l)}</small></button>`).join('')}</div>
    ${answers(s.roti, v => String(v))}</div>`;
}

function answers(map, fmt) {
  const list = Object.entries(map || {});
  return list.length ? `<div class="who" aria-label="Réponses de l’équipe">${list.map(([n, v]) => `<span class="pill">${esc(n)} ${fmt(v)}</span>`).join('')}</div>` : '';
}

function notesHTML(s, st) {
  const cols = s.columns && s.columns.length ? s.columns : [{ id: '', label: 'Post-its', emoji: '', color: '' }];
  const cls = c => 'pc-' + (c.color || 'yellow');
  const tilt = n => (parseInt(String(n.id).slice(0, 2), 16) % 5 - 2) * 0.45;
  // Un post-it non révélé (le sien comme celui des autres) est masqué : seul le sien peut être retiré.
  const card = n => `<div class="note" style="--tilt:${tilt(n)}deg">${n.hidden ? '<div class="note-text hid">🔒 Post-it d’un collègue, caché</div>' : `<div class="note-text">${br(n.text)}</div>`}${tools(s, n)}</div>`;
  let html = `<div class="card"><h2>${esc(st.title)}</h2>${st.text ? `<p class="muted">${br(st.text)}</p>` : ''}`;
  if (!s.revealed) html += `<p class="muted small">${s.notes.length} post-it${s.notes.length > 1 ? 's' : ''} · ${st.kind === 'vote' ? 'le vote commencera quand le Scrum Master aura révélé les post-its.' : 'les autres ne les voient pas avant que le Scrum Master les révèle.'}</p>`;
  else if (s.voteOpen) html += `<p><strong>Vote ouvert.</strong> Il vous reste ${s.votesLeft} voix.</p>`;
  else if (st.kind === 'vote') html += '<p class="muted">Le vote n’est pas ouvert : attendez le Scrum Master.</p>';
  if (s.revealed && st.kind === 'group') {
    const themes = s.themes.filter(t => s.notes.some(n => n.theme === t.id));
    const loose = s.notes.filter(n => !themes.some(t => t.id === n.theme));
    for (const t of themes) html += `<div class="theme">${esc(t.name)}</div>${s.notes.filter(n => n.theme === t.id).map(card).join('')}`;
    if (loose.length) html += (themes.length ? '<div class="theme">Sans thème</div>' : '') + loose.map(card).join('');
    if (!s.notes.length) html += '<p class="muted">Aucun post-it.</p>';
    return html + '</div>';
  }
  html += `<div class="cols">${cols.map(c => {
    const mine = s.notes.filter(n => n.col === c.id);
    return `<section class="col ${cls(c)}"><h3>${c.emoji ? `<span aria-hidden="true">${esc(c.emoji)}</span> ` : ''}${esc(c.label)} <span class="count">${mine.length}</span></h3>
      <div class="notes">${mine.map(card).join('')}</div>
      ${!s.revealed && (st.kind === 'postits' || st.kind === 'board') ? `<form class="add" data-col="${esc(c.id)}"><input type="text" maxlength="300" placeholder="Nouveau post-it…" autocomplete="off" aria-label="Nouveau post-it, ${esc(c.label)}" data-col-input="${esc(c.id)}"><button class="primary" aria-label="Ajouter">+</button></form>` : ''}</section>`;
  }).join('')}</div>`;
  return html + '</div>';
}

function tools(s, n) {
  if (!s.revealed) return n.mine && (s.step.kind === 'postits' || s.step.kind === 'board') ? `<div class="tools"><button data-act="del" data-id="${esc(n.id)}" aria-label="Supprimer mon post-it">✕</button></div>` : '';
  if (s.voteOpen) return `<div class="tools"><button data-act="vote" data-d="-1" data-id="${esc(n.id)}" ${n.myVotes ? '' : 'disabled'} aria-label="Retirer une voix">−</button><strong aria-label="Vos voix">${n.myVotes}</strong>
    <button data-act="vote" data-d="1" data-id="${esc(n.id)}" ${s.votesLeft ? '' : 'disabled'} aria-label="Ajouter une voix">+</button></div>`;
  return 'votes' in n ? `<div class="tools muted small">${n.votes} voix${n.myVotes ? ` (dont ${n.myVotes} de vous)` : ''}</div>` : '';
}

/* ---------- actions ---------- */

// `local` : mise à jour immédiate de l'écran avant la réponse du serveur ; en cas d'erreur, le tick suivant rétablit l'état réel.
async function act(fn, local) {
  if (local) { try { local(); last = ''; render(); } catch (e) { /* sans effet : on attend le serveur */ } }
  try { errorMsg = ''; await fn(); } catch (e) { errorMsg = e.message; }
  last = ''; await tick();
}

app.addEventListener('input', e => {
  if (e.target.dataset.colInput !== undefined) draft[e.target.dataset.colInput] = e.target.value;
  if (e.target.id === 'dc') draft.dc = e.target.value;
});
app.addEventListener('change', e => { if (e.target.id === 'dh') { draft.dh = e.target.checked; last = ''; } });

app.addEventListener('submit', e => {
  e.preventDefault();
  const col = e.target.dataset.col, text = (draft[col] || '').trim();
  if (!text) return;
  const y = window.scrollY;
  const field = e.target.querySelector('[data-col-input]'); if (field) field.value = '';
  draft[col] = '';
  act(async () => { try { await call('POST', 'notes', { text, col: col || undefined }); } catch (err) { draft[col] = text; throw err; } }).then(() => {
    // l'écran est reconstruit : on rend le champ à la personne pour qu'elle enchaîne un autre post-it sans rouvrir le clavier
    const f = app.querySelector(`[data-col-input="${CSS.escape(col || '')}"]`);
    if (f) f.focus({ preventScroll: true });
    window.scrollTo(0, y);
  });
});

app.addEventListener('click', async e => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const a = b.dataset.act;
  if (a === 'enter') { const v = app.querySelector('#who').value; if (v) join({ name: v }); }
  else if (a === 'other') welcome('', { adding: true });
  else if (a === 'back') welcome();
  else if (a === 'add') { const v = app.querySelector('#newname').value.trim(); if (v) join({ name: v, add: true }); }
  else if (a === 'same') join({ name: b.dataset.name });
  else if (a === 'force') join({ name: b.dataset.name, add: true, force: true });
  else if (a === 'refresh') { if (document.activeElement) document.activeElement.blur(); last = ''; tick(); }
  else if (a === 'dw') { draft.dw = draft.dw === b.dataset.w ? '' : b.dataset.w; if (draft.dw !== 'orage') draft.dh = false; last = ''; render(); }
  else if (a === 'dsend') {
    const w = draft.dw !== undefined ? draft.dw : (state.mine && state.mine.weather) || '';
    const c = draft.dc !== undefined ? draft.dc : (state.mine ? state.mine.comment : '');
    const h = w === 'orage' && (draft.dh !== undefined ? draft.dh : !!(state.mine && state.mine.needHelp));
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();   // sur téléphone le clavier reste ouvert : sans cela la confirmation ne s'afficherait pas
    if (w) act(async () => { await call('POST', 'daily', { weather: w, comment: c, needHelp: h }); delete draft.dw; delete draft.dc; delete draft.dh; });
  }
  else if (a === 'dabs') { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); act(async () => { await call('POST', 'daily', { absent: true }); delete draft.dw; delete draft.dc; delete draft.dh; }); }
  else if (a === 'weather') { const w = state.checkins[state.me.name] === b.dataset.w ? '' : b.dataset.w; act(() => call('POST', 'checkin', { weather: w }), () => { if (w) state.checkins[state.me.name] = w; else delete state.checkins[state.me.name]; }); }
  else if (a === 'roti') { const v = state.roti[state.me.name] === Number(b.dataset.score) ? 0 : Number(b.dataset.score); act(() => call('POST', 'roti', { score: v }), () => { if (v) state.roti[state.me.name] = v; else delete state.roti[state.me.name]; }); }
  else if (a === 'del') act(() => call('DELETE', 'notes/' + b.dataset.id), () => { state.notes = state.notes.filter(n => n.id !== b.dataset.id); });
  else if (a === 'vote') {
    const d = Number(b.dataset.d), n = state.notes.find(x => x.id === b.dataset.id);
    act(() => call('POST', 'vote', { noteId: b.dataset.id, delta: d }), () => { n.myVotes += d; if ('votes' in n) n.votes += d; state.votesLeft -= d; });
  }
});

(async function init() {
  const saved = store.get();
  if (saved && saved.token && saved.name) {
    me = saved;
    try { await call('GET', 'state'); start(); return; } catch (e) { me = null; /* jeton périmé : retour à l'accueil */ }
  }
  welcome();
})();
