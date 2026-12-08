'use strict';
// Contrat d'ordre de chargement du front : web/index.html face à docs/structure-web.md et aux règles de app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { WEB } = require('./helpers/front');

const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(m => m[1]);
const locaux = scripts.filter(s => !s.includes('/'));

test('index.html charge chaque fichier de web/*.js une fois et un seul', () => {
  const surDisque = fs.readdirSync(WEB).filter(f => f.endsWith('.js')).sort();
  assert.deepEqual([...locaux].sort(), surDisque, 'fichier absent d’index.html, doublon ou fichier fantôme');
  assert.equal(new Set(scripts).size, scripts.length, 'script chargé deux fois');
});

test('l’ordre respecte la doc : bibliothèques, socle-base, socle-ui, écrans, app.js en dernier', () => {
  const idx = f => scripts.indexOf(f);
  assert.equal(scripts[scripts.length - 1], 'app.js', 'app.js doit être chargé en dernier (il appelle boot())');
  assert.ok(idx('socle-base.js') >= 0 && idx('socle-ui.js') === idx('socle-base.js') + 1, 'socle-ui.js suit immédiatement socle-base.js');
  for (const f of locaux.filter(x => !['theme-init.js', 'socle-base.js', 'socle-ui.js'].includes(x))) {
    assert.ok(idx(f) > idx('socle-ui.js'), `${f} doit être chargé après le socle`);
  }
  for (const v of scripts.filter(s => s.startsWith('vendor/'))) assert.ok(idx(v) < idx('socle-base.js'), `${v} avant le socle`);
});

test('l’appel de démarrage boot() (premier niveau) n’existe qu’une fois, à la fin de app.js', () => {
  const sansCommentaires = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  // Les appels dans des fonctions (ex. après une restauration) sont normaux ; seul l'appel au chargement compte.
  const auPremierNiveau = f => (sansCommentaires(fs.readFileSync(path.join(WEB, f), 'utf8')).match(/^boot\s*\(/gm) || []).length;
  assert.deepEqual(locaux.filter(f => f !== 'app.js' && auPremierNiveau(f)), [], 'boot() ne doit démarrer que depuis app.js');
  assert.equal(auPremierNiveau('app.js'), 1);
  const app = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8').trimEnd();
  assert.match(app.split('\n').pop(), /^boot\(\)/, 'le dernier statement de app.js doit être l’appel boot()');
});

test('docs/structure-web.md décrit le même ordre de socle', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'structure-web.md'), 'utf8');
  assert.ok(doc.indexOf('`socle-base.js`') < doc.indexOf('`socle-ui.js`'), 'la doc doit citer socle-base avant socle-ui');
  assert.match(doc, /`app\.js` en dernier/);
});
