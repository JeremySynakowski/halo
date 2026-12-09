'use strict';
// Historique → Tendances : l'équipe sprint après sprint (météo, sujets terminés, vélocité, brouillard/orage, impediments, ROTI,
// part d'actions de rétro faites, cycle time et lead time médians).
// Calcul côté serveur (server/tendances.js). À l'écran, la page suit le thème actif (clair ou sombre) ; l'export PDF / PNG est
// toujours rendu sur une feuille claire (TR_INK), construite hors écran. La table des valeurs complète les courbes (chiffres exacts,
// lecteurs d'écran).

const TR_COUNTS = [4, 6, 10, 20];
// Un graphique n'est affiché qu'avec au moins 3 mesures dont deux sprints consécutifs (sinon : un point ou des points isolés,
// aucune tendance à lire). Les chiffres restent dans les tuiles et dans la table des valeurs.
const TR_MIN_POINTS = 3;
const trMeasures = (rows, key) => rows.filter(r => r[key] != null).length;
const trReadable = (rows, key) => trMeasures(rows, key) >= TR_MIN_POINTS && rows.some((r, i) => i && r[key] != null && rows[i - 1][key] != null);
const TR_INK = { accent: '#2f5bd8', line: '#d5dbe6', muted: '#4a5568', surface: '#ffffff' };
const trNum = v => String(Math.round(v * 10) / 10).replace('.', ',');

// Libellé court d'un sprint sous l'axe : « Sprint 12 » → « S12 », sinon les 8 premiers caractères.
const trShort = name => { const m = /(\d+)\s*$/.exec(name || ''); return m ? 'S' + m[1] : String(name || '').slice(0, 8); };

