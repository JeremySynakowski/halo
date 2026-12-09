'use strict';
// Logique pure de la palette de commandes (web/palette.js) : filtrage, raccourcis, zones de saisie.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chargerFront, plat } = require('./helpers/front');

const p = chargerFront(['socle-base.js', 'palette.js']).expose('paletteFilter', 'paletteNorm', 'paletteMatchKeys', 'paletteIsPrefix', 'paletteTyping', 'paletteRegister', 'paletteCommands');
const cmds = [
  { id: 'daily', label: 'Daily', group: 'Aller à', keys: 'g d', keywords: 'tableau sujets' },
  { id: 'retro', label: 'Rétrospective', group: 'Aller à', keys: 'g r' },
  { id: 'team', label: 'Changer d’équipe : Équipe Rouge', group: 'Équipe' },
  { id: 's1', label: 'PAY-12 · Paiement en un clic', group: 'Sujet', keywords: 'PAY-12 sujet ticket' },
  { id: 's2', label: 'PAY-3 · Arrondi des centimes', group: 'Sujet', keywords: 'PAY-3 sujet ticket' },
  { id: 'photo', label: 'Prendre la photo du jour', group: 'Action' },
  { id: 'new', label: 'Nouvelle séance de rétrospective', group: 'Action' },
];
const ids = (q) => plat(p.paletteFilter(cmds, q)).map(c => c.id);

test('saisie vide : toutes les commandes, dans l’ordre de déclaration', () => assert.deepEqual(ids(''), cmds.map(c => c.id)));
test('le filtre ignore la casse et les accents', () => { assert.deepEqual(ids('retrospective'), ['retro', 'new']); assert.deepEqual(ids('EQUIPE'), ['team']); });
test('un sujet se trouve par sa clé ou par son titre', () => { assert.deepEqual(ids('pay-12'), ['s1']); assert.deepEqual(ids('centimes'), ['s2']); });
test('tous les mots doivent correspondre, dans n’importe quel ordre', () => assert.deepEqual(ids('photo jour'), ['photo']));
test('un libellé qui commence par la saisie passe avant un mot du libellé', () => assert.deepEqual(ids('ret'), ['retro', 'new']));
test('aucune correspondance : liste vide', () => assert.deepEqual(ids('zzzz'), []));
test('les mots-clés comptent, la rubrique aussi', () => { assert.ok(ids('tableau').includes('daily')); assert.deepEqual(ids('sujet'), ['daily', 's1', 's2']); });

test('raccourcis à deux frappes : g puis lettre', () => {
  assert.equal(p.paletteIsPrefix(cmds, 'g'), true);
  assert.equal(p.paletteIsPrefix(cmds, 'x'), false);
  assert.equal(p.paletteMatchKeys(cmds, 'g', 'd').id, 'daily');
  assert.equal(p.paletteMatchKeys(cmds, 'g', 'z'), null);
  assert.equal(p.paletteMatchKeys(cmds, null, 'd'), null, '« d » seul n’est pas un raccourci');
});

test('aucun raccourci pendant la saisie dans un champ', () => {
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) assert.equal(p.paletteTyping({ tagName }), true);
  assert.equal(p.paletteTyping({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(p.paletteTyping({ tagName: 'BUTTON' }), false);
  assert.equal(p.paletteTyping(null), false);
});

test('les sources se lisent à chaque appel et une source en panne n’empêche pas les autres', () => {
  let n = 0;
  p.paletteRegister(() => [{ id: 'a' + (++n) }]);
  p.paletteRegister(() => { throw new Error('panne'); });
  p.paletteRegister(() => [{ id: 'b' }]);
  assert.deepEqual(plat(p.paletteCommands()).map(c => c.id), ['a1', 'b']);
  assert.deepEqual(plat(p.paletteCommands()).map(c => c.id), ['a2', 'b']);
});
