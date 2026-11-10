'use strict';
// Page participant : prénom → écran qui suit l'étape pilotée par le Scrum Master. Autonome (aucun fichier de l'application du SM).
// Les chemins sont relatifs à /p/{code}/ : `api/...` et `static/...`.

const CODE = location.pathname.split('/')[2] || '';
const KEY = 'halo.participant.' + CODE;
const WX = { soleil: ['☀️', 'Soleil'], nuage: ['☁️', 'Nuage'], brouillard: ['🌫️', 'Brouillard'], orage: ['⛈️', 'Orage'] };
const ROTI = ['Temps perdu', 'Peu utile', 'Correct', 'Utile', 'À refaire'];
const COLORS = { yellow: '#e0b100', pink: '#d6336c', blue: '#3b82f6', green: '#2f9e44', orange: '#f76707', purple: '#7048e8', red: '#e03131', teal: '#0c8599' };

const app = document.getElementById('app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const br = v => esc(v).replace(/\n/g, '<br>');
const store = {
  get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } },
  del() { try { localStorage.removeItem(KEY); } catch (e) { /* rien */ } },
};

let me = null, state = null, last = '', timer = null, draft = { text: '', col: '' }, errorMsg = '', lostConnection = false, fails = 0;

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
  app.innerHTML = `<div class="card"><h1>${esc(meta.session.name)}</h1><p class="muted">Bienvenue ! Indiquez qui vous êtes pour rejoindre la rétrospective.</p>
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
  } catch (e) {
    if (e.status === 401 || e.status === 404) { store.del(); me = null; await welcome(e.status === 404 ? 'La séance est fermée.' : 'Rejoignez à nouveau la séance.'); return; }
    fails++;
    if (!lostConnection || fails === 5) { lostConnection = true; last = ''; render(); }
  }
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
  const st = s.step || { kind: 'text', title: '', text: '' };
  let body;
  if (st.kind === 'checkin') body = checkinHTML(s, st);
  else if (st.kind === 'roti') body = rotiHTML(s, st);
  else if ((st.kind === 'postits' || st.kind === 'group') && s.step && (s.notes.length || st.kind === 'postits' || s.revealed || s.themes.length)) body = notesHTML(s, st);
  else body = `<div class="card wait"><div class="ico" aria-hidden="true">${esc(st.icon || '⏳')}</div><h2>${esc(st.title)}</h2>${st.text ? `<p>${br(st.text)}</p>` : '<p class="muted">Suivez l’animation, rien à faire pour le moment.</p>'}</div>`;
  app.innerHTML = (lostConnection ? `<div class="err" role="alert">${fails >= 5 ? 'La connexion est perdue : la séance est peut-être terminée. Demandez le nouveau lien au Scrum Master.' : 'Connexion perdue, nouvelle tentative…'}</div>` : '') + header(s) + (errorMsg ? `<div class="err" role="alert">${esc(errorMsg)}</div>` : '') + body;
  const ta = app.querySelector('#draft');
  if (ta) { ta.value = draft.text; const sel = app.querySelector('#col'); if (sel && draft.col) sel.value = draft.col; }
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
  const cols = (s.step.columns || []);
  const colOf = id => cols.find(c => c.id === id);
  const colColor = id => { const c = colOf(id); return (c && COLORS[c.color]) || 'var(--accent)'; };
  const card = n => `<div class="note" style="border-left-color:${colColor(n.col)}">${br(n.text)}${tools(s, n)}</div>`;
  let html = `<div class="card"><h2>${esc(st.title)}</h2>${st.text ? `<p class="muted">${br(st.text)}</p>` : ''}`;
  if (!s.revealed) {
    if (st.kind === 'postits') {
      html += `<label for="draft">Votre idée</label><textarea id="draft" maxlength="300" placeholder="Un post-it, une idée…"></textarea>
        <div class="row">${cols.length > 1 ? `<select id="col" aria-label="Colonne">${cols.map(c => `<option value="${esc(c.id)}">${esc(`${c.emoji || ''} ${c.label}`.trim())}</option>`).join('')}</select>` : ''}
        <button class="primary" data-act="addnote">Ajouter</button></div>
        <p class="muted small">Vos post-its restent cachés jusqu’à ce que le Scrum Master les révèle.</p>`;
    } else html += '<p class="muted">Les post-its seront montrés bientôt.</p>';
    html += s.notes.length ? `<h2>Vos post-its (${s.notes.length})</h2>${s.notes.map(card).join('')}` : '';
  } else {
    html += s.voteOpen ? `<p><strong>Vote ouvert.</strong> Il vous reste ${s.votesLeft} voix.</p>` : '';
    const themes = s.themes.filter(t => s.notes.some(n => n.theme === t.id));
    const loose = s.notes.filter(n => !themes.some(t => t.id === n.theme));
    for (const t of themes) html += `<div class="theme">${esc(t.name)}</div>${s.notes.filter(n => n.theme === t.id).map(card).join('')}`;
    if (loose.length) html += (themes.length ? '<div class="theme">Sans thème</div>' : '') + loose.map(card).join('');
    if (!s.notes.length) html += '<p class="muted">Aucun post-it.</p>';
  }
  return html + '</div>';
}

function tools(s, n) {
  if (!s.revealed) return `<div class="tools"><button data-act="edit" data-id="${esc(n.id)}">Modifier</button><button data-act="del" data-id="${esc(n.id)}">Supprimer</button></div>`;
  if (s.voteOpen) return `<div class="tools"><button data-act="vote" data-d="-1" data-id="${esc(n.id)}" ${n.myVotes ? '' : 'disabled'} aria-label="Retirer une voix">−</button><strong aria-label="Vos voix">${n.myVotes}</strong>
    <button data-act="vote" data-d="1" data-id="${esc(n.id)}" ${s.votesLeft ? '' : 'disabled'} aria-label="Ajouter une voix">+</button></div>`;
  return 'votes' in n ? `<div class="tools muted small">${n.votes} voix${n.myVotes ? ` (dont ${n.myVotes} de vous)` : ''}</div>` : '';
}

/* ---------- actions ---------- */

async function act(fn) {
  try { errorMsg = ''; await fn(); } catch (e) { errorMsg = e.message; }
  last = ''; await tick();
}

app.addEventListener('input', e => {
  if (e.target.id === 'draft') draft.text = e.target.value;
  if (e.target.id === 'col') draft.col = e.target.value;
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
  else if (a === 'weather') act(() => call('POST', 'checkin', { weather: state.checkins[state.me.name] === b.dataset.w ? '' : b.dataset.w }));
  else if (a === 'roti') act(() => call('POST', 'roti', { score: state.roti[state.me.name] === Number(b.dataset.score) ? 0 : Number(b.dataset.score) }));
  else if (a === 'addnote') {
    const text = draft.text.trim(); if (!text) return;
    act(async () => { await call('POST', 'notes', { text, col: draft.col || undefined }); draft.text = ''; });
  }
  else if (a === 'del') act(() => call('DELETE', 'notes/' + b.dataset.id));
  else if (a === 'edit') {
    const n = state.notes.find(x => x.id === b.dataset.id);
    const t = window.prompt('Modifier votre post-it', n ? n.text : '');
    if (t !== null && t.trim()) act(() => call('PUT', 'notes/' + b.dataset.id, { text: t.trim() }));
  }
  else if (a === 'vote') act(() => call('POST', 'vote', { noteId: b.dataset.id, delta: Number(b.dataset.d) }));
});

(async function init() {
  const saved = store.get();
  if (saved && saved.token && saved.name) {
    me = saved;
    try { await call('GET', 'state'); start(); return; } catch (e) { me = null; /* jeton périmé : retour à l'accueil */ }
  }
  welcome();
})();
