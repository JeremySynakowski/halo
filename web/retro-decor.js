'use strict';
// Décor de l'animation de rétrospective : thèmes (liste, pastille d'aperçu) et image de fond.
// Chargé avant retro.js ; utilise le socle (`$`, `run`, `ico`, `esc`) au moment des appels.

const RS_THEMES = { sobre: 'Sobre (suit le mode clair ou sombre)', graphite: 'Graphite', papier: 'Papier (clair)', blueprint: 'Plan technique', zen: 'Zen', ocean: 'Océan', espace: 'Espace', aurore: 'Aurore boréale', jungle: 'Forêt', montagne: 'Montagnes', dunes: 'Dunes', sunset: 'Coucher de soleil', ville: 'Ville de nuit', volcan: 'Volcan', cinema: 'Cinéma' };
// Couleurs d'aperçu (fond, accent) de chaque décor, pour la pastille à côté de la liste ; mêmes valeurs que les .rs.th-* de css/retro-animation.css.
const RS_SWATCH = { sobre: ['#0f1219', '#6c8cff'], graphite: ['#16181b', '#a5b4fc'], papier: ['#f6f1e6', '#b45309'], blueprint: ['#0a2a4a', '#7dd3fc'], zen: ['#14161a', '#f87171'], ocean: ['#06202e', '#38bdf8'], espace: ['#0a0a1f', '#a78bfa'], aurore: ['#050f1a', '#4ade80'], jungle: ['#06190f', '#34d399'], montagne: ['#0a1220', '#60a5fa'], dunes: ['#1c130b', '#fbbf24'], sunset: ['#1a0f2e', '#fb923c'], ville: ['#0b0f1d', '#22d3ee'], volcan: ['#140808', '#f97316'], cinema: ['#120d0a', '#f59e0b'] };
const rsSwatchStyle = k => (RS_SWATCH[k] ? `--sw:linear-gradient(135deg,${RS_SWATCH[k][0]} 55%,${RS_SWATCH[k][1]})` : '');
function rsUpdateSwatch(root) { const sel = $('#rsTheme', root), sw = $('#rsSwatch', root); if (sel && sw) sw.setAttribute('style', rsSwatchStyle(sel.value)); }
const rsTheme = v => (v in RS_THEMES ? v : 'sobre');

/* ----------------------------- Décor : thème et image de fond ----------------------------- */

const rsLookHTML = (theme, img) => `<div class="rs-look"><label class="field" style="margin:0"><span>Décor de l’animation</span>
    <span class="rs-theme-pick"><select id="rsTheme">${Object.entries(RS_THEMES).map(([k, l]) => `<option value="${k}" ${rsTheme(theme) === k ? 'selected' : ''}>${l}</option>`).join('')}</select><span class="rs-swatch" id="rsSwatch" style="${rsSwatchStyle(rsTheme(theme))}" aria-hidden="true"></span></span></label>
  <div class="rs-img"><span class="rs-img-prev" id="rsImgPrev" ${img ? `style="background-image:url('${esc(img)}')"` : 'hidden'}></span>
    <label class="btn small">${ico('plus')}Image de fond<input type="file" id="rsImgFile" accept="image/png,image/jpeg,image/webp" hidden></label>
    <button type="button" class="btn link small" id="rsImgDel" ${img ? '' : 'hidden'}>Retirer l’image</button></div></div>`;

// Image choisie : réduite (1280 px au plus) et recompressée en JPEG avant envoi, pour rester légère dans les données.
function rsReadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.75, out = c.toDataURL('image/jpeg', q);
      while (out.length > 800000 && q > 0.3) { q -= 0.15; out = c.toDataURL('image/jpeg', q); }
      out.length > 800000 ? reject(new Error('Image trop lourde : choisissez-en une plus petite.')) : resolve(out);
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible.')); };
    im.src = url;
  });
}
// Branche les deux contrôles du décor ; `look` ({ theme, bgImage }) est mis à jour au fil des choix.
function rsBindLook(root, look) {
  $('#rsTheme', root).addEventListener('change', e => { look.theme = e.target.value; rsUpdateSwatch(root); });
  $('#rsImgFile', root).addEventListener('change', e => run(async () => {
    const f = e.target.files[0];
    if (!f) return;
    look.bgImage = await rsReadImage(f);
    const pv = $('#rsImgPrev', root);
    pv.hidden = false; pv.style.backgroundImage = `url("${look.bgImage}")`; $('#rsImgDel', root).hidden = false;
  }));
  $('#rsImgDel', root).addEventListener('click', () => { look.bgImage = ''; $('#rsImgPrev', root).hidden = true; $('#rsImgDel', root).hidden = true; });
}
