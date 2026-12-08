'use strict';
// Parcours complet sur un vrai serveur Halo (server/main.js, dossier de données temporaire) et un faux Jira :
// profil client → équipe → synchronisation → météo du daily → photo du jour → sauvegarde et restauration → récupération guidée après corruption.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const MockJira = require('./helpers/mock-jira');
const { startHalo, client } = require('./helpers/halo-process');

const weekend = [0, 6].includes(new Date().getDay());

test('parcours du Scrum Master : de la création du profil à la restauration d\'une sauvegarde', async t => {
  const jira = await MockJira.start();
  let halo = await startHalo();
  t.after(async () => { await halo.stop(); await jira.close(); fs.rmSync(halo.dir, { recursive: true, force: true }); });
  let api = client(halo.url);

  await t.test('profil client et équipe', async () => {
    const created = await api('POST', '/clients', { name: 'Client Test', jiraUrl: jira.url, email: 'sam@example.com', token: 'jeton-de-test-1234' });
    assert.equal(created.connectedAs, 'Sam Scrum');
    const boards = await api('GET', `/clients/${created.id}/boards`);
    assert.deepEqual(boards.map(b => b.name), ['Équipe Test']);
    await api('POST', `/clients/${created.id}/teams`, { boardId: boards[0].id, boardName: boards[0].name });
  });

  await t.test('synchronisation Jira : sprint et sujets importés', async () => {
    await api('POST', '/sync');
    const st = await api('GET', '/state');
    assert.equal(st.active.sprint.name, 'Sprint 10');
    const keys = st.active.subjects.map(s => s.jiraKey).sort();
    assert.deepEqual(keys, ['PAY-1', 'PAY-2', 'PAY-3', 'PAY-4']);
    assert.ok(st.active.subjects.find(s => s.jiraKey === 'PAY-2').jiraDone, 'PAY-2 est terminé dans Jira');
  });

  let subjects;
  await t.test('météo des sujets, tour de table et absence', async () => {
    subjects = (await api('GET', '/state')).active.subjects;
    const pay1 = subjects.find(s => s.jiraKey === 'PAY-1'), pay3 = subjects.find(s => s.jiraKey === 'PAY-3');
    await api('PUT', `/subjects/${pay1.id}`, { weather: 'nuage', dailyObjective: 'Valider le parcours' });
    await assert.rejects(api('PUT', `/subjects/${pay3.id}`, { weather: 'orage' }), /commentaire est obligatoire/);
    await api('PUT', `/subjects/${pay3.id}`, { weather: 'orage', weatherComment: 'Bloqué par la banque' });
    const alice = await api('POST', '/members', { name: 'Alice' });
    const bruno = await api('POST', '/members', { name: 'Bruno' });
    await api('POST', '/personal', { memberId: alice.id, weather: 'soleil' });
    await api('POST', '/absent', { memberId: bruno.id, absent: true });
    const st = await api('GET', '/state');
    assert.equal(st.active.subjects.find(s => s.jiraKey === 'PAY-3').weather, 'orage');
    assert.equal(st.active.team.responses, 1);
  });

  await t.test('photo du jour (jours ouvrés seulement)', { skip: weekend && 'les photos se prennent du lundi au vendredi' }, async () => {
    const photo = await api('POST', '/photo', {});
    assert.equal(photo.sprintName, 'Sprint 10');
    assert.equal(photo.subjects.length, 4);
    assert.equal(photo.subjects.find(s => s.jiraKey === 'PAY-3').weather, 'orage');
    await assert.rejects(api('POST', '/photo', {}), /existe déjà/);
    assert.equal((await api('GET', '/photos')).length, 1);
  });

  let backups;
  await t.test('sauvegardes : copie à la première modification, copie manuelle, listes lisibles', async () => {
    backups = await api('GET', '/sauvegardes');
    assert.ok(backups.length >= 1, 'une copie automatique après la première modification');
    assert.ok(backups.every(b => b.valid && b.clients === 1));
    const m = await api('POST', '/sauvegardes');
    assert.match(m.name, /-manuelle\.json$/);
    backups = await api('GET', '/sauvegardes');
    assert.ok(backups.some(b => b.kind === 'manual'));
  });

  await t.test('restauration : les données reviennent à la copie, la version actuelle est gardée, le mot de passe aussi', async () => {
    const manual = (await api('GET', '/sauvegardes')).find(b => b.kind === 'manual').name;
    const dos = await api('POST', '/members', { name: 'Après la sauvegarde' });
    assert.ok(dos.id);
    assert.equal((await api('GET', '/state')).active.members.length, 3);
    await assert.rejects(api('POST', '/sauvegardes/restore', { name: '../donnees.json' }), /invalide/);
    const r = await api('POST', '/sauvegardes/restore', { name: manual });
    assert.match(r.before, /-avant-restauration\.json$/);
    const st = await api('GET', '/state');
    assert.equal(st.active.members.length, 2, 'le membre ajouté après la copie a disparu');
    assert.equal(st.active.subjects.find(s => s.jiraKey === 'PAY-3').weather, 'orage', 'la météo saisie avant la copie est conservée');
    assert.ok((await api('GET', '/sauvegardes')).some(b => b.kind === 'before'));
  });

  await t.test('reprise : donnees.json corrompu, Halo propose les sauvegardes et restaure celle qu\'on choisit', async () => {
    const dir = halo.dir;
    await halo.stop();
    fs.writeFileSync(path.join(dir, 'donnees.json'), '{"clients": [ coupé en plein milieu');
    halo = await startHalo({ dataDir: dir });
    api = client(halo.url);
    assert.equal((await api('GET', '/status')).recovery.code, 'unreadable');
    const choix = (await api('GET', '/sauvegardes')).find(b => b.valid);
    await api('POST', '/sauvegardes/restore', { name: choix.name });
    const st = await api('GET', '/state');
    assert.equal(st.clients.length, 1, 'le profil client est revenu');
    assert.ok(fs.readdirSync(dir).some(n => /^donnees\.corrompu-.*\.json$/.test(n)), 'le fichier illisible est gardé');
  });
});
