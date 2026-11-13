'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../retro');
const V = require('../live');
const A = require('../live-actions');

function setup() {
  const s = R.createSession({ name: 'R', sprintId: 1, sprintName: 'S1' }, { name: 'D', steps: [
    { kind: 'checkin', title: 'Météo', minutes: 2 },
    { id: 'coll1', kind: 'postits', title: 'Collecte', minutes: 5, vote: true, votes: 3, columns: [{ label: 'A' }, { label: 'B' }] },
    { kind: 'vote', title: 'Vote', minutes: 3, source: 'coll1' },
    { kind: 'roti', title: 'ROTI', minutes: 2 },
    { kind: 'text', title: 'Texte', minutes: 1 }] });
  const team = { members: ['Jérémy', 'Sam', 'Zoé'].map((name, i) => ({ id: 'm' + i, name, active: true })) };
  V.openLive(s);
  const ids = { check: s.steps[0].id, coll: s.steps[1].id, vote: s.steps[2].id, roti: s.steps[3].id, text: s.steps[4].id };
  const join = name => V.joinParticipant(s, team, { name }).token;
  return { s, team, ids, a: join('Jérémy'), b: join('Sam') };
}

test('avant révélation, la vue d’un participant ne contient pas le texte d’un autre (corps brut)', () => {
  const { s, team, ids, a, b } = setup();
  V.setLiveStep(s, ids.coll);
  A.participantAddNote(s, a, { text: 'SECRET-DE-A' });
  A.participantAddNote(s, b, { text: 'idée de B' });
  const raw = JSON.stringify(A.participantView(s, team, b));
  assert.ok(!raw.includes('SECRET-DE-A'));
  assert.ok(raw.includes('idée de B'));   // le sien reste lisible pour son auteur
  const notes = A.participantView(s, team, b).notes;
  assert.deepEqual(notes.map(n => n.mine), [false, true]);
  assert.ok(notes[0].hidden && !('text' in notes[0]));
  assert.equal(notes[1].text, 'idée de B');
  V.setRevealed(s, ids.coll, true);
  assert.ok(JSON.stringify(A.participantView(s, team, b)).includes('idée de B'));
});

test('après révélation, tous les post-its sont visibles sans auteur ni propriétaire ni code', () => {
  const { s, team, ids, a, b } = setup();
  V.setLiveStep(s, ids.coll);
  A.participantAddNote(s, a, { text: 'idée de A' });
  V.setRevealed(s, ids.coll, true);
  const view = A.participantView(s, team, b), raw = JSON.stringify(view);
  assert.equal(view.notes.length, 1); assert.equal(view.notes[0].mine, false);
  assert.ok(!/author|owner|votesBy|"live"/.test(raw));
  assert.ok(!raw.includes(s.live.code));
  assert.ok(!raw.includes(a));   // jeton d'un autre participant
});

test('ajout hors collecte ou après révélation refusé (409) ; participant inconnu refusé (401)', () => {
  const { s, ids, a } = setup();
  V.setLiveStep(s, ids.text);
  assert.throws(() => A.participantAddNote(s, a, { text: 'x' }), e => e.status === 409);
  V.setLiveStep(s, ids.coll); V.setRevealed(s, ids.coll, true);
  assert.throws(() => A.participantAddNote(s, a, { text: 'x' }), e => e.status === 409);
  assert.throws(() => A.participantAddNote(s, 'inconnu', { text: 'x' }), e => e.status === 401);
});

test('édition et suppression limitées à ses propres post-its', () => {
  const { s, ids, a, b } = setup();
  V.setLiveStep(s, ids.coll);
  const n = A.participantAddNote(s, a, { text: 'à moi' });
  assert.throws(() => A.participantEditNote(s, b, n.id, { text: 'piraté' }), e => e.status === 403);
  assert.throws(() => A.participantRemoveNote(s, b, n.id), e => e.status === 403);
  A.participantEditNote(s, a, n.id, { text: 'corrigé' });
  assert.equal(s.notes[0].text, 'corrigé');
  A.participantRemoveNote(s, a, n.id);
  assert.equal(s.notes.length, 0); assert.equal(s.live.owners[n.id], undefined);
  assert.equal(s.notes.every(x => x.author === ''), true);
});

