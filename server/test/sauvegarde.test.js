'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Backups, BackupError, KEEP_RECENT, MIN_GAP_MS } = require('../sauvegarde');

const DAY = 86400000;
const T0 = new Date(2026, 10, 10, 9, 0, 0).getTime();

function setup(content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'halo-sauv-'));
  const file = path.join(dir, 'donnees.json');
  const state = { t: T0 };
  const b = new Backups(dir, file, { now: () => state.t });
  const put = d => fs.writeFileSync(file, typeof d === 'string' ? d : JSON.stringify(d));
  if (content !== undefined) put(content);
  return { dir, file, state, b, put };
}
const data = n => ({ clients: [{ id: 'c' + n, teams: [{ photos: [{ id: 'p', replaced: false }, { id: 'q', replaced: true }] }] }] });

test('au lancement : une copie, puis aucune tant que les données n\'ont pas changé', () => {
  const { b, put } = setup(data(1));
  assert.match(b.atStart(), /^donnees-20261110-090000\.json$/);
  assert.equal(b.atStart(), null);
  put(data(2));
  assert.ok(b.atStart());
  assert.equal(b.list().length, 2);
});

test('au lancement : fichier absent ou illisible, aucune copie', () => {
  const s = setup();
  assert.equal(s.b.atStart(), null);
  s.put('{pas du json');
  assert.equal(s.b.atStart(), null);
  assert.equal(s.b.list().length, 0);
});

test('après modification : au plus une copie toutes les 30 minutes', () => {
  const { b, state } = setup(data(1));
  assert.ok(b.afterSave());
  state.t += MIN_GAP_MS - 1000;
  assert.equal(b.afterSave(), null);
  state.t += 2000;
  assert.ok(b.afterSave());
  assert.equal(b.list().length, 2);
});

test('deux copies dans la même seconde ne s\'écrasent pas', () => {
  const { b } = setup(data(1));
  const a = b.snapshot('manuelle'), c = b.snapshot('manuelle');
  assert.notEqual(a, c);
  assert.equal(b.list().length, 2);
});

test('liste : type, résumé (photos remplacées exclues) et sauvegarde illisible signalée', () => {
  const { b, dir } = setup(data(1));
  b.snapshot('manuelle');
  fs.writeFileSync(path.join(dir, 'sauvegardes', 'donnees-20250101-000000.json'), 'xx');
  const l = b.list();
  assert.equal(l[0].kind, 'manual');
  assert.deepEqual([l[0].clients, l[0].teams, l[0].photos], [1, 1, 1]);
  assert.equal(l.at(-1).valid, false);
});

test('rotation : les 10 plus récentes plus la dernière des 14 derniers jours', () => {
  const { b, state } = setup(data(1));
  // 40 jours, deux copies par jour
  for (let d = 40; d >= 0; d--) for (const h of [0, 3]) { state.t = T0 - d * DAY + h * 3600000; b.snapshot(); }
  const names = b.names();
  const times = names.map(n => require('../sauvegarde').nameTime(n));
  assert.ok(names.length <= KEEP_RECENT + 14, `${names.length} copies`);
  assert.ok(names.length >= KEEP_RECENT);
  // rien de plus vieux que 14 jours, hors les 10 plus récentes
  const old = times.filter(t => t < T0 - 15 * DAY);
  assert.equal(old.length, 0);
  // une copie par jour sur les 14 derniers jours
  const perDay = new Set(times.filter(t => t >= T0 - 14 * DAY).map(t => new Date(t).toDateString()));
  assert.ok(perDay.size >= 14);
});

test('lecture : nom invalide, introuvable ou illisible refusés', () => {
  const { b, dir } = setup(data(1));
  assert.throws(() => b.read('../donnees.json'), BackupError);
  assert.throws(() => b.read('donnees-20250101-000000.json'), /introuvable/);
  b.snapshot();
  fs.mkdirSync(path.join(dir, 'sauvegardes'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'sauvegardes', 'donnees-20250101-000000.json'), '{');
  assert.throws(() => b.read('donnees-20250101-000000.json'), /illisible/);
});

test('reprise : fichier corrompu remplacé par la dernière sauvegarde valide, l\'ancien est gardé', () => {
  const s = setup(data(1));
  s.b.snapshot();
  s.state.t += 5000;
  s.put(data(2)); s.b.snapshot();
  s.state.t += 5000;
  fs.writeFileSync(path.join(s.dir, 'sauvegardes', 'donnees-20261111-000000.json'), '{cassée');   // la plus récente est illisible
  s.put('{corrompu');
  const name = s.b.recover();
  assert.ok(name);
  assert.equal(JSON.parse(fs.readFileSync(s.file, 'utf8')).clients[0].id, 'c2');
  assert.ok(fs.readdirSync(s.dir).some(n => /^donnees\.corrompu-.*\.json$/.test(n)));
});

test('reprise : sans sauvegarde valide, rien n\'est touché', () => {
  const s = setup('{corrompu');
  assert.equal(s.b.recover(), null);
  assert.equal(fs.readFileSync(s.file, 'utf8'), '{corrompu');
});
