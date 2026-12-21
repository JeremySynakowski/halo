'use strict';
// Champ des story points : détection indépendante de la langue, choix à la main dans le profil client.
const test = require('node:test');
const assert = require('node:assert/strict');
const { JiraClient } = require('../jira');
const DoubleJira = require('./helpers/double-jira');
const { startHaloMemoire } = require('./helpers/halo-memoire');

const num = (id, name, custom = 'com.atlassian.jira.plugin.system.customfieldtypes:float') => ({ id, name, custom: true, schema: { type: 'number', custom } });
const client = () => new JiraClient('https://x.atlassian.net', 'sam@example.com', 'jeton');

test('détection : type interne du champ, noms exacts, noms français, sinon rien', () => {
  const j = client();
  assert.equal(j.detectPointsField([num('customfield_1', 'Autre'), num('customfield_2', 'Estimation', 'com.pyxis.greenhopper.jira:jsw-story-points')]), 'customfield_2', 'type interne, quel que soit le nom');
  assert.equal(j.detectPointsField([num('customfield_3', 'Story Points')]), 'customfield_3');
  assert.equal(j.detectPointsField([{ id: 'customfield_4', name: 'Story point estimate', custom: true }]), 'customfield_4', 'nom exact sans schéma');
  assert.equal(j.detectPointsField([num('customfield_5', 'Estimation en story points')]), 'customfield_5', 'nom approchant');
  assert.equal(j.detectPointsField([num('customfield_6', 'Points d\'histoire')]), 'customfield_6', 'nom français');
  assert.equal(j.detectPointsField([num('customfield_7', 'Budget')]), '');
  assert.equal(j.detectPointsField([{ id: 'estimation', name: 'Estimation', custom: false }]), '', 'champ système ignoré');
  assert.equal(j.detectPointsField(null), '');
  assert.equal(j.detectPointsField([num('customfield_10016', 'Story point estimate', 'com.pyxis.greenhopper.jira:jsw-story-points'), num('customfield_10026', 'Story Points')]), 'customfield_10016,customfield_10026', 'deux champs : les deux sont lus');
});

test('storyPoints : le premier champ renseigné gagne (deux champs d\'estimation selon le projet)', () => {
  const { storyPoints } = require('../jira/transformation');
  assert.equal(storyPoints({ customfield_10016: null, customfield_10026: 5 }, 'customfield_10016,customfield_10026'), 5);
  assert.equal(storyPoints({ customfield_10016: 3, customfield_10026: 5 }, 'customfield_10016,customfield_10026'), 3);
  assert.equal(storyPoints({ customfield_10026: 5 }, 'customfield_10016'), null);
  assert.equal(storyPoints({}, ''), null);
});

test('pointsField : le champ choisi dans le profil prime sur la détection, sans lire les champs', async () => {
  const j = client();
  let lus = 0;
  j.get = async () => { lus++; return [num('customfield_1', 'Story Points')]; };
  assert.equal(await j.pointsField(), 'customfield_1');
  const k = client();
  k.get = async () => { lus++; return []; };
  k.pointsOverride = 'customfield_9';
  const avant = lus;
  assert.equal(await k.pointsField(), 'customfield_9');
  assert.equal(lus, avant);
});

test('numberFields : champs nombre seulement, le champ détecté est marqué', async () => {
  const j = client();
  j.get = async () => [num('customfield_1', 'Budget'), num('customfield_2', 'Story Points'), { id: 'customfield_3', name: 'Texte', custom: true, schema: { type: 'string' } }];
  assert.deepEqual(await j.numberFields(), [{ id: 'customfield_1', name: 'Budget', auto: false }, { id: 'customfield_2', name: 'Story Points', auto: true }]);
});

test('profil client : champ de points réglable, validé, vélocités recalculées, liste proposée', async t => {
  const jira = new DoubleJira({ boards: [{ id: 1, name: 'Board', type: 'scrum' }], sprints: [{ id: 9, name: 'Sprint 9', state: 'active', start: '2026-11-23', end: '2026-12-04', goal: '', closedOn: '' }],
    issues: { 9: [] }, points: { 9: 7 }, numberFields: [{ id: 'customfield_10016', name: 'Estimation', auto: false }] });
  const halo = await startHaloMemoire(jira);
  t.after(() => halo.stop());
  const c = await halo.api('POST', '/clients', { name: 'C', jiraUrl: 'https://x.atlassian.net', email: 'sam@example.com', token: 'jeton' });
  const team = await halo.api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'Board' });
  await halo.api('POST', `/teams/${team.id}/activate`); await halo.api('POST', '/sync');
  assert.equal((await halo.api('GET', '/state')).active.sprintVelocities[9], 7);
  const liste = await halo.api('GET', `/clients/${c.id}/points-fields`);
  assert.deepEqual(liste, { current: '', fields: [{ id: 'customfield_10016', name: 'Estimation', auto: false }] });
  await assert.rejects(halo.api('PUT', `/clients/${c.id}`, { pointsField: 'x; DROP' }), /invalide/);
  const r = await halo.api('PUT', `/clients/${c.id}`, { pointsField: 'customfield_10016' });
  assert.equal(r.pointsField, 'customfield_10016');
  assert.deepEqual((await halo.api('GET', '/state')).active.sprintVelocities, {}, 'calculées avec un autre champ : effacées');
  assert.equal((await halo.api('PUT', `/clients/${c.id}`, { name: 'C2' })).pointsField, 'customfield_10016', 'inchangé si absent de la requête');
  assert.equal((await halo.api('PUT', `/clients/${c.id}`, { pointsField: '' })).pointsField, '', 'vide : retour à la détection');
});
