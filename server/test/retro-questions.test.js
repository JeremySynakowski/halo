'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../retro-questions');

const team = () => ({});
const base = () => ({ questions: Q.allQuestions(team()), categories: [], recent: new Set(), rng: () => 0 });

test('pool : au moins 120 questions, 20 par catégorie principale, textes et identifiants uniques, 200 caractères max', () => {
  assert.ok(Q.POOL.length >= 120, `seulement ${Q.POOL.length} questions`);
  for (const c of ['culture', 'fun', 'humour', 'equipe', 'sprint']) {
    assert.ok(Q.POOL.filter(q => q.category === c).length >= 20, c);
  }
  assert.deepEqual(Q.CATEGORIES.map(c => c.key), ['culture', 'fun', 'humour', 'equipe', 'sprint', 'connaitre']);
  assert.equal(new Set(Q.POOL.map(q => q.text.toLowerCase())).size, Q.POOL.length);
  assert.equal(new Set(Q.POOL.map(q => q.id)).size, Q.POOL.length);
  for (const q of Q.POOL) {
    assert.ok(q.text.length > 5 && q.text.length <= 200, q.text);
    assert.equal(q.id, Q.questionId(q.text));
    assert.ok(Q.CATEGORIES.some(c => c.key === q.category), q.text);
  }
});

test('ajout : texte vide, trop long, catégorie inconnue et doublons refusés ; la question apparaît avec custom: true', () => {
  const t = team();
  assert.throws(() => Q.addCustom(t, { text: ' ', category: 'fun' }), /question/i);
  assert.throws(() => Q.addCustom(t, { text: 'x'.repeat(201), category: 'fun' }), /200/);
  assert.throws(() => Q.addCustom(t, { text: 'Une question ?', category: 'zzz' }), /catégorie/i);
  assert.throws(() => Q.addCustom(t, { text: Q.POOL[0].text.toUpperCase(), category: 'fun' }), /déjà/i);
  const q = Q.addCustom(t, { text: 'Quel est votre mot du sprint ?', category: 'sprint' });
  assert.throws(() => Q.addCustom(t, { text: 'quel est votre mot du sprint ?', category: 'fun' }), /déjà/i);
  const found = Q.allQuestions(t).find(x => x.id === q.id);
  assert.equal(found.custom, true);
  assert.equal(found.hidden, false);
});

test('masquer et supprimer : id inconnu refusé ; une question intégrée se masque mais ne se supprime pas', () => {
  const t = team();
  const id = Q.POOL[0].id;
  Q.setHidden(t, id, true);
  assert.equal(Q.allQuestions(t).find(q => q.id === id).hidden, true);
  Q.setHidden(t, id, false);
  assert.equal(Q.allQuestions(t).find(q => q.id === id).hidden, false);
  assert.throws(() => Q.setHidden(t, 'qinconnue', true), /introuvable|inconnue/i);
  assert.equal(Q.removeCustom(t, id), false);
  const c = Q.addCustom(t, { text: 'Une question perso ?', category: 'fun' });
  assert.equal(Q.removeCustom(t, c.id), true);
  assert.equal(Q.allQuestions(t).some(q => q.id === c.id), false);
});

test('tirage : jamais masquée, jamais hors catégorie, évite les récentes', () => {
  const t = team();
  const humour = Q.POOL.filter(q => q.category === 'humour');
  humour.slice(1).forEach(q => Q.setHidden(t, q.id, true));
  const r = Q.pickQuestion({ ...base(), questions: Q.allQuestions(t), categories: ['humour'] });
  assert.equal(r.question.id, humour[0].id);
  assert.equal(r.exhausted, false);
  const all = Q.allQuestions(team()).filter(q => q.category === 'fun');
  const recent = new Set(all.slice(0, -1).map(q => q.id));
  const r2 = Q.pickQuestion({ ...base(), categories: ['fun'], recent });
  assert.equal(r2.question.id, all[all.length - 1].id);
});

test('tirage : tout récent → repart du filtre complet (exhausted) ; rien de disponible → null', () => {
  const fun = Q.allQuestions(team()).filter(q => q.category === 'fun');
  const r = Q.pickQuestion({ ...base(), categories: ['fun'], recent: new Set(fun.map(q => q.id)) });
  assert.equal(r.exhausted, true);
  assert.equal(r.question.category, 'fun');
  const t = team();
  Q.POOL.forEach(q => Q.setHidden(t, q.id, true));
  assert.equal(Q.pickQuestion({ ...base(), questions: Q.allQuestions(t) }), null);
});

test('recentAskedIds : 5 séances les plus récentes seulement, séance sans asked ignorée', () => {
  const s = (n, ids) => ({ createdAt: `2026-01-0${n}T10:00:00Z`, ...(ids ? { asked: ids.map(q => ({ q })) } : {}) });
  const sessions = [s(1, ['a']), s(2, ['b']), s(3, ['c']), s(4, ['d']), s(5, ['e']), s(6, ['f']), s(7)];
  const ids = Q.recentAskedIds(sessions, 5);
  assert.deepEqual([...ids].sort(), ['b', 'c', 'd', 'e', 'f']);
});

test('historique : une entrée asked garde son texte, lisible même si la question est masquée ou supprimée', () => {
  const t = team();
  const c = Q.addCustom(t, { text: 'Une question éphémère ?', category: 'fun' });
  const asked = [{ q: c.id, text: c.text, at: '2026-01-01T10:00:00Z' }];
  Q.removeCustom(t, c.id);
  assert.equal(asked[0].text, 'Une question éphémère ?');
  assert.deepEqual([...Q.recentAskedIds([{ createdAt: '2026-01-01', asked }])], [c.id]);
});
