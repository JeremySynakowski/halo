'use strict';
// Diaporama d'animation de la rétrospective : état de l'animation (RS), plein écran (retroStage), minuteur, sons, confettis
// et diapos de données du sprint (rsSlide, aussi utilisées par les supports). Sorti de retro.js sans changement de comportement.
// Chargé avant retro.js ; les appels vers retro.js (rsRender, rsBind…) se font à l'exécution.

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
