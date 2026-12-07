'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../store');
const L = require('../logic');
const SY = require('../synchro');

const tmp = [];
const mk = prefix => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); tmp.push(d); return d; };
test.after(() => { for (const d of tmp) fs.rmSync(d, { recursive: true, force: true }); });

// Un poste : son dossier de données, son store et son service de synchronisation (sans minuteries : on appelle check()).
function poste(name, folder, oneDrive) {
  const dir = mk('halo-' + name + '-');
  const store = Store.load(path.join(dir, 'donnees.json'));
  const applied = [];
  const sy = new SY.Synchro(store, dir, path.join(dir, 'app'), { oneDriveRoots: oneDrive ? [oneDrive] : [], computer: name, onApplied: f => applied.push(f.rev) });
  store.onSave = null;
  return { name, dir, store, sy, applied, folder };
}
// Données d'un client avec une équipe et deux tickets Jira importés (identifiants stables), comme après une synchronisation Jira.
function seed(p, token) {
  const t = { id: 't1', boardId: 1, boardName: 'Alpha', selectedSprintId: 0, issueTypes: [], sprint: { id: 42, name: 'Sprint 42', start: '2026-11-02', end: '2026-11-13', state: 'active' },
    lastSync: '2026-11-09T08:00:00Z', lastSyncError: '', subjects: [], members: [{ id: 'm1', name: 'Léa', active: true }], daily: {}, photos: [], objectives: [], velocity: { perDay: 3 }, sprintVelocities: { 42: 10 }, epicProgress: { 'E-1': { done: 1 } } };
  // Chaque poste importe les tickets à son propre instant (ici 7 secondes d'écart pour le poste B) : horodatages de création différents.
  const now = p.name === 'A' ? '2026-11-09T08:00:00.000Z' : '2026-11-09T08:00:07.123Z';
  L.applySync(t, 'https://x.atlassian.net', t.sprint, [{ key: 'PAY-1', summary: 'Paiement', status: 'En cours', type: 'Story', points: 5 }, { key: 'PAY-2', summary: 'Avis', status: 'À faire', type: 'Story', points: 3 }], now);
  p.store.d = { passwordEnabled: true, passwordHash: 'h-' + p.name, passwordSalt: 's-' + p.name, activeClient: 'c1', syncMinutes: 15, stallDays: 3, todo: { items: [], auto: {} },
    clients: [{ id: 'c1', name: 'Démo', jiraUrl: 'https://x.atlassian.net', email: 'sm@x', tokenEnc: token, tokenHint: '••••' + token, tokenExpiry: '2027-01-01', userName: 'Jeremy', archived: false, activeTeam: 't1', teams: [t] }] };
  return t;
}
const team = p => p.store.d.clients[0].teams[0];
const subj = (p, key) => team(p).subjects.find(s => s.jiraKey === key);
const readFile = folder => JSON.parse(fs.readFileSync(path.join(folder, SY.FILE_NAME), 'utf8'));

test('données partagées : sans jeton, mot de passe, profil actif ni données lues dans Jira ; les saisies y sont', () => {
  const p = poste('A'); seed(p, 'AAA');
  subj(p, 'PAY-1').weather = 'orage';
  const part = SY.sharedPart(p.store.d);
  const txt = JSON.stringify(part);
  for (const secret of ['AAA', 'h-A', 's-A', 'passwordHash', 'tokenEnc', 'activeClient', 'sprintVelocities', 'epicProgress', 'jiraStatus', 'jiraPoints', 'lastSync']) assert.ok(!txt.includes(secret), secret);
  assert.ok(txt.includes('"weather":"orage"') && txt.includes('"jiraKey":"PAY-1"') && txt.includes('Léa'));
  assert.equal(p.store.d.clients[0].tokenEnc, 'AAA', "l'original n'est pas modifié");
});

