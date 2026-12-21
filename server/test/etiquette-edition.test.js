'use strict';
// Équipe par étiquette (#166) : modification du nom et de l'étiquette, aperçu, invalidation de la vélocité, suggestions, projet des actions.
const test = require('node:test');
const assert = require('node:assert/strict');
const DoubleJira = require('./helpers/double-jira');
const { startHaloMemoire } = require('./helpers/halo-memoire');

const ticket = (key, labels, extra = {}) => ({ key, type: 'Story', summary: key, status: 'En cours', statusCategory: 'indeterminate', parent: '', flagged: false, labels,
  epic: null, statusSince: '', startedAt: '', transitions: [], done: false, assignee: '', dueDate: '', closedAt: '', points: 3, ...extra });
const fini = (key, labels, points) => ticket(key, labels, { done: true, status: 'Terminé', statusCategory: 'done', closedAt: '2026-11-30', points });

async function monde(t, data = {}) {
  const jira = new DoubleJira({ boards: [{ id: 1, name: 'Board commun', type: 'scrum' }],
    sprints: [{ id: 9, name: 'Sprint 9', state: 'closed', start: '2026-11-23', end: '2026-12-04', goal: '', closedOn: '2026-12-04' },
      { id: 10, name: 'Sprint 10', state: 'active', start: '2026-12-07', end: '2026-12-18', goal: 'But', closedOn: '' }],
    issues: { 10: [ticket('PAY-1', ['alpha']), ticket('PAY-2', ['beta']), ticket('PAY-3', ['alpha', 'beta']), ticket('PAY-4', [])], 9: [fini('PAY-0', ['alpha'], 5), fini('PAY-00', ['beta'], 8)] },
    points: { 9: 13 }, ...data });
  const halo = await startHaloMemoire(jira);
  t.after(() => halo.stop());
  const c = await halo.api('POST', '/clients', { name: 'C', jiraUrl: 'https://x.atlassian.net', email: 'sam@example.com', token: 'jeton' });
  const equipe = (label, name) => halo.api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'Board commun', ...(label ? { label } : {}), ...(name ? { name } : {}) });
  const etat = async id => { await halo.api('POST', `/teams/${id}/activate`); return (await halo.api('GET', '/state')).active; };
  const cles = a => a.subjects.filter(s => s.status !== 'hors_sprint').map(s => s.jiraKey).sort();
  return { jira, halo, c, equipe, etat, cles };
}

