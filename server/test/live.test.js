'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../retro');
const V = require('../live');

const mkSession = () => R.createSession({ name: 'R', sprintId: 1, sprintName: 'S1' }, { name: 'D', steps: [
  { id: 'c0', kind: 'checkin', title: 'Météo', minutes: 2 },
  { id: 'p0', kind: 'postits', title: 'Collecte', minutes: 5, columns: [{ label: 'A' }] },
  { id: 't0', kind: 'text', title: 'Texte', minutes: 1 }] });
const team = () => ({ members: [{ id: 'm1', name: 'Jérémy', active: true }, { id: 'm2', name: 'Sam', active: true }, { id: 'm3', name: 'Zoé', active: false }] });

test('openLive génère un code de 22 caractères différent à chaque ouverture', () => {
  const s = mkSession();
  const a = V.openLive(s); V.closeLive(s); const b = V.openLive(s);
  assert.equal(a.length, 22); assert.equal(b.length, 22); assert.notEqual(a, b);
  assert.equal(s.live.open, true); assert.equal(s.live.code, b);
});

test('closeLive invalide le code mais garde étape, révélations, propriétaires et votes', () => {
  const s = mkSession(); V.openLive(s);
  const p0 = s.steps[1].id;
  V.setLiveStep(s, p0); V.setRevealed(s, p0, true); V.setVoteOpen(s, p0, true);
  s.live.owners.n1 = 'pidA'; s.live.votes.pidA = { n1: 1 };
  V.closeLive(s);
  assert.equal(s.live.open, false); assert.equal(s.live.code, ''); assert.deepEqual(s.live.voteOpen, {});
  assert.equal(s.live.stepId, p0); assert.equal(s.live.revealed[p0], true);
  assert.equal(s.live.owners.n1, 'pidA'); assert.deepEqual(s.live.votes.pidA, { n1: 1 });
});

test('joinParticipant accepte un membre actif sans tenir compte de la casse ni des accents', () => {
  const s = mkSession(), t = team();
  const r = V.joinParticipant(s, t, { name: 'jeremy' });
  assert.equal(r.name, 'Jérémy'); assert.equal(r.added, false); assert.equal(r.token.length >= 16, true);
});

test('joinParticipant avec un nom inconnu et sans add renvoie LiveError 400', () => {
  assert.throws(() => V.joinParticipant(mkSession(), team(), { name: 'Inconnu' }), e => e instanceof V.LiveError && e.status === 400);
  assert.throws(() => V.joinParticipant(mkSession(), team(), { name: 'Zoé' }), e => e.status === 400);   // membre inactif
});

test('add: true avec un nom proche renvoie 409 et similar ; force crée le membre actif', () => {
  const s = mkSession(), t = team();
  assert.throws(() => V.joinParticipant(s, t, { name: 'Jeremi', add: true }), e => e.status === 409 && e.similar.includes('Jérémy'));
  const r = V.joinParticipant(s, t, { name: 'Jeremi', add: true, force: true });
  assert.equal(r.added, true);
  assert.ok(t.members.some(m => m.name === 'Jeremi' && m.active === true && m.id));
  const r2 = V.joinParticipant(s, t, { name: 'Ana', add: true });
  assert.equal(r2.added, true);
});

