'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../retro-themes');
const { InvalidInput } = require('../suivi');

const visible = team => T.allThemes(team).filter(t => !t.hidden);

test('catalogue : au moins 20 thèmes, noms uniques, ids = themeId(name), au moins 5 mots-clés chacun', () => {
  assert.ok(T.BUILTIN.length >= 20);
  assert.equal(new Set(T.BUILTIN.map(t => t.name)).size, T.BUILTIN.length);
  assert.equal(new Set(T.BUILTIN.map(t => t.id)).size, T.BUILTIN.length);
  for (const t of T.BUILTIN) {
    assert.equal(t.id, T.themeId(t.name));
    assert.ok(t.keywords.length >= 5, t.name);
  }
});

test('ajout : nom vide, trop long, doublon du catalogue ou personnalisé refusés ; un nom valide apparaît avec custom: true', () => {
  const team = {};
  assert.throws(() => T.addCustom(team, { name: '  ' }), InvalidInput);
  assert.throws(() => T.addCustom(team, { name: 'x'.repeat(61) }), InvalidInput);
  assert.throws(() => T.addCustom(team, { name: 'COMMUNICATION' }), InvalidInput);
  assert.throws(() => T.addCustom(team, { name: 'Qualite' }), InvalidInput);   // « Qualité » du catalogue, sans accent
  const t = T.addCustom(team, { name: 'Onboarding' });
  assert.equal(t.name, 'Onboarding');
  assert.throws(() => T.addCustom(team, { name: 'onboarding' }), InvalidInput);
  const found = T.allThemes(team).find(x => x.id === t.id);
  assert.equal(found.custom, true);
  assert.equal(found.hidden, false);
});

test('masquer : setHidden passe hidden à true, id inconnu refusé ; removeCustom false pour un intégré, true pour un personnalisé', () => {
  const team = {};
  const id = T.BUILTIN[0].id;
  T.setHidden(team, id, true);
  assert.equal(T.allThemes(team).find(x => x.id === id).hidden, true);
  T.setHidden(team, id, false);
  assert.equal(T.allThemes(team).find(x => x.id === id).hidden, false);
  assert.throws(() => T.setHidden(team, 'inconnu', true), InvalidInput);
  assert.equal(T.removeCustom(team, id), false);
  const c = T.addCustom(team, { name: 'Onboarding' });
  assert.equal(T.removeCustom(team, c.id), true);
  assert.equal(T.allThemes(team).some(x => x.id === c.id), false);
});

test('suggestName : textes sur les réunions et Teams → un thème du catalogue (from liste)', () => {
  const r = T.suggestName(['Trop de réunions inutiles', 'Les messages se perdent sur Teams'], visible({}));
  assert.equal(r.from, 'liste');
  assert.equal(r.name, 'Communication');
  assert.equal(r.themeId, T.themeId('Communication'));
});

test('suggestName : aucun rapport avec le catalogue → le mot le plus fréquent (from mots)', () => {
  const r = T.suggestName(['La chaudière', 'chaudière en panne'], visible({}));
  assert.deepEqual(r, { name: 'Chaudière', themeId: '', from: 'mots' });
});

test('suggestName : rien d’exploitable → null ; accents et casse ignorés ; un thème masqué n’est jamais proposé', () => {
  assert.equal(T.suggestName([], visible({})), null);
  assert.equal(T.suggestName(['le la de un', 'et ou'], visible({})), null);
  const a = T.suggestName(['REUNIONS TROP LONGUES'], visible({}));
  const b = T.suggestName(['réunions trop longues'], visible({}));
  assert.deepEqual(a, b);
  const team = {};
  T.setHidden(team, T.themeId('Communication'), true);
  const r = T.suggestName(['Trop de réunions inutiles', 'Les messages se perdent sur Teams'], visible(team));
  assert.notEqual(r && r.themeId, T.themeId('Communication'));
});