test('nom d\'affichage : modifiable, remis au nom du board si vidé, unique dans le client', async t => {
  const { halo, equipe, etat } = await monde(t);
  const a = await equipe('alpha', 'Alpha'), b = await equipe('beta', 'Bêta');
  await halo.api('PUT', `/teams/${a.id}`, { name: '  Alpha DevOps ' });
  assert.equal((await etat(a.id)).teamInfo.name, 'Alpha DevOps');
  await assert.rejects(halo.api('PUT', `/teams/${b.id}`, { name: 'alpha devops' }), /déjà celui d'une autre équipe/);
  await assert.rejects(halo.api('PUT', `/teams/${b.id}`, { name: 'x'.repeat(121) }), /Nom trop long/);
  await halo.api('PUT', `/teams/${a.id}`, { name: '' });
  assert.equal((await etat(a.id)).teamInfo.name, 'Board commun');
});

test('étiquette : validation, unicité (casse ignorée), non retirable, aucun changement si refusée', async t => {
  const { halo, equipe, etat } = await monde(t);
  await equipe('alpha', 'Alpha'); const b = await equipe('beta', 'Bêta');
  await assert.rejects(halo.api('PUT', `/teams/${b.id}`, { label: 'a b' }), /ne doit pas contenir d'espace/);
  await assert.rejects(halo.api('PUT', `/teams/${b.id}`, { label: 'ALPHA' }), /déjà utilisée par l'équipe « Alpha »/);
  await assert.rejects(halo.api('PUT', `/teams/${b.id}`, { label: '' }), /ne peut pas être retirée/);
  await assert.rejects(halo.api('PUT', `/teams/${b.id}`, { name: 'Zèbre', label: 'x'.repeat(300) }), /trop longue/);
  const e = await etat(b.id);
  assert.deepEqual([e.teamInfo.label, e.teamInfo.name], ['beta', 'Bêta'], 'rien n\'a été modifié par les requêtes refusées');
  const r = await halo.api('PUT', `/teams/${b.id}`, { label: 'gamma' });
  assert.equal(r.label, 'gamma');
});

test('poser une étiquette sur une équipe existante : aperçu, cache de vélocité invalidé, resynchronisation', async t => {
  const { jira, halo, equipe, etat, cles } = await monde(t);
  const x = await equipe('');
  await halo.api('POST', `/teams/${x.id}/activate`); await halo.api('POST', '/sync');
  assert.deepEqual(cles(await etat(x.id)), ['PAY-1', 'PAY-2', 'PAY-3', 'PAY-4']);
  assert.equal((await etat(x.id)).sprintVelocities[9], 13, 'calculée sans filtre');
  // Aperçu : rien n'est modifié.
  const p = await halo.api('POST', `/teams/${x.id}/label-preview`, { label: 'Alpha' });
  assert.deepEqual([p.kept, p.removed, p.added], [['PAY-1', 'PAY-3'], ['PAY-2', 'PAY-4'], []]);
  assert.equal((await etat(x.id)).teamInfo.label, '');
  assert.equal((await etat(x.id)).sprintVelocities[9], 13);
  const queries = jira.queries.length;
  // Application : étiquette posée, passé recalculé avec le filtre, tickets resynchronisés.
  const r = await halo.api('PUT', `/teams/${x.id}`, { label: 'alpha' });
  assert.equal(r.resynced, true);
  assert.ok(jira.queries.length > queries, 'Jira relu');
  const e = await etat(x.id);
  assert.equal(e.sprintVelocities[9], 5, 'la vélocité en cache (13) a été recalculée : seuls les 5 points d\'alpha');
  assert.deepEqual(cles(e), ['PAY-1', 'PAY-3']);
});

test('aperçu : tickets ajoutés, sujets absents de la lecture ignorés, étiquette refusée comme à la modification', async t => {
  const { halo, equipe } = await monde(t);
  const a = await equipe('alpha', 'Alpha'), b = await equipe('zeta', 'Zeta');
  await halo.api('POST', `/teams/${a.id}/activate`); await halo.api('POST', '/sync');
  const p = await halo.api('POST', `/teams/${a.id}/label-preview`, { label: 'beta-et-co' });
  assert.deepEqual([p.kept, p.removed, p.added], [[], ['PAY-1', 'PAY-3'], []]);
  const q = await halo.api('POST', `/teams/${a.id}/label-preview`, { label: 'beta' });
  assert.deepEqual([q.kept, q.removed, q.added], [['PAY-3'], ['PAY-1'], ['PAY-2']]);
  await assert.rejects(halo.api('POST', `/teams/${b.id}/label-preview`, { label: 'ALPHA' }), /déjà utilisée/);
  await assert.rejects(halo.api('POST', `/teams/${b.id}/label-preview`, { label: '' }), /Saisissez l'étiquette/);
});

test('changer seulement la casse de l\'étiquette ne vide pas le cache ; un échec Jira n\'annule pas la modification', async t => {
  const { jira, halo, equipe, etat } = await monde(t);
  const a = await equipe('alpha');
  await halo.api('POST', `/teams/${a.id}/activate`); await halo.api('POST', '/sync');
  const avant = jira.queries.length;
  const r = await halo.api('PUT', `/teams/${a.id}`, { label: 'Alpha' });
  assert.equal(r.resynced, false);
  assert.equal(jira.queries.length, avant, 'aucune resynchronisation');
  assert.equal((await etat(a.id)).sprintVelocities[9], 5);
  jira.denyLabel = true;
  const r2 = await halo.api('PUT', `/teams/${a.id}`, { label: 'delta' });
  assert.equal(r2.resynced, false);
  assert.match(r2.syncError, /refuse la recherche par étiquette/);
  assert.equal((await etat(a.id)).teamInfo.label, 'delta');
});

test('suggestions : étiquettes les plus fréquentes du sprint actif, hors celles déjà prises', async t => {
  const { halo, c, equipe } = await monde(t);
  const s = await halo.api('GET', `/clients/${c.id}/labels?board=1`);
  assert.deepEqual(s, [{ label: 'alpha', count: 2 }, { label: 'beta', count: 2 }]);
  await equipe('alpha');
  assert.deepEqual(await halo.api('GET', `/clients/${c.id}/labels?board=1`), [{ label: 'beta', count: 2 }]);
  await assert.rejects(halo.api('GET', `/clients/${c.id}/labels`), /Choisissez un board/);
});

test('projet des actions : board multi-projets, le premier ne suffit plus ; renseigné, l\'action est créée dans ce projet', async t => {
  const { jira, halo, equipe } = await monde(t, { projects: ['BT', 'DGEF'] });
  const a = await equipe('alpha');
  await halo.api('POST', `/teams/${a.id}/activate`);
  const act = await halo.api('POST', '/actions', { text: 'Corriger le pipeline' });
  await assert.rejects(halo.api('POST', `/actions/${act.id}/ticket`), /plusieurs projets Jira \(BT, DGEF\) : indiquez le projet des actions/);
  assert.equal(jira.created.length, 0);
  await halo.api('PUT', '/actionjira', { project: 'dgef' });
  const done = await halo.api('POST', `/actions/${act.id}/ticket`);
  assert.equal(jira.created[0].project, 'DGEF');
  assert.match(done.key, /^DGEF-/);
});

test('projet des actions : board d\'un seul projet, déduit comme avant', async t => {
  const { jira, halo, equipe } = await monde(t, { project: 'PAY' });
  const a = await equipe('alpha');
  await halo.api('POST', `/teams/${a.id}/activate`);
  const act = await halo.api('POST', '/actions', { text: 'Action' });
  await halo.api('POST', `/actions/${act.id}/ticket`);
  assert.equal(jira.created[0].project, 'PAY');
});

test('étiquette changée sur un autre poste : le cache de vélocité calculé sous l\'ancienne étiquette n\'est pas réutilisé', async t => {
  const { halo, equipe, etat } = await monde(t);
  const x = await equipe('');
  await halo.api('POST', `/teams/${x.id}/activate`); await halo.api('POST', '/sync');
  assert.equal((await etat(x.id)).sprintVelocities[9], 13, 'calculée sans étiquette');
  // Reprise d'un autre poste : l'étiquette est partagée, le cache de vélocité reste propre au poste.
  const team = halo.app.st.d.clients[0].teams[0];
  team.label = 'alpha';
  await halo.api('POST', '/sync');
  assert.equal((await etat(x.id)).sprintVelocities[9], 5, 'recalculée avec le filtre, pas reprise du cache');
});

test('étiquette de type invalide refusée', async t => {
  const { halo, c, equipe } = await monde(t);
  const a = await equipe('alpha');
  await assert.rejects(halo.api('PUT', `/teams/${a.id}`, { label: { x: 1 } }), /Étiquette invalide/);
  await assert.rejects(halo.api('PUT', `/teams/${a.id}`, { name: 12 }), /Nom invalide/);
  await assert.rejects(halo.api('POST', `/clients/${c.id}/teams`, { boardId: 1, label: ['a', 'b'] }), /Étiquette invalide/);
});