test('un prénom n’appartient qu’à un poste : le même prénom sans son jeton est refusé, même hors ligne, jusqu’à ce que le SM le libère', () => {
  const s = mkSession(), t = team(), now = '2026-11-10T10:00:00.000Z';
  const a = V.joinParticipant(s, t, { name: 'Sam' }, now);
  assert.throws(() => V.joinParticipant(s, t, { name: 'Sam' }, '2026-11-10T10:00:05.000Z'), e => e.status === 409 && /déjà pris sur un autre poste/.test(e.message));
  const again = V.joinParticipant(s, t, { name: 'Sam', token: a.token }, '2026-11-10T10:00:06.000Z');   // son propre poste, jeton mémorisé : entre toujours
  assert.equal(again.token, a.token);
  // hors ligne depuis plus de 15 s : refusé quand même (sinon n'importe qui reprendrait sa place et relirait ses réponses)
  assert.throws(() => V.joinParticipant(s, t, { name: 'Sam' }, '2026-11-10T10:05:00.000Z'), e => e.status === 409);
  assert.throws(() => V.joinParticipant(s, t, { name: 'Sam', token: 'x'.repeat(22) }, '2026-11-10T10:05:00.000Z'), e => e.status === 409);
  // le SM libère le prénom : le nouveau poste retrouve le même jeton (voix et post-its conservés), puis il est de nouveau réservé
  V.releaseParticipant(s, 'sam');
  const b = V.joinParticipant(s, t, { name: 'Sam' }, '2026-11-10T10:06:00.000Z');
  assert.equal(b.token, a.token); assert.equal(Object.keys(s.live.participants).length, 1);
  assert.throws(() => V.joinParticipant(s, t, { name: 'Sam' }, '2026-11-10T10:07:00.000Z'), e => e.status === 409);
  assert.equal(V.isOnline(s.live, b.token, '2026-11-10T10:06:10.000Z'), true);
  assert.equal(V.isOnline(s.live, b.token, '2026-11-10T10:06:30.000Z'), false);
});

test('releaseParticipant : prénom inconnu → 404 ; rouvrir le lien libère tous les prénoms (nouveau code, tout le monde revient)', () => {
  const s = mkSession(), t = team();
  const a = V.joinParticipant(s, t, { name: 'Sam' }), j = V.joinParticipant(s, t, { name: 'Jérémy' });
  assert.throws(() => V.releaseParticipant(s, 'Personne'), e => e.status === 404);
  V.closeLive(s); V.openLive(s);
  assert.equal(V.joinParticipant(s, t, { name: 'Sam' }).token, a.token);
  assert.equal(V.joinParticipant(s, t, { name: 'Jérémy' }).token, j.token);
  assert.throws(() => V.joinParticipant(s, t, { name: 'Sam' }), e => e.status === 409);
});

test('les identifiants hérités d\u2019Object (constructor, __proto__, toString…) ne sont jamais des participants', () => {
  const s = mkSession(); V.openLive(s);
  for (const k of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
    assert.equal(V.isParticipant(s.live, k), false, k);
    V.touch(s, k);
  }
  assert.equal(Object.prototype.lastSeen, undefined);
  assert.equal(V.isParticipant(s.live, V.joinParticipant(s, team(), { name: 'Sam' }).token), true);
});

test('setLiveStep refuse une étape inconnue ; setRevealed refuse une étape de texte', () => {
  const s = mkSession();
  assert.throws(() => V.setLiveStep(s, 'zzz'), e => e.status === 400);
  assert.throws(() => V.setRevealed(s, s.steps[2].id, true), e => e.status === 400);
  assert.throws(() => V.setVoteOpen(s, s.steps[2].id, true), e => e.status === 400);
});

test('closeAllLive ferme les séances ouvertes de toutes les équipes', () => {
  const a = mkSession(), b = mkSession(); V.openLive(a);
  const store = { d: { clients: [{ teams: [{ retroSessions: [a, b] }, { retroSessions: [] }] }, { teams: [{}] }] } };
  assert.equal(V.closeAllLive(store), 1);
  assert.equal(a.live.open, false);
  assert.equal(V.closeAllLive(store), 0);
});

test('closeAllLive ferme aussi la météo du matin ouverte (t.daily.live)', () => {
  const t = { retroSessions: [], daily: { date: '2026-11-13', personal: {}, absent: {} } };
  V.openLive(t.daily);
  const store = { d: { clients: [{ teams: [t] }] } };
  assert.equal(V.closeAllLive(store), 1);
  assert.equal(t.daily.live.open, false);
});