function votable() {
  const c = setup();
  V.setLiveStep(c.s, c.ids.coll);
  c.notes = [1, 2, 3, 4].map(i => A.participantAddNote(c.s, c.b, { text: 'n' + i }));
  V.setRevealed(c.s, c.ids.coll, true); V.setVoteOpen(c.s, c.ids.coll, true);
  V.setLiveStep(c.s, c.ids.vote);   // le vote se joue dans l'étape « Vote »
  return c;
}

test('quatre votes d’un même participant : le 4e est refusé, votesLeft = 0', () => {
  const { s, a, notes } = votable();
  assert.equal(A.participantVote(s, a, notes[0].id, 1).votesLeft, 2);
  A.participantVote(s, a, notes[0].id, 1); A.participantVote(s, a, notes[1].id, 1);
  assert.throws(() => A.participantVote(s, a, notes[2].id, 1), e => e.status === 409);
  assert.equal(s.notes.find(n => n.id === notes[0].id).votes, 2);
});

test('retirer une voix jamais donnée est refusé ; retirer la sienne rend une voix', () => {
  const { s, a, b, notes } = votable();
  assert.throws(() => A.participantVote(s, a, notes[0].id, -1), e => e.status === 409);
  A.participantVote(s, a, notes[0].id, 1);
  assert.throws(() => A.participantVote(s, b, notes[0].id, -1), e => e.status === 409);
  assert.equal(A.participantVote(s, a, notes[0].id, -1).votesLeft, 3);
});

test('vote refusé tant que voteOpen est faux ou que la collecte n’est pas révélée', () => {
  const { s, ids, a, b } = setup();
  V.setLiveStep(s, ids.coll);
  const n = A.participantAddNote(s, b, { text: 'x' });
  assert.throws(() => A.participantVote(s, a, n.id, 1), e => e.status === 409);   // pas révélée
  V.setRevealed(s, ids.coll, true); V.setLiveStep(s, ids.vote);
  assert.throws(() => A.participantVote(s, a, n.id, 1), e => e.status === 409);   // vote fermé
});

test('le vote ne se joue que dans l’étape « Vote » : pas pendant la collecte', () => {
  const { s, team, ids, a, notes } = votable();
  V.setLiveStep(s, ids.coll);
  assert.throws(() => A.participantVote(s, a, notes[0].id, 1), e => e.status === 409);
  assert.equal(A.participantView(s, team, a).voteOpen, false);
  V.setLiveStep(s, ids.vote);
  assert.equal(A.participantView(s, team, a).voteOpen, true);
  assert.equal(A.participantVote(s, a, notes[0].id, 1).votesLeft, 2);
});

test('les anciens votes sans votant restent dans le total ; les totaux ne sont visibles qu’après fermeture', () => {
  const { s, team, ids, a, notes } = votable();
  s.notes.find(n => n.id === notes[0].id).votes = 2;   // votes saisis avant par le SM
  A.participantVote(s, a, notes[0].id, 1);
  assert.equal(s.notes.find(n => n.id === notes[0].id).votes, 3);
  let view = A.participantView(s, team, a);
  assert.ok(view.notes.every(n => !('votes' in n)));
  assert.equal(view.votesLeft, 2); assert.equal(view.notes.find(n => n.id === notes[0].id).myVotes, 1);
  V.setVoteOpen(s, ids.coll, false);
  view = A.participantView(s, team, a);
  assert.equal(view.notes.find(n => n.id === notes[0].id).votes, 3);
});