test('deux postes qui importent les mêmes tickets Jira obtiennent les mêmes données partagées', () => {
  const a = poste('A'); seed(a, 'AAA');
  const b = poste('B'); seed(b, 'BBB');
  b.store.d.passwordHash = 'autre'; subj(b, 'PAY-1').jiraStatus = 'Terminé'; team(b).lastSync = 'autre';
  assert.equal(SY.hashOf(SY.sharedPart(a.store.d)), SY.hashOf(SY.sharedPart(b.store.d)));
  assert.equal(subj(a, 'PAY-1').id, subj(b, 'PAY-1').id);
});

test('activation : le fichier est écrit (en-tête puis state), sans secret ; un poste vide n’écrit rien', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA');
  a.sy.cfg.folder = folder; a.sy.check();
  const raw = fs.readFileSync(path.join(folder, SY.FILE_NAME), 'utf8');
  assert.ok(raw.startsWith('{"app":"halo","kind":"synchro"'));
  assert.ok(raw.indexOf('"state"') > raw.indexOf('"rev"'), 'en-tête avant les données');
  assert.ok(!raw.includes('AAA') && !raw.includes('h-A'));
  assert.equal(a.sy.state, 'ok');
  const empty = mk('halo-dossier-vide-'), v = poste('V');
  v.sy.cfg.folder = empty; v.sy.check();
  assert.equal(fs.existsSync(path.join(empty, SY.FILE_NAME)), false);
});

test('un autre poste vide reprend les données ; il garde ses propres jetons et ses données Jira, sans écraser', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  const b = poste('B'); b.sy.cfg.folder = folder; b.sy.check();
  assert.equal(b.applied.length, 1);
  const c = b.store.d.clients[0];
  assert.equal(c.name, 'Démo');
  assert.equal(c.tokenEnc, '', 'le jeton est à ressaisir sur ce poste');
  assert.equal(b.store.d.activeClient, 'c1');
  assert.equal(c.activeTeam, 't1');
  assert.equal(team(b).selectedSprintId, 0);
  assert.equal(subj(b, 'PAY-1').weather, 'soleil');
  assert.equal(subj(b, 'PAY-1').jiraStatus, undefined, 'les données Jira ne voyagent pas : relues à la prochaine synchro');
  assert.ok(!fs.readFileSync(path.join(folder, SY.FILE_NAME), 'utf8').includes('"tokenEnc"'));
});

test('reprise sans conflit : les saisies de l’autre poste arrivent, les données propres à ce poste restent', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  const b = poste('B'); seed(b, 'BBB'); b.sy.cfg.folder = folder; b.sy.check();   // mêmes données partagées : pas de conflit
  assert.equal(b.sy.state, 'ok');
  assert.equal(b.sy.conflict, null);
  subj(a, 'PAY-1').weather = 'orage'; subj(a, 'PAY-1').weatherComment = 'bloqué par la recette';
  team(a).actions = [{ id: 'x1', text: 'Relire les PR', owner: 'Sam', due: '', status: 'open', sprintId: 42, sprintName: 'Sprint 42', createdAt: 'x', closedAt: '', note: '' }];
  a.sy.check();
  subj(b, 'PAY-1').jiraStatus = 'Terminé(e)'; team(b).lastSync = 'B-sync'; b.store.d.passwordHash = 'h-B';   // ce que B a de propre
  b.sy.check();
  assert.equal(subj(b, 'PAY-1').weather, 'orage');
  assert.equal(subj(b, 'PAY-1').weatherComment, 'bloqué par la recette');
  assert.equal(team(b).actions.length, 1);
  assert.equal(subj(b, 'PAY-1').jiraStatus, 'Terminé(e)', 'statut Jira de B conservé');
  assert.equal(team(b).lastSync, 'B-sync');
  assert.equal(b.store.d.clients[0].tokenEnc, 'BBB');
  assert.equal(b.store.d.passwordHash, 'h-B');
  assert.equal(b.sy.state, 'ok');
});

