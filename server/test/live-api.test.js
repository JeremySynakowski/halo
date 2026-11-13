'use strict';
// Séance ouverte aux participants sur un vrai serveur Halo (dossier de données temporaire) et un faux Jira, sans tunnel.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const MockJira = require('./helpers/mock-jira');
const { startHalo, client } = require('./helpers/halo-process');

async function prepare(t, { dataDir } = {}) {
  const jira = await MockJira.start();
  const halo = await startHalo({ dataDir });
  const api = client(halo.url);
  const created = await api('POST', '/clients', { name: 'Client Test', jiraUrl: jira.url, email: 'sam@example.com', token: 'jeton-de-test-1234' });
  const boards = await api('GET', `/clients/${created.id}/boards`);
  await api('POST', `/clients/${created.id}/teams`, { boardId: boards[0].id, boardName: boards[0].name });
  for (const n of ['Jérémy', 'Sam']) await api('POST', '/members', { name: n });
  t.after(async () => { await halo.stop(); await jira.close(); fs.rmSync(halo.dir, { recursive: true, force: true }); });
  return { halo, api, jira };
}
const newSession = api => api('POST', '/retro/sessions', { name: 'R', steps: [
  { kind: 'checkin', title: 'Météo', minutes: 2 },
  { kind: 'postits', title: 'Collecte', minutes: 5, vote: true, columns: [{ label: 'A' }] }] });