// Une courbe : une seule série (le titre la nomme), une échelle, des trous là où la mesure manque.
// opts : { min, max, ticks:[v], fmt(v)->texte (info-bulle), tick(v)->graduation courte (par défaut fmt), icon(v)->émoji d'axe (facultatif), label }
function trendLineSVG(rows, key, opts) {
  const { accent, line, muted, surface } = opts.ink || TR_INK;
  const Wd = 420, H = 190, L = 40, R = 18, T = 14, B = 34, n = rows.length;
  const x = i => L + (n < 2 ? 0 : (i * (Wd - L - R)) / (n - 1));
  const y = v => T + ((opts.max - v) * (H - T - B)) / (opts.max - opts.min);
  const grid = opts.ticks.map(v => `<line x1="${L}" x2="${Wd - R}" y1="${y(v)}" y2="${y(v)}" stroke="${line}" stroke-width="1"/>
    <text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="${opts.icon ? 13 : 11}" fill="${muted}">${opts.icon ? opts.icon(v) : (opts.tick || opts.fmt)(v)}</text>`).join('');
  const every = Math.ceil(n / 8);
  const labels = rows.map((r, i) => (i % every === 0 || i === n - 1) ? `<text x="${x(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="${muted}">${esc(trShort(r.name))}</text>` : '').join('');
  // Segments continus : une mesure manquante coupe la courbe plutôt que d'être inventée.
  let d = '', pen = false;
  rows.forEach((r, i) => { if (r[key] == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(r[key]).toFixed(1)} `; pen = true; });
  const dots = rows.map((r, i) => r[key] == null ? '' : `<g class="pt"><circle cx="${x(i)}" cy="${y(r[key])}" r="12" fill="transparent"/>
    <circle cx="${x(i)}" cy="${y(r[key])}" r="4.5" fill="${accent}" stroke="${surface}" stroke-width="2"/>
    <title>${esc(r.name)} : ${esc(opts.fmt(r[key]))}</title></g>`).join('');
  return `<svg viewBox="0 0 ${Wd} ${H}" class="trend" role="img" aria-label="${esc(opts.label)}">${grid}${labels}
    <path d="${d.trim()}" fill="none" stroke="${accent}" stroke-width="2" stroke-linejoin="round"/>${dots}</svg>`;
}

// Tuile : dernière valeur et évolution depuis le sprint précédent (flèche + mot : jamais la couleur seule).
// better : 'up' (monter est bon), 'down' (descendre est bon).
function trendTile(title, change, fmt, unit, better, dUnit = '') {
  if (!change) return `<div class="s-card"><h3>${title}</h3><div class="big">—</div><div class="small" style="color:#4a5568">Pas assez de sprints mesurés.</div></div>`;
  const d = change.delta;
  const arrow = d === 0 ? '→' : d > 0 ? '↗' : '↘';
  const verdict = d === 0 ? 'stable' : (d > 0) === (better === 'up') ? 'en progrès' : 'à surveiller';
  return `<div class="s-card"><h3>${title}</h3><div class="big">${fmt(change.value)}<span class="small" style="color:#4a5568"> ${unit}</span></div>
    <div class="small" style="color:#4a5568">${arrow} ${d > 0 ? '+' : ''}${trNum(d)}${dUnit} depuis le sprint précédent (${fmt(change.previous)}) · ${verdict}</div></div>`;
}

async function renderTrends() {
  const a = active();
  const count = TR_COUNTS.includes(Number(pref('trendCount', '10'))) ? Number(pref('trendCount', '10')) : 10;
  $('#main').innerHTML = '<p class="muted">⏳ Chargement des tendances…</p>';
  let data;
  try { data = await api('GET', `/tendances?limit=${count}`); } catch (e) { return toast(e.message, true); }
  const rows = data.sprints, ch = data.changes, flow = data.flow || {};
  if (!rows.length) { $('#main').innerHTML = `<div class="card"><h2>Tendances</h2>${emptyHTML('Aucune photo pour l\'instant : les tendances apparaissent dès la première photo du jour.')}</div>`; return; }
  const pct = v => `${Math.round(v)} %`;
  const base = `meteo-${slug(a.client.name)}-${slug(a.teamInfo.boardName)}-tendances`;
  const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim();
  const screenInk = { accent: v('--accent') || TR_INK.accent, line: v('--line') || TR_INK.line, muted: v('--muted') || TR_INK.muted, surface: v('--panel') || TR_INK.surface };
  const sheet = ink => {
  const hidden = [];
  const chart = (title, sub, key, opts) => {
    if (!trReadable(rows, key)) { hidden.push(`${title} (${trMeasures(rows, key)} mesure${trMeasures(rows, key) > 1 ? 's' : ''})`); return ''; }
    return `<div class="s-card"><h3>${title}</h3>${sub ? `<div class="small" style="color:#4a5568;margin:-4px 0 6px">${sub}</div>` : ''}${trendLineSVG(rows, key, { ...opts, ink })}</div>`;
  };
  const maxVel = Math.max(10, ...rows.map(r => r.velocity || 0));
  const velTop = Math.ceil(maxVel / 10) * 10;
  const evenTop = k => Math.max(2, 2 * Math.ceil(Math.max(0, ...rows.map(r => r[k] || 0)) / 2));   // sommet pair : la graduation du milieu tombe juste
  const cycTop = evenTop('cycle'), leadTop = evenTop('lead');
  const maxImp = Math.max(2, ...rows.map(r => r.impediments || 0));
  const cell = (v, f = String) => (v == null ? '<span class="muted">—</span>' : f(v));

  const charts = `${chart('Météo moyenne de l\'équipe', 'moyenne des météos personnelles sur le sprint', 'weather', { min: 1, max: 4, ticks: [4, 3, 2, 1], fmt: v => `${fmtAvg(v)} / 4`, icon: v => W[ORDER[4 - v]].i, label: 'Météo moyenne de l\'équipe par sprint' })}
          ${chart('Sujets terminés', 'part des sujets suivis, terminés à la fin du sprint', 'donePct', { min: 0, max: 100, ticks: [0, 50, 100], fmt: pct, label: 'Part de sujets terminés par sprint' })}
          ${chart('Vélocité', 'story points terminés dans le sprint (Jira)', 'velocity', { min: 0, max: velTop, ticks: [0, velTop / 2, velTop], fmt: v => `${trNum(v)} pts`, label: 'Vélocité par sprint' })}
          ${chart('Sujets en brouillard ou orage', 'part des sujets non terminés, jour après jour', 'badPct', { min: 0, max: 100, ticks: [0, 50, 100], fmt: pct, label: 'Part de sujets en brouillard ou orage par sprint' })}
          ${chart('Impediments en cours', 'à la dernière photo du sprint', 'impediments', { min: 0, max: maxImp, ticks: [...new Set([0, Math.round(maxImp / 2), maxImp])], fmt: v => `${v} impediment${v > 1 ? 's' : ''}`, tick: String, label: 'Impediments en cours par sprint' })}
          ${chart('ROTI des rétrospectives', 'note moyenne de 1 à 5 donnée à la rétro', 'roti', { min: 1, max: 5, ticks: [1, 2, 3, 4, 5], fmt: v => `${trNum(v)} / 5`, label: 'ROTI moyen par sprint' })}
          ${chart('Actions de rétro faites', 'part des actions du sprint menées à terme : à lire avec le ROTI', 'actionsPct', { min: 0, max: 100, ticks: [0, 50, 100], fmt: pct, label: 'Part d\'actions de rétro faites par sprint' })}
          ${chart('Cycle time médian', 'du début du travail à la fin, tickets terminés (jours ouvrés, Jira)', 'cycle', { min: 0, max: cycTop, ticks: [...new Set([0, Math.round(cycTop / 2), cycTop])], fmt: v => `${trNum(v)} j`, label: 'Cycle time médian par sprint' })}
          ${chart('Lead time médian', 'de la création du ticket à la fin (jours ouvrés, Jira)', 'lead', { min: 0, max: leadTop, ticks: [...new Set([0, Math.round(leadTop / 2), leadTop])], fmt: v => `${trNum(v)} j`, label: 'Lead time médian par sprint' })}`;
  const chartsHTML = charts.trim()
    ? `<div class="s-cards" style="grid-template-columns:repeat(auto-fit,minmax(380px,1fr))">${charts}</div>`
    : `<div class="s-card"><p class="small" style="margin:0;color:#4a5568">Pas encore assez de mesures pour tracer des courbes : il en faut au moins ${TR_MIN_POINTS}, sur des sprints qui se suivent. Les valeurs de chaque sprint sont dans la table ci-dessous.</p></div>`;

    return `<div class="s-head"><div><h1>Tendances — ${esc(a.teamInfo.boardName)}</h1><div>${esc(a.client.name)} · ${rows.length} sprint${rows.length > 1 ? 's' : ''} photographié${rows.length > 1 ? 's' : ''}, du ${esc(rows[0].name)} au ${esc(rows[rows.length - 1].name)}</div></div>
          <div class="meta">${fmtLong(S.state.today)}</div></div>
        <div class="s-cards" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
          ${trendTile('Météo de l\'équipe', ch.weather, v => `${W[avgWeather(v)].i} ${fmtAvg(v)}`, '/ 4', 'up')}
          ${trendTile('Sujets terminés', ch.donePct, pct, '', 'up', ' pts')}
          ${trendTile('Vélocité', ch.velocity, v => trNum(v), 'pts', 'up', ' pts')}
          ${trendTile('Sujets en brouillard ou orage', ch.badPct, pct, '', 'down', ' pts')}
          ${trendTile('ROTI des rétrospectives', ch.roti, v => trNum(v), '/ 5', 'up')}
          ${trendTile('Actions de rétro faites', ch.actionsPct, pct, '', 'up', ' pts')}
          ${trendTile('Cycle time médian', ch.cycle, v => trNum(v), 'j ouvrés', 'down', ' j')}
          ${trendTile('Lead time médian', ch.lead, v => trNum(v), 'j ouvrés', 'down', ' j')}
        </div>
        ${chartsHTML}
        <div class="s-card"><h3>Valeurs</h3><div class="timeline"><table class="compare"><thead><tr><th>Sprint</th><th>Photos</th><th>Météo équipe</th><th>Terminés</th><th>Vélocité</th><th>Brouillard / orage</th><th>Impediments</th><th>ROTI</th><th>Actions faites</th><th>Cycle time</th><th>Lead time</th></tr></thead>
          <tbody>${rows.map(r => `<tr><td>${esc(r.name)}</td><td>${r.photos}</td>
            <td>${cell(r.weather, v => `${W[avgWeather(v)].i} ${fmtAvg(v)}`)}</td>
            <td>${r.tracked ? `${r.done} / ${r.tracked} (${r.donePct} %)` : '<span class="muted">—</span>'}</td>
            <td>${cell(r.velocity, v => `${trNum(v)} pts`)}</td><td>${cell(r.badPct, pct)}</td>
            <td>${r.impediments}${r.impedimentsAge != null ? ` <span class="small" style="color:#4a5568">(âge moyen ${trNum(r.impedimentsAge)} j)</span>` : ''}</td>
            <td>${cell(r.roti, v => `${trNum(v)} / 5 <span class="small" style="color:#4a5568">(${r.rotiVotes} vote${r.rotiVotes > 1 ? 's' : ''})</span>`)}</td>
            <td>${r.actions ? `${r.actionsDone} / ${r.actions} (${r.actionsPct} %)` : '<span class="muted">—</span>'}</td>
            <td>${cell(r.cycle, v => `${trNum(v)} j <span class="small" style="color:#4a5568">(${r.cycleCount} ticket${r.cycleCount > 1 ? 's' : ''})</span>`)}</td>
            <td>${cell(r.lead, v => `${trNum(v)} j <span class="small" style="color:#4a5568">(${r.leadCount} ticket${r.leadCount > 1 ? 's' : ''})</span>`)}</td></tr>`).join('')}</tbody></table></div></div>
        ${hidden.length && charts.trim() ? `<div class="foot"><span>Graphiques masqués faute de mesures (il en faut au moins ${TR_MIN_POINTS}, sur des sprints qui se suivent) : ${hidden.join(', ')}.</span></div>` : ''}
        ${flow.cycleMissing || flow.leadMissing ? `<div class="foot"><span>Dates Jira manquantes : ${flow.cycleMissing && flow.leadMissing ? 'cycle time et lead time ne peuvent pas être calculés' : flow.cycleMissing ? 'le cycle time ne peut pas être calculé' : 'le lead time ne peut pas être calculé'} (aucun ticket terminé n'a de date de début du travail ou de création). Lancez une synchronisation Jira : les dates sont relues à chaque synchronisation ; les sprints photographiés avant cette version reprennent les dates actuelles des tickets suivis.</span></div>` : ''}
        <div class="foot"><span>Cycle time et lead time sont des médianes d'équipe sur les tickets terminés, en jours ouvrés : un éclairage pour l'équipe, jamais une évaluation individuelle. Une mesure manquante coupe la courbe : un sprint sans météo personnelle, sans vélocité Jira ou sans ROTI n'est pas estimé.</span></div>`;
  };
  $('#main').innerHTML = `
    <div class="card">
      <div class="row" style="margin-bottom:12px"><h2>Tendances</h2>
        <label class="row small" style="gap:6px">Sprints affichés <select id="trCount" style="width:auto">${TR_COUNTS.map(c => `<option value="${c}" ${c === count ? 'selected' : ''}>${c} derniers</option>`).join('')}</select></label>
        <span class="spacer"></span>
        <button class="btn" id="trPdf">${ico('download')}Tendances PDF</button><button class="btn" id="trPng">${ico('download')}PNG</button>
      </div>
      <div class="synth-wrap tr-wrap"><div class="synthese tr-theme" id="trends" style="width:auto">
        ${sheet(screenInk)}
      </div></div>
    </div>`;
  // Export : toujours une feuille claire, montée hors écran (indépendante du thème affiché).
  const exportSheet = async fn => {
    const host = document.createElement('div');
    host.className = 'synthese'; host.style.cssText = 'position:fixed;left:-10000px;top:0';
    host.innerHTML = sheet(TR_INK); document.body.appendChild(host);
    try { await fn(host); } finally { host.remove(); }
  };
  $('#trCount').addEventListener('change', e => { savePref('trendCount', e.target.value); renderTrends(); });
  $('#trPdf').addEventListener('click', () => run(() => exportSheet(el => exportPDF(el, base + '.pdf'))));
  $('#trPng').addEventListener('click', () => run(() => exportSheet(el => exportPNG(el, base + '.png'))));
}
