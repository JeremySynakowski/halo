'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const R = require('../retro');
const V = require('../live');
const { ParticipantServer } = require('../participants');

async function boot(t) {
  const webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'halo-p-'));
  for (const f of ['index.html', 'participant.js', 'participant.css']) fs.writeFileSync(path.join(webDir, f), `/* ${f} */`);
  fs.writeFileSync(path.join(webDir, 'secret.txt'), 'NON');
  const s = R.createSession({ name: 'Rétro test', sprintId: 1, sprintName: 'S1' }, { name: 'D', steps: [
    { kind: 'checkin', title: 'Météo', minutes: 2 },
    { kind: 'postits', title: 'Collecte', minutes: 5, columns: [{ label: 'A' }] }] });
  const team = { members: ['Jérémy', 'Sam'].map((name, i) => ({ id: 'm' + i, name, active: true })) };
  const code = V.openLive(s);
  let saves = 0, open = true;
  const srv = new ParticipantServer({ resolve: () => (open ? { s, team, code: s.live.code } : null), save: () => { saves++; }, webDir });
  const port = await srv.start();
  t.after(async () => { await srv.stop(); fs.rmSync(webDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${port}`;
  const call = async (method, p, body, token) => {
    const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Participant': token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* texte */ }
    return { status: r.status, text, json };
  };
  return { s, team, code, base, call, saves: () => saves, close: () => { open = false; }, ids: { check: s.steps[0].id, coll: s.steps[1].id } };
}

test('code faux, code vide, séance fermée et chemin hors liste renvoient le même 404', async t => {
  const h = await boot(t);
  const wrong = await h.call('GET', '/p/mauvaiscode/api/meta');
  const none = await h.call('GET', '/p//api/meta');
  const other = await h.call('GET', `/p/${h.code}/api/inconnue`);
  const root = await h.call('GET', '/');
  const method = await h.call('DELETE', `/p/${h.code}/api/meta`);
  for (const r of [wrong, none, other, root, method]) { assert.equal(r.status, 404); assert.equal(r.text, wrong.text); }
  assert.equal((await h.call('GET', `/p/${h.code}/api/meta`)).status, 200);
  h.close();
  const closed = await h.call('GET', `/p/${h.code}/api/meta`);
  assert.equal(closed.status, 404); assert.equal(closed.text, wrong.text);
});

test('pas de sortie du dossier web/participant ; seuls les trois fichiers sont servis', async t => {
  const h = await boot(t);
  for (const p of ['/static/../secret.txt', '/static/%2e%2e/secret.txt', '/static/secret.txt', '/static/..%2fsecret.txt']) {
    assert.equal((await h.call('GET', `/p/${h.code}${p}`)).status, 404, p);
  }
  assert.equal((await h.call('GET', `/p/${h.code}/static/participant.js`)).status, 200);
  assert.equal((await h.call('GET', `/p/${h.code}/`)).status, 200);
});

test('les routes du SM ne répondent pas sur cet écouteur', async t => {
  const h = await boot(t);
  for (const p of ['/api/state', '/api/clients', '/api/retro/sessions', `/p/${h.code}/api/state-sm`]) assert.equal((await h.call('GET', p)).status, 404, p);
});

test('join puis state renvoie la vue du participant ; state sans jeton valide renvoie 401', async t => {
  const h = await boot(t);
  const base = `/p/${h.code}/api`;
  assert.deepEqual((await h.call('GET', base + '/meta')).json, { session: { name: 'Rétro test' }, members: ['Jérémy', 'Sam'] });
  assert.equal((await h.call('GET', base + '/state')).status, 401);
  assert.equal((await h.call('GET', base + '/state', undefined, 'faux')).status, 401);
  const j = await h.call('POST', base + '/join', { name: 'sam' });
  assert.equal(j.status, 200); assert.equal(j.json.name, 'Sam');
  const st = await h.call('GET', base + '/state', undefined, j.json.token);
  assert.equal(st.json.me.name, 'Sam');
  const again = await h.call('POST', base + '/join', { name: 'Sam' });   // autre poste, même prénom, déjà en ligne
  assert.equal(again.status, 409);
  const near = await h.call('POST', base + '/join', { name: 'Jeremi', add: true });
  assert.equal(near.status, 409); assert.deepEqual(near.json.similar, ['Jérémy']);
});

test('check-in puis post-it caché via les routes ; save appelé après une écriture et pas après un GET', async t => {
  const h = await boot(t);
  const base = `/p/${h.code}/api`;
  const tok = (await h.call('POST', base + '/join', { name: 'Jérémy' })).json.token;
  V.setLiveStep(h.s, h.ids.check);
  const before = h.saves();
  await h.call('GET', base + '/state', undefined, tok);
  assert.equal(h.saves(), before);
  assert.equal((await h.call('POST', base + '/checkin', { weather: 'soleil' }, tok)).status, 200);
  assert.equal(h.saves(), before + 1);
  assert.equal(h.s.checkins[h.ids.check].Jérémy, 'soleil');
  assert.equal((await h.call('POST', base + '/notes', { text: 'x' }, tok)).status, 409);   // pas une collecte
  V.setLiveStep(h.s, h.ids.coll);
  const n = await h.call('POST', base + '/notes', { text: 'idée' }, tok);
  assert.equal(n.status, 200);
  assert.equal((await h.call('PUT', `${base}/notes/${n.json.id}`, { text: 'idée 2' }, tok)).status, 200);
  assert.equal((await h.call('DELETE', `${base}/notes/${n.json.id}`, undefined, tok)).status, 200);
  assert.equal((await h.call('POST', base + '/vote', { noteId: 'zzz', delta: 1 }, tok)).status, 404);
  assert.equal((await h.call('POST', base + '/roti', { score: 9 }, tok)).status, 409);
});

test('limite de débit : la 31e requête en moins de 10 s est refusée (429)', async t => {
  const h = await boot(t);
  const tok = (await h.call('POST', `/p/${h.code}/api/join`, { name: 'Sam' })).json.token;
  const codes = [];
  for (let i = 0; i < 31; i++) codes.push((await h.call('GET', `/p/${h.code}/api/state`, undefined, tok)).status);
  assert.equal(codes.slice(0, 30).every(c => c === 200), true);
  assert.equal(codes[30], 429);
});

test('un corps de plus de 16 Ko est refusé (413)', async t => {
  const h = await boot(t);
  const r = await h.call('POST', `/p/${h.code}/api/join`, { name: 'x'.repeat(20000) });
  assert.equal(r.status, 413);
});

test('des jetons inventés (constructor, __proto__…) sont refusés ; un en-tête aléatoire à chaque requête ne contourne pas la limite', async t => {
  const h = await boot(t);
  const base = `/p/${h.code}/api`;
  for (const k of ['constructor', '__proto__', 'toString', 'x'.repeat(22)]) assert.equal((await h.call('GET', base + '/state', undefined, k)).status, 401, k);
  assert.equal(Object.prototype.lastSeen, undefined);
  let limited = 0;
  for (let i = 0; i < 320; i++) if ((await h.call('GET', base + '/state', undefined, 'faux-' + i)).status === 429) limited++;
  assert.ok(limited > 0, 'la limite partagée des requêtes sans identité doit finir par répondre 429');
});

test('la page et l’API portent les en-têtes de sécurité (CSP, nosniff, pas de Referer)', async t => {
  const h = await boot(t);
  for (const p of [`/p/${h.code}/`, `/p/${h.code}/static/participant.js`, `/p/${h.code}/api/meta`, '/p/faux/api/meta']) {
    const r = await fetch(h.base + p);
    const csp = r.headers.get('content-security-policy') || '';
    assert.match(csp, /default-src 'none'/, p);
    assert.match(csp, /script-src 'self'(;|$)/, p);
    assert.match(csp, /frame-ancestors 'none'/, p);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', p);
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer', p);
    assert.equal(r.headers.get('cache-control'), 'no-store', p);
    await r.arrayBuffer();
  }
});

// ---------- météo du matin (daily) ----------
async function bootDaily(t) {
  const webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'halo-pd-'));
  for (const f of ['index.html', 'participant.js', 'participant.css']) fs.writeFileSync(path.join(webDir, f), `/* ${f} */`);
  const team = { members: ['Jérémy', 'Sam'].map((name, i) => ({ id: 'm' + i, name, active: true })),
    daily: { date: '2026-11-13', personal: {}, absent: {}, keyPoints: 'SECRET-DAILY' } };
  const code = V.openLive(team.daily);
  let open = true;
  const srv = new ParticipantServer({ resolve: () => (open ? { kind: 'daily', s: team.daily, team, code: team.daily.live.code } : null), save: () => {}, webDir });
  const port = await srv.start();
  t.after(async () => { await srv.stop(); fs.rmSync(webDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${port}`;
  const call = async (method, p, body, token) => {
    const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Participant': token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* texte */ }
    return { status: r.status, text, json };
  };
  return { team, code, call, close: () => { open = false; } };
}

test('daily : meta annonce le type, join puis saisie écrivent la météo du membre', async t => {
  const h = await bootDaily(t);
  const meta = await h.call('GET', `/p/${h.code}/api/meta`);
  assert.equal(meta.json.kind, 'daily'); assert.equal(meta.json.session.name, 'Météo du matin'); assert.deepEqual(meta.json.members, ['Jérémy', 'Sam']);
  const j = await h.call('POST', `/p/${h.code}/api/join`, { name: 'Jérémy' });
  const r = await h.call('POST', `/p/${h.code}/api/daily`, { weather: 'soleil' }, j.json.token);
  assert.equal(r.status, 200);
  assert.equal(h.team.daily.personal.m0.weather, 'soleil');
});

test('daily : le state de Sam ne contient ni la saisie de Jérémy ni les points clés', async t => {
  const h = await bootDaily(t);
  const a = (await h.call('POST', `/p/${h.code}/api/join`, { name: 'Jérémy' })).json.token;
  const b = (await h.call('POST', `/p/${h.code}/api/join`, { name: 'Sam' })).json.token;
  await h.call('POST', `/p/${h.code}/api/daily`, { weather: 'orage', comment: 'SECRET-JEREMY' }, a);
  const st = await h.call('GET', `/p/${h.code}/api/state`, undefined, b);
  assert.equal(st.status, 200); assert.equal(st.json.kind, 'daily'); assert.equal(st.json.mine, null);
  for (const secret of ['SECRET-JEREMY', 'SECRET-DAILY', 'orage', 'Jérémy']) assert.ok(!st.text.includes(secret), secret);
});

test('daily : les routes de rétro renvoient le même 404 que « hors liste »', async t => {
  const h = await bootDaily(t);
  const token = (await h.call('POST', `/p/${h.code}/api/join`, { name: 'Sam' })).json.token;
  const ref = await h.call('GET', `/p/mauvaiscode/api/meta`);
  for (const [m, p] of [['POST', 'checkin'], ['POST', 'roti'], ['POST', 'notes'], ['PUT', 'notes/x'], ['DELETE', 'notes/x'], ['POST', 'vote']]) {
    const r = await h.call(m, `/p/${h.code}/api/${p}`, m === 'DELETE' ? undefined : {}, token);
    assert.equal(r.status, 404, `${m} ${p}`); assert.equal(r.text, ref.text);
  }
});

test('rétro : POST api/daily renvoie le même 404 ; daily fermé → 404', async t => {
  const h = await boot(t);
  const token = (await h.call('POST', `/p/${h.code}/api/join`, { name: 'Sam' })).json.token;
  const ref = await h.call('GET', `/p/mauvaiscode/api/meta`);
  const r = await h.call('POST', `/p/${h.code}/api/daily`, { weather: 'soleil' }, token);
  assert.equal(r.status, 404); assert.equal(r.text, ref.text);
  const d = await bootDaily(t);
  d.close();
  assert.equal((await d.call('GET', `/p/${d.code}/api/meta`)).status, 404);
});

test('daily : saisie sans jeton → 401, météo inconnue → 400', async t => {
  const h = await bootDaily(t);
  assert.equal((await h.call('POST', `/p/${h.code}/api/daily`, { weather: 'soleil' })).status, 401);
  const token = (await h.call('POST', `/p/${h.code}/api/join`, { name: 'Sam' })).json.token;
  assert.equal((await h.call('POST', `/p/${h.code}/api/daily`, { weather: 'tempête' }, token)).status, 400);
});

// Socle partagé (#150) : la page participant charge web/partage/ (texte, post-it) ; rien d'autre de ce dossier n'est servi.
test('le socle partagé est servi depuis web/partage/, avec le bon type, et rien d’autre', async t => {
  const web = path.resolve(__dirname, '..', '..', 'web');
  const code = 'abc123';
  const srv = new ParticipantServer({ resolve: () => ({ kind: 'retro', s: {}, team: {}, code }), save: () => {}, webDir: path.join(web, 'participant') });
  const port = await srv.start();
  t.after(() => srv.stop());
  const get = async f => { const r = await fetch(`http://127.0.0.1:${port}/p/${code}/static/${f}`); const text = await r.text(); return { status: r.status, type: r.headers.get('content-type'), text }; };
  const js = await get('postit.js'), css = await get('postit.css'), txt = await get('texte.js');
  assert.deepEqual([js.status, css.status, txt.status], [200, 200, 200]);
  assert.match(js.type, /^text\/javascript/); assert.match(css.type, /^text\/css/);
  assert.match(js.text, /function postitHTML/); assert.match(txt.text, /function esc/);
  for (const f of ['../partage/postit.js', 'socle-base.js', '..%2fsocle-base.js', 'postit.js/../../app.js']) assert.equal((await get(f)).status, 404, f);
  assert.equal((await get('participant.js')).status, 200);
});
