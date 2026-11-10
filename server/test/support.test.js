'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const SUP = require('../support');

const img = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const page = (blocks = []) => ({ theme: 'blanc', blocks });

test('support : nom obligatoire, une page vide par défaut, identifiants créés', () => {
  assert.throws(() => SUP.createDeck({ name: ' ' }), /nom/);
  const d = SUP.createDeck({ name: ' Ma rétro ', sprintId: '42', sprintName: 'Sprint 42' });
  assert.equal(d.name, 'Ma rétro');
  assert.equal(d.sprintId, 42);
  assert.equal(d.pages.length, 1);
  assert.match(d.pages[0].id, /^[0-9a-f]{16}$/);
});

test('blocs : type, widget, décor et couleurs contrôlés ; valeurs bornées', () => {
  assert.throws(() => SUP.cleanPage(page([{ type: 'zz' }])), /type de bloc/);
  assert.throws(() => SUP.cleanPage(page([{ type: 'widget', widget: 'zz' }])), /widget inconnu/);
  assert.throws(() => SUP.cleanPage(page([{ type: 'image' }])), /image est vide/);
  assert.throws(() => SUP.cleanPage({ theme: 'disco', blocks: [] }), /décor/);
  assert.throws(() => SUP.cleanPage({ theme: 'sobre', blocks: [] }), /décor/);
  for (const t of ['blanc', 'aurore', 'papier', 'volcan', 'cinema']) assert.equal(SUP.cleanPage({ theme: t, blocks: [] }).theme, t);
  const p = SUP.cleanPage(page([
    { type: 'text', text: ' Salut ', size: 9999, color: 'rouge', bg: '#fff', align: 'zz', x: 5000, w: 1 },
    { type: 'widget', widget: 'burndown', scale: 50 },
    { type: 'shape', shape: 'ellipse', bg: 'nope' },
    { type: 'notes', sessionId: 's', stepId: 't' },
    { type: 'emoji' }, { type: 'image', image: img, fit: 'cover' },
  ]));
  const [t, w, sh, n, e, im] = p.blocks;
  assert.equal(t.text, 'Salut'); assert.equal(t.size, 200); assert.equal(t.color, '');   // vide : couleur du texte du décor assert.equal(t.align, 'left');
  assert.equal(t.x, 1260); assert.equal(t.w, 24);
  assert.equal(w.scale, 3);
  assert.equal(sh.bg, '#dbeafe'); assert.equal(sh.shape, 'ellipse');
  assert.equal(n.sessionId, 's'); assert.equal(e.text, '🙂'); assert.equal(im.fit, 'cover');
});

test('page : au plus 40 blocs, images limitées en poids, identifiants de blocs uniques', () => {
  assert.throws(() => SUP.cleanPage(page(Array.from({ length: 41 }, () => ({ type: 'emoji' })))), /40 blocs/);
  const big = 'data:image/png;base64,' + 'A'.repeat(350000);
  assert.throws(() => SUP.cleanPage(page([{ type: 'image', image: big }, { type: 'image', image: big }, { type: 'image', image: big }])), /trop d'images/);
  assert.throws(() => SUP.cleanPage(page([{ type: 'image', image: 'data:image/png;base64,' + 'A'.repeat(400001) }])), /trop lourde/);
  const p = SUP.cleanPage(page([{ id: 'a', type: 'emoji' }, { id: 'a', type: 'emoji' }]));
  assert.notEqual(p.blocks[0].id, p.blocks[1].id);
});

test('pages : ajout après une page, enregistrement, ordre, suppression (jamais la dernière)', () => {
  const d = SUP.createDeck({ name: 'x' });
  const first = d.pages[0].id;
  const second = SUP.addPage(d, { page: page([{ type: 'emoji' }]), after: first });
  const third = SUP.addPage(d, { page: page(), after: first });
  assert.deepEqual(d.pages.map(p => p.id), [first, third.id, second.id]);
  const saved = SUP.savePage(d, second.id, page([{ type: 'text', text: 'maj' }]));
  assert.equal(saved.id, second.id);
  assert.equal(d.pages[2].blocks[0].text, 'maj');
  assert.equal(SUP.savePage(d, 'inconnue', page()), null);
  assert.throws(() => SUP.updateDeck(d, { order: [first] }), /Ordre/);
  SUP.updateDeck(d, { order: [second.id, first, third.id] });
  assert.equal(d.pages[0].id, second.id);
  assert.equal(SUP.removePage(d, 'inconnue'), false);
  SUP.removePage(d, first); SUP.removePage(d, third.id);
  assert.throws(() => SUP.removePage(d, second.id), /au moins une page/);
});

test('widget figé : rendu conservé avec sa date, ignoré sans date valide, borné ; support rattaché à une séance', () => {
  const w = x => SUP.cleanPage(page([{ type: 'widget', widget: 'stats', ...x }])).blocks[0];
  assert.equal(w({ html: '<b>8 / 10</b>', frozenAt: '2026-11-10' }).html, '<b>8 / 10</b>');
  assert.equal(w({ html: '<b>8</b>', frozenAt: '2026-11-10' }).frozenAt, '2026-11-10');
  assert.equal(w({ html: '<b>8</b>', frozenAt: 'hier' }).html, '');
  assert.equal(w({}).frozenAt, '');
  assert.throws(() => w({ html: 'x'.repeat(120001), frozenAt: '2026-11-10' }), /figées/);
  const big = { type: 'widget', widget: 'stats', html: 'x'.repeat(100000), frozenAt: '2026-11-10' };
  assert.throws(() => SUP.cleanPage(page([big, big, big, big])), /figées/);
  const d = SUP.createDeck({ name: 'Bilan', sessionId: ' abc ' });
  assert.equal(d.sessionId, 'abc');
  assert.equal(SUP.summary(d).sessionId, 'abc');
});
