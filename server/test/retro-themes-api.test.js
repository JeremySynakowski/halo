'use strict';
// Routes des thèmes de la rétrospective sur un vrai serveur Halo (dossier de données temporaire) et un faux Jira.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const MockJira = require('./helpers/mock-jira');
const { startHalo, client } = require('./helpers/halo-process');

test('routes des thèmes : catalogue de l\'équipe, thèmes de séance, suggestion et élagage', async t => {
  const jira = await MockJira.start();
  const halo = await startHalo();
  t.after(async () => { await halo.stop(); await jira.close(); fs.rmSync(halo.dir, { recursive: true, force: true }); });
  const api = client(halo.url);
  const created = await api('POST', '/clients', { name: 'Client Test', jiraUrl: jira.url, email: 'sam@example.com', token: 'jeton-de-test-1234' });
  const boards = await api('GET', `/clients/${created.id}/boards`);
  await api('POST', `/clients/${created.id}/teams`, { boardId: boards[0].id, boardName: boards[0].name });

  await t.test('catalogue : ajout, doublon refusé, masquage, suppression d\'un intégré refusée', async () => {
    const { themes } = await api('GET', '/retro/themes');
    assert.ok(themes.length >= 20);
    const mine = await api('POST', '/retro/themes', { name: 'Onboarding' });
    await assert.rejects(api('POST', '/retro/themes', { name: 'onboarding' }), /existe déjà/);
    await api('PUT', `/retro/themes/${themes[0].id}`, { hidden: true });
    assert.equal((await api('GET', '/retro/themes')).themes.find(x => x.id === themes[0].id).hidden, true);
    await assert.rejects(api('DELETE', `/retro/themes/${themes[0].id}`), /introuvable/);
    await api('DELETE', `/retro/themes/${mine.id}`);
  });

  let sid, c1;
  await t.test('thèmes de séance : création, rangement, renommage, suppression', async () => {
    const s = await api('POST', '/retro/sessions', { name: 'R', steps: [
      { id: 'c1', kind: 'postits', title: 'Collecte', columns: [{ label: 'A' }] }, { id: 'g1', kind: 'group', title: 'Regrouper', source: 'c1' }] });
    sid = s.id; c1 = s.steps[0].id;
    const th = await api('POST', `/retro/sessions/${sid}/themes`, { stepId: c1, name: 'Réunions' });
    const n1 = await api('POST', `/retro/sessions/${sid}/notes`, { stepId: c1, text: 'Trop de réunions inutiles' });
    const n2 = await api('POST', `/retro/sessions/${sid}/notes`, { stepId: c1, text: 'Les réunions durent trop' });
    await api('PUT', `/retro/sessions/${sid}/notes/${n1.id}`, { theme: th.id });
    await api('PUT', `/retro/sessions/${sid}/notes/${n2.id}`, { theme: th.id });
    assert.equal((await api('PUT', `/retro/sessions/${sid}/themes/${th.id}`, { name: 'Rituels' })).name, 'Rituels');
    const sug = await api('POST', `/retro/sessions/${sid}/themes/${th.id}/suggest`);
    assert.equal(sug.from, 'liste');
    assert.equal(sug.name, 'Réunions');
    const empty = await api('POST', `/retro/sessions/${sid}/themes`, { stepId: c1, name: 'Vide' });
    assert.deepEqual(await api('POST', `/retro/sessions/${sid}/themes/${empty.id}/suggest`), {});
    assert.deepEqual(await api('POST', `/retro/sessions/${sid}/themes/prune`), { removed: 1 });
    await api('DELETE', `/retro/sessions/${sid}/themes/${th.id}`);
    const back = (await api('GET', `/retro/sessions?sprintId=0`)).find(x => x.id === sid);
    assert.ok(back.notes.every(n => n.theme === ''));
    await assert.rejects(api('DELETE', `/retro/sessions/${sid}/themes/${th.id}`), /introuvable/);
  });

  await t.test('séance inconnue → 404', async () => {
    await assert.rejects(api('POST', '/retro/sessions/inconnue/themes', { stepId: 'x', name: 'A' }), /introuvable/i);
  });
});
