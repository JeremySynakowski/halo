'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../retro-formats');
const R = require('../retro');

const LEGACY = ['builtin-ssc', 'builtin-msg', 'builtin-4l', 'builtin-voilier', 'builtin-route', 'builtin-montagne', 'builtin-meteo'];

test('catalogue : au moins 22 formats, identifiants et noms uniques, 5 par catégorie, 3 par étiquette, formats historiques présents', () => {
  const all = F.FORMATS;
  assert.ok(all.length >= 22, `seulement ${all.length} formats`);
  assert.equal(new Set(all.map(f => f.id)).size, all.length);
  assert.equal(new Set(all.map(f => f.name)).size, all.length);
  for (const c of ['classique', 'creatif', 'donnees']) assert.ok(all.filter(f => f.category === c).length >= 5, c);
  for (const t of ['ressentis', 'serein', 'donnees', 'probleme', 'creatif']) assert.ok(all.filter(f => f.tags.includes(t)).length >= 3, t);
  for (const id of LEGACY) assert.ok(all.some(f => f.id === id), id);
  for (const f of all) assert.ok(f.description.length > 10 && f.tags.length, f.id);
});

test('chaque format : fil conducteur valide, 30 étapes max, 6 colonnes max, ordre check-in → ice-breaker → actions précédentes → collecte → actions', () => {
  const views = R.builtinView();
  assert.equal(views.length, F.FORMATS.length);
  for (const v of views) {
    assert.ok(v.steps.length <= 30, v.id);
    const kinds = v.steps.map(s => s.kind + (s.slide ? ':' + s.slide : '') + (s.draw ? ':' + s.draw : ''));
    const at = k => kinds.findIndex(x => x === k || x.startsWith(k + ':'));
    const collect = v.steps.findIndex(s => s.kind === 'postits' || s.kind === 'board');
    assert.ok(collect > 0, v.id);
    assert.ok(v.steps[collect].columns.length <= 6, v.id);
    assert.ok(at('checkin') >= 0 && at('checkin') < at('draw:icebreaker'), v.id);
    assert.ok(at('draw:icebreaker') < at('data:lastActions') && at('data:lastActions') < collect, v.id);
    assert.ok(at('actions') > collect, v.id);
    assert.equal(v.steps[v.steps.length - 1].kind, 'text', v.id);
    assert.equal(v.steps[0].kind, 'text', v.id);
  }
});

test('formats « données » : leurs diapos précèdent la collecte', () => {
  const data = F.FORMATS.filter(f => f.lead && f.lead.length);
  assert.ok(data.length >= 3);
  for (const f of data) {
    const steps = R.builtinView().find(v => v.id === f.id).steps;
    const collect = steps.findIndex(s => s.kind === 'postits' || s.kind === 'board');
    for (const slide of f.lead) {
      const i = steps.findIndex(s => s.kind === 'data' && s.slide === slide);
      assert.ok(i > 0 && i < collect, `${f.id} ${slide}`);
    }
  }
});

test('vue d\'un format : durée totale, identifiants hexadécimaux régénérés à chaque appel, colonnes d\'aperçu', () => {
  const a = R.builtinView().find(v => v.id === 'builtin-ssc'), b = R.builtinView().find(v => v.id === 'builtin-ssc');
  assert.equal(a.minutes, a.steps.reduce((n, s) => n + s.minutes, 0));
  assert.ok(a.steps.every(s => /^[0-9a-f]{16}$/.test(s.id)));
  assert.notEqual(a.steps[0].id, b.steps[0].id);
  assert.deepEqual(a.columns.map(c => c.label), ['Start', 'Stop', 'Continue']);
  assert.equal(a.builtin, true);
  assert.equal(a.category, 'classique');
});

test('buildFlow : chaque étape a une consigne, l\'ice-breaker pioche dans toutes les catégories', () => {
  for (const f of F.FORMATS) {
    const steps = F.buildFlow(f);
    assert.ok(steps.every(s => s.kind === 'checkin' || s.text), f.id);
    const ice = steps.find(s => s.draw === 'icebreaker');
    assert.deepEqual(ice.categories || [], []);
  }
});
