'use strict';
// Étapes spécialisées de l'animation : check-in météo, ROTI, actions des rétros précédentes, résumé de clôture,
// icebreaker et tirage au sort. Sorti de retro.js sans changement de comportement.
// Chargé avant retro.js ; utilise RS (retro-diaporama.js) et le socle à l'exécution.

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

// Tirage au sort : une question d’icebreaker ou un membre de l'équipe, sans répétition tant que la liste n'est pas épuisée.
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