test('check-in et ROTI : seulement sur l’étape courante du bon type ; ROTI avant check-in donne un message clair', () => {
  const { s, team, ids, a, b } = setup();
  V.setLiveStep(s, ids.coll);
  assert.throws(() => A.participantCheckin(s, team, a, 'soleil'), e => e.status === 409);
  V.setLiveStep(s, ids.check);
  A.participantCheckin(s, team, b, 'nuage');
  assert.equal(s.checkins[ids.check].Sam, 'nuage');
  assert.deepEqual(A.participantView(s, team, a).checkins, { Sam: 'nuage' });   // visibles en direct
  V.setLiveStep(s, ids.roti);
  A.participantRoti(s, team, a, 5);   // Jérémy a rejoint après le check-in : sa présence est acquise, son ROTI est accepté
  A.participantRoti(s, team, b, 4);
  assert.deepEqual(A.participantView(s, team, a).roti, { Jérémy: 5, Sam: 4 });
});

test('la vue ne contient jamais la liste des autres participants', () => {
  const { s, team, a } = setup();
  const raw = JSON.stringify(A.participantView(s, team, a));
  assert.ok(!raw.includes('lastSeen')); assert.ok(!raw.includes('participants'));
});

test('des jetons hérités d\u2019Object sont refusés (401) et ne touchent ni les voix ni Object.prototype', () => {
  const { s, team, a, notes } = (() => { const c = votable(); return c; })();
  for (const k of ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty']) {
    assert.throws(() => A.participantView(s, team, k), e => e.status === 401, k);
    assert.throws(() => A.participantVote(s, k, notes[0].id, 1), e => e.status === 401, k);
  }
  assert.equal(Object.prototype[notes[0].id], undefined);
  assert.equal(A.participantView(s, team, a).votesLeft, 3);
});

test('un participant qui revient (même prénom, session rouverte) garde ses voix et ses post-its', () => {
  const { s, team, ids, a, b } = setup();
  V.setLiveStep(s, ids.coll);
  const n = A.participantAddNote(s, a, { text: 'à moi' });
  V.setRevealed(s, ids.coll, true); V.setVoteOpen(s, ids.coll, true); V.setLiveStep(s, ids.vote);
  for (let i = 0; i < 3; i++) A.participantVote(s, a, n.id, 1);
  V.closeLive(s); V.openLive(s);
  const back = V.joinParticipant(s, team, { name: 'Jérémy' }, new Date(Date.now() + 60000).toISOString());
  assert.equal(back.token, a);
  assert.throws(() => A.participantVote(s, back.token, n.id, 1), e => e.status === 409);   // toujours 0 voix restantes
});

// ---------- météo du matin (daily) ----------
function setupDaily() {
  const team = { members: ['Jérémy', 'Sam', 'Zoé'].map((name, i) => ({ id: 'm' + i, name, active: true })) };
  const d = { date: '2026-11-13', personal: {}, absent: {}, keyPoints: 'POINT-SECRET' };
  V.openLive(d);
  const join = name => V.joinParticipant(d, team, { name }).token;
  return { d, team, a: join('Jérémy'), b: join('Sam') };
}

test('dailyView : un participant ne voit que sa propre saisie, rien des autres ni du reste du daily', () => {
  const { d, team, a, b } = setupDaily();
  A.participantDaily(d, team, a, { weather: 'orage', comment: 'COMMENTAIRE-DE-JEREMY', needHelp: true });
  const v = A.dailyView(d, team, b);
  assert.deepEqual(Object.keys(v).sort(), ['date', 'kind', 'me', 'mine', 'open']);
  assert.equal(v.kind, 'daily'); assert.equal(v.me.name, 'Sam'); assert.equal(v.mine, null);
  const txt = JSON.stringify(v);
  for (const secret of ['Jérémy', 'JEREMY', 'orage', 'POINT-SECRET', 'm0']) assert.ok(!txt.includes(secret), secret);
  assert.deepEqual(A.dailyView(d, team, a).mine, { weather: 'orage', comment: 'COMMENTAIRE-DE-JEREMY', needHelp: true, absent: false });
});

