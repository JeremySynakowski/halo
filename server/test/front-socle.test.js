'use strict';
// Fonctions pures du socle du front (web/socle-base.js) : météo, dates, tickets, échappement.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chargerFront } = require('./helpers/front');

const f = chargerFront(['socle-base.js']).expose('W', 'ORDER', 'GRAV', 'avgWeather', 'fmtAvg', 'wtag', 'prettyChange',
  'fmtDate', 'fmtShort', 'fmtLong', 'daysBetween', 'esc', 'ticketKind', 'isBug', 'keyBadge', 'typeChip', 'slug');

test('météo : la moyenne donne le bon temps aux bornes', () => {
  assert.equal(f.avgWeather(4), 'soleil');
  assert.equal(f.avgWeather(3.5), 'soleil');
  assert.equal(f.avgWeather(3.49), 'nuage');
  assert.equal(f.avgWeather(2.5), 'nuage');
  assert.equal(f.avgWeather(2.49), 'brouillard');
  assert.equal(f.avgWeather(1.5), 'brouillard');
  assert.equal(f.avgWeather(1.49), 'orage');
  assert.equal(f.avgWeather(1), 'orage');
});

test('météo : référentiel cohérent (ordre, gravité, libellés)', () => {
  assert.deepEqual([...f.ORDER], ['soleil', 'nuage', 'brouillard', 'orage']);
  for (const k of f.ORDER) assert.ok(f.W[k].l && f.W[k].i);
  assert.ok(f.GRAV.orage < f.GRAV.brouillard && f.GRAV.brouillard < f.GRAV.nuage && f.GRAV.nuage < f.GRAV.soleil);
});

test('météo : formatage de la moyenne et des libellés', () => {
  assert.equal(f.fmtAvg(3.25), '3,3');
  assert.equal(f.fmtAvg(2), '2,0');
  assert.equal(f.wtag('orage'), '⛈️ Orage');
  assert.equal(f.wtag(null), '—');
  assert.equal(f.wtag('inconnu'), '—');
  assert.equal(f.prettyChange('Météo soleil → orage'), 'Météo ☀️ → ⛈️ Orage');
  assert.equal(f.prettyChange('autre texte'), 'autre texte');
});

const icuFr = new Date(2026, 11, 8).toLocaleDateString('fr-FR', { month: 'long' }) === 'décembre';

test('dates : formats courts, longs et écarts en jours', () => {
  assert.equal(f.fmtDate('2026-12-08'), '08/12/2026');
  assert.equal(f.fmtDate(''), '—');
  assert.equal(f.fmtShort('2026-12-08'), '08/12');
  assert.equal(f.fmtShort(null), '');
  if (icuFr) assert.equal(f.fmtLong('2026-12-08'), 'Mardi 8 décembre 2026');   // nécessite l’ICU complet de Node
  assert.equal(f.daysBetween('2026-12-01', '2026-12-08'), 7);
  assert.equal(f.daysBetween('2026-12-08', '2026-12-01'), -7);
  assert.equal(f.daysBetween('2026-12-08', '2026-12-08'), 0);
});

test('esc neutralise le HTML, y compris dans les attributs', () => {
  assert.equal(f.esc('<img src=x onerror="a()">\'&'), '&lt;img src=x onerror=&quot;a()&quot;&gt;&#39;&amp;');
  assert.equal(f.esc(null), '');
  assert.equal(f.esc(0), '0');
});

test('tickets : famille selon le type, dans le bon ordre de priorité', () => {
  const k = f.ticketKind;
  assert.equal(k('Enabler Story'), 'enabler');
  assert.equal(k('Sous-tâche'), 'subtask');
  assert.equal(k('Sub-task'), 'subtask');
  assert.equal(k('Bug'), 'bug');
  assert.equal(k('Anomalie'), 'bug');
  assert.equal(k('Story'), 'us');
  assert.equal(k('Tâche'), 'task');
  assert.equal(k('Épopée'), 'epic');
  assert.equal(k(''), 'other');
  assert.equal(f.isBug('Bogue'), true);
  assert.equal(f.isBug('Story'), false);
});

test('tickets : pastille et type échappent leurs valeurs', () => {
  assert.equal(f.keyBadge('A-1', 'Bug'), '<span class="key k-bug" title="Bug">A-1</span>');
  assert.match(f.keyBadge('A-1', 'Story', 'https://j/A-1'), /^<a class="key k-us" href="https:\/\/j\/A-1" target="_blank" rel="noopener"/);
  assert.doesNotMatch(f.keyBadge('<b>', '"x'), /<b>|"x/);
  assert.equal(f.typeChip(''), '');
  assert.match(f.typeChip('Bug'), /chip bug/);
  assert.equal(f.typeChip('Story'), '<span class="chip">Story</span>');
});

test('slug retire accents et ponctuation', () => {
  assert.equal(f.slug('Équipe Été #2!'), 'equipe-ete-2-');
});

// Échelle du mode présentation (#149) : préférence par poste, ramenée aux trois paliers, posée sur un jeton CSS global.
function socleAvecStockage(initial) {
  const stock = { ...initial }, jetons = {};
  const f = chargerFront(['socle-base.js'], {
    localStorage: { getItem: k => stock[k] ?? null, setItem: (k, v) => { stock[k] = String(v); } },
    document: { documentElement: { dataset: {}, style: { setProperty: (k, v) => { jetons[k] = v; } } } },
  }).expose('ECHELLES', 'echellePresentation', 'appliquerEchelle');
  return { f, stock, jetons };
}

test('échelle de présentation : 100 % par défaut, et toute valeur hors paliers y revient', () => {
  assert.deepEqual([...socleAvecStockage({}).f.ECHELLES], [100, 125, 150]);
  assert.equal(socleAvecStockage({}).f.echellePresentation(), 100);
  assert.equal(socleAvecStockage({ 'meteo.echellePresentation': '150' }).f.echellePresentation(), 150);
  for (const v of ['110', 'abc', '', '200']) assert.equal(socleAvecStockage({ 'meteo.echellePresentation': v }).f.echellePresentation(), 100, v);
});

test('échelle de présentation : le choix est mémorisé sur le poste et posé sur le jeton --echelle-presentation', () => {
  const { f, stock, jetons } = socleAvecStockage({});
  f.appliquerEchelle(125);
  assert.equal(stock['meteo.echellePresentation'], '125');
  assert.equal(jetons['--echelle-presentation'], '1.25');
  assert.equal(f.echellePresentation(), 125);
  f.appliquerEchelle(999);   // valeur inconnue : retour au palier par défaut
  assert.equal(jetons['--echelle-presentation'], '1');
  f.appliquerEchelle();      // sans argument : réapplique le choix mémorisé
  assert.equal(jetons['--echelle-presentation'], '1');
});
