'use strict';
// Garde-fous contre l'injection HTML : politique de contenu (CSP) de l'interface, et aucun motif qui la contournerait.
// Le parcours avec données piégées (rendu réel dans un navigateur) est dans e2e/injection-html.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startHalo } = require('./helpers/halo-process');
const { SECURITY } = require('../participants');

const WEB = path.resolve(__dirname, '..', '..', 'web');
const sources = () => [...fs.readdirSync(WEB).filter(f => f.endsWith('.js')).map(f => path.join(WEB, f)), path.join(WEB, 'participant', 'participant.js'),
  ...fs.readdirSync(path.join(WEB, 'partage')).filter(f => f.endsWith('.js')).map(f => path.join(WEB, 'partage', f))];

test('l’interface est servie avec une CSP qui interdit tout script hors des fichiers de web/', async () => {
  const halo = await startHalo();
  try {
    for (const p of ['/', '/app.js']) {
      const r = await fetch(halo.url + p);
      const csp = r.headers.get('content-security-policy') || '';
      assert.match(csp, /script-src 'self'(;|$)/, `CSP absente ou trop permissive sur ${p}`);
      assert.doesNotMatch(csp.match(/script-src[^;]*/)[0], /unsafe-inline|unsafe-eval|https?:|\*/, 'script-src ne doit autoriser que les fichiers locaux');
      assert.match(csp, /object-src 'none'/);
      assert.match(csp, /base-uri 'none'/);
      assert.match(csp, /frame-ancestors 'none'/);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    }
  } finally { await halo.stop(); fs.rmSync(halo.dir, { recursive: true, force: true }); }
});

test('index.html ne contient aucun script ni gestionnaire d’évènement en ligne', () => {
  const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8') + fs.readFileSync(path.join(WEB, 'participant', 'index.html'), 'utf8');
  assert.deepEqual(html.match(/<script(?![^>]*\ssrc=)[^>]*>/gi), null, 'balise <script> en ligne');
  assert.deepEqual(html.match(/\son[a-z]+\s*=/gi), null, 'gestionnaire en ligne');
});

test('les gabarits du front ne produisent ni gestionnaire en ligne, ni javascript:, ni insertion HTML hors innerHTML', () => {
  for (const f of sources()) {
    const src = fs.readFileSync(f, 'utf8');
    const rel = path.relative(WEB, f);
    assert.deepEqual(src.match(/[\s"'`]on[a-z]+\s*=\s*["'\\$\w]/g)?.filter(m => !/^\.|\.on/.test(m)) || null, null, `${rel} : attribut on…= dans un gabarit (bloqué par la CSP ; utilisez addEventListener)`);
    assert.doesNotMatch(src, /javascript:/i, `${rel} : URL javascript:`);
    assert.doesNotMatch(src, /insertAdjacentHTML|document\.write|\beval\(|new Function\(/, `${rel} : insertion HTML ou évaluation de code dynamique`);
  }
});

test('la page participant (exposée par le tunnel) garde sa CSP stricte', () => {
  const csp = SECURITY['Content-Security-Policy'];
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.doesNotMatch(csp.match(/script-src[^;]*/)[0], /unsafe-inline|unsafe-eval|https?:|\*/);
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
});