const pcall = async (url, method, p, body, token) => {
  const r = await fetch(url + 'api' + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Participant': token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* texte */ }
  return { status: r.status, json, text };
};

test('séance ouverte : post-it caché, révélation anonyme, fermeture, nouveau code', async t => {
  const { api } = await prepare(t);
  const s = await newSession(api); const coll = s.steps[1].id;
  const o = await api('POST', `/retro/sessions/${s.id}/live/open`, { tunnel: false });
  assert.equal(o.open, true); assert.match(o.localUrl, /^http:\/\/127\.0\.0\.1:\d+\/p\/[\w-]{22}\/$/); assert.equal(o.publicUrl, null);
  const u1 = o.localUrl;
  const a = (await pcall(u1, 'POST', '/join', { name: 'Jérémy' })).json.token;
  const b = (await pcall(u1, 'POST', '/join', { name: 'Sam' })).json.token;
  await api('PUT', `/retro/sessions/${s.id}/live`, { stepId: coll });
  assert.equal((await pcall(u1, 'GET', '/state', undefined, a)).json.stepId, coll);   // le participant suit le SM
  const n = await pcall(u1, 'POST', '/notes', { text: 'TROP-DE-REUNIONS' }, a);
  assert.equal(n.status, 200);
  assert.ok(!(await pcall(u1, 'GET', '/state', undefined, b)).text.includes('TROP-DE-REUNIONS'));
  const sm = (await api('GET', '/retro/sessions')).find(x => x.id === s.id);
  assert.equal(sm.notes[0].text, 'TROP-DE-REUNIONS');                                  // le SM le voit avant révélation
  await api('POST', `/retro/sessions/${s.id}/live/reveal`, { stepId: coll, revealed: true });
  const seen = (await pcall(u1, 'GET', '/state', undefined, b)).json;
  assert.equal(seen.notes[0].text, 'TROP-DE-REUNIONS'); assert.ok(!('author' in seen.notes[0]));
  const data = await api('GET', `/retro/sessions/${s.id}/live/data`);
  assert.equal(data.notes.length, 1); assert.ok(data.checkins && data.roti && data.themes);
  const st = await api('GET', `/retro/sessions/${s.id}/live`);
  assert.deepEqual(st.participants.map(p => p.name).sort(), ['Jérémy', 'Sam']);
  const c = await api('POST', `/retro/sessions/${s.id}/live/close`);
  assert.equal(c.open, false);
  const gone = await fetch(u1 + 'api/meta').then(x => x.status, () => 0);
  assert.ok(gone === 404 || gone === 0);   // refusé ou écouteur arrêté
  const o2 = await api('POST', `/retro/sessions/${s.id}/live/open`, { tunnel: false });
  assert.notEqual(o2.localUrl, u1);
  assert.equal((await pcall(o2.localUrl, 'GET', '/state', undefined, a)).status, 200);   // le jeton d'identité survit, même séance
});

test('une seconde séance ne peut pas être ouverte ; supprimer la séance coupe le lien', async t => {
  const { api } = await prepare(t);
  const s1 = await newSession(api), s2 = await newSession(api);
  const o = await api('POST', `/retro/sessions/${s1.id}/live/open`, { tunnel: false });
  await assert.rejects(api('POST', `/retro/sessions/${s2.id}/live/open`, { tunnel: false }), /déjà ouverte/);
  await api('DELETE', `/retro/sessions/${s1.id}`);
  const r = await fetch(o.localUrl + 'api/meta').then(x => x.status, () => 0);
  assert.ok(r === 404 || r === 0);
});

test('les routes du SM sont refusées sur le port des participants', async t => {
  const { api } = await prepare(t);
  const s = await newSession(api);
  const o = await api('POST', `/retro/sessions/${s.id}/live/open`, { tunnel: false });
  const port = new URL(o.localUrl).port;
  for (const p of ['/api/state', '/api/clients', '/api/retro/sessions']) assert.equal((await fetch(`http://127.0.0.1:${port}${p}`)).status, 404);
});

test('redémarrer Halo ferme la séance mais garde l’étape et les révélations', async t => {
  const { halo, api } = await prepare(t);
  const s = await newSession(api); const coll = s.steps[1].id;
  const o = await api('POST', `/retro/sessions/${s.id}/live/open`, { tunnel: false });
  await api('PUT', `/retro/sessions/${s.id}/live`, { stepId: coll });
  await api('POST', `/retro/sessions/${s.id}/live/reveal`, { stepId: coll, revealed: true });
  await halo.stop();
  const again = await startHalo({ dataDir: halo.dir });
  t.after(() => again.stop());
  const api2 = client(again.url);
  const st = await api2('GET', `/retro/sessions/${s.id}/live`);
  assert.equal(st.open, false); assert.equal(st.stepId, coll); assert.equal(st.revealed[coll], true);
  const r = await fetch(o.localUrl + 'api/meta').then(x => x.status, () => 0);
  assert.ok(r === 404 || r === 0);
});

test('le tunnel indisponible n’empêche pas l’ouverture : repli sur l’adresse locale avec un message', async t => {
  const { api } = await prepare(t);
  const s = await newSession(api);
  const o = await api('POST', `/retro/sessions/${s.id}/live/open`, {});   // tunnel demandé, cloudflared absent
  assert.equal(o.open, true);
  assert.ok(o.publicUrl === null ? /Tunnel indisponible/.test(o.tunnelError) : /trycloudflare/.test(o.publicUrl));
});

// ---------- météo du matin ouverte aux participants ----------
const weekend = [0, 6].includes(new Date().getDay());

test('météo du matin : ouverture, saisie participant, suivi par le SM, fermeture', async t => {
  const { api } = await prepare(t);
  const o = await api('POST', '/daily/live/open', { tunnel: false });
  assert.equal(o.open, true); assert.match(o.localUrl, /^http:\/\/127\.0\.0\.1:\d+\/p\/[\w-]{22}\/$/); assert.equal(o.publicUrl, null);
  const before = await api('GET', '/daily/live');
  assert.equal(before.answered, 0); assert.equal(before.total, 2);
  const meta = await pcall(o.localUrl, 'GET', '/meta');
  assert.equal(meta.json.kind, 'daily');
  const a = (await pcall(o.localUrl, 'POST', '/join', { name: 'Jérémy' })).json.token;
  const b = (await pcall(o.localUrl, 'POST', '/join', { name: 'Sam' })).json.token;
  assert.equal((await pcall(o.localUrl, 'POST', '/daily', { weather: 'orage', comment: 'SECRET-JEREMY', needHelp: true }, a)).status, 200);
  assert.ok(!(await pcall(o.localUrl, 'GET', '/state', undefined, b)).text.includes('SECRET-JEREMY'));
  const after = await api('GET', '/daily/live');
  assert.equal(after.answered, 1); assert.notEqual(after.rev, before.rev);
  assert.deepEqual(after.participants.map(p => p.name).sort(), ['Jérémy', 'Sam']);
  const personal = (await api('GET', '/state')).active.daily.personal;
  assert.ok(Object.values(personal).some(p => p.source === 'participant' && p.weather === 'orage' && p.needHelp === true));
  const c = await api('POST', '/daily/live/close');
  assert.equal(c.open, false);
  const gone = await fetch(o.localUrl + 'api/meta').then(x => x.status, () => 0);
  assert.ok(gone === 404 || gone === 0);
});

test('météo du matin : refusée si une rétro est ouverte, et inversement', async t => {
  const { api } = await prepare(t);
  const s = await newSession(api);
  await api('POST', `/retro/sessions/${s.id}/live/open`, { tunnel: false });
  await assert.rejects(api('POST', '/daily/live/open', { tunnel: false }), /rétrospective est déjà ouverte/);
  await api('POST', `/retro/sessions/${s.id}/live/close`);
  await api('POST', '/daily/live/open', { tunnel: false });
  await assert.rejects(api('POST', `/retro/sessions/${s.id}/live/open`, { tunnel: false }), /météo du matin est déjà ouverte/);
});

test('météo du matin : les routes du SM restent refusées sur le port des participants', async t => {
  const { api } = await prepare(t);
  const o = await api('POST', '/daily/live/open', { tunnel: false });
  const port = new URL(o.localUrl).port;
  for (const p of ['/api/state', '/api/daily/live', '/api/personal']) assert.equal((await fetch(`http://127.0.0.1:${port}${p}`)).status, 404);
});

test('la photo du jour ferme le lien de la météo du matin', { skip: weekend && 'les photos se prennent du lundi au vendredi' }, async t => {
  const { api } = await prepare(t);
  const o = await api('POST', '/daily/live/open', { tunnel: false });
  assert.equal((await pcall(o.localUrl, 'GET', '/meta')).status, 200);
  await api('POST', '/photo', {});
  assert.equal((await api('GET', '/daily/live')).open, false);
  const gone = await fetch(o.localUrl + 'api/meta').then(x => x.status, () => 0);
  assert.ok(gone === 404 || gone === 0);
});

test('la photo du jour ne ferme pas une rétro ouverte, ni sans lien ouvert', { skip: weekend && 'les photos se prennent du lundi au vendredi' }, async t => {
  const { api } = await prepare(t);
  const s = await newSession(api);
  await api('POST', `/retro/sessions/${s.id}/live/open`, { tunnel: false });
  await api('POST', '/photo', {});
  assert.equal((await api('GET', `/retro/sessions/${s.id}/live`)).open, true);
  await api('POST', `/retro/sessions/${s.id}/live/close`);
  await api('POST', '/photo', { replace: true });   // sans lien ouvert : réponse normale
});

test('un prénom pris sur un poste est refusé ailleurs ; le SM le libère (météo du matin et rétro)', async t => {
  const { api } = await prepare(t);
  const o = await api('POST', '/daily/live/open', { tunnel: false });
  const a = (await pcall(o.localUrl, 'POST', '/join', { name: 'Sam' })).json.token;
  await pcall(o.localUrl, 'POST', '/daily', { weather: 'orage', comment: 'SECRET-SAM' }, a);
  const intrus = await pcall(o.localUrl, 'POST', '/join', { name: 'Sam' });
  assert.equal(intrus.status, 409); assert.match(intrus.json.error, /Demandez au Scrum Master de le libérer/);
  assert.equal((await api('GET', '/daily/live')).participants.find(p => p.name === 'Sam').free, false);
  const r = await api('POST', '/daily/live/release', { name: 'Sam' });
  assert.equal(r.participants.find(p => p.name === 'Sam').free, true);
  const b = await pcall(o.localUrl, 'POST', '/join', { name: 'Sam' });
  assert.equal(b.status, 200); assert.equal(b.json.token, a);
  await assert.rejects(api('POST', '/daily/live/release', { name: 'Personne' }), /introuvable/);
  await api('POST', '/daily/live/close');

  const s = await newSession(api);
  const ro = await api('POST', `/retro/sessions/${s.id}/live/open`, { tunnel: false });
  await pcall(ro.localUrl, 'POST', '/join', { name: 'Jérémy' });
  assert.equal((await pcall(ro.localUrl, 'POST', '/join', { name: 'Jérémy' })).status, 409);
  await api('POST', `/retro/sessions/${s.id}/live/release`, { name: 'Jérémy' });
  assert.equal((await pcall(ro.localUrl, 'POST', '/join', { name: 'Jérémy' })).status, 200);
});