test('participantDaily écrit la météo du membre avec source participant', () => {
  const { d, team, a } = setupDaily();
  assert.deepEqual(A.participantDaily(d, team, a, { weather: 'soleil', comment: ' ça va ' }), { ok: true });
  const p = d.personal.m0;
  assert.equal(p.weather, 'soleil'); assert.equal(p.comment, 'ça va'); assert.equal(p.source, 'participant'); assert.equal(p.bySM, false); assert.equal(p.needHelp, false);
});

test('participantDaily : « besoin d’aide » ignoré hors orage ; météo inconnue refusée ; commentaire rogné à 500 ; non-texte vide', () => {
  const { d, team, a } = setupDaily();
  A.participantDaily(d, team, a, { weather: 'nuage', needHelp: true });
  assert.equal(d.personal.m0.needHelp, false);
  assert.throws(() => A.participantDaily(d, team, a, { weather: 'tempête' }), e => e.status === 400 && /Météo inconnue/.test(e.message));
  A.participantDaily(d, team, a, { weather: 'soleil', comment: 'x'.repeat(2000) });
  assert.equal(d.personal.m0.comment.length, 500);
  A.participantDaily(d, team, a, { weather: 'soleil', comment: { a: 1 } });
  assert.equal(d.personal.m0.comment, '');
});

test('participantDaily : absent retire la météo ; une météo retire l’absence ; écrase une saisie du SM', () => {
  const { d, team, a } = setupDaily();
  d.personal.m0 = { weather: 'nuage', comment: '', needHelp: false, bySM: true, at: 'x' };
  A.participantDaily(d, team, a, { absent: true });
  assert.equal(d.absent.m0, true); assert.equal(d.personal.m0, undefined);
  assert.deepEqual(A.dailyView(d, team, a).mine, { weather: '', comment: '', needHelp: false, absent: true });
  A.participantDaily(d, team, a, { weather: 'brouillard' });
  assert.equal(d.absent.m0, undefined); assert.equal(d.personal.m0.bySM, false);
});

test('daily : jeton inconnu refusé (401) sur la vue et la saisie', () => {
  const { d, team } = setupDaily();
  assert.throws(() => A.dailyView(d, team, 'constructor'), e => e.status === 401);
  assert.throws(() => A.participantDaily(d, team, 'x'.repeat(22), { weather: 'soleil' }), e => e.status === 401);
});

test('daily : séance fermée → saisie refusée (409)', () => {
  const { d, team, a } = setupDaily();
  V.closeLive(d);
  assert.throws(() => A.participantDaily(d, team, a, { weather: 'soleil' }), e => e.status === 409);
});

test('daily : un participant ne relit que ce qu’il a lui-même saisi (pas la saisie du SM, ni d’Excel, ni modifiée depuis)', () => {
  const { d, team, a, b } = setupDaily();
  d.personal.m0 = { weather: 'orage', comment: 'confidentiel SM', needHelp: true, bySM: true, at: '2026-11-13T07:00:00.000Z' };
  assert.equal(A.dailyView(d, team, a).mine, null);   // saisie du SM : invisible pour Jérémy lui-même
  A.participantDaily(d, team, a, { weather: 'soleil', comment: 'ma saisie' });
  assert.equal(A.dailyView(d, team, a).mine.comment, 'ma saisie');
  assert.equal(A.dailyView(d, team, b).mine, null);
  d.personal.m0 = { weather: 'orage', comment: 'corrigé par le SM', needHelp: false, bySM: true, at: '2099-01-01T00:00:00.000Z' };
  assert.equal(A.dailyView(d, team, a).mine, null);   // le SM a repris la main : plus la saisie du participant
  A.participantDaily(d, team, a, { absent: true });
  assert.equal(A.dailyView(d, team, a).mine.absent, true);
  d.absent.m0 = true; delete d.personal.m0;
  assert.equal(A.dailyView(d, team, b).mine, null);   // jamais l'absence d'un autre
});