test('une synchronisation Jira sur un poste ne provoque ni écriture ni conflit', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  const rev = readFile(folder).rev;
  subj(a, 'PAY-1').jiraStatus = 'Terminé(e)'; subj(a, 'PAY-1').rank = 7; team(a).lastSync = 'plus tard'; team(a).sprintVelocities = { 42: 99 };
  a.sy.check();
  assert.equal(readFile(folder).rev, rev, 'rien de partagé n’a changé : pas de nouvelle version');
});

test('modifications des deux côtés : conflit, choix de l’autre version, la version écartée est copiée dans « conflits »', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  const b = poste('B'); seed(b, 'BBB'); b.sy.cfg.folder = folder; b.sy.check();
  subj(a, 'PAY-1').weather = 'orage'; a.sy.check();
  subj(b, 'PAY-1').weather = 'nuage'; subj(b, 'PAY-2').weather = 'brouillard';
  b.sy.check();
  assert.equal(b.sy.state, 'conflict');
  assert.equal(b.sy.brief().conflict.who, 'A');
  assert.ok(b.sy.brief().conflict.diff.some(x => /sujet/.test(x)), 'résumé des différences : ' + b.sy.brief().conflict.diff);
  assert.equal(subj(b, 'PAY-1').weather, 'nuage', 'rien n’est écrasé tant qu’on n’a pas choisi');
  const r = b.sy.resolve('theirs');
  assert.equal(subj(b, 'PAY-1').weather, 'orage');
  assert.equal(subj(b, 'PAY-2').weather, 'soleil');
  assert.equal(b.sy.state, 'ok');
  assert.equal(b.sy.conflict, null);
  const copy = JSON.parse(fs.readFileSync(path.join(folder, SY.CONFLICT_DIR, r.copy), 'utf8'));
  assert.equal(copy.device.name, 'B');
  assert.equal(copy.state.clients[0].teams[0].subjects.find(s => s.jiraKey === 'PAY-2').weather, 'brouillard', 'la version de B est sauvegardée');
  assert.equal(SY.parseFile(JSON.stringify(copy)) !== null, true);
});

test('conflit : garder la version de ce poste l’envoie dans le dossier et copie l’autre', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  const b = poste('B'); seed(b, 'BBB'); b.sy.cfg.folder = folder; b.sy.check();
  subj(a, 'PAY-1').weather = 'orage'; a.sy.check();
  subj(b, 'PAY-1').weather = 'nuage'; b.sy.check();
  assert.equal(b.sy.state, 'conflict');
  const r = b.sy.resolve('mine');
  assert.equal(readFile(folder).state.clients[0].teams[0].subjects.find(s => s.jiraKey === 'PAY-1').weather, 'nuage');
  assert.equal(readFile(folder).device.name, 'B');
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder, SY.CONFLICT_DIR, r.copy), 'utf8')).device.name, 'A');
  // A reprend ensuite la version de B sans conflit
  a.sy.check();
  assert.equal(subj(a, 'PAY-1').weather, 'nuage');
});

test('premier branchement d’un poste qui a déjà des données face à un fichier existant : conflit à arbitrer', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); subj(a, 'PAY-1').weather = 'orage'; a.sy.cfg.folder = folder; a.sy.check();
  const b = poste('B'); seed(b, 'BBB'); subj(b, 'PAY-1').weather = 'nuage'; b.sy.cfg.folder = folder; b.sy.check();
  assert.equal(b.sy.state, 'conflict');
});

test('un autre poste a écrit entre la lecture et l’écriture : écriture refusée, conflit', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  subj(a, 'PAY-1').weather = 'orage';
  const real = a.sy.readRemote.bind(a.sy);
  let calls = 0;
  a.sy.readRemote = () => {   // entre le contrôle et l'écriture, l'autre poste écrit
    if (++calls === 2) {   // l'autre poste change la même météo autrement : fusion impossible
      const f = readFile(folder); f.rev = 'autre-rev'; f.device = { id: 'z', name: 'Z' };
      f.state.clients[0].teams[0].subjects.find(x => x.jiraKey === 'PAY-1').weather = 'nuage';
      fs.writeFileSync(path.join(folder, SY.FILE_NAME), JSON.stringify(f));
    }
    return real();
  };
  a.sy.check();
  assert.equal(a.sy.state, 'conflict');
  assert.equal(readFile(folder).rev, 'autre-rev', 'le fichier de l’autre poste n’a pas été écrasé');
});

