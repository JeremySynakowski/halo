'use strict';
// Actions d'un participant pendant une séance ouverte (météo, ROTI, post-its, vote) et vue qui lui est envoyée.
// Confidentialité : la vue est construite champ par champ (liste blanche) ; elle ne contient jamais le code, les autres participants,
// l'auteur d'un post-it ni le votant d'une voix. Avant la révélation, un participant ne reçoit que ses propres post-its.

const RET = require('./retro');
const L = require('./logic');
const V = require('./live');
const { LiveError } = V;

const DEFAULT_VOTES = 3;
const denied = (status, msg) => new LiveError(status, msg);

function who(s, pid) {
  const live = V.ensureLive(s);
  if (!V.isParticipant(live, pid)) throw denied(401, 'Participant inconnu : rejoignez la séance.');
  return live.participants[pid];
}

// Étape suivie : celle du SM, ou la première tant qu'il n'a rien envoyé.
function currentStep(s) {
  const id = V.ensureLive(s).stepId;
  return s.steps.find(x => x.id === id) || s.steps[0] || null;
}

// Collecte concernée par l'étape courante : elle-même, ou celle qu'une étape « Regrouper » regroupe.
function collectOf(s, st) {
  if (!st) return null;
  if (st.kind === 'postits' || st.kind === 'board') return st;
  if (st.kind === 'group' || st.kind === 'vote') return s.steps.find(x => x.id === st.source && (x.kind === 'postits' || x.kind === 'board')) || null;
  return null;
}

const budgetOf = coll => coll.votes || DEFAULT_VOTES;
const spent = (live, pid, noteIds) => noteIds.reduce((n, id) => n + ((live.votes[pid] || {})[id] || 0), 0);

function participantView(s, team, pid) {
  const p = who(s, pid), live = V.ensureLive(s), st = currentStep(s), coll = collectOf(s, st);
  const view = {
    open: live.open, session: { name: s.name }, me: { name: p.name },
    steps: s.steps.map(x => ({ id: x.id, kind: x.kind, title: x.title })),
    stepId: st ? st.id : '',
    step: st ? { id: st.id, kind: st.kind, title: st.title, text: st.text || '', icon: st.icon || '', minutes: st.minutes || 0,
      columns: (st.columns || []).map(c => ({ id: c.id, label: c.label, emoji: c.emoji || '', color: c.color || '' })),
      votes: coll ? budgetOf(coll) : 0 } : null,
    shown: st && st.kind === 'draw' ? { q: (live.shown[st.id] || {}).q || '', who: (live.shown[st.id] || {}).who || '' } : { q: '', who: '' },
    checkins: st && st.kind === 'checkin' ? { ...(s.checkins || {})[st.id] } : {},
    roti: st && st.kind === 'roti' ? { ...(s.roti || {})[st.id] } : {},
    columns: [], notes: [], themes: [], revealed: false, voteOpen: false, votesLeft: 0,
  };
  if (coll) {
    const revealed = !!live.revealed[coll.id], voteOpen = !!live.voteOpen[coll.id] && st.kind === 'vote';   // le vote ne se joue que dans l'étape « Vote »
    const mineOf = n => live.owners[n.id] === pid;
    const ofColl = s.notes.filter(n => n.stepId === coll.id);
    view.revealed = revealed; view.voteOpen = voteOpen;
    // Avant la révélation, aucun texte n'est envoyé : les post-its (les siens comme ceux des autres) apparaissent « masqués » dans leur colonne.
    view.columns = (coll.columns || []).map(c => ({ id: c.id, label: c.label, emoji: c.emoji || '', color: c.color || '' }));
    view.notes = ofColl.map(n => {
      if (!revealed) return mineOf(n) ? { id: n.id, col: n.col, text: n.text, mine: true, myVotes: 0 }   // le sien : il sait ce qu'il a écrit
        : { id: n.id, col: n.col, hidden: true, mine: false, myVotes: 0 };
      const o = { id: n.id, col: n.col, text: n.text, theme: n.theme || '', mine: mineOf(n), myVotes: (live.votes[pid] || {})[n.id] || 0 };
      if (!voteOpen) o.votes = n.votes;   // totaux visibles une fois le vote fermé
      return o;
    });
    view.themes = ((s.themes || {})[coll.id] || []).map(t => ({ id: t.id, name: t.name }));
    view.votesLeft = Math.max(0, budgetOf(coll) - spent(live, pid, ofColl.map(n => n.id)));
  }
  return view;
}

function requireStep(s, kind) {
  const st = currentStep(s);
  if (!st || st.kind !== kind) throw denied(409, 'Cette étape n’est pas ouverte pour le moment.');
  return st;
}

function participantCheckin(s, team, pid, weather) {
  const p = who(s, pid), st = requireStep(s, 'checkin');
  RET.setCheckin(s, { stepId: st.id, member: p.name, weather });
}

function participantRoti(s, team, pid, score) {
  const p = who(s, pid), st = requireStep(s, 'roti');
  const roster = (team.members || []).filter(m => m.active !== false).map(m => m.name);
  RET.setRoti(s, { stepId: st.id, member: p.name, score }, roster);
}

// Collecte ouverte : étape courante de type « postits » ou tableau libre, et non révélée.
function openCollect(s) {
  const cur = currentStep(s), st = cur && (cur.kind === 'postits' || cur.kind === 'board') ? cur : requireStep(s, 'postits');
  if (V.ensureLive(s).revealed[st.id]) throw denied(409, 'La collecte est terminée : les post-its sont révélés.');
  return st;
}
const noteView = (n, pid, live) => ({ id: n.id, col: n.col, text: n.text, theme: n.theme || '', mine: true, myVotes: 0 });

