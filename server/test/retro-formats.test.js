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
    assert.ok(at('roti') > at('actions'), v.id);
    assert.equal(v.steps[v.steps.length - 2].kind, 'roti', v.id);   // le ROTI précède la clôture
    assert.equal(v.steps[v.steps.length - 1].kind, 'summary', v.id);   // la clôture présente le résumé de la séance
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

/* ---- Usage et suggestion ---- */

const sess = (templateName, sprintId, createdAt) => ({ templateName, sprintId, sprintName: `S${sprintId}`, createdAt });
const sig = (o = {}) => ({ hasData: true, stormDays: 0, openImpediments: 0, goalMissed: false, ...o });
const byId = id => F.FORMATS.find(f => f.id === id);

test('usage : compte les séances par format, garde la plus récente, ignore un nom inconnu', () => {
  assert.deepEqual(F.formatUsage([]), {});
  const u = F.formatUsage([sess('4L', 22, '2026-01-01T10:00:00Z'), sess('4L', 24, '2026-03-01T10:00:00Z'), sess('Inconnu', 1, '2026-02-01T10:00:00Z'), sess('Start / Stop / Continue', 23, '2026-02-01T10:00:00Z')]);
  assert.deepEqual(Object.keys(u).sort(), ['builtin-4l', 'builtin-ssc']);
  assert.equal(u['builtin-4l'].count, 2);
  assert.equal(u['builtin-4l'].sprintId, 24);
  assert.equal(u['builtin-4l'].sprintName, 'S24');
  assert.equal(u['builtin-4l'].lastAt, '2026-03-01T10:00:00Z');
});

test('suggestion : sans données, aucune suggestion', () => {
  assert.equal(F.suggestFormat({ signals: sig({ hasData: false, stormDays: 5 }), usage: {} }), null);
});

test('suggestion : orage ou impediments → format de ressentis, avec une raison qui cite les nombres', () => {
  const a = F.suggestFormat({ signals: sig({ stormDays: 3, openImpediments: 2 }), usage: {} });
  assert.equal(a.tag, 'ressentis');
  assert.ok(byId(a.formatId).tags.includes('ressentis'));
  assert.match(a.reason, /3 jour/);
  assert.match(a.reason, /2 impediment/);
  assert.equal(F.suggestFormat({ signals: sig({ openImpediments: 2 }), usage: {} }).tag, 'ressentis');
  assert.equal(F.suggestFormat({ signals: sig({ stormDays: 2 }), usage: {} }).tag, 'ressentis');
});

test('suggestion : objectif manqué → données ; sinon serein ; limites (1 orage, 1 impediment, objectif inconnu) → serein', () => {
  const d = F.suggestFormat({ signals: sig({ goalMissed: true }), usage: {} });
  assert.equal(d.tag, 'donnees');
  assert.ok(byId(d.formatId).tags.includes('donnees'));
  for (const s of [sig(), sig({ stormDays: 1, openImpediments: 1 }), sig({ goalMissed: null })]) {
    const r = F.suggestFormat({ signals: s, usage: {} });
    assert.equal(r.tag, 'serein');
    assert.ok(byId(r.formatId).tags.includes('serein'));
  }
});

test('suggestion : préfère un format jamais utilisé, sinon le moins récemment utilisé', () => {
  const ress = F.FORMATS.filter(f => f.tags.includes('ressentis'));
  const used = Object.fromEntries(ress.slice(0, -1).map((f, i) => [f.id, { sprintId: i, sprintName: `S${i}`, count: 1, lastAt: `2026-01-0${i + 1}T00:00:00Z` }]));
  assert.equal(F.suggestFormat({ signals: sig({ stormDays: 3 }), usage: used }).formatId, ress[ress.length - 1].id);
  const all = Object.fromEntries(ress.map((f, i) => [f.id, { sprintId: i, sprintName: `S${i}`, count: 1, lastAt: `2026-01-${String(10 - i).padStart(2, '0')}T00:00:00Z` }]));
  assert.equal(F.suggestFormat({ signals: sig({ stormDays: 3 }), usage: all }).formatId, ress[ress.length - 1].id);
  assert.equal(F.suggestFormat({ signals: sig({ stormDays: 3 }), usage: {} }).formatId, ress[0].id);
});

test('le support suit le format : décor illustré pour les métaphores, colonnes pour les formats qui s\'y prêtent', () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const src = fs.readFileSync(path.join(__dirname, '../../web/retro-scenes.js'), 'utf8');
  const EXT = vm.runInNewContext(src + '\nRS_SCENES_EXT');
  const boards = F.FORMATS.filter(f => f.collect.kind === 'board');
  assert.ok(boards.length >= 14, `seulement ${boards.length} formats sur décor`);
  for (const f of boards) {
    assert.ok(R.SCENES.includes(f.collect.scene), `${f.id} : décor ${f.collect.scene} inconnu du serveur`);
    const sc = EXT[f.collect.scene];
    assert.ok(sc && sc.zones.length >= f.collect.columns.length, `${f.id} : une zone par colonne`);
    if (sc.svg) assert.ok(sc.svg.length > 100 && sc.name, f.id);
    for (const z of sc.zones) assert.ok(z.x >= 0 && z.y >= 0 && z.x + z.w <= 100 && z.y + z.h <= 100, `${f.id} : zone hors du tableau`);
  }
  for (const id of ['builtin-ssc', 'builtin-msg', 'builtin-4l', 'lean-coffee', 'plus-delta', 'kdai', 'www']) assert.equal(F.FORMATS.find(f => f.id === id).collect.kind, 'postits', id);
  for (const id of ['starfish', 'builtin-voilier', 'swot', 'montgolfiere', 'builtin-meteo']) assert.equal(F.FORMATS.find(f => f.id === id).collect.kind, 'board', id);
  assert.equal(R.builtinView().find(v => v.id === 'starfish').scene, 'etoile');
});
