'use strict';

// Rétrospective et bilan de sprint : statistiques, burndown, débit, épics, onglets Bilan / Atelier / Suivi, export PDF.
// Utilise le socle (esc, modal, ico…) et app.js (S, api, active, load, render…) au moment des appels, jamais au chargement.

// ---------- Rétrospective ----------
// Indicateurs d'un sprint, calculés à partir de ses photos (ordre chronologique).
// `rows` (facultatif) : sujets du sprint en cours, pour tenir compte de ceux terminés depuis la dernière photo.
function sprintStats(ps, rows) {
  const last = new Map();
  const first = new Set((ps[0]?.subjects || []).map(s => s.id));
  const alerts = new Set();
  for (const p of ps) for (const s of p.subjects || []) {
    last.set(s.id, s);
    (s.openAlerts || []).forEach(r => alerts.add(s.id + '|' + r));
  }
  const subjects = rows || [...last.values()];
  const revised = [...last.values()].filter(s => s.revisionCount > 0);
  const avgs = ps.filter(p => p.team?.avg != null).map(p => ({ date: p.date, avg: p.team.avg }));
  return {
    photos: ps.length, tracked: subjects.length, done: subjects.filter(s => s.done).length,
    added: ps.length > 1 ? subjects.filter(s => last.has(s.id) && !first.has(s.id)).length : 0,
    revised: revised.length, shift: revised.reduce((n, s) => n + daysBetween(s.initialTargetDate, s.targetDate), 0),
    alerts: alerts.size, avgs, mean: avgs.length ? avgs.reduce((n, x) => n + x.avg, 0) / avgs.length : null,
  };
}

// Parcours météo de chaque sujet sur le sprint : les sujets passés par le brouillard ou l'orage d'abord.
function subjectJourneys(ps) {
  const m = new Map();
  for (const p of ps) for (const s of p.subjects || []) {
    const j = m.get(s.id) || { s, path: [], bad: 0, done: false };
    j.s = s;
    if (s.done) j.done = true;
    else {
      if (j.path[j.path.length - 1] !== s.weather) j.path.push(s.weather);
      if (s.weather === 'orage' || s.weather === 'brouillard') j.bad++;
    }
    m.set(s.id, j);
  }
  return [...m.values()].filter(j => j.bad > 0 || (j.path.length > 1 && GRAV[j.path[j.path.length - 1]] < GRAV[j.path[0]]))
    .sort((x, y) => (y.bad - x.bad) || (GRAV[x.path[x.path.length - 1]] - GRAV[y.path[y.path.length - 1]]));
}

// Courbe de la météo moyenne de l'équipe (échelle 1 à 4), une série : pas de légende, le titre la nomme.
function teamTrendSVG(avgs, light) {
  if (avgs.length < 2) return '<p class="muted small">La courbe apparaîtra à partir de deux photos avec une météo d\'équipe.</p>';
  // `light` : true (palette claire fixe) ou [accent, trait, texte discret, fond] (décor d’un support). Couleurs du thème lues à l’avance : les attributs SVG et l'export PDF ne résolvent pas les variables CSS.
  const css = getComputedStyle(document.documentElement);
  const [accent, border, muted, surface] = Array.isArray(light) ? light : light ? ['#2f5bd8', '#d5dbe6', '#4a5568', '#ffffff'] : ['--accent', '--line', '--muted', '--panel'].map(v => css.getPropertyValue(v).trim());
  const Wd = 640, H = 170, L = 34, R = 24, T = 10, B = 24;
  const x = i => L + (i * (Wd - L - R)) / (avgs.length - 1);
  const y = v => T + ((4 - v) * (H - T - B)) / 3;
  const grid = [4, 3, 2, 1].map((v, i) => `<line x1="${L}" x2="${Wd - R}" y1="${y(v)}" y2="${y(v)}" stroke="${border}" stroke-width="1"/>
    <text x="${L - 8}" y="${y(v) + 5}" text-anchor="end" font-size="13">${W[ORDER[i]].i}</text>`).join('');
  const every = Math.ceil(avgs.length / 10);
  const labels = avgs.map((a, i) => i % every === 0 || i === avgs.length - 1 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="${muted}">${fmtShort(a.date)}</text>` : '').join('');
  const line = avgs.map((a, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(a.avg).toFixed(1)}`).join(' ');
  const dots = avgs.map((a, i) => `<g class="pt"><circle cx="${x(i)}" cy="${y(a.avg)}" r="12" fill="transparent"/><circle cx="${x(i)}" cy="${y(a.avg)}" r="4" fill="${accent}" stroke="${surface}" stroke-width="2"/>
    <title>${fmtDate(a.date)} : ${fmtAvg(a.avg)} / 4 (${W[avgWeather(a.avg)].l})</title></g>`).join('');
  return `<svg viewBox="0 0 ${Wd} ${H}" class="trend" role="img" aria-label="Météo moyenne de l'équipe par jour">${grid}${labels}
    <path d="${line}" fill="none" stroke="${accent}" stroke-width="2" stroke-linejoin="round"/>${dots}</svg>`;
}