test('fichier du dossier abîmé : mis de côté avant d’être remplacé ; erreur si ce poste est vide', () => {
  const folder = mk('halo-dossier-');
  fs.writeFileSync(path.join(folder, SY.FILE_NAME), '{ pas du json');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  assert.equal(a.sy.state, 'ok');
  assert.ok(SY.parseFile(fs.readFileSync(path.join(folder, SY.FILE_NAME), 'utf8')));
  assert.equal(fs.readdirSync(path.join(folder, SY.CONFLICT_DIR)).filter(n => n.includes('illisible')).length, 1);
  const folder2 = mk('halo-dossier-');
  fs.writeFileSync(path.join(folder2, SY.FILE_NAME), 'abîmé');
  const v = poste('V'); v.sy.cfg.folder = folder2; v.sy.check();
  assert.equal(v.sy.state, 'err');
  assert.equal(fs.readFileSync(path.join(folder2, SY.FILE_NAME), 'utf8'), 'abîmé', 'rien n’est écrasé');
});

test('choix du dossier : chemin complet, hors de Halo ; créé seulement sous OneDrive', () => {
  const od = mk('halo-onedrive-');
  const a = poste('A', null, od);
  assert.throws(() => a.sy.resolveFolder(''), /Indiquez/);
  assert.throws(() => a.sy.resolveFolder('Halo'), /chemin complet/);
  assert.throws(() => a.sy.resolveFolder(path.join(a.dir, 'sync')), /en dehors/);
  assert.throws(() => a.sy.resolveFolder(path.join(a.dir, 'app')), /en dehors/);
  assert.throws(() => a.sy.resolveFolder(path.join(os.tmpdir(), 'halo-inexistant-' + Date.now())), /n’existe pas/);
  const ok = a.sy.resolveFolder(path.join(od, 'Halo'));
  assert.equal(fs.statSync(ok).isDirectory(), true, 'créé sous OneDrive');
  const f = path.join(od, 'fichier.txt'); fs.writeFileSync(f, 'x');
  assert.throws(() => a.sy.resolveFolder(f), /pas un dossier/);
  assert.equal(a.sy.suggestion(), path.join(od, 'Halo'));
});

test('configuration propre au poste : retenue d’un lancement à l’autre, jamais dans le fichier partagé', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA');
  a.sy.configure(folder, 'PC du bureau');
  assert.equal(a.sy.status().deviceName, 'PC du bureau');
  assert.equal(readFile(folder).device.name, 'PC du bureau');
  const again = new SY.Synchro(a.store, a.dir, path.join(a.dir, 'app'), { computer: 'A' });
  assert.equal(again.on, true);
  assert.equal(path.resolve(again.cfg.folder), path.resolve(folder));
  assert.equal(again.cfg.base.rev, readFile(folder).rev);
  assert.ok(!fs.readFileSync(path.join(folder, SY.FILE_NAME), 'utf8').includes(a.dir));
  a.sy.disable();
  assert.equal(a.sy.status().enabled, false);
  assert.equal(a.sy.state, 'off');
});

test('reprise d’une version écartée : devient une modification de ce poste, la version actuelle est sauvegardée', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  const b = poste('B'); seed(b, 'BBB'); b.sy.cfg.folder = folder; b.sy.check();
  subj(a, 'PAY-1').weather = 'orage'; a.sy.check();
  subj(b, 'PAY-1').weather = 'nuage'; b.sy.check();
  const r = b.sy.resolve('theirs');   // la version de B part dans « conflits »
  const list = b.sy.listCopies();
  assert.equal(list.length, 1);
  assert.equal(list[0].device, 'B');
  assert.throws(() => b.sy.restore('../donnees.json'), /invalide/);
  b.sy.restore(r.copy);
  assert.equal(subj(b, 'PAY-1').weather, 'nuage');
  assert.equal(b.sy.listCopies().length, 2, 'l’état d’avant la reprise est sauvegardé aussi');
  b.sy.check();   // devient une modification de B, envoyée au dossier
  assert.equal(readFile(folder).state.clients[0].teams[0].subjects.find(s => s.jiraKey === 'PAY-1').weather, 'nuage');
});

