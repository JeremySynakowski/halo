'use strict';
// Écran Accueil : le bandeau (salutation et « À faire », voir bandeau.js), puis des cartes qui résument sans refaire
// le contenu des autres onglets, chacune avec son bouton vers l'onglet qui détaille. Ordre : ce qui demande l'attention avant le daily
// (alertes, depuis hier, impediments), puis le moyen terme (échéances, tendance), puis la photo :
//  - Tendance de l'équipe : la météo moyenne des derniers jours (Historique) ;
//  - Prochaines échéances : sprint, objectifs, epics/features, jeton Jira (une seule liste, tous onglets confondus) ;
//  - Depuis hier : sujets en baisse et tickets qui ont changé de statut (Tableau) ;
//  - Photo du jour, une fois prise : la miniature, qui s'ouvre en plein écran (rien tant qu'elle n'est pas prise : c'est le bandeau qui le rappelle).

const HOME_TREND = 5, HOME_LIST = 5;

/* ----------------------------- Tendance ----------------------------- */
// Météo moyenne par jour : une valeur par jour (dernière photo non remplacée), plus la moyenne du moment si la photo du jour
// n'est pas prise ; les HOME_TREND derniers jours, du plus ancien au plus récent.
function homeTrendPoints(a, today) {
  const byDate = new Map();
  for (const p of a.photos) if (!p.replaced && p.avg != null && !byDate.has(p.date)) byDate.set(p.date, p.avg);
  if (a.team.avg != null) byDate.set(today, a.team.avg);
  return [...byDate].sort((x, y) => (x[0] < y[0] ? -1 : 1)).slice(-HOME_TREND).map(([date, avg]) => ({ date, avg }));
}
function homeSpark(pts) {
  const Wd = 220, H = 56, L = 8, R = 8, T = 8, B = 8, n = pts.length;
  const x = i => L + (n < 2 ? (Wd - L - R) / 2 : (i * (Wd - L - R)) / (n - 1));
  const y = v => T + ((4 - v) * (H - T - B)) / 3;   // échelle fixe de 1 (orage) à 4 (soleil)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.avg).toFixed(1)}`).join(' ');
  const dots = pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.avg).toFixed(1)}" r="${i === n - 1 ? 4 : 3}" fill="var(--accent)"><title>${fmtShort(p.date)} : ${fmtAvg(p.avg)} / 4</title></circle>`).join('');
  return `<svg class="spark" viewBox="0 0 ${Wd} ${H}" role="img" aria-label="Météo moyenne des ${n} derniers jours : ${pts.map(p => fmtAvg(p.avg)).join(', ')} sur 4"><path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}</svg>`;
}
function homeTrendCard(a, today) {
  const pts = homeTrendPoints(a, today);
  const btn = '<button class="btn small" data-home="history">Voir l’historique</button>';
  if (pts.length < 2) {
    return homeCard('Tendance de l’équipe', `<p class="muted">${pts.length ? 'Première météo enregistrée : la tendance apparaît dès la deuxième journée.' : 'Pas encore de météo de l’équipe : elle apparaît avec le tour de table et la photo du jour.'}</p>`, btn);
  }
  const last = pts[pts.length - 1], prev = pts[pts.length - 2], d = Math.round((last.avg - prev.avg) * 10) / 10;
  const trend = d > 0 ? `<span class="up">↗ +${fmtAvg(d)}</span>` : d < 0 ? `<span class="down">↘ −${fmtAvg(-d)}</span>` : '<span class="muted">→ stable</span>';
  const w = avgWeather(last.avg);
  return homeCard('Tendance de l’équipe', `<div class="trend"><div><div class="big">${W[w].i} ${fmtAvg(last.avg)} <span class="muted small">/ 4</span></div>
    <div class="muted small">${trend} depuis le ${fmtShort(prev.date)}</div></div>${homeSpark(pts)}</div>
    <p class="muted small" style="margin:6px 0 0">${pts.length} derniers jours${last.date === today ? ', dont aujourd’hui' : ''}.</p>`, btn);
}

