'use strict';
// Fichier de données : validation, migrations numérotées, version future, récupération guidée.
// Seam : Store.load (fichier → état migré ou erreur typée) et l'API de restauration d'un vrai serveur.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store, DataError } = require('../store');
const { SCHEMA_VERSION } = require('../schema');
const { startHalo, client } = require('./helpers/halo-process');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'halo-schema-'));
const put = (dir, d) => { const f = path.join(dir, 'donnees.json'); fs.writeFileSync(f, typeof d === 'string' ? d : JSON.stringify(d)); return f; };
const legacy = () => ({ clients: [{ id: 'c1', name: 'Client', boardId: 7, boardName: 'Tableau', subjects: [{ id: 's1', jiraKey: 'A-1' }], members: [{ id: 'm1', name: 'Sam' }] }] });

test('version 0 : les anciennes données sont migrées et reçoivent le numéro de schéma', () => {
  const dir = tmp();
  const st = Store.load(put(dir, legacy()));
  assert.equal(st.d.schemaVersion, SCHEMA_VERSION);
  const t = st.d.clients[0].teams[0];
  assert.equal(t.boardId, 7);
  assert.equal(t.members.length, 1);
  assert.equal(st.d.clients[0].members, undefined);
  assert.equal(st.readOnly, null);
});

test('une migration appliquée deux fois ne change rien', () => {
  const st = Store.load(put(tmp(), legacy()));
  const avant = JSON.stringify(st.d);
  st.d.schemaVersion = 0;
  st.migrate();
  assert.equal(JSON.stringify(st.d), avant);
});

test('migrations numérotées : appliquées dans l\'ordre, seulement celles qui manquent', () => {
  const ordre = [];
  const migrations = [
    { version: 1, up: d => { ordre.push(1); d.a = 1; } },
    { version: 2, up: d => { ordre.push(2); d.b = d.a + 1; } },
  ];
  const st = Store.load(put(tmp(), { clients: [], schemaVersion: 1, a: 1 }), { migrations });
  assert.deepEqual(ordre, [2]);
  assert.equal(st.d.b, 2);
  assert.equal(st.d.schemaVersion, 2);
});

test('une sauvegarde est demandée avant une migration, avec le contenu d\'origine', () => {
  const dir = tmp();
  const brut = JSON.stringify(legacy());
  const vues = [];
  Store.load(put(dir, brut), { beforeMigrate: text => vues.push(text) });
  assert.deepEqual(vues, [brut]);
  vues.length = 0;
  Store.load(put(dir, { clients: [], schemaVersion: SCHEMA_VERSION }), { beforeMigrate: text => vues.push(text) });
  assert.deepEqual(vues, [], 'données déjà à jour : pas de copie');
});

test('migration interrompue : le fichier d\'origine reste intact', () => {
  const dir = tmp();
  const f = put(dir, legacy());
  const avant = fs.readFileSync(f, 'utf8');
  const migrations = [{ version: 1, up: () => { throw new Error('coupure'); } }];
  assert.throws(() => Store.load(f, { migrations }), e => e instanceof DataError && e.code === 'migration');
  assert.equal(fs.readFileSync(f, 'utf8'), avant);
});

test('fichier tronqué ou JSON valide mais schéma faux : erreur typée, rien n\'est écrit', () => {
  for (const [contenu, code] of [['{"clients": [ coupé', 'unreadable'], ['[1,2]', 'invalid'], [{ clients: 'non' }, 'invalid'], [{ clients: [{ id: 'c', teams: 'x' }] }, 'invalid'], [{ clients: [{ id: 'c', teams: [{ photos: {} }] }] }, 'invalid']]) {
    const f = put(tmp(), contenu);
    const avant = fs.readFileSync(f, 'utf8');
    assert.throws(() => Store.load(f), e => e instanceof DataError && e.code === code, JSON.stringify(contenu));
    assert.equal(fs.readFileSync(f, 'utf8'), avant);
  }
});

test('version future : lecture seule, rien n\'est modifié ni écrit', () => {
  const f = put(tmp(), { clients: [{ id: 'c' }], schemaVersion: SCHEMA_VERSION + 1, champNouveau: 42 });
  const avant = fs.readFileSync(f, 'utf8');
  const st = Store.load(f);
  assert.deepEqual(st.readOnly, { version: SCHEMA_VERSION + 1, supported: SCHEMA_VERSION });
  st.save();
  assert.equal(fs.readFileSync(f, 'utf8'), avant);
});