test('résumé des différences : compté par catégorie, vide si identique', () => {
  const a = poste('A'); seed(a, 'AAA');
  const b = poste('B'); seed(b, 'BBB');
  assert.deepEqual(SY.diffSummary(SY.sharedPart(a.store.d), SY.sharedPart(b.store.d)), []);
  subj(b, 'PAY-1').weather = 'orage';
  team(b).actions = [{ id: 'x1', text: 'a', status: 'open' }, { id: 'x2', text: 'b', status: 'open' }];
  team(b).impediments = [{ id: 'i1', text: 'c' }];
  b.store.d.todo.items = [{ id: 't', text: 'x' }];
  const d = SY.diffSummary(SY.sharedPart(a.store.d), SY.sharedPart(b.store.d));
  assert.deepEqual(d, ['1 sujet annoté différemment', '2 actions de rétrospective', '1 impediment', '1 tâche « À faire »']);
});

test('mêmes tickets Jira importés à des instants différents : ni écriture inutile ni conflit', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  const b = poste('B'); seed(b, 'BBB');
  assert.notEqual(subj(a, 'PAY-1').createdAt, subj(b, 'PAY-1').createdAt, 'le cas testé : horodatages différents');
  b.sy.cfg.folder = folder; b.sy.check();
  assert.equal(b.sy.state, 'ok');
  assert.equal(b.sy.conflict, null);
  // Titre renommé dans Jira : chaque poste note le changement dans l'historique à son heure
  const rename = (p, at) => { L.applySync(team(p), 'https://x.atlassian.net', team(p).sprint, [{ key: 'PAY-1', summary: 'Paiement 3DS', status: 'En cours', type: 'Story' }, { key: 'PAY-2', summary: 'Avis', status: 'À faire', type: 'Story' }], at); };
  rename(a, '2026-11-10T08:00:00.000Z'); rename(b, '2026-11-10T08:00:09.500Z');
  a.sy.check(); b.sy.check();
  assert.equal(b.sy.state, 'ok', 'historique daté différemment : pas de conflit');
});

test('un vrai changement reste détecté malgré la comparaison tolérante', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  const rev = readFile(folder).rev;
  subj(a, 'PAY-1').weatherComment = 'nouveau commentaire';
  a.sy.check();
  assert.notEqual(readFile(folder).rev, rev);
  subj(a, 'PAY-1').history.push({ at: 'x', field: 'responsable', from: 'a', to: 'b' });
  const rev2 = readFile(folder).rev;
  a.sy.check();
  assert.notEqual(readFile(folder).rev, rev2, 'une ligne d’historique de plus est un changement');
});

/* ----------------------------- fusion à trois voies ----------------------------- */

const syncAll = (...ps) => { for (let i = 0; i < 3; i++) for (const p of ps) p.sy.check(); };
const trio = () => {   // deux postes d'accord sur une même version commune
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  const b = poste('B'); seed(b, 'BBB'); b.sy.cfg.folder = folder; b.sy.check();
  return { folder, a, b };
};