/* ----------------------------- Échéances ----------------------------- */
// { date, label, tag (pastille de type), kind (couleur de la pastille), go: 'obj' | 'settings' | 'subject:id' | '' }
function homeDeadlines(a, today) {
  const out = [];
  const sp = a.sprint;
  if (sp && sp.end && sp.state !== 'closed') out.push({ date: sp.end, label: `Fin du ${sp.name}`, tag: 'Sprint', kind: 'sprint', go: '' });
  if (sp && sp.end && sp.state !== 'closed') out.push({ date: bdRetroDate(sp.end), label: `Rétrospective du ${sp.name}`, tag: 'Rétro', kind: 'retro', go: '' });
  for (const o of a.objectives || []) if (!o.achievedAt && !o.missedAt && o.dueDate) out.push({ date: o.dueDate, label: o.title, tag: 'Objectif', kind: 'objectif', go: 'objectives' });
  // Epics et features seulement (pas les user stories, bugs, tâches) : échéance Jira de l'epic, ou date cible d'un sujet de ce type
  const seen = new Set();
  const isBig = s => ticketKind(s.jiraType) === 'epic' || /feature|fonctionnalit/i.test(s.jiraType || '');
  for (const s of a.subjects) {
    if (!isBig(s) || s.status !== 'actif' || isDone(s) || closedInJira(s) || !s.targetDate) continue;
    if (s.jiraKey) seen.add(s.jiraKey);
    out.push({ date: s.targetDate, label: s.title, tag: s.jiraKey || 'Epic', kind: 'epic', go: 'subject:' + s.id });
  }
  for (const [key, e] of Object.entries(a.epicProgress || {})) {
    if (!e.dueDate || seen.has(key) || (e.total && e.done >= e.total)) continue;
    const own = a.subjects.find(s => s.jiraKey === key);
    const name = own?.title || a.subjects.find(s => s.jiraEpic?.key === key)?.jiraEpic.summary || key;
    out.push({ date: e.dueDate, label: name, tag: key, kind: 'epic', go: own ? 'subject:' + own.id : '' });
  }
  for (const x of a.actions || []) if (x.status === 'open' && x.due) out.push({ date: x.due, label: x.text + (x.owner ? ` (${x.owner})` : ''), tag: 'Action', kind: 'action', go: 'retro' });
  const exp = a.client.tokenExpiry;
  if (exp) out.push({ date: exp, label: 'Expiration du jeton d’API Jira', tag: 'Jira', kind: 'jira', go: 'settings' });
  // En retard d'abord (le plus ancien en tête), puis à venir ; au plus HOME_LIST lignes
  return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0)).filter(x => x.date >= addDaysStr(today, -30)).slice(0, HOME_LIST);
}
const addDaysStr = (d, n) => bdAdd(d, n);
function homeWhen(date, today) {
  const k = bdUntil(date, today);
  if (k < 0) return `<span class="late">En retard · ${fmtShort(date)}</span>`;
  return k === 0 ? 'Aujourd’hui' : k === 1 ? `Demain · ${fmtShort(date)}` : k <= 7 ? `J-${k} · ${fmtShort(date)}` : fmtShort(date);
}
function homeDeadlinesCard(a, today) {
  const list = homeDeadlines(a, today);
  const body = list.length ? `<ul class="home-list">${list.map(x => `<li><span class="home-when">${homeWhen(x.date, today)}</span>
      <span class="home-what"><span class="chip dl-${x.kind}">${esc(x.tag)}</span> ${x.go ? `<button class="btn link" data-home="${esc(x.go)}">${esc(x.label)}</button>` : esc(x.label)}</span></li>`).join('')}</ul>`
    : '<p class="muted">Aucune échéance à venir.</p>';
  return homeCard('Prochaines échéances', body, '<button class="btn small" data-home="objectives">Voir les objectifs</button>');
}

/* ----------------------------- Depuis hier ----------------------------- */
function homeSinceCard(a, today) {
  const rows = [];
  for (const s of a.subjects) {
    if (s.status !== 'actif' || isDone(s)) continue;
    const prev = a.prevWeather[s.id], worse = prev && GRAV[s.weather] < GRAV[prev];
    const name = `${s.jiraKey ? `<b>${esc(s.jiraKey)}</b> ` : ''}${esc(s.title)}`;
    if (worse) rows.push({ rank: 0, html: `<span class="down">↘</span> <button class="btn link" data-home="subject:${esc(s.id)}">${name}</button> <span class="muted">· ${W[prev].i} → ${W[s.weather].i}</span>` });
    else if (s.move) rows.push({ rank: 1, html: `🔀 <button class="btn link" data-home="subject:${esc(s.id)}">${name}</button> <span class="muted">· ${esc(s.move.from)} → ${esc(s.move.to)}</span>` });
  }
  const up = a.subjects.filter(s => s.status === 'actif' && !isDone(s) && a.prevWeather[s.id] && GRAV[s.weather] > GRAV[a.prevWeather[s.id]]).length;
  const since = a.moveRef ? `au ${fmtTime(a.moveRef)}` : 'à la veille';
  const shown = rows.sort((x, y) => x.rank - y.rank).slice(0, HOME_LIST);
  const body = rows.length || up
    ? `${shown.length ? `<ul class="home-list">${shown.map(r => `<li>${r.html}</li>`).join('')}</ul>` : ''}
      ${rows.length > shown.length ? `<p class="muted small">+ ${rows.length - shown.length} autre${rows.length - shown.length > 1 ? 's' : ''} dans le tableau.</p>` : ''}
      ${up ? `<p class="muted small">↗ ${up} sujet${up > 1 ? 's' : ''} en amélioration.</p>` : ''}`
    : '<p class="muted">Rien de nouveau.</p>';
  return homeCard('Depuis hier', `<p class="muted small" style="margin:0 0 6px">Comparé à ${since} (dernière photo, sinon veille ouvrée).</p>${body}`, '<button class="btn small" data-home="board">Voir le tableau</button>');
}

