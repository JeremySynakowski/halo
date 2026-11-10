'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../retro');
const G = require('../retro-groupes');
const { InvalidInput } = require('../suivi');

const make = () => {
  const s = R.createSession({}, { name: 'T', steps: [
    { id: 'c1', kind: 'postits', title: 'Collecte', vote: true, columns: [{ label: 'A' }, { label: 'B' }] },
    { id: 'g1', kind: 'group', title: 'Regrouper', source: 'c1' },
    { id: 'c2', kind: 'postits', title: 'Autre', columns: [{ label: 'A' }] },
  ] });
  return { s, c: s.steps[0].id, other: s.steps[2].id };
};

test('addTheme : crée ; refuse nom vide, 61 caractères, doublon, 31e thème, collecte sans étape group', () => {
  const { s, c, other } = make();
  const t = G.addTheme(s, { stepId: c, name: ' Outils ' });
  assert.equal(t.name, 'Outils');
  assert.deepEqual(G.themesOf(s, c), [t]);
  assert.throws(() => G.addTheme(s, { stepId: c, name: ' ' }), InvalidInput);
  assert.throws(() => G.addTheme(s, { stepId: c, name: 'x'.repeat(61) }), InvalidInput);
  assert.throws(() => G.addTheme(s, { stepId: c, name: 'outils' }), InvalidInput);
  assert.throws(() => G.addTheme(s, { stepId: other, name: 'Autre' }), InvalidInput);
  for (let i = 1; i < G.MAX_THEMES; i++) G.addTheme(s, { stepId: c, name: `Thème ${i}` });
  assert.equal(G.themesOf(s, c).length, G.MAX_THEMES);
  assert.throws(() => G.addTheme(s, { stepId: c, name: 'Un de trop' }), InvalidInput);
});

test('renameTheme : renomme ; doublon refusé ; id inconnu → null', () => {
  const { s, c } = make();
  const a = G.addTheme(s, { stepId: c, name: 'Outils' });
  G.addTheme(s, { stepId: c, name: 'Rythme' });
  assert.equal(G.renameTheme(s, a.id, 'Outillage').name, 'Outillage');
  assert.throws(() => G.renameTheme(s, a.id, 'rythme'), InvalidInput);
  assert.equal(G.renameTheme(s, 'inconnu', 'X'), null);
});

test('removeTheme : ses post-its repassent à theme vide et gardent leurs votes ; id inconnu → false', () => {
  const { s, c } = make();
  const t = G.addTheme(s, { stepId: c, name: 'Outils' });
  const n = R.addNote(s, { stepId: c, text: 'a' });
  R.updateNote(s, n.id, { theme: t.id });
  R.updateNote(s, n.id, { vote: 1 });
  assert.equal(G.removeTheme(s, t.id), true);
  assert.equal(s.notes[0].theme, '');
  assert.equal(s.notes[0].votes, 1);
  assert.equal(G.removeTheme(s, 'inconnu'), false);
});

test('pruneEmptyThemes : ne retire que les thèmes sans post-it et renvoie leur nombre', () => {
  const { s, c } = make();
  const a = G.addTheme(s, { stepId: c, name: 'Outils' });
  G.addTheme(s, { stepId: c, name: 'Vide' });
  const n = R.addNote(s, { stepId: c, text: 'a' });
  R.updateNote(s, n.id, { theme: a.id });
  assert.equal(G.pruneEmptyThemes(s), 1);
  assert.deepEqual(G.themesOf(s, c).map(t => t.name), ['Outils']);
});