test('merge3 : un seul côté a changé, listes à identifiant fusionnées élément par élément, suppression des deux côtés', () => {
  const m = (b, l, r) => { const c = []; const v = SY.merge3(b, l, r, '', c); return { v, c }; };
  assert.deepEqual(m({ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 3 }), { v: { x: 2, y: 3 }, c: [] });
  const base = [{ id: 'a', n: 1 }, { id: 'b', n: 1 }, { id: 'c', n: 1 }];
  const r = m(base, [{ id: 'a', n: 2 }, { id: 'b', n: 1 }, { id: 'c', n: 1 }, { id: 'l', n: 1 }], [{ id: 'a', n: 1 }, { id: 'b', n: 5 }, { id: 'r', n: 1 }]);
  assert.deepEqual(r.v.map(x => x.id + x.n), ['a2', 'b5', 'r1', 'l1'], 'a modifié ici, b modifié là, c supprimé là, r et l ajoutés');
  assert.deepEqual(r.c, []);
  assert.deepEqual(m(base, base.slice(0, 2), base.slice(0, 2)).v.map(x => x.id), ['a', 'b'], 'même suppression des deux côtés');
});

test('merge3 : même champ modifié différemment, ou élément supprimé d’un côté et modifié de l’autre : conflit', () => {
  const c1 = []; SY.merge3({ x: 1 }, { x: 2 }, { x: 3 }, '', c1);
  assert.deepEqual(c1, ['/x']);
  const c2 = []; SY.merge3([{ id: 'a', n: 1 }], [], [{ id: 'a', n: 2 }], '/subjects', c2);
  assert.deepEqual(c2, ['/subjects/a'], 'on ne perd pas une modification en silence');
  const c3 = []; SY.merge3({ t: 'x' }, { t: 'y' }, { t: 'y' }, '', c3);
  assert.deepEqual(c3, [], 'même changement des deux côtés : pas de conflit');
});

test('merge3 : listes sans identifiant qui ne font que s’allonger (historique, commentaires) : réunies sans doublon', () => {
  const c = [];
  const v = SY.merge3({ h: [{ a: 1 }] }, { h: [{ a: 1 }, { a: 2 }, { a: 4 }] }, { h: [{ a: 1 }, { a: 3 }, { a: 4 }] }, '', c);
  assert.deepEqual(v.h, [{ a: 1 }, { a: 3 }, { a: 4 }, { a: 2 }]);
  assert.deepEqual(c, []);
  const c2 = []; SY.merge3({ h: [1, 2] }, { h: [1, 9] }, { h: [1, 2, 3] }, '', c2);
  assert.deepEqual(c2, ['/h'], 'une liste modifiée autrement qu’en la prolongeant : conflit');
});

test('modifications de deux postes sur des éléments différents : fusionnées sans conflit, les deux postes convergent', () => {
  const { folder, a, b } = trio();
  team(a).members.push({ id: 'm2', name: 'Sam', active: true }); a.store.d.todo.items.push({ id: 'td1', text: 'Relancer le PO', due: '', week: false, key: '', done: '', created: '2026-11-09' });
  subj(b, 'PAY-1').weather = 'orage'; team(b).actions = [{ id: 'ac1', text: 'Relire les PR', owner: '', due: '', status: 'open', sprintId: 42, sprintName: 'Sprint 42', createdAt: 'x', closedAt: '', note: '' }];
  a.sy.check();                // A écrit
  b.sy.check();                // B a aussi modifié : fusion, puis écrit le résultat
  assert.equal(b.sy.state, 'ok');
  assert.equal(b.sy.conflict, null);
  assert.equal(team(b).members.length, 2, 'le membre de A est arrivé chez B');
  assert.equal(subj(b, 'PAY-1').weather, 'orage', 'la météo de B est conservée');
  syncAll(a, b);
  assert.equal(team(a).actions.length, 1, 'l’action de B est arrivée chez A');
  assert.equal(subj(a, 'PAY-1').weather, 'orage');
  assert.equal(a.store.d.todo.items.length, 1);
  assert.equal(SY.hashOf(SY.sharedPart(a.store.d)), SY.hashOf(SY.sharedPart(b.store.d)), 'convergence');
  assert.equal(a.sy.state, 'ok');
  assert.equal(readFile(folder).device.name, 'B', 'B a écrit la version fusionnée');
});