function ownNote(s, pid, nid) {
  const n = s.notes.find(x => x.id === nid);
  if (!n) throw denied(404, 'Post-it introuvable.');
  if (V.ensureLive(s).owners[nid] !== pid) throw denied(403, 'Ce post-it n’est pas le vôtre.');
  return n;
}

function participantAddNote(s, pid, body) {
  who(s, pid);
  const st = openCollect(s);
  const n = RET.addNote(s, { stepId: st.id, text: body.text, col: body.col,
    ...(st.kind === 'board' ? { x: 8 + Math.random() * 70, y: 8 + Math.random() * 70 } : {}) });   // tableau : posé au hasard, le SM le déplace   // author reste '' : anonyme
  V.ensureLive(s).owners[n.id] = pid;
  return noteView(n, pid);
}

function participantEditNote(s, pid, nid, body) {
  who(s, pid); openCollect(s);
  const n = ownNote(s, pid, nid);
  RET.updateNote(s, n.id, { text: body.text });
  return noteView(n, pid);
}

function participantRemoveNote(s, pid, nid) {
  who(s, pid); openCollect(s);
  ownNote(s, pid, nid);
  RET.removeNote(s, nid);
  delete V.ensureLive(s).owners[nid];
}

function participantVote(s, pid, noteId, delta) {
  who(s, pid);
  const live = V.ensureLive(s), n = s.notes.find(x => x.id === noteId);
  if (!n) throw denied(404, 'Post-it introuvable.');
  const cur = currentStep(s), coll = s.steps.find(x => x.id === n.stepId && (x.kind === 'postits' || x.kind === 'board'));
  if (!coll || !cur || cur.kind !== 'vote' || cur.source !== coll.id || !live.revealed[coll.id] || !live.voteOpen[coll.id]) throw denied(409, 'Le vote n’est pas ouvert.');
  const d = Number(delta) > 0 ? 1 : -1;
  const mine = live.votes[pid] = live.votes[pid] || {};
  const ids = s.notes.filter(x => x.stepId === coll.id).map(x => x.id);
  if (d > 0) {
    if (spent(live, pid, ids) >= budgetOf(coll)) throw denied(409, 'Vous avez utilisé toutes vos voix.');
    mine[noteId] = (mine[noteId] || 0) + 1;
  } else {
    if (!mine[noteId]) throw denied(409, 'Vous n’avez pas voté pour ce post-it.');
    if (--mine[noteId] === 0) delete mine[noteId];
  }
  n.votes = Math.max(0, n.votes + d);
  return { votesLeft: Math.max(0, budgetOf(coll) - spent(live, pid, ids)) };
}

// ---------- météo du matin (daily) : chaque participant ne voit et ne saisit que la sienne ----------

const COMMENT_MAX = 500;
const memberOf = (team, name) => (team.members || []).find(m => m.active !== false && m.name === name);

// `d` est `team.daily` (porte `live`). La vue est construite champ par champ : jamais les saisies des autres, ni les points clés.
// Un participant ne relit que ce qu'il a lui-même saisi, et seulement tant que cela n'a pas été repris depuis (par le SM ou par un import Excel) :
// choisir le prénom d'un collègue ne doit pas révéler une saisie qui n'est pas la sienne. `live.authors[memberId] = { pid, at }` en garde la trace.
function dailyView(d, team, pid) {
  const p = who(d, pid), m = memberOf(team, p.name), au = m && V.ensureLive(d).authors[m.id];
  const mine = au && au.pid === pid && !au.absent && d.personal && d.personal[m.id] && d.personal[m.id].at === au.at ? d.personal[m.id] : null;
  const absent = !!(au && au.pid === pid && au.absent && d.absent && d.absent[m.id]);
  return { kind: 'daily', open: V.ensureLive(d).open, date: d.date, me: { name: p.name },
    mine: absent ? { weather: '', comment: '', needHelp: false, absent: true }
      : mine ? { weather: mine.weather, comment: mine.comment || '', needHelp: !!mine.needHelp, absent: false } : null };
}

function participantDaily(d, team, pid, body) {
  const p = who(d, pid);
  if (!V.ensureLive(d).open) throw denied(409, 'Cette séance n’est plus ouverte.');
  const m = memberOf(team, p.name);
  if (!m) throw denied(404, 'Membre introuvable.');
  d.personal = d.personal || {}; d.absent = d.absent || {};
  const authors = V.ensureLive(d).authors;
  if (body.absent === true) { d.absent[m.id] = true; delete d.personal[m.id]; authors[m.id] = { pid, absent: true }; return { ok: true }; }
  if (!L.validWeather(body.weather)) throw denied(400, 'Météo inconnue.');
  const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, COMMENT_MAX) : '';
  d.personal[m.id] = { weather: body.weather, comment, needHelp: body.needHelp === true && body.weather === 'orage',
    bySM: false, source: 'participant', at: L.nowISO() };
  authors[m.id] = { pid, at: d.personal[m.id].at };
  delete d.absent[m.id];
  return { ok: true };
}

module.exports = { dailyView, participantDaily, participantView, participantCheckin, participantRoti, participantAddNote, participantEditNote, participantRemoveNote, participantVote, currentStep };