// Burndown du sprint en cours : points restants jour après jour contre la droite idéale, et vélocité de l'équipe.
function burndownHTML(b, v, light) {
  if (!b) return isKanban() ? '<p class="muted small">Pas de burndown pour une équipe suivie en Kanban : voir le débit de l’équipe.</p>'
    : '<p class="muted small">Le burndown apparaîtra dès que les tickets du sprint ont une estimation en story points (synchronisation Jira).</p>';
  // La photo est toujours claire (aperçu, plein écran, PDF) : palette fixe, sinon couleurs du thème.
  const css = getComputedStyle(document.documentElement);
  const [accent, border, muted, surface] = Array.isArray(light) ? light : light ? ['#2f5bd8', '#d5dbe6', '#4a5568', '#ffffff'] : ['--accent', '--line', '--muted', '--panel'].map(k => css.getPropertyValue(k).trim());
  const Wd = 640, H = 190, L = 38, R = 24, T = 12, B = 24, n = b.days.length;
  const x = i => L + (n < 2 ? 0 : (i * (Wd - L - R)) / (n - 1));
  const y = v => T + ((b.total - v) * (H - T - B)) / b.total;
  const ticks = [...new Set([0, Math.round(b.total / 2), b.total])];
  const grid = ticks.map(v => `<line x1="${L}" x2="${Wd - R}" y1="${y(v)}" y2="${y(v)}" stroke="${border}" stroke-width="1"/>
    <text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="${muted}">${v}</text>`).join('');
  const every = Math.ceil(n / 10);
  const labels = b.days.map((d, i) => i % every === 0 || i === n - 1 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="${muted}">${fmtShort(d.date)}</text>` : '').join('');
  const path = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const ideal = path(b.days.map((d, i) => ({ i, v: d.ideal })));
  const real = b.days.map((d, i) => ({ i, v: d.remaining, date: d.date })).filter(p => p.v != null);
  const dots = real.map(p => `<g class="pt"><circle cx="${x(p.i)}" cy="${y(p.v)}" r="12" fill="transparent"/><circle cx="${x(p.i)}" cy="${y(p.v)}" r="4" fill="${accent}" stroke="${surface}" stroke-width="2"/>
    <title>${fmtDate(p.date)} : ${p.v} point(s) restant(s) · idéal ${b.days[p.i].ideal}</title></g>`).join('');
  const day = b.days.find(d => d.remaining != null && d.date === S.state.today) || [...b.days].reverse().find(d => d.remaining != null);
  const gap = day ? b.remaining - day.ideal : 0; // > 0 : plus de points restants que prévu
  const verdict = !day ? '' : gap > 0.5 ? `<b class="late">${Math.round(gap * 10) / 10} point(s) de retard</b> sur la droite idéale` : gap < -0.5 ? `<b>${Math.round(-gap * 10) / 10} point(s) d'avance</b> sur la droite idéale` : '<b>dans la droite idéale</b>';
  const vel = v ? `Vélocité de l'équipe : <b>${String(v.perSprint).replace('.', ',')} point(s) par sprint</b> <span class="muted">(moyenne des ${v.sprints} dernier(s) sprint(s) terminé(s))</span>`
    : '<span class="muted">Vélocité : pas encore de sprint terminé avec des points livrés.</span>';
  return `<div class="burndown"><svg viewBox="0 0 ${Wd} ${H}" class="trend" role="img" aria-label="Burndown du sprint : points restants par jour ouvré">${grid}${labels}
      <path d="${ideal}" fill="none" stroke="${muted}" stroke-width="1.5" stroke-dasharray="5 4"/>
      <path d="${path(real)}" fill="none" stroke="${accent}" stroke-width="2" stroke-linejoin="round"/>${dots}</svg>
    <p class="small" style="margin:6px 0 0">${b.remaining} point(s) restant(s) sur ${b.total} · ${verdict}${b.unestimated ? ` <span class="muted">· ${b.unestimated} ticket(s) sans estimation, non comptés</span>` : ''}</p>
    <p class="small" style="margin:2px 0 0">${vel} <span class="muted">· <span class="bd-key ideal"></span> idéal <span class="bd-key real"></span> réel</span></p></div>`;
}

// Débit d'une équipe Kanban (à la place du burndown) : tickets terminés par semaine sur les dernières semaines, semaines
// de la période en couleur, moyenne des semaines complètes en pointillé, et projection à la fin de la période.
function throughputHTML(tp, light) {
  if (!tp) return '<p class="muted small">Le débit apparaîtra après la prochaine synchronisation Jira.</p>';
  const css = getComputedStyle(document.documentElement);
  const [accent, border, muted] = Array.isArray(light) ? light : light ? ['#2f5bd8', '#d5dbe6', '#4a5568', '#ffffff'] : ['--accent', '--line', '--muted', '--panel'].map(k => css.getPropertyValue(k).trim());
  const f = n => String(n).replace('.', ',');
  const Wd = 640, H = 170, L = 30, R = 12, T = 16, B = 24, n = tp.weeks.length;
  const max = Math.max(4, ...tp.weeks.map(w => w.count), Math.ceil(tp.avg || 0));
  const slot = (Wd - L - R) / n, bw = Math.min(44, slot * 0.62);
  const y = v => T + ((max - v) * (H - T - B)) / max;
  const ticks = [...new Set([0, Math.round(max / 2), max])];
  const grid = ticks.map(v => `<line x1="${L}" x2="${Wd - R}" y1="${y(v)}" y2="${y(v)}" stroke="${border}" stroke-width="1"/>
    <text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="${muted}">${v}</text>`).join('');
  const bars = tp.weeks.map((w, i) => {
    const cx = L + slot * (i + 0.5), top = y(w.count);
    return `<g class="pt"><rect x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, y(0) - top).toFixed(1)}" rx="3"
        fill="${w.inPeriod ? accent : muted}" fill-opacity="${w.inPeriod ? (w.current ? 0.55 : 1) : 0.35}"/>
      ${w.count ? `<text x="${cx.toFixed(1)}" y="${(top - 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="${muted}">${w.count}</text>` : ''}
      <text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="${muted}">${fmtShort(w.start)}</text>
      <title>Semaine du ${fmtDate(w.start)} : ${w.count} ticket(s) terminé(s)${w.current ? ' (semaine en cours)' : ''}</title></g>`;
  }).join('');
  const avgLine = tp.avg == null ? '' : `<line x1="${L}" x2="${Wd - R}" y1="${y(tp.avg).toFixed(1)}" y2="${y(tp.avg).toFixed(1)}" stroke="${muted}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  const habit = tp.avg == null ? '<span class="muted">Rythme habituel : disponible après la première semaine complète de suivi.</span>'
    : `Rythme habituel : <b>${f(tp.avg)} ticket(s) par semaine</b> <span class="muted">(de ${tp.low} à ${tp.high} sur ${tp.sample > 1 ? `les ${tp.sample} semaines précédentes` : 'la semaine précédente'})</span>`;
  const proj = tp.expected != null && tp.daysLeft ? ` · à ce rythme, <b>environ ${tp.expected}</b> d'ici la fin de la période` : '';
  return `<div class="burndown"><svg viewBox="0 0 ${Wd} ${H}" class="trend" role="img" aria-label="Débit de l'équipe : tickets terminés par semaine">${grid}${bars}${avgLine}</svg>
    <p class="small" style="margin:6px 0 0"><b>${tp.periodDone} ticket(s) terminé(s)</b> pendant la période${proj}</p>
    <p class="small" style="margin:2px 0 0">${habit} <span class="muted">· <span class="bd-key tp"></span> semaines de la période${tp.avg == null ? '' : ' <span class="bd-key ideal"></span> moyenne'}</span></p>
    <p class="muted small" style="margin:2px 0 0">Tickets passés à « Terminé » dans Jira, sous-tâches non comptées. Semaine en cours en clair.</p></div>`;
}

// Équipe Kanban : travail en cours (WIP, tickets au statut « en cours » dans Jira, par statut) et âge de ce travail
// (jours ouvrés depuis le début du travail), avec les tickets les plus anciens. Un ticket « vieillit » au-delà du seuil
// calculé par le serveur (85e centile du cycle time habituel, à défaut le double de l'âge moyen).
function wipHTML(w) {
  const f = n => String(n).replace('.', ',');
  const top = w.items.slice(0, 5), max = Math.max(1, w.maxAge || 0);
  const tile = (title, big, sub) => `<div class="card"><h3>${title}</h3><div class="big">${big}</div><div class="muted small">${sub}</div></div>`;
  const limit = !w.limit ? 'seuil calculé dès 2 tickets en cours'
    : w.limit.from === 'p85' ? `en cours depuis plus de ${w.limit.days} j : d’habitude, 85 % des tickets sont finis en ${w.limit.days} j ou moins`
    : `en cours depuis plus de ${w.limit.days} j (double de l’âge moyen, faute de cycle time de référence)`;
  return `<div class="card" style="margin-bottom:16px"><h3>Travail en cours</h3>
    ${!w.count ? '<p class="muted small">Aucun ticket au statut « en cours » dans Jira.</p>' : `<div class="summary retro-tiles">
      ${tile('Travail en cours (WIP)', w.count, w.byStatus.map(x => `${esc(x.status)} : ${x.count}`).join(' · '))}
      ${tile('Âge moyen', `${f(w.avgAge)} <span class="muted small">j</span>`, `le plus ancien : ${w.maxAge} j · jours ouvrés depuis le début du travail`)}
      ${tile('Tickets qui vieillissent', w.items.filter(x => x.old).length, limit)}</div>
    <h3 style="margin-top:12px">Les plus anciens</h3>
    ${daysBarsHTML(top.map(x => ({ key: x.key, title: x.title, extra: x.status, days: x.age, hot: x.old, note: `depuis le ${fmtDate(x.since)}` })), max)}`}</div>`;
}

// Liste de tickets avec une barre proportionnelle à leur durée en jours ouvrés (âge ou cycle time).
function daysBarsHTML(list, max, light) {
  const col = light ? '#2f5bd8' : 'var(--accent)', hot = light ? '#c0392b' : 'var(--danger)';
  return `<ul class="retro-list">${list.map(x => `<li>${keyBadge(x.key)} ${esc(x.title)}${x.extra ? ` <span class="muted small">· ${esc(x.extra)}</span>` : ''}
      <div class="row small" style="gap:8px"><span style="display:inline-block;height:8px;border-radius:4px;width:${Math.max(4, Math.round(160 * x.days / Math.max(1, max)))}px;background:${x.hot ? hot : col}"></span>
      <span${x.hot ? ` style="color:${hot};font-weight:600"` : ''}>${x.days} j</span> <span class="muted">· ${x.note}</span></div></li>`).join('')}</ul>`;
}

// Équipe Kanban : cycle time des tickets terminés pendant la période (jours ouvrés du début du travail à la fin, bornes
// comprises), comparé à celui des semaines précédentes. c : { period: { stats, items }, ref }.
function cycleHTML(c, light) {
  if (!c) return '<p class="muted small">Le cycle time apparaîtra après la prochaine synchronisation Jira.</p>';
  const f = n => String(n).replace('.', ',');
  const st = c.period.stats, ref = c.ref;
  const tile = (title, big, sub) => `<div class="card"><h3>${title}</h3><div class="big">${big}</div><div class="muted small">${sub}</div></div>`;
  const cmp = (v, r) => (r == null ? 'pas encore de référence' : `habituel : ${f(r)} j${v > r ? ' · ↗ plus long' : v < r ? ' · ↘ plus court' : ''}`);
  if (!st) return `<p class="muted small">Aucun ticket terminé pendant la période (ou aucun n’est passé par un statut « en cours » dans Jira).</p>
    ${ref ? `<p class="small">Cycle time habituel : <b>${f(ref.avg)} j</b> en moyenne · 85 % des tickets finis en <b>${ref.p85} j</b> ou moins <span class="muted">(${ref.count} ticket(s) des semaines précédentes)</span></p>` : ''}`;
  const top = c.period.items.slice(0, 6);
  return `<div class="summary retro-tiles">
      ${tile('Cycle time moyen', `${f(st.avg)} <span class="muted small">j</span>`, `${st.count} ticket(s) terminé(s) · ${cmp(st.avg, ref && ref.avg)}`)}
      ${tile('Médiane', `${st.median} <span class="muted small">j</span>`, cmp(st.median, ref && ref.median))}
      ${tile('85 % des tickets', `≤ ${st.p85} <span class="muted small">j</span>`, `de ${st.min} à ${st.max} j · ${cmp(st.p85, ref && ref.p85)}`)}</div>
    <h3 style="margin-top:12px">Les plus longs de la période</h3>
    ${daysBarsHTML(top.map(x => ({ key: x.key, title: x.title, days: x.days, hot: !!ref && ref.count >= 5 && x.days > ref.p85, note: `du ${fmtShort(x.startedAt)} au ${fmtShort(x.closedAt)}` })), st.max, light)}
    <p class="muted small" style="margin:6px 0 0">Jours ouvrés du premier passage « en cours » dans Jira à la fin, jour de début compris.${ref ? ` Référence : ${ref.count} ticket(s) terminé(s) les semaines précédentes.` : ''}</p>`;
}

// Lecture de la rétro par epic : météo à la dernière photo, tickets terminés, jours passés en brouillard ou orage.
function epicRetroHTML(rows, ps, isCurrentSprint) {
  const epics = new Map();
  for (const s of rows) if (s.epic?.key) {
    if (!epics.has(s.epic.key)) epics.set(s.epic.key, { epic: s.epic, items: [] });
    epics.get(s.epic.key).items.push(s);
  }
  if (!epics.size) return '';
  // Jours en difficulté : photos où l'epic était en brouillard ou en orage (au moins un de ses tickets en cours l'était),
  // sur les photos où elle figure.
  const hardDays = items => {
    const ids = new Set(items.map(s => s.id));
    const seen = ps.filter(p => (p.subjects || []).some(y => ids.has(y.id)));
    const hard = seen.filter(p => (p.subjects || []).some(y => ids.has(y.id) && !y.done && (y.weather === 'orage' || y.weather === 'brouillard')));
    return `${hard.length} j / ${seen.length}`;
  };
  const last = new Map(); ps.forEach(p => (p.subjects || []).forEach(y => last.set(y.id, y)));
  // Avancement de l'epic à la première et à la dernière photo du sprint qui le mentionnent.
  const progressAt = (key, list) => { for (const p of list) { const e = (p.epicProgress || {})[key]; if (e && e.total) return Math.round((100 * e.done) / e.total); } return null; };
  const progressCell = key => {
    const a = progressAt(key, ps), b = progressAt(key, [...ps].reverse());
    if (a == null) return '<span class="muted">—</span>';
    return a === b ? `${b} %` : `${a} % → <b>${b} %</b> <span class="muted small">(${b - a > 0 ? '+' : ''}${b - a} pts)</span>`;
  };
  const forecast = key => {
    const e = isCurrentSprint && (active().epicProgress || {})[key];
    if (!e?.forecast) return '<span class="muted">—</span>';
    return esc(forecastText(e.forecast).replace(/^Fin estimée : /, '')) + (e.delay ? `<div class="late">⚠️ ${esc(delayText(e.delay))}</div>` : e.risk ? `<div class="small" title="${esc(riskText(e.risk, true))}">⚠️ ${esc(riskText(e.risk))} (échéance ${fmtDate(e.dueDate)})</div>` : e.dueDate ? `<div class="muted small">${onTimeInfo(e) ? onTimeInfo(e).label.toLowerCase() : 'dans les temps'} (échéance ${fmtDate(e.dueDate)})</div>` : '');
  };
  // Périmètre : nombre de tickets de l'epic à la première et à la dernière photo du sprint.
  const totalAt = (key, list) => { for (const p of list) { const e = (p.epicProgress || {})[key]; if (e && e.total) return e.total; } return null; };
  const scopeCell = key => {
    const a = totalAt(key, ps), b = totalAt(key, [...ps].reverse());
    if (a == null) return '<span class="muted">—</span>';
    return a === b ? `${b}` : `${a} → <b>${b}</b> <span class="${b > a ? 'late' : 'muted'} small">(${b > a ? '+' : ''}${b - a})</span>`;
  };
  return `<div><h3>Par epic</h3><div class="timeline"><table class="compare"><thead><tr><th>Epic</th><th>Météo</th><th title="Avancement de l'epic (US, bugs et enablers terminés, tous sprints confondus) à la première et à la dernière photo du sprint">Avancement</th><th title="Nombre d'US, bugs et enablers de l'epic à la première et à la dernière photo du sprint : une hausse signale des tickets ajoutés en cours de route">Périmètre</th><th>Terminés</th><th title="Nombre de jours (photos) où l'epic était en brouillard ou en orage, sur le nombre de photos où elle figure">Jours en difficulté</th>${isCurrentSprint ? '<th>Fin estimée</th>' : ''}</tr></thead>
    <tbody>${[...epics.values()].map(e => `<tr><td>${keyBadge(e.epic.key, 'Epic')} ${esc(e.epic.summary)}</td>
      <td>${epicWeatherHTML(e.items.map(s => ({ ...(last.get(s.id) || s), done: s.done })))}</td>
      <td>${progressCell(e.epic.key)}</td>
      <td>${scopeCell(e.epic.key)}</td>
      <td>${e.items.filter(s => s.done).length} / ${e.items.length}</td>
      <td title="Jours où au moins un ticket en cours de l'epic était en brouillard ou en orage, sur les jours où l'epic figure dans la photo">${hardDays(e.items)}</td>
      ${isCurrentSprint ? `<td class="forecast">${forecast(e.epic.key)}</td>` : ''}</tr>`).join('')}</tbody></table></div></div>`;
}

// Vélocité Jira d'un sprint (story points terminés), mémorisée à la synchronisation.
function velocityCell(sp) {
  const v = (active().sprintVelocities || {})[sp.id];
  return v == null ? '—' : `${String(v).replace('.', ',')} pt${v > 1 ? 's' : ''}`;
}

// Sprints Jira de l'équipe (sauf ceux à venir), pour pouvoir ouvrir la rétrospective d'un sprint sans photo.
async function retroJiraSprints() {
  const id = active().teamInfo.id;
  let list = S.sprints[id];
  if (!list) { try { list = S.sprints[id] = await api('GET', '/sprints'); } catch (e) { return []; } }   // Jira injoignable : sprints avec photos seulement
  return list.filter(x => x.state !== 'future');
}
// Sprints avec photos + sprints Jira sans photo, du plus récent au plus ancien (les identifiants Jira croissent avec le temps).
function mergeRetroSprints(photoSprints, jira) {
  const out = photoSprints.map(s => ({ ...s }));
  for (const j of jira) if (!out.some(s => s.id === j.id)) out.push({ k: `${j.id}|${j.name}`, id: j.id, name: j.name, jira: j });
  return out.sort((a, b) => (b.id || 0) - (a.id || 0));
}
const retroSprintSelect = (sprints, cur) => `<select id="hs" style="width:auto" aria-label="Sprint">${sprints.map(s => `<option value="${esc(s.k)}" ${s.k === cur.k ? 'selected' : ''}>${esc(s.name)}${s.jira ? ' — sans photo' : ''}</option>`).join('')}</select>`;

// Coque de l'écran Rétrospective : en-tête (sprint, PDF, Animer) + trois onglets qui suivent le déroulé réel :
// Bilan du sprint (lecture) → Atelier (animer, supports, rapport) → Suivi (actions et impediments, le résultat de la rétro).
// `#retro` englobe les trois panneaux : le PDF les exporte tous (voir bindRetroShell).
const RETRO_TABS = [['bilan', 'Bilan du sprint'], ['atelier', 'Atelier'], ['suivi', 'Suivi']];
// Dernier sous-onglet ouvert, retenu d'une visite à l'autre comme celui du Daily.
const retroTab = () => { const t = S.retroTab || pref('retroTab', 'bilan'); return RETRO_TABS.some(x => x[0] === t) ? t : 'bilan'; };
function retroShellHTML(cur, sprints, sub, isCurrentSprint, panels) {
  const a = active(), tab = retroTab();
  const todo = (a.actions || []).filter(x => x.status === 'open' && (!cur.id || !x.sprintId || x.sprintId <= cur.id)).length
    + (a.impediments || []).filter(x => !x.resolvedAt && (x.sprintId === cur.id || isCurrentSprint)).length;
  return `<div id="retro" class="retro-page" data-todo="${todo}">
    <div class="rt-head" ${NO_PDF}>
      <div class="row"><h2>${ico('sprint')} Rétrospective</h2>${retroSprintSelect(sprints, cur)}<span class="muted small">${sub}</span>
        <span class="spacer"></span><button class="btn" id="retroPdf" title="Exporte le bilan, l’atelier et le suivi">${ico('download')}PDF</button>
        <button class="btn primary" id="retroPresent" title="Lance l’animation de la dernière séance, là où vous l’aviez quittée">${ico('present')}Présenter</button></div></div>
    <h2 class="rt-printtitle">Rétrospective · ${esc(cur.name)}</h2>
    ${RETRO_TABS.map(([k]) => `<section class="rt-panel" data-p="${k}" ${k === tab ? '' : 'hidden'}>${panels[k]}</section>`).join('')}</div>`;
}
function retroSetTab(t) {
  S.retroTab = t; savePref('retroTab', t);
  $$('#retro .rt-panel').forEach(p => { p.hidden = p.dataset.p !== t; });
  $$('#retroSubtabs button').forEach(b => { const on = b.dataset.t === t; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
function bindRetroShell(pdfName) {
  $('#hs').addEventListener('change', e => { S.historySprint = e.target.value; renderHistory('retro'); });
  const band = $('#retroSubtabs');   // la bande est posée par render() ; ici on y met le compteur du suivi, puis on la branche
  if (band) {
    band.outerHTML = subtabsHTML('Rétrospective', RETRO_TABS.map(([k, l]) => [k, l, k === 'suivi' ? Number($('#retro').dataset.todo) || 0 : 0]), retroTab(), 't', 'retroSubtabs');
    $$('#retroSubtabs button').forEach(b => b.addEventListener('click', () => retroSetTab(b.dataset.t)));
  }
  $('#retroPresent').addEventListener('click', () => retroPresent(S.retroCtx.cur));
  $('#retroPdf').addEventListener('click', () => run(async () => {
    const root = $('#retro'), hid = $$('.rt-panel[hidden]', root);
    hid.forEach(p => { p.hidden = false; }); root.classList.add('retro-print');
    try { await exportPDF(root, pdfName); } finally { hid.forEach(p => { p.hidden = true; }); root.classList.remove('retro-print'); }
  }));
}

// Signaux du sprint affiché pour la suggestion d'atelier (voir /api/retro/suggest) : jours de météo d'équipe brumeuse ou orageuse,
// impediments encore ouverts, objectif manqué (null si aucun objectif suivi). Sans photo, pas de donnée : aucune suggestion.
function retroSignals(ctx) {
  if (!ctx || !ctx.ps || !ctx.ps.length) return { hasData: false, stormDays: 0, openImpediments: 0, goalMissed: null };
  const st = sprintStats(ctx.ps, ctx.rows || []);
  const bad = st.avgs.filter(x => ['brouillard', 'orage'].includes(avgWeather(x.avg))).length;
  const imps = (active().impediments || []).filter(x => !x.resolvedAt && (x.sprintId === ctx.cur.id || ctx.isCurrentSprint)).length;
  const objs = ctx.objRows || [];
  return { hasData: true, stormDays: bad, openImpediments: imps, goalMissed: objs.length ? objs.some(o => o.missedAt) : null };
}

// Rétrospective d'un sprint sans photo du jour : pas de météo, mais ce que Jira a permis d'enregistrer
// (tickets terminés ou non, points, vélocité) et le suivi de Halo (actions, impediments).
async function renderRetroSansPhoto(cur, sprints) {
  const a = active(), isCurrent = !!(a.sprint && a.sprint.id === cur.id);
  const meta = cur.jira || (S.sprints[a.teamInfo.id] || []).find(x => x.id === cur.id) || (isCurrent ? a.sprint : {}) || {};
  let data;
  try { data = await api('GET', `/sprint-subjects?id=${cur.id}`); } catch (e) { return toast(e.message, true); }
  // Un ticket fini après la fin de ce sprint (reporté, puis terminé au sprint suivant) n'était pas terminé à son terme.
  const rows = data.subjects.map(s => ({ ...s, done: s.done && (!s.closedAt || !meta.end || s.closedAt <= meta.end) }));
  const done = rows.filter(s => s.done), open = rows.filter(s => !s.done);
  const pts = list => list.reduce((n, s) => n + (Number(s.points) || 0), 0);
  const tile = (title, big, sub) => `<div class="card"><h3>${title}</h3><div class="big">${big}</div><div class="muted small">${sub}</div></div>`;
  const state = { active: 'sprint en cours', closed: 'sprint terminé' }[meta.state] || '';
  const goalLines = String(meta.goal || '').split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, '').trim()).filter(Boolean);
  const line = s => `<li>${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType, s.jiraUrl) + ' ' : ''}${esc(s.title)}${s.points != null ? ` <span class="muted small">· ${s.points} pt${s.points > 1 ? 's' : ''}</span>` : ''}${!s.done && s.jiraStatus ? ` <span class="muted small">· ${esc(s.jiraStatus)}</span>` : ''}</li>`;
  const velocity = data.points != null ? data.points : (done.length ? pts(done) : null);
  const bilan = `<div class="banner">Aucune photo du jour n'a été prise pendant ce sprint : la météo de l'équipe et des sujets n'est pas disponible. Les tickets ci-dessous viennent de Jira, tels qu'ils étaient à la dernière synchronisation.</div>
    ${goalLines.length && !isKanban() ? `<div class="card"><h3>🎯 Objectif du sprint</h3><ul class="retro-list">${goalLines.map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>` : ''}
    ${rows.length ? `<div class="summary retro-tiles">
      ${isKanban() ? tile('Sujets terminés', done.length, 'terminés pendant la période') : tile('Sujets terminés', `${done.length} <span class="muted small">/ ${rows.length}</span>`, `${Math.round((100 * done.length) / rows.length)} % des tickets du sprint`)}
      ${isKanban() ? '' : tile('Vélocité', velocity == null ? '—' : `${String(velocity).replace('.', ',')} <span class="muted small">pt${velocity > 1 ? 's' : ''}</span>`, data.points != null ? 'points terminés (Jira)' : 'points des tickets terminés')}
      </div>
      ${isKanban() ? `<div class="card"><h3>Cycle time</h3>${cycleHTML(data.cycle)}</div>` : ''}
      <div class="rt-two">
        <div class="card"><h3>Tickets terminés <span class="muted">(${done.length})</span></h3>${done.length ? `<ul class="retro-list">${done.map(line).join('')}</ul>` : '<p class="muted small">Aucun ticket terminé.</p>'}</div>
        <div class="card"><h3>Tickets non terminés <span class="muted">(${open.length})</span></h3>${open.length ? `<ul class="retro-list">${open.map(line).join('')}</ul>` : '<p class="muted small">Tous les tickets ont été terminés. 🎉</p>'}</div>
      </div>`
      : `<p class="muted">Aucun ticket de ce sprint n'est enregistré dans Halo : il n'a jamais été chargé. Choisissez-le dans les Paramètres (Sprint affiché) pour le synchroniser, puis revenez ici.</p>`}`;
  $('#main').innerHTML = retroShellHTML(cur, sprints, `${esc(cur.name)}${state ? ' · ' + state : ''}${meta.start ? ` · ${fmtShort(meta.start)} → ${fmtShort(meta.end)}` : ''}`, isCurrent,
    { bilan, atelier: retroAnimHTML(cur), suivi: retroSuiviHTML(cur, isCurrent) });
  bindRetroShell(`retro-${slug(a.client.name)}-${slug(cur.name)}.pdf`);
  bindRetroActions(cur);
  S.retroCtx = { cur, ps: [], rows, objRows: [], isCurrentSprint: isCurrent, goal: meta.goal || '', velocity, cycle: data.cycle || null, sprintList: sprints.map(s => ({ id: s.id, name: s.name })) };
  retroAnimFill(cur);
}

function retroHTML(cur, ps, rows, photos, sprints, isCurrentSprint, objRows = [], allSprints = sprints, cycle = null) {
  const goal = isCurrentSprint ? (active().sprint || {}).goal : [...ps].reverse().map(p => p.sprintGoal).find(Boolean);
  const norm = t => String(t || '').trim().toLowerCase();
  const goalObj = l => objRows.find(o => norm(o.title) === norm(l));
  const goalLinesList = String(goal || '').split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, '').trim()).filter(Boolean);
  const otherObjs = objRows.filter(o => !goalLinesList.some(l => norm(l) === norm(o.title)));
  const st = sprintStats(ps, rows);
  const journeys = subjectJourneys(ps).slice(0, 6);
  const open = isCurrentSprint ? [] : rows.filter(s => !s.done);
  const delta = st.avgs.length > 1 ? st.avgs[st.avgs.length - 1].avg - st.avgs[0].avg : null;
  const tile = (title, big, sub) => `<div class="card"><h3>${title}</h3><div class="big">${big}</div><div class="muted small">${sub}</div></div>`;
  const history = sprints.map(sp => {
    const sps = photos.filter(p => `${p.sprintId}|${p.sprintName}` === sp.k);
    return { sp, st: sp.k === cur.k ? st : sprintStats(sps) };
  });
  const kanban = isKanban();
  const bilan = `${kanban ? '' : `<div class="card"><h3>🎯 Objectif du sprint</h3>
      ${goalLinesList.length ? `<ul class="retro-list">${goalLinesList.map(l => { const o = goalObj(l); return `<li>${esc(l)} ${o ? achievedChip(o) || '<span class="muted small">en cours</span>' : ''}</li>`; }).join('')}</ul>` : '<p class="muted small">Aucun objectif saisi dans Jira pour ce sprint.</p>'}
      ${otherObjs.length ? `<h3 style="margin-top:12px">Autres objectifs de l'équipe</h3><ul class="retro-list">${otherObjs.map(o => `<li>${esc(o.title)} ${achievedChip(o) || '<span class="muted small">en cours</span>'}</li>`).join('')}</ul>` : ''}</div>`}
    <div class="summary retro-tiles">
      ${tile('Météo de l\'équipe', st.mean == null ? '—' : `${W[avgWeather(st.mean)].i} ${fmtAvg(st.mean)} <span class="muted small">/ 4</span>`,
        st.mean == null ? 'Aucune météo personnelle saisie.' : `moyenne du sprint${delta != null ? ` · ${delta > 0 ? '↗ +' : delta < 0 ? '↘ ' : '→ '}${fmtAvg(delta)} du premier au dernier jour` : ''}`)}
      ${kanban ? tile('Sujets terminés', st.done, 'terminés pendant la période')
        : tile('Sujets terminés', `${st.done} <span class="muted small">/ ${st.tracked}</span>`,
        `${st.tracked ? Math.round((100 * st.done) / st.tracked) : 0} % des sujets suivis${st.added ? ` · ${st.added} ajouté(s) en cours de sprint` : ''}`)}
      ${tile('Dates cibles révisées', st.revised, st.revised ? `décalage cumulé : ${st.shift > 0 ? '+' : ''}${st.shift} jour(s)` : 'aucune révision')}
      ${tile('Alertes levées', st.alerts, `sur ${st.photos} photo(s)`)}
    </div>
    <div class="rt-two">
      ${isCurrentSprint && !isKanban() ? `<div class="card"><h3>Burndown du sprint</h3>${burndownHTML(active().burndown, active().velocity)}</div>` : ''}
      ${isCurrentSprint && isKanban() ? `<div class="card"><h3>Débit de l'équipe</h3>${throughputHTML(active().throughput)}</div>` : ''}
      <div class="card"><h3>Météo moyenne de l'équipe, jour après jour</h3>${teamTrendSVG(st.avgs)}</div></div>
    ${kanban ? `<div class="card"><h3>Cycle time</h3>${cycleHTML(cycle)}</div>` : ''}
    <div class="rt-two">
      <div class="card"><h3>Sujets passés par le brouillard ou l'orage</h3>
        ${journeys.length ? `<ul class="retro-list">${journeys.map(j => `<li>${j.s.jiraKey ? keyBadge(j.s.jiraKey, j.s.jiraType) + ' ' : ''}${esc(j.s.title)}
          <div class="small">${j.path.map(w => `<span title="${W[w].l}">${W[w].i}</span>`).join(' → ')}${j.done ? ' → ✅' : ''}
          <span class="muted">· ${j.bad} jour(s) en brouillard ou orage${j.s.revisionCount ? ` · 📅 révisée ${j.s.revisionCount}×` : ''}</span></div></li>`).join('')}</ul>`
          : '<p class="muted small">Aucun sujet n\'est passé par le brouillard ou l\'orage.</p>'}</div>
      ${isCurrentSprint ? '' : `<div class="card"><h3>Sujets non terminés à la fin du sprint</h3>${open.length ? `<ul class="retro-list">${open.map(s => `<li>${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType) + ' ' : ''}${esc(s.title)}${s.out ? ' ' + OUT_TAG : ''}</li>`).join('')}</ul>` : '<p class="muted small">Tous les sujets suivis ont été terminés. 🎉</p>'}</div>`}</div>
    ${(h => h ? `<div class="card">${h}</div>` : '')(epicRetroHTML(rows, ps, isCurrentSprint))}
    <details class="card rt-fold" open><summary><b>Comparaison avec ${isCurrentSprint ? 'les sprints précédents' : 'les autres sprints'}</b></summary>
      <div class="timeline"><table class="compare"><thead><tr><th>Sprint</th><th>Météo équipe</th><th>Terminés</th><th title="Story points terminés dans le sprint (Jira)">Vélocité</th><th>Dates révisées</th><th>Alertes</th></tr></thead>
        <tbody>${history.map(({ sp, st: x }) => `<tr${sp.k === cur.k ? ' class="cur"' : ''}><td>${esc(sp.name)}</td>
          <td>${x.mean == null ? '—' : `${W[avgWeather(x.mean)].i} ${fmtAvg(x.mean)}`}</td>
          <td>${kanban ? x.done : `${x.done} / ${x.tracked}`}</td><td>${velocityCell(sp)}</td><td>${x.revised}</td><td>${x.alerts}</td></tr>`).join('')}</tbody></table></div></details>`;
  return retroShellHTML(cur, allSprints, `${esc(cur.name)}${isCurrentSprint ? ' · sprint en cours' : ''}`, isCurrentSprint,
    { bilan, atelier: retroAnimHTML(cur), suivi: retroSuiviHTML(cur, isCurrentSprint) });
}

// Lignes de la vue d'ensemble rangées par epic, comme au tableau : un en-tête repliable par epic (au rang de son
// premier ticket), puis « Sans epic ». `row(s, inEpic)` rend la ligne d'un sujet, `span` le nombre de colonnes,
// `dayCells(items)` les cellules jour par jour de l'en-tête d'une epic (sa météo à chaque photo).
function historyRowsHTML(rows, span, row, dayCells) {
  if (!S.byEpic || !rows.some(s => s.epic?.key)) return rows.map(s => row(s, false)).join('');
  const collapsed = collapsedKeys('repliesHist');
  const blocks = new Map();
  for (const s of rows) {
    const k = s.epic?.key || NO_EPIC;
    if (!blocks.has(k)) blocks.set(k, { epic: s.epic, items: [] });
    blocks.get(k).items.push(s);
  }
  const loose = blocks.get(NO_EPIC);
  blocks.delete(NO_EPIC);
  const block = (k, label, items) => {
    const folded = collapsed.has(k);
    const head = `<span class="fold-icon" aria-hidden="true">${folded ? '▸' : '▾'}</span> ${label}`;
    return `<tr class="epic${k === NO_EPIC ? ' none' : ''}" data-epic="${esc(k)}" title="Cliquez pour ${folded ? 'déplier' : 'replier'} ces tickets">
      ${k === NO_EPIC || !dayCells ? `<td colspan="${span}">${head}</td>` : `<td>${head}</td>${dayCells(items)}`}</tr>`
      + (folded ? '' : items.map(s => row(s, k !== NO_EPIC)).join(''));
  };
  return [...blocks].map(([k, b]) => block(k, `${keyBadge(k, 'Epic')} <b>${esc(b.epic.summary)}</b>`, b.items)).join('')
    + (loose ? block(NO_EPIC, '<b>Sans epic</b>', loose.items) : '');
}

async function renderHistory(mode = 'history') {
  const isRetro = mode === 'retro';
  if (!isRetro && S.histTab === 'trends') return renderTrends();
  const a = active();
  $('#main').innerHTML = `<p class="muted">⏳ Chargement ${isRetro ? 'de la rétrospective' : 'de l\'historique'}…</p>`;
  let photos;
  try { photos = await api('GET', '/photos'); } catch (e) { return toast(e.message, true); }
  // La rétrospective propose aussi les sprints Jira de l'équipe qui n'ont pas de photo (voir renderRetroSansPhoto).
  const jiraSprints = isRetro ? await retroJiraSprints() : [];
  if (!photos.length && !jiraSprints.length) { $('#main').innerHTML = `<div class="card"><h2>${isRetro ? 'Rétrospective' : 'Historique'}</h2>${emptyHTML('Aucune photo pour l\'instant : prenez la première à la fin du prochain daily.', '<button class="btn" id="emptyBoard">Aller au tableau</button>')}</div>`; $('#emptyBoard').addEventListener('click', () => { S.view = S.lastDaily; render(); }); return; }
  const photoSprints = [];
  photos.forEach(p => { const k = `${p.sprintId}|${p.sprintName}`; if (!photoSprints.find(s => s.k === k)) photoSprints.push({ k, id: p.sprintId, name: p.sprintName }); });
  photoSprints.reverse();
  const sprints = isRetro ? mergeRetroSprints(photoSprints, jiraSprints) : photoSprints;
  // Par défaut : le sprint avec photos le plus récent (sinon le plus récent tout court).
  if (!S.historySprint || !sprints.find(s => s.k === S.historySprint)) S.historySprint = (photoSprints[0] || sprints[0]).k;
  const cur = sprints.find(s => s.k === S.historySprint);
  const ps = photos.filter(p => `${p.sprintId}|${p.sprintName}` === cur.k);
  if (isRetro && !ps.length) return renderRetroSansPhoto(cur, sprints);
  // Équipe Kanban : cycle time de la période, calculé par le serveur.
  const cycle = isRetro && isKanban() ? await api('GET', `/sprint-subjects?id=${cur.id}`).then(d => d.cycle, () => null) : null;
  const byDate = Object.fromEntries(ps.map(p => [p.date, p]));
  let dates = ps.map(p => p.date);
  if (a.sprint && a.sprint.id === cur.id && a.sprint.start) {
    const end = a.sprint.end < S.state.today ? a.sprint.end : S.state.today;
    dates = [...new Set([...weekdaysBetween(a.sprint.start, end), ...dates])].sort();
  }
  const subj = new Map();
  ps.forEach(p => (p.subjects || []).forEach(s => subj.set(s.id, s)));
  // Pour le sprint affiché dans l'outil, la vue d'ensemble reflète aussi l'état actuel des sujets :
  // un sujet terminé depuis la dernière photo (ou absent des photos) apparaît barré.
  const isCurrentSprint = !!(a.sprint && a.sprint.id === cur.id);
  const current = new Map(isCurrentSprint ? (a.subjects || []).filter(s => s.status !== 'archive').map(s => [s.id, s]) : []);
  if (isCurrentSprint) {
    for (const s of current.values()) {
      if (!subj.has(s.id) && ticketKind(s.jiraType) !== 'subtask') subj.set(s.id, { id: s.id, jiraKey: s.jiraKey, jiraType: s.jiraType, title: s.title, rank: s.rank });
    }
  }
  // Lignes dans l'ordre de priorité Jira : rang de la photo la plus récente, sinon rang actuel du sujet.
  const currentRank = Object.fromEntries((a.subjects || []).map(s => [s.id, s.rank]));
  // Sorti du sprint : pour le sprint en cours, ticket marqué « Hors sprint » à la synchronisation ;
  // pour un sprint passé, sujet non terminé photographié pendant le sprint mais absent de sa dernière photo.
  const inLastPhoto = new Set((ps[ps.length - 1].subjects || []).map(s => s.id));
  const rows = [...subj.values()].map(s => {
    const now = current.get(s.id);
    const done = !!s.done || (!!now && isDone(now));
    const out = !done && (isCurrentSprint ? now?.status === 'hors_sprint' : !inLastPhoto.has(s.id));
    // Epic : celle de la photo la plus récente, sinon l'epic actuelle du ticket (photos prises avant l'enregistrement de l'epic).
    const epic = s.epic || (now?.jiraEpic ? { key: now.jiraEpic.key, summary: now.jiraEpic.summary } : null);
    return { ...s, jiraType: s.jiraType || now?.jiraType, jiraStatus: now?.jiraStatus || s.jiraStatus, rank: s.rank ?? currentRank[s.id], done, out, epic };
  }).sort(byJiraRank);
  // Objectifs de l'équipe présents dans les photos du sprint (et objectifs actuels pour le sprint en cours).
  const objMap = new Map();
  ps.forEach(p => (p.objectives || []).forEach(o => objMap.set(o.id, { id: o.id, title: o.title, dueDate: o.dueDate, achievedAt: o.achievedAt || '', missedAt: o.missedAt || '' })));
  if (isCurrentSprint) (a.objectives || []).forEach(o => objMap.set(o.id, { id: o.id, title: o.title, dueDate: o.dueDate, achievedAt: o.achievedAt || '', missedAt: o.missedAt || '' }));
  const objRows = [...objMap.values()];
  const members = new Set(); ps.forEach(p => Object.keys(p.personal || {}).forEach(n => members.add(n)));
  if (isRetro) {
    $('#main').innerHTML = retroHTML(cur, ps, rows, photos, photoSprints, isCurrentSprint, objRows, sprints, cycle);
    bindRetroShell(`retro-${slug(a.client.name)}-${slug(cur.name)}.pdf`);
    bindRetroActions(cur);
    S.retroCtx = { cur, ps, rows, objRows, isCurrentSprint, cycle, goal: isCurrentSprint ? (a.sprint || {}).goal : [...ps].reverse().map(p => p.sprintGoal).find(Boolean), sprintList: sprints.map(s => ({ id: s.id, name: s.name })) };
    retroAnimFill(cur);
    return;
  }
  const cell = (d, f) => { const p = byDate[d]; return p ? f(p) : '<span class="empty" title="Pas de photo ce jour">–</span>'; };

  $('#main').innerHTML = `
    <div class="card">
      <div class="row" style="margin-bottom:12px"><h2>Historique</h2>
        <select id="hs" style="width:auto">${sprints.map(s => `<option value="${esc(s.k)}" ${s.k === cur.k ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
        <label class="row small" style="gap:4px" title="Ranger les tickets sous leur epic"><input type="checkbox" id="hEpicChk" ${S.byEpic ? 'checked' : ''}> Par epic</label>
        <span class="spacer"></span>
        <button class="btn" id="ovPdf">${ico('download')}Vue d'ensemble PDF</button><button class="btn" id="ovPng">${ico('download')}PNG</button>
        <a class="btn" href="/api/export.csv">${ico('download')}CSV</a><a class="btn" href="/api/export.json">${ico('download')}JSON</a>
      </div>
      <div class="synth-wrap"><div class="synthese" id="overview" style="width:auto;min-width:900px">
        <div class="s-head"><div><h1>Vue d'ensemble — ${esc(cur.name)}</h1><div>${esc(a.client.name)} · ${esc(a.teamInfo.boardName)}</div></div><div class="meta">${ps.length} photo(s)</div></div>
        <div class="timeline"><table>
          <thead><tr><th>Sujet</th>${dates.map(d => `<th>${fmtShort(d)}</th>`).join('')}</tr></thead>
          <tbody>
            <tr><td><b>🌡️ Météo moyenne de l'équipe</b></td>${dates.map(d => `<td>${cell(d, p => p.team?.avg != null ? `${W[avgWeather(p.team.avg)].i}<div style="font-size:12px">${fmtAvg(p.team.avg)}</div>` : '·')}</td>`).join('')}</tr>
            ${objRows.length ? `<tr class="sep"><td colspan="${dates.length + 1}">🎯 Objectifs</td></tr>
              ${objRows.map(o => `<tr><td>${esc(o.title)} ${achievedChip(o)}${o.dueDate ? `<div class="muted small">échéance ${fmtDate(o.dueDate)}</div>` : ''}</td>${objectiveCells(o, dates, byDate).join('')}</tr>`).join('')}
              <tr class="sep"><td colspan="${dates.length + 1}">Sujets</td></tr>` : ''}
            ${historyRowsHTML(rows, dates.length + 1, (s, inEpic) => `<tr class="${s.done ? 'done' : ''}${inEpic ? ' in-epic' : ''}"><td>${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType) + ' ' : ''}<span class="stitle">${esc(s.title)}</span>${s.done ? ' ' + doneTag(s.jiraStatus) : ''}${s.out ? ' ' + OUT_TAG : ''}${isBug(s.jiraType) ? ' <span style="color:var(--danger);font-size:12px">🐞 ' + esc(s.jiraType) + '</span>' : ''}</td>${dates.map((d, i) => `<td>${cell(d, p => {
              const x = (p.subjects || []).find(y => y.id === s.id);
              if (!x) return '<span class="empty">·</span>';
              if (x.done) return isIgnored(x.jiraStatus || (current.get(s.id) || {}).jiraStatus) ? '<span title="Ignoré">⊘</span>' : '<span title="Terminé">✅</span>';
              const prevP = dates.slice(0, i).reverse().map(dd => byDate[dd]).find(Boolean);
              const px = prevP && (prevP.subjects || []).find(y => y.id === s.id);
              return `<span title="${W[x.weather].l}">${W[x.weather].i}</span>${px && px.targetDate !== x.targetDate ? '<span title="Date révisée">📅</span>' : ''}${x.openAlerts?.length ? '<span title="Alerte ouverte">⚠️</span>' : ''}`;
            })}</td>`).join('')}</tr>`, items => dates.map(d => `<td>${cell(d, p => {
              const xs = items.map(s => (p.subjects || []).find(y => y.id === s.id)).filter(Boolean);
              return xs.length ? epicWeatherIcon(xs) : '<span class="empty">·</span>';
            })}</td>`).join(''))}
          </tbody></table></div>
        <div class="foot"><span>▲▼= évolution d'un objectif · 🏆 objectif atteint · 📅 date cible révisée · ⚠️ alerte ouverte · ✅ terminé · ⊘ ignoré · ↪ sorti du sprint · – pas de photo ce jour</span><span>Halo</span></div>
      </div></div>
    </div>

    <div class="card" style="margin-top:16px">
      <h3>Synthèses du sprint</h3>
      <div class="photos-list" style="margin-top:8px">${ps.slice().reverse().map(p => `<button class="btn" data-ph="${p.id}">${ico('camera')}${fmtLong(p.date)}</button>`).join('')}</div>
    </div>

    <div class="card" style="margin-top:16px">
      <h3>Comparer deux photos</h3>
      <div class="row" style="margin-top:8px">
        <select id="c1" style="width:auto">${ps.map(p => `<option value="${p.id}">${fmtDate(p.date)}</option>`).join('')}</select> →
        <select id="c2" style="width:auto">${ps.map((p, i) => `<option value="${p.id}" ${i === ps.length - 1 ? 'selected' : ''}>${fmtDate(p.date)}</option>`).join('')}</select>
        <button class="btn" id="cmp">Comparer</button>
      </div>
      <div id="cmpOut" style="margin-top:10px"></div>
    </div>

    ${members.size ? `<div class="card" style="margin-top:16px">
      <h3>Météo personnelle par membre</h3>
      <p class="muted small">Visible uniquement par vous : jamais incluse dans les synthèses ni la vue d'ensemble exportée.</p>
      <div class="timeline"><table><thead><tr><th>Membre</th>${dates.map(d => `<th>${fmtShort(d)}</th>`).join('')}</tr></thead>
      <tbody>${[...members].sort().map(n => `<tr><td>${esc(n)}</td>${dates.map(d => `<td>${cell(d, p => p.personal?.[n] ? W[p.personal[n]].i : '<span class="empty">·</span>')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    </div>` : ''}`;

  $('#hs').addEventListener('change', e => { S.historySprint = e.target.value; renderHistory(); });
  $('#hEpicChk').addEventListener('change', e => { S.byEpic = e.target.checked; savePref('parEpic', S.byEpic ? '1' : ''); renderHistory(); });
  $$('#overview tr[data-epic]').forEach(tr => tr.addEventListener('click', () => { toggleCollapsed(tr.dataset.epic, 'repliesHist'); renderHistory(); }));
  const ov = $('#overview');
  $('#ovPdf').addEventListener('click', () => run(() => exportPDF(ov, `meteo-${slug(a.client.name)}-${slug(cur.name)}.pdf`)));
  $('#ovPng').addEventListener('click', () => run(() => exportPNG(ov, `meteo-${slug(a.client.name)}-${slug(cur.name)}.png`)));
  $$('[data-ph]').forEach(b => b.addEventListener('click', () => showSynthese(photos.find(p => p.id === b.dataset.ph))));
  $('#cmp').addEventListener('click', () => {
    const p1 = photos.find(p => p.id === $('#c1').value), p2 = photos.find(p => p.id === $('#c2').value);
    const m1 = Object.fromEntries((p1.subjects || []).map(s => [s.id, s]));
    const diffs = [];
    (p2.subjects || []).forEach(s => {
      const o = m1[s.id];
      const label = `${s.jiraKey ? s.jiraKey + ' ' : ''}${s.title}`;
      if (!o) return diffs.push(`🆕 ${esc(label)} (absent le ${fmtDate(p1.date)})`);
      if (o.weather !== s.weather) diffs.push(`${GRAV[s.weather] < GRAV[o.weather] ? '↘' : '↗'} ${esc(label)} : ${wtag(o.weather)} → ${wtag(s.weather)}`);
      if (o.targetDate !== s.targetDate) diffs.push(`📅 ${esc(label)} : ${fmtDate(o.targetDate)} → ${fmtDate(s.targetDate)}`);
    });
    $('#cmpOut').innerHTML = diffs.length ? `<ul>${diffs.map(d => `<li>${d}</li>`).join('')}</ul>` : '<p class="muted">Aucune différence de météo ni de date cible.</p>';
  });
}