test('changement de jour sur un poste pendant que l’autre saisit : pas de conflit', () => {
  const { a, b } = trio();
  const roll = p => { team(p).daily = { date: '2026-11-10', personal: {}, absent: {}, keyPoints: '' }; };
  roll(a); roll(b);                                     // le changement de jour est le même des deux côtés
  subj(a, 'PAY-1').dailyObjective = 'Finir le paiement';   // A saisit en plus
  b.sy.check();                                          // B (qui n'a fait que le changement de jour) écrit
  a.sy.check();
  assert.equal(a.sy.state, 'ok');
  assert.equal(subj(a, 'PAY-1').dailyObjective, 'Finir le paiement');
  syncAll(a, b);
  assert.equal(subj(b, 'PAY-1').dailyObjective, 'Finir le paiement');
  assert.equal(team(b).daily.date, '2026-11-10');
});

test('même champ modifié des deux côtés : conflit, rien n’est fusionné de force', () => {
  const { a, b } = trio();
  subj(a, 'PAY-1').weather = 'orage'; subj(a, 'PAY-2').weather = 'nuage'; a.sy.check();
  subj(b, 'PAY-1').weather = 'brouillard'; b.sy.check();
  assert.equal(b.sy.state, 'conflict');
  assert.equal(subj(b, 'PAY-1').weather, 'brouillard');
  assert.equal(subj(b, 'PAY-2').weather, 'soleil', 'pas de fusion partielle');
});

test('élément supprimé sur un poste et modifié sur l’autre : conflit', () => {
  const { a, b } = trio();
  team(a).members = []; a.sy.check();
  team(b).members[0].name = 'Léa Martin'; b.sy.check();
  assert.equal(b.sy.state, 'conflict');
});

test('les données propres à chaque poste survivent à une fusion', () => {
  const { a, b } = trio();
  team(a).members.push({ id: 'm2', name: 'Sam', active: true }); a.sy.check();
  subj(b, 'PAY-1').weather = 'orage'; subj(b, 'PAY-1').jiraStatus = 'Terminé(e)'; team(b).lastSync = 'B-sync';
  b.sy.check();
  assert.equal(b.sy.state, 'ok');
  assert.equal(subj(b, 'PAY-1').jiraStatus, 'Terminé(e)');
  assert.equal(team(b).lastSync, 'B-sync');
  assert.equal(b.store.d.clients[0].tokenEnc, 'BBB');
  assert.equal(b.store.d.passwordHash, 'h-B');
  assert.equal(team(b).members.length, 2);
});

test('la version commune est conservée à part, propre au poste', () => {
  const { a } = trio();
  const base = JSON.parse(fs.readFileSync(path.join(a.dir, 'synchro-base.json'), 'utf8'));
  assert.equal(base.rev, a.sy.cfg.base.rev);
  assert.ok(!JSON.stringify(base).includes('AAA'));
});

test('fichier écrit par une version plus récente de Halo : ni repris ni écrasé, message clair', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  const f = readFile(folder); f.version = 99; fs.writeFileSync(path.join(folder, SY.FILE_NAME), JSON.stringify(f));
  subj(a, 'PAY-1').weather = 'orage';
  a.sy.check();
  assert.equal(a.sy.state, 'err');
  assert.match(a.sy.msg, /plus récente de Halo/);
  assert.equal(readFile(folder).version, 99, 'rien n’est écrasé');
});

/* ----------------------------- journal ----------------------------- */

const kinds = p => p.sy.journal(500).events.map(e => `${e.device}:${e.kind}`).reverse();

test('journal : un fichier par poste, envoi / reprise / fusion consignés, lisibles depuis chaque poste', () => {
  const { folder, a, b } = trio();
  team(a).members.push({ id: 'm2', name: 'Sam', active: true });
  subj(b, 'PAY-1').weather = 'orage';
  a.sy.check();
  b.sy.check();   // fusion puis envoi
  a.sy.check();   // reprise
  const files = fs.readdirSync(path.join(folder, SY.JOURNAL_DIR)).sort();
  assert.equal(files.length, 2, 'un fichier par poste : ' + files);
  const j = a.sy.journal(500);
  assert.equal(j.enabled, true);
  const ks = kinds(a);
  assert.ok(ks.includes('B:fusion') && ks.includes('A:reprise'), ks.join(' '));
  const fusion = j.events.find(e => e.kind === 'fusion');
  assert.equal(fusion.peer, 'A');
  assert.ok(fusion.detail.some(x => /membre/.test(x)), 'résumé : ' + fusion.detail);
  assert.deepEqual(kinds(b), ks, 'même journal vu depuis chaque poste');
  assert.equal(j.events[0].at >= j.events.at(-1).at, true, 'du plus récent au plus ancien');
});