test('champs invalides non bloquants signalés au chargement', () => {
  const st = Store.load(put(tmp(), { clients: [{ name: 'sans identifiant', teams: [] }, { id: 'c2', teams: [{ id: 't', members: [{}], photos: [] }] }] }));
  assert.ok(st.warnings.some(w => /sans identifiant/.test(w)), st.warnings.join('|'));
});

test('récupération guidée sur un vrai serveur : écran de restauration, fichier abîmé conservé à côté', async t => {
  const dir = tmp();
  put(dir, { clients: [], schemaVersion: SCHEMA_VERSION });
  let halo = await startHalo({ dataDir: dir });   // une copie est prise au lancement
  t.after(async () => { await halo.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  let api = client(halo.url);
  await halo.stop();
  const abime = '{"clients": [ coupé en plein milieu';
  fs.writeFileSync(path.join(dir, 'donnees.json'), abime);

  halo = await startHalo({ dataDir: dir });
  api = client(halo.url);
  const status = await api('GET', '/status');
  assert.equal(status.recovery.code, 'unreadable');
  assert.equal(fs.readFileSync(path.join(dir, 'donnees.json'), 'utf8'), abime, 'rien n\'est écrasé tant qu\'on n\'a pas choisi');
  await assert.rejects(api('GET', '/state'), /récupération|restaur/i);
  await assert.rejects(api('POST', '/clients', { name: 'x' }), /récupération|restaur/i);
  const list = await api('GET', '/sauvegardes');
  assert.ok(list.length >= 1 && list.every(b => typeof b.valid === 'boolean'));

  await api('POST', '/sauvegardes/restore', { name: list.find(b => b.valid).name });
  assert.equal((await api('GET', '/status')).recovery, null);
  assert.deepEqual((await api('GET', '/state')).clients, []);
  const gardes = fs.readdirSync(dir).filter(n => /^donnees\.corrompu-.*\.json$/.test(n));
  assert.equal(gardes.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, gardes[0]), 'utf8'), abime);
});

test('version future sur un vrai serveur : lecture seule avec message explicite', async t => {
  const dir = tmp();
  const f = put(dir, { clients: [], schemaVersion: SCHEMA_VERSION + 3 });
  const halo = await startHalo({ dataDir: dir });
  t.after(async () => { await halo.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const api = client(halo.url);
  assert.equal((await api('GET', '/status')).readOnly.version, SCHEMA_VERSION + 3);
  await api('GET', '/state');
  await assert.rejects(api('POST', '/clients', { name: 'x' }), /plus récente|lecture seule/i);
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).schemaVersion, SCHEMA_VERSION + 3);
});

test('récupération : une sauvegarde de format plus récent est refusée sans rien toucher', async t => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'sauvegardes'));
  const futur = JSON.stringify({ clients: [], schemaVersion: SCHEMA_VERSION + 1 });
  fs.writeFileSync(path.join(dir, 'sauvegardes', 'donnees-20261201-090000.json'), futur);
  const abime = '{coupé';
  put(dir, abime);
  const halo = await startHalo({ dataDir: dir });
  t.after(async () => { await halo.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const api = client(halo.url);
  await assert.rejects(api('POST', '/sauvegardes/restore', { name: 'donnees-20261201-090000.json' }), /plus récente/);
  assert.equal(fs.readFileSync(path.join(dir, 'donnees.json'), 'utf8'), abime);
  assert.equal(fs.readdirSync(dir).filter(n => /corrompu/.test(n)).length, 0);
  assert.ok((await api('GET', '/status')).recovery, 'toujours en récupération');
});

test('lecture seule : restaurer une sauvegarde plus ancienne écrit vraiment le fichier', async t => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'sauvegardes'));
  fs.writeFileSync(path.join(dir, 'sauvegardes', 'donnees-20261201-090000.json'), JSON.stringify({ clients: [{ id: 'ancien', name: 'Ancien', teams: [] }], schemaVersion: SCHEMA_VERSION }));
  put(dir, { clients: [], schemaVersion: SCHEMA_VERSION + 1 });
  const halo = await startHalo({ dataDir: dir });
  t.after(async () => { await halo.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const api = client(halo.url);
  await api('POST', '/sauvegardes/restore', { name: 'donnees-20261201-090000.json' });
  assert.equal((await api('GET', '/status')).readOnly, null);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'donnees.json'), 'utf8')).clients[0].id, 'ancien');
});

test('installation neuve : le premier fichier écrit porte déjà le numéro de schéma', () => {
  const f = path.join(tmp(), 'donnees.json');
  Store.load(f).save();
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).schemaVersion, SCHEMA_VERSION);
});
