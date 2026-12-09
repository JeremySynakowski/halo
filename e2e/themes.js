'use strict';
// Écrans principaux dans les deux thèmes : capture de chacun, aucune zone claire résiduelle en sombre, aucun texte illisible (contraste).
// Les illustrations qui restent claires par conception (photo du jour, supports de rétro, post-its, aperçus) sont exemptées.
const fs = require('node:fs');
const path = require('node:path');

const EXEMPTS = ['.thumb', '.synth-wrap', '.sheet', '.synth', '.postit', '.rs-note', '.rs-gnote', '.note', '.rs-support', '.sp-page', '.sp-block', '.retro-stage', 'svg', 'canvas', 'img', 'input[type=checkbox]', 'input[type=radio]'];

// Exécuté dans la page : liste les éléments visibles fautifs. « sombre » demande de signaler les fonds clairs.
function inspecter({ sombre, exempts }) {
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  // Le navigateur renvoie parfois color(srgb …) (color-mix) : un canvas ramène toute couleur CSS en rouge, vert, bleu, alpha.
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const rgba = s => {
    if (!cache.has(s)) { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = s; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; cache.set(s, [d[0], d[1], d[2], d[3] / 255]); }
    return cache.get(s);
  };
  const over = (top, bas) => { const a = top[3] ?? 1; return [0, 1, 2].map(i => top[i] * a + bas[i] * (1 - a)).concat(1); };
  const fond = el => {
    const pile = []; for (let e = el; e; e = e.parentElement) pile.push(e);
    let c = rgba(getComputedStyle(document.documentElement).backgroundColor); if (c[3] === 0) c = [255, 255, 255, 1];
    for (const e of pile.reverse()) { const b = rgba(getComputedStyle(e).backgroundColor); if ((b[3] ?? 1) > 0) c = over(b, c); }
    return c;
  };
  const exempt = el => exempts.some(s => el.closest(s));
  const nom = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '');
  const clairs = [], illisibles = [];
  for (const el of document.querySelectorAll('body *')) {
    const st = getComputedStyle(el), r = el.getBoundingClientRect();
    if (st.display === 'none' || st.visibility === 'hidden' || r.width < 4 || r.height < 4 || el.closest('[hidden], .hidden') || exempt(el)) continue;
    if (sombre) {
      const b = rgba(st.backgroundColor);
      if ((b[3] ?? 1) > .5 && r.width * r.height > 900 && lum(fond(el)) > .5) clairs.push(nom(el) + ' ' + st.backgroundColor);
    }
    const texte = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (texte) {
      const bg = fond(el), fg = over(rgba(st.color), bg), l1 = lum(fg), l2 = lum(bg);
      const contraste = (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05);
      if (contraste < 3 && parseFloat(st.opacity) > .5) illisibles.push(`${nom(el)} « ${el.textContent.trim().slice(0, 30)} » ${contraste.toFixed(1)}`);
    }
  }
  return { clairs: [...new Set(clairs)], illisibles: [...new Set(illisibles)] };
}

// ecrans : [{ nom, ouvrir: async () => {}, fermer?: async () => {} }]. Les captures vont dans dossier (clair-<nom>.png, sombre-<nom>.png).
async function verifierThemes(page, ecrans, dossier) {
  fs.mkdirSync(dossier, { recursive: true });
  const fautes = [];
  for (const theme of ['light', 'dark']) {
    await page.evaluate(t => { localStorage.setItem('meteo.theme', t); document.documentElement.dataset.theme = t; }, theme);
    for (const e of ecrans) {
      await e.ouvrir();
      await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);   // un redessin d'écran ne doit pas faire perdre le thème
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(dossier, `${theme === 'dark' ? 'sombre' : 'clair'}-${e.nom}.png`), fullPage: true });
      const { clairs, illisibles } = await page.evaluate(inspecter, { sombre: theme === 'dark', exempts: EXEMPTS });
      if (e.fermer) await e.fermer();
      for (const c of clairs) fautes.push(`${e.nom} (sombre) : zone claire ${c}`);
      for (const i of illisibles) fautes.push(`${e.nom} (${theme === 'dark' ? 'sombre' : 'clair'}) : texte illisible ${i}`);
    }
  }
  await page.evaluate(() => { localStorage.removeItem('meteo.theme'); delete document.documentElement.dataset.theme; });
  return fautes;
}
module.exports = { verifierThemes };