test('journal : envois rapprochés regroupés en une ligne, résumé depuis le début de la série', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  subj(a, 'PAY-1').weather = 'orage'; a.sy.check();
  team(a).members.push({ id: 'm2', name: 'Sam', active: true }); a.sy.check();
  const sends = a.sy.journal(500).events.filter(e => e.kind === 'envoi');
  assert.equal(sends.length, 2, 'le premier envoi, puis une seule ligne pour la série');
  assert.ok(sends[0].detail.some(x => /sujet/.test(x)) && sends[0].detail.some(x => /membre/.test(x)), 'résumé cumulé : ' + sends[0].detail);
  a.sy.jSend.at -= 20 * 60000;   // plus de 15 minutes après : nouvelle ligne
  subj(a, 'PAY-2').weather = 'nuage'; a.sy.check();
  assert.equal(a.sy.journal(500).events.filter(e => e.kind === 'envoi').length, 3);
});

test('journal : conflit et résolution consignés, sans donnée nominative', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder; a.sy.check();
  const b = poste('B'); seed(b, 'BBB'); b.sy.cfg.folder = folder; b.sy.check();
  subj(a, 'PAY-1').weather = 'orage'; a.sy.check();
  subj(b, 'PAY-1').weather = 'nuage'; b.sy.check();
  b.sy.check();   // contrôle répété pendant le conflit : une seule ligne
  b.sy.resolve('mine');
  const ks = kinds(b).filter(k => k.startsWith('B:'));
  assert.equal(ks.filter(k => k === 'B:conflit').length, 1);
  assert.ok(ks.includes('B:resolution') && ks.at(-1) === 'B:envoi', ks.join(' '));
  const raw = fs.readdirSync(path.join(folder, SY.JOURNAL_DIR)).map(n => fs.readFileSync(path.join(folder, SY.JOURNAL_DIR, n), 'utf8')).join('');
  for (const secret of ['Léa', 'orage', 'nuage', 'AAA', 'BBB']) assert.ok(!raw.includes(secret), secret);
});

test('journal : purge à 30 jours, fichier illisible ignoré, synchronisation désactivée', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder;
  const old = new Date(Date.now() - 40 * 86400000).toISOString();
  fs.mkdirSync(path.join(folder, SY.JOURNAL_DIR), { recursive: true });
  fs.writeFileSync(a.sy.journalFile(), JSON.stringify({ app: 'halo', kind: 'journal', device: a.sy.device(), events: [{ at: old, kind: 'envoi', detail: [] }] }));
  fs.writeFileSync(path.join(folder, SY.JOURNAL_DIR, 'abime.json'), '{pas du json');
  a.sy.check();
  const j = a.sy.journal(500);
  assert.equal(j.events.length, 1);
  assert.ok(j.events[0].at > old, 'l’événement de plus de 30 jours est purgé');
  assert.deepEqual(poste('C').sy.journal(), { enabled: false, events: [] });
});

test('journal : une erreur d’écriture n’interrompt pas la synchronisation', () => {
  const folder = mk('halo-dossier-');
  const a = poste('A'); seed(a, 'AAA'); a.sy.cfg.folder = folder;
  fs.writeFileSync(path.join(folder, SY.JOURNAL_DIR), 'un fichier à la place du dossier');
  a.sy.check();
  assert.equal(a.sy.state, 'ok');
  assert.ok(fs.existsSync(path.join(folder, SY.FILE_NAME)));
});