/* ----------------------------- Impediments ----------------------------- */
function homeImpedimentsCard(a) {
  const open = (a.impediments || []).filter(x => !x.resolvedAt);   // du plus ancien au plus récent
  const body = open.length
    ? `<ul class="home-list">${open.slice(0, HOME_LIST).map(x => `<li><span class="home-when${x.stale ? ' late' : ''}">${ageLabel(x.ageDays)}</span>
        <span class="home-what">${esc(x.text)}${x.owner ? ` <span class="muted">· ${esc(x.owner)}</span>` : ''}</span></li>`).join('')}</ul>
      ${open.length > HOME_LIST ? `<p class="muted small">+ ${open.length - HOME_LIST} autre${open.length - HOME_LIST > 1 ? 's' : ''}.</p>` : ''}`
    : `<p class="muted">${(a.impediments || []).length ? 'Aucun impediment ouvert. 🎉' : 'Aucun impediment enregistré : ajoutez-les au fil des daily.'}</p>`;
  return homeCard('Impediments', body, '<button class="btn small" data-home="impediments">Voir les impediments</button>');
}

/* ----------------------------- Alerte ----------------------------- */
// Brique affichée en tête de l'accueil seulement s'il y a au moins une alerte. Pour ajouter un type d'alerte, ajouter une
// entrée à HOME_ALERTS : { type, label (pastille), test: (a, today) => [{ text, sub?, go }] }.
const HOME_ALERTS = [
  { type: 'retard', label: 'Retard',
    test: a => lateEpics(a).map(e => {
      const own = a.subjects.find(s => s.jiraKey === e.key);
      return { text: `${e.key}${e.summary ? ' · ' + e.summary : ''}`, sub: delayText(e.delay, true), go: own ? 'subject:' + own.id : 'board' };
    }) },
];
function homeAlerts(a, today) {
  return HOME_ALERTS.flatMap(t => t.test(a, today).map(x => ({ ...x, type: t.type, label: t.label })));
}
function homeAlertCard(a, today) {
  const list = homeAlerts(a, today);
  if (!list.length) return '';
  const rows = list.slice(0, HOME_LIST).map(x => `<li><span class="home-when"><span class="chip late">⚠️ ${esc(x.label)}</span></span>
    <span class="home-what"><button class="btn link" data-home="${esc(x.go)}">${esc(x.text)}</button><br><span class="muted small">${esc(x.sub || '')}</span></span></li>`).join('');
  const more = list.length > HOME_LIST ? `<p class="muted small">+ ${list.length - HOME_LIST} autre${list.length - HOME_LIST > 1 ? 's' : ''}.</p>` : '';
  return homeCard(`Alerte${list.length > 1 ? 's' : ''}`, `<ul class="home-list">${rows}</ul>${more}`, '<button class="btn small" data-home="board">Voir le tableau</button>')
    .replace('class="card home-card"', 'class="card home-card home-alert" role="alert"');
}

const homeCard = (title, body, foot) => `<section class="card home-card"><h3>${title}</h3>${body}${foot ? `<div class="home-foot">${foot}</div>` : ""}</section>`;

function homePhotoCard(a) {
  if (!a.photoTodayId) return '';
  return homeCard('Photo du jour', `<div class="photo-body"><button class="thumb" id="photoThumb" title="Afficher la photo du jour en plein écran" aria-label="Afficher la photo du jour en plein écran"><span class="muted small">⏳ Chargement…</span></button>
    <p class="muted small">✓ Prise aujourd’hui</p></div>`, '<button class="btn small" id="homePhotoOpen">Agrandir</button>');
}

function renderHome() {
  const a = active(), today = S.state.today;
  $('#main').innerHTML = `
    ${bandeauHTML(a)}
    ${(a.warnings || []).map(w => `<div class="banner cfg">⚠️ ${esc(w)}</div>`).join('')}
    <div class="home-grid">${homeAlertCard(a, today)}${homeSinceCard(a, today)}${homeImpedimentsCard(a)}${homeDeadlinesCard(a, today)}${homeTrendCard(a, today)}${homePhotoCard(a)}</div>`;
  bdBind(a);
  if (a.photoTodayId) {
    photoThumb(a.photoTodayId, 230);
    $('#homePhotoOpen').addEventListener('click', () => $('#photoThumb').click());
  }
  $$('[data-home]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.home;
    if (k.startsWith('subject:')) { S.view = 'board'; render(); return subjectDetail(k.slice(8)); }
    S.view = ['history', 'objectives', 'board', 'settings', 'impediments', 'retro'].includes(k) ? k : 'board';
    render();
  }));
}
