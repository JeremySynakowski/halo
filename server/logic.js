'use strict';
// Règles métier : journée, sprint affiché, synchronisation Jira, météo d'équipe et photo du jour.

const crypto = require('node:crypto');
const KB = require('./kanban');

// Valeurs de météo, de la plus grave à la meilleure.
const WEATHERS = ['orage', 'brouillard', 'nuage', 'soleil'];
const validWeather = w => WEATHERS.includes(w);
const gravity = w => (WEATHERS.includes(w) ? WEATHERS.indexOf(w) : 3); // 0 = orage … 3 = soleil
const score = w => gravity(w) + 1; // barème de la météo moyenne : Soleil = 4 … Orage = 1

const newID = () => crypto.randomBytes(8).toString('hex');
// Identifiant calculé (même forme qu'un identifiant aléatoire) : deux postes qui importent le même ticket Jira ou le même
// objectif de sprint produisent le même identifiant, ce qui évite les doublons à la synchronisation entre postes.
const stableID = (...parts) => crypto.createHash('sha1').update(parts.join('\u0001')).digest('hex').slice(0, 16);

function pad(n) { return String(n).padStart(2, '0'); }
// Date du jour au format AAAA-MM-JJ, dans le fuseau du poste.
function dateStr(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function isWeekend(d) { return d.getDay() === 0 || d.getDay() === 6; }
function nowISO() { return new Date().toISOString(); }
// Les dates « zéro » écrites par la version Go valent « jamais ».
function isZeroTime(t) { return !t || String(t).startsWith('0001-'); }

// rollover remet à zéro les saisies du daily au premier accès d'une nouvelle journée (SUJ-09, MEP-12).
function rollover(t, now = new Date()) {
  const today = dateStr(now);
  if (t.daily && t.daily.date === today) return false;
  for (const s of t.subjects || []) {
    if (s.dailyObjective) s.prevDailyObjective = s.dailyObjective;
    s.dailyObjective = '';
  }
  t.daily = { date: today, personal: {}, absent: {}, keyPoints: '' };
  return true;
}

// inSprint : le sujet appartient-il au sprint affiché ? Les sujets manuels sans sprint sont toujours visibles.
function inSprint(s, t) {
  if (!s.sprintIds || s.sprintIds.length === 0) return true;
  if (!t.sprint) return false;
  return s.sprintIds.includes(t.sprint.id);
}

// isDefaultType reconnaît les user stories et les bugs, quelle que soit la langue de l'instance Jira.
function isDefaultType(name) {
  const n = String(name || '').toLowerCase();
  return ['story', 'récit', 'recit', 'histoire', 'bug', 'bogue', 'anomalie'].some(k => n.includes(k));
}

// shownType : le sujet est-il d'un type affiché pour l'équipe ? Par défaut, les user stories et les bugs.
// Les sujets créés à la main sont toujours affichés.
function shownType(s, t) {
  if (!s.jiraKey) return true;
  if (!t.issueTypes || t.issueTypes.length === 0) return isDefaultType(s.jiraType);
  return t.issueTypes.some(ty => ty.toLowerCase() === String(s.jiraType || '').toLowerCase());
}

// visible : le sujet apparaît-il sur le tableau et dans la photo du jour ?
const visible = (s, t) => inSprint(s, t) && shownType(s, t);

function addSprint(s, id) {
  s.sprintIds = s.sprintIds || [];
  if (!s.sprintIds.includes(id)) s.sprintIds.push(id);
}

function record(s, field, from, to, at = nowISO()) {
  if ((from || '') === (to || '')) return;
  s.history = s.history || [];
  s.history.push({ at, field, from: from || '', to: to || '' });
}

const openAlerts = s => (s.alerts || []).filter(a => !a.resolvedAt);

// Un sujet est terminé s'il a été marqué comme tel dans l'outil, si son ticket est terminé dans Jira, ou
// (sous-tâche) si son ticket parent est terminé (doneByParent, calculé à l'affichage).
const isDone = s => s.status === 'termine' || !!s.jiraDone || !!s.doneByParent;

// Une sous-tâche est considérée terminée dès que son ticket parent l'est, même si elle est restée ouverte dans
// Jira (oubli fréquent). `byKey` : sujets de l'équipe par clé Jira.
function doneByParent(s, byKey) {
  if (!isSubtaskType(s.jiraType) || isDone(s)) return false;
  const p = byKey.get(s.jiraParent);
  return !!p && isDone(p);
}

// applySync intègre le sprint affiché et ses tickets ; renvoie les assignés absents de la liste des membres (MEP-02).
function applySync(t, jiraURL, sprint, issues, now = nowISO()) {
  t.sprint = sprint;
  t.lastSync = now;
  t.lastSyncError = '';
  if (!sprint) return [];
  if (sprint.state === 'active' && !sprint.kanban) importSprintGoal(t, sprint, now);
  t.subjects = t.subjects || [];
  const byKey = new Map(t.subjects.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const seen = new Set();
  const base = String(jiraURL).replace(/\/+$/, '');
  issues.forEach((is, rank) => {
    seen.add(is.key);
    let s = byKey.get(is.key);
    if (!s) {
      // Kanban : pas de date cible par défaut (la fin de la période n'engage pas le ticket).
      const target = is.dueDate || (sprint.kanban ? '' : sprint.end);
      s = { id: stableID('sujet', t.id || '', is.key), jiraKey: is.key, title: '', objective: '', owner: '', weather: 'soleil', weatherComment: '',
        dailyObjective: '', prevDailyObjective: '', status: 'actif', targetDate: target, initialTargetDate: target,
        sprintIds: [], revisions: [], alerts: [], history: [], createdAt: now };
      t.subjects.push(s);
    }
    addSprint(s, sprint.id);
    s.rank = rank; // position dans l'ordre de priorité Jira du sprint
    s.jiraUrl = `${base}/browse/${is.key}`;
    s.jiraStatus = is.status;
    s.jiraStatusCategory = is.statusCategory || '';
    s.jiraParent = is.parent || ''; // ticket parent (sous-tâche, ou story rattachée à une epic)
    s.jiraFlagged = !!is.flagged;
    s.jiraPoints = is.points ?? null; // estimation en story points
    s.jiraEpic = is.epic ? { key: is.epic.key, summary: is.epic.summary || '', url: `${base}/browse/${is.epic.key}` } : null;
    s.jiraStatusSince = is.statusSince || '';
    s.jiraStartedAt = is.startedAt || '';   // début du travail (premier passage « en cours »), Kanban
    s.jiraTransitions = is.transitions || [];
    s.jiraType = is.type;
    s.jiraDone = !!is.done; // statut de la catégorie « Terminé » dans Jira
    s.jiraClosedAt = is.done ? is.closedAt || '' : '';
    if (s.title) record(s, 'titre', s.title, is.summary, now);
    s.title = is.summary;
    if (is.assignee) {
      if (s.owner) record(s, 'responsable', s.owner, is.assignee, now);
      s.owner = is.assignee;
    }
    if (s.status === 'hors_sprint') s.status = 'actif';
  });
  for (const s of t.subjects) {
    if (s.jiraKey && !seen.has(s.jiraKey) && s.status === 'actif' && inSprint(s, t)) {
      s.status = 'hors_sprint';
      record(s, 'statut', 'actif', 'hors_sprint', now);
    }
  }
  const known = new Set((t.members || []).map(m => m.name.toLowerCase()));
  const missing = [];
  for (const is of issues) {
    const n = is.assignee;
    if (n && !known.has(n.toLowerCase())) { known.add(n.toLowerCase()); missing.push(n); }
  }
  return missing;
}

// Lignes de l'objectif de sprint Jira : une ligne = un objectif, puces et numéros retirés, doublons écartés.
function goalLines(goal) {
  const seen = new Set();
  return String(goal || '').split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, '').trim())
    .filter(l => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase()));
}

// importSprintGoal alimente les objectifs de l'équipe avec l'objectif du sprint actif saisi dans Jira.
// Les objectifs importés d'un sprint précédent sont retirés (ils restent dans les photos et l'historique) ;
// une ligne retirée dans Jira supprime son objectif s'il n'a pas été touché dans l'outil, sinon elle est signalée.
// Les objectifs créés à la main ne sont jamais modifiés.
function importSprintGoal(t, sprint, now = nowISO()) {
  const lines = goalLines(sprint.goal);
  t.objectives = (t.objectives || []).filter(o => !o.jiraSprintId || o.jiraSprintId === sprint.id);
  const touched = o => o.achievedAt || o.missedAt || (o.comments || []).length || (o.history || []).length || o.weather !== o.initialWeather || o.title !== o.jiraGoal;
  t.objectives = t.objectives.filter(o => !o.jiraSprintId || lines.includes(o.jiraGoal) || touched(o));
  for (const o of t.objectives) {
    if (!o.jiraSprintId) continue;
    o.jiraGoalRemoved = !lines.includes(o.jiraGoal);
    if (o.dueAuto && sprint.end && o.dueDate !== sprint.end) o.dueDate = sprint.end; // fin de sprint déplacée dans Jira
  }
  for (const line of lines) {
    if (t.objectives.some(o => o.jiraSprintId === sprint.id && o.jiraGoal === line)) continue;
    t.objectives.push({ id: stableID('objectif', t.id || '', sprint.id, line), title: line, weather: 'soleil', initialWeather: 'soleil', dueDate: sprint.end || '', dueAuto: true,
      createdAt: now, history: [], comments: [], jiraSprintId: sprint.id, jiraGoal: line });
  }
}

// Mouvement de statut Jira d'un sujet depuis un instant (ISO) : premier statut quitté → statut actuel, avec le
// nombre de changements et la date du dernier ; null s'il n'a pas changé de statut depuis.
function moveSince(s, since) {
  const ts = (s.jiraTransitions || []).filter(x => Date.parse(x.at) > Date.parse(since));
  if (!ts.length || ts[0].from === ts[ts.length - 1].to) return null;
  return { from: ts[0].from, to: ts[ts.length - 1].to, count: ts.length, at: ts[ts.length - 1].at };
}

// Début du jour ouvré précédent (ISO) : point de comparaison des mouvements Jira tant qu'aucune photo n'existe.
function previousWorkday(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  do d.setDate(d.getDate() - 1); while (d.getDay() === 0 || d.getDay() === 6);
  return d.toISOString();
}

// Prévision de fin d'une epic à partir de son rythme réel, en jours ouvrés. La période observée commence au début du
// plus ancien sprint (parmi les 3 derniers terminés et le sprint en cours) où l'epic a clos un ticket, et va jusqu'à
// aujourd'hui. Rythme = tickets clos sur la période / jours ouvrés écoulés (au moins 1) ; fin estimée = aujourd'hui +
// reste à faire / rythme. Ex. : 1 US close au bout d'un jour, 4 restantes → fin dans 4 jours ouvrés.
// Renvoie { rate (tickets par jour ouvré), remaining, daysLeft, endDate, since } ; daysLeft vaut null sans rythme mesurable.
function epicForecast(progress, closedSprints, sprint, today, velocity) {
  if (!progress || !progress.total) return null;
  const remaining = progress.total - progress.done;
  if (remaining <= 0) return { rate: 0, remaining: 0, daysLeft: 0, endDate: '', since: '' };
  // Vélocité de l'équipe (story points terminés par jour ouvré) : prioritaire dès que l'epic a des points restants.
  if (velocity && velocity.perDay > 0 && progress.pointsLeft > 0) {
    const daysLeft = Math.ceil(progress.pointsLeft / velocity.perDay);
    // Fourchette : date optimiste (sprint le plus rapide) et pessimiste (le plus lent, absente si sa vélocité est nulle : pas de division par zéro).
    const at = perDay => addWorkdays(today, Math.max(1, Math.ceil(progress.pointsLeft / perDay - 1e-9)));
    return { mode: 'velocity', velocity: velocity.perSprint, velocityLow: velocity.perSprintLow, velocityHigh: velocity.perSprintHigh, sprints: velocity.sprints, pointsLeft: progress.pointsLeft, unestimated: progress.unestimated || 0,
      remaining, daysLeft, endDate: addWorkdays(today, daysLeft),
      optEndDate: velocity.perDayHigh > 0 ? at(velocity.perDayHigh) : addWorkdays(today, daysLeft),
      pesEndDate: velocity.perDayLow > 0 ? at(velocity.perDayLow) : '', since: '' };
  }
  const periods = (closedSprints || []).filter(s => s.start && s.end).sort((a, b) => (a.end < b.end ? 1 : -1)).slice(0, 3);
  if (sprint && sprint.start) periods.unshift({ start: sprint.start, end: today });
  const dates = (progress.doneDates || []).filter(d => d <= today);
  const active = periods.filter(p => dates.some(d => d >= p.start && d <= p.end));
  if (!active.length) return { rate: 0, remaining, daysLeft: null, endDate: '', since: '' };
  const since = active.reduce((m, p) => (p.start < m ? p.start : m), active[0].start);
  const closed = dates.filter(d => d >= since).length;
  const rate = closed / Math.max(1, workdaysSince(since, today));
  const daysLeft = Math.ceil(remaining / rate);
  return { rate: Math.round(rate * 10) / 10, remaining, daysLeft, endDate: addWorkdays(today, daysLeft), since };
}

// « Sprint 0 » (cadrage, sans livraison) : écarté de la vélocité, contrairement à un autre sprint terminé à 0 point, qui compte.
const isSprintZero = name => /\bsprint\s*0\b/i.test(name || '');

// Vélocité de l'équipe : points terminés (en fin de sprint) / jours ouvrés, sur les 3 derniers sprints terminés, hors « Sprint 0 » ;
// un sprint à 0 point terminé est pris en compte. samples : [{ name?, start, end, points }]. Renvoie { perDay, perSprint, sprints } ou null.
function teamVelocity(samples) {
  const used = (samples || []).filter(x => x.start && x.end && typeof x.points === 'number' && !isSprintZero(x.name)).sort((a, b) => (a.end < b.end ? 1 : -1)).slice(0, 3);
  if (!used.length) return null;
  const points = used.reduce((n, x) => n + x.points, 0);
  const days = used.reduce((n, x) => n + Math.max(1, workdaysSince(x.start, x.end) + 1), 0);
  // Fourchette, comme Prism : points du sprint le plus productif et du plus lent, ramenés au jour ouvré par la durée MOYENNE d'un
  // sprint (et non la durée propre à chaque sprint, qui creuserait l'écart si les sprints n'ont pas la même durée). Bornée à
  // la moitié et au double de la moyenne : un sprint atypique (presque vide, ou exceptionnel) ne doit pas étirer les dates à l'infini.
  const avgDays = days / used.length, avgSprint = points / used.length;
  const pts = used.map(x => x.points);
  const lowPts = Math.max(Math.min(...pts), avgSprint / 2), highPts = Math.min(Math.max(...pts), avgSprint * 2);
  const round = x => Math.round(10 * x) / 10;
  return { perDay: points / days, perSprint: round(avgSprint), sprints: used.length,
    perDayHigh: highPts / avgDays, perDayLow: lowPts / avgDays, perSprintHigh: round(highPts), perSprintLow: round(lowPts) };
}

// Burndown du sprint en story points : points restants à la fin de chaque jour ouvré du sprint (jusqu'à aujourd'hui),
// face à la droite idéale (total → 0 entre le début et la fin du sprint). Périmètre : tickets du sprint hors
// sous-tâches et hors tickets sortis du sprint, avec leur estimation actuelle (le périmètre est donc supposé constant :
// un ticket ajouté en cours de sprint compte dès le premier jour). Un ticket clos avant le début compte comme terminé
// dès le premier jour. Renvoie null sans dates de sprint ni point estimé, et pour une période Kanban.
// Renvoie { total, remaining, unestimated, days: [{ date, ideal, remaining (null après aujourd'hui) }] }.
function burndown(subjects, sprint, today) {
  if (!sprint || sprint.kanban || !sprint.start || !sprint.end || sprint.end < sprint.start) return null;
  const inScope = (subjects || []).filter(s => s.jiraKey && !isSubtaskType(s.jiraType) && s.status !== 'hors_sprint' && s.status !== 'archive');
  const estimated = inScope.filter(s => typeof s.jiraPoints === 'number');
  const total = estimated.reduce((n, s) => n + s.jiraPoints, 0);
  if (total <= 0) return null;
  const dates = [];
  for (const d = new Date(sprint.start + 'T12:00:00Z'), e = new Date(sprint.end + 'T12:00:00Z'); d <= e; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() % 6 !== 0) dates.push(d.toISOString().slice(0, 10));
  }
  if (!dates.length) return null;
  const doneAt = date => estimated.reduce((n, s) => n + (s.jiraDone && (s.jiraClosedAt || '') <= date ? s.jiraPoints : 0), 0);
  const steps = Math.max(1, dates.length - 1);
  const days = dates.map((date, i) => ({
    date,
    ideal: Math.round(10 * total * (1 - i / steps)) / 10,
    remaining: date <= today ? total - doneAt(date) : null,
  }));
  return { total, remaining: total - doneAt(today), unestimated: inScope.length - estimated.length, days };
}

// Débit d'une équipe Kanban pour la période affichée (tickets terminés par semaine, voir kanban.js) ; null sinon.
function teamThroughput(t, today) {
  return t && t.sprint && t.sprint.kanban && Array.isArray(t.throughputDone) ? KB.throughput(t.throughputDone, t.sprint, today, (KB.clean(t.kanban) || {}).start) : null;
}

// Début de la période observée d'une epic : début du plus ancien sprint (3 derniers terminés + sprint en cours) où elle a
// clos un ticket, à défaut début du sprint en cours.
function epicStart(progress, closedSprints, sprint, today) {
  const periods = (closedSprints || []).filter(s => s.start && s.end).sort((a, b) => (a.end < b.end ? 1 : -1)).slice(0, 3);
  if (sprint && sprint.start) periods.unshift({ start: sprint.start, end: today });
  const dates = (progress && progress.doneDates || []).filter(d => d <= today);
  const active = periods.filter(p => dates.some(d => d >= p.start && d <= p.end));
  const from = active.length ? active : periods.slice(0, 1);
  return from.reduce((m, p) => (!m || p.start < m ? p.start : m), '');
}

// Rythme d'une epic, à la manière de Prism : part du temps écoulé (journées terminées) entre le début de l'epic et son échéance, comparée à
// la part du travail terminé (story points, à défaut tickets). Verdict seulement une fois 20 % du temps écoulé :
// « late » si l'avancement a plus de 20 points de retard sur le temps, « ahead » s'il a plus de 20 points d'avance,
// « ontrack » sinon. `lost` : travail probablement non terminé à l'échéance si le rythme actuel se poursuit (en retard).
// Renvoie { status, pctTime, pctDone, unit, lost, base, done } ; null sans échéance, sans début ou sans base.
function epicPace(progress, startDate, dueDate, today) {
  if (!progress || !progress.total || progress.done >= progress.total || !dueDate || !startDate || dueDate < startDate) return null;
  const pts = (progress.pointsDone || 0) + (progress.pointsLeft || 0);
  const unit = pts > 0 ? 'points' : 'tickets';
  const base = unit === 'points' ? pts : progress.total;
  const done = unit === 'points' ? progress.pointsDone || 0 : progress.done;
  const len = workdaysSince(startDate, dueDate) + 1;
  // Jours écoulés : jours ouvrés terminés, de la date de début (incluse) à aujourd'hui (exclu, sa journée n'est pas finie).
  const isWork = d => new Date(d + 'T12:00:00Z').getUTCDay() % 6 !== 0;
  const elapsed = Math.max(0, workdaysSince(startDate, today) + (isWork(startDate) ? 1 : 0) - (today > startDate && isWork(today) ? 1 : 0));
  const pctTime = Math.min(100, Math.max(0, (100 * elapsed) / len));
  if (pctTime < 20 || base <= 0) return null;
  const pctDone = (100 * done) / base;
  const status = pctDone < pctTime - 20 ? 'late' : pctDone > pctTime + 20 ? 'ahead' : 'ontrack';
  const lost = status === 'late' ? Math.min(base, Math.max(0, Math.round(base - done / (pctTime / 100)))) : 0;
  return { status, pctTime: Math.round(pctTime), pctDone: Math.round(pctDone), unit, base, done, lost };
}

// Écart signé en jours ouvrés entre la fin estimée et l'échéance : positif si la fin estimée est après l'échéance.
function workdaysGap(dueDate, endDate) {
  return endDate > dueDate ? workdaysSince(dueDate, endDate) : -workdaysSince(endDate, dueDate);
}

// Verdict de la prévision d'une epic, d'après la fin estimée MOYENNE (forecast.endDate) face à l'échéance : c'est un outil de
// prévision, pas une vérité. Écart en jours ouvrés : ≥ 2 après l'échéance « late », 1 après « risk », pile « ontrack »,
// ≥ 1 avant « ahead ». Renvoie { status, days (écart signé), dueDate, endDate } ou null (pas d'échéance, epic terminée,
// échéance passée ou pas de fin estimée).
function epicVerdict(progress, dueDate, today, forecast) {
  if (!dueDate || !progress || progress.done >= progress.total || dueDate < today) return null;
  if (!forecast || !forecast.endDate) return null;
  const days = workdaysGap(dueDate, forecast.endDate);
  return { status: days >= 2 ? 'late' : days === 1 ? 'risk' : days === 0 ? 'ontrack' : 'ahead', days, dueDate, endDate: forecast.endDate };
}

// Retard d'une epic : { overdue: true } si l'échéance est passée et l'epic pas terminée ; { late: true, dueDate, days, endDate }
// si la fin estimée moyenne dépasse l'échéance de 2 jours ouvrés ou plus (voir epicVerdict). Sans fin estimée, repli sur le
// rythme (epicPace) : { late: true, ...rythme } s'il est en retard. null sinon (pas d'échéance, terminée, ou dans les temps).
function epicDelay(progress, pace, dueDate, today, forecast) {
  if (!dueDate || !progress || progress.done >= progress.total) return null;
  if (dueDate < today) return { overdue: true, dueDate };
  const v = epicVerdict(progress, dueDate, today, forecast);
  if (v) return v.status === 'late' ? { late: true, dueDate, days: v.days, endDate: v.endDate } : null;
  if (pace && pace.status === 'late') return { late: true, dueDate, pctTime: pace.pctTime, pctDone: pace.pctDone, unit: pace.unit, lost: pace.lost };
  return null;
}

// Epic « à risque » : la fin estimée moyenne tombe 1 jour ouvré après l'échéance. { risk: true, dueDate, endDate, days } ou null.
function epicRisk(progress, dueDate, today, forecast) {
  const v = epicVerdict(progress, dueDate, today, forecast);
  return v && v.status === 'risk' ? { risk: true, dueDate, endDate: v.endDate, days: v.days } : null;
}

// « ahead » (1 jour ouvré ou plus avant l'échéance) ou « ontrack » (pile) d'après la fin estimée moyenne ; null sinon.
function epicOnTime(progress, dueDate, today, forecast) {
  const v = epicVerdict(progress, dueDate, today, forecast);
  return v && (v.status === 'ahead' || v.status === 'ontrack') ? { status: v.status, days: v.days, dueDate, endDate: v.endDate } : null;
}

// Date (AAAA-MM-JJ) située n jours ouvrés après une date.
function addWorkdays(date, n) {
  const d = new Date(date + 'T12:00:00Z');
  for (let k = 0; k < n;) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6 !== 0) k++; }
  return d.toISOString().slice(0, 10);
}

// Jours ouvrés écoulés depuis une date (AAAA-MM-JJ) jusqu'à aujourd'hui inclus, la date elle-même exclue.
function workdaysSince(since, today) {
  if (!since || !today || since >= today) return 0;
  let n = 0;
  const d = new Date(since + 'T12:00:00Z'), end = new Date(today + 'T12:00:00Z');
  for (d.setUTCDate(d.getUTCDate() + 1); d <= end; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6 !== 0) n++;
  return n;
}

// Ticket qui stagne : statut « en cours » (catégorie Jira) inchangé depuis au moins `days` jours ouvrés.
// Renvoie le nombre de jours, ou 0. Les sujets terminés, manuels ou à faire ne stagnent pas.
function stalledDays(s, today, days) {
  if (!days || !s.jiraKey || isDone(s) || s.jiraStatusCategory !== 'indeterminate') return 0;
  const n = workdaysSince(s.jiraStatusSince, today);
  return n >= days ? n : 0;
}

// Jours ouvrés de `from` à `to`, bornes incluses (au moins 1) : un ticket commencé et fini le même jour a pris 1 jour.
function workdaysSpan(from, to) {
  const d = new Date(from + 'T12:00:00Z').getUTCDay();
  return Math.max(1, workdaysSince(from, to) + (d % 6 !== 0 ? 1 : 0));
}

// Âge d'un ticket en cours (équipe Kanban) : jours ouvrés depuis le début du travail (premier passage « en cours »
// dans Jira), jour de début compris. null pour un ticket à faire, terminé ou créé à la main. Avant la synchronisation
// qui lit cette date, repli sur l'entrée dans le statut actuel (âge minimum).
function ageDays(s, today) {
  if (!s.jiraKey || isDone(s) || s.jiraStatusCategory !== 'indeterminate') return null;
  const since = s.jiraStartedAt || s.jiraStatusSince;
  return since && since <= today ? workdaysSpan(since, today) : null;
}

// Cycle time (équipe Kanban) : tickets terminés entre `from` et `to` (AAAA-MM-JJ, bornes incluses), avec leur durée
// en jours ouvrés du début du travail à la fin, bornes comprises. Les tickets jamais passés « en cours » (terminés
// directement) et les sous-tâches ne comptent pas. Du plus long au plus court.
function cycleTimes(t, from, to) {
  return (t.subjects || []).filter(s => s.jiraKey && s.status !== 'archive' && shownType(s, t) && !isSubtaskType(s.jiraType)
      && s.jiraDone && s.jiraClosedAt >= from && s.jiraClosedAt <= to && s.jiraStartedAt && s.jiraStartedAt <= s.jiraClosedAt)
    .map(s => ({ id: s.id, key: s.jiraKey, title: s.title, startedAt: s.jiraStartedAt, closedAt: s.jiraClosedAt, days: workdaysSpan(s.jiraStartedAt, s.jiraClosedAt) }))
    .sort((a, b) => b.days - a.days || (a.key < b.key ? -1 : 1));
}

// Résumé d'une série de cycle times : nombre, moyenne, médiane, 85e centile (85 % des tickets finis en autant de jours
// ou moins), minimum et maximum ; null si la série est vide.
function cycleStats(items) {
  const v = items.map(x => x.days).sort((a, b) => a - b);
  if (!v.length) return null;
  const pct = p => v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)];
  return { count: v.length, avg: Math.round(10 * v.reduce((n, x) => n + x, 0) / v.length) / 10, median: pct(0.5), p85: pct(0.85), min: v[0], max: v[v.length - 1] };
}

// Cycle time d'une période Kanban : ses tickets terminés, et la référence des KB.HISTORY semaines qui la précèdent
// (sans remonter avant le début du suivi de l'équipe). { period: { stats, items }, ref: stats|null } ou null.
function periodCycle(t, period, today) {
  if (!t || !period || !period.kanban) return null;
  const last = today < period.end ? today : period.end;
  const items = cycleTimes(t, period.start, last);
  const cfg = KB.clean(t.kanban);
  let from = KB.throughputFrom(period);
  if (cfg && cfg.start > from) from = cfg.start;
  const x = new Date(period.start + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - 1);
  const before = x.toISOString().slice(0, 10);   // veille du début de la période
  return { period: { stats: cycleStats(items), items }, ref: from <= before ? cycleStats(cycleTimes(t, from, before)) : null };
}

// Cycle time de la période affichée d'une équipe Kanban ; null pour une équipe Scrum.
const teamCycle = (t, today) => (t && t.sprint && t.sprint.kanban ? periodCycle(t, t.sprint, today) : null);

// Seuil au-delà duquel un ticket en cours « vieillit » (jours ouvrés) : le 85e centile du cycle time habituel quand
// au moins 5 tickets le fondent, sinon le double de l'âge moyen du travail en cours (au moins 5 jours).
function agingLimit(cycle, avgAge, count) {
  const ref = cycle && cycle.ref;
  if (ref && ref.count >= 5) return { days: ref.p85, from: 'p85' };
  return avgAge != null && count > 1 ? { days: Math.max(4, Math.floor(2 * avgAge)), from: 'avg' } : null;
}

// Travail en cours d'une équipe Kanban : tickets affichés au tableau, au statut « en cours » dans Jira.
// Renvoie { count, byStatus: [{ status, count }], avgAge, maxAge, items: [{ id, key, title, status, since, age }] }
// (items : du plus ancien au plus récent), ou null pour une équipe Scrum.
function teamWip(t, today, cycle = teamCycle(t, today)) {
  if (!t || !t.sprint || !t.sprint.kanban) return null;
  const items = (t.subjects || []).filter(s => s.status === 'actif' && visible(s, t))
    .map(s => ({ s, age: ageDays(s, today) })).filter(x => x.age != null)
    .map(({ s, age }) => ({ id: s.id, key: s.jiraKey, title: s.title, status: s.jiraStatus || '', since: s.jiraStartedAt || s.jiraStatusSince, age }))
    .sort((a, b) => b.age - a.age || (a.key < b.key ? -1 : 1));
  const byStatus = new Map();
  for (const x of items) byStatus.set(x.status, (byStatus.get(x.status) || 0) + 1);
  const ages = items.map(x => x.age);
  const avgAge = ages.length ? Math.round(10 * ages.reduce((n, x) => n + x, 0) / ages.length) / 10 : null;
  const limit = agingLimit(cycle, avgAge, items.length);
  for (const x of items) x.old = !!limit && x.age > limit.days;
  return { count: items.length, byStatus: [...byStatus].map(([status, count]) => ({ status, count })), avgAge, maxAge: ages.length ? ages[0] : null, limit, items };
}

// Jours ouvrés restants après aujourd'hui, jusqu'à la fin du sprint incluse.
function daysLeft(now, end) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(end || '');
  if (!m) return 0;
  const e = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
  let n = 0;
  for (; d <= e; d.setDate(d.getDate() + 1)) if (!isWeekend(d)) n++;
  return n;
}

function teamStats(t) {
  const st = { avg: null, counts: {}, responses: 0, present: 0 };
  let sum = 0;
  const d = t.daily || {};
  for (const m of t.members || []) {
    if (!m.active || (d.absent || {})[m.id]) continue;
    st.present++;
    const p = (d.personal || {})[m.id];
    if (p && validWeather(p.weather)) {
      st.responses++;
      st.counts[p.weather] = (st.counts[p.weather] || 0) + 1;
      sum += score(p.weather);
    }
  }
  if (st.responses > 0) st.avg = Math.round((sum / st.responses) * 10) / 10;
  return st;
}

// Évolution de la météo d'un objectif par rapport à une météo précédente : up (amélioration), down, same.
function evolution(weather, prevWeather) {
  if (!prevWeather || !validWeather(prevWeather)) return 'same';
  const d = gravity(weather) - gravity(prevWeather);
  return d > 0 ? 'up' : d < 0 ? 'down' : 'same';
}

// Évolution d'un objectif. Point de départ : la dernière photo d'un jour précédent qui contient l'objectif,
// sinon sa création. Si sa météo a changé depuis, l'évolution reflète le DERNIER changement
// (Orage → Brouillard donne ▲ même après un Nuage → Orage) ; sinon elle compare à la météo de départ.
// Renvoie { ref, evolution, source } avec source = 'change' | 'photo' | 'creation'.
function objectiveEvolution(o, prev) {
  const inPrev = prev && (prev.objectives || []).find(x => x.id === o.id);
  const since = inPrev ? new Date(prev.takenAt) : new Date(o.createdAt || 0);
  const changes = (o.history || []).filter(h => h.field === 'météo' && h.at && new Date(h.at) > since);
  if (changes.length) {
    const last = changes[changes.length - 1];
    return { ref: last.from, evolution: evolution(o.weather, last.from), source: 'change' };
  }
  let ref;
  if (inPrev) ref = inPrev.weather;
  else if (o.initialWeather) ref = o.initialWeather;
  else { const first = (o.history || []).find(h => h.field === 'météo'); ref = first ? first.from : o.weather; }
  return { ref, evolution: evolution(o.weather, ref), source: inPrev ? 'photo' : 'creation' };
}

// Ticket Jira d'un objectif ou d'un impediment (clé, libellé, type) : repris du sujet du tableau si l'élément ne les a pas.
function ticketInfo(t, key, x) {
  if (!key) return {};
  const s = (t.subjects || []).find(y => y.jiraKey === key);
  return { jiraKey: key, jiraSummary: x.jiraSummary || (s && s.title) || '', jiraType: x.jiraType || (s && s.jiraType) || '' };
}
// Objectifs de l'équipe figés dans la photo, avec leur évolution depuis la photo précédente.
function objectivesSnapshot(t, prev) {
  const today = t.daily && t.daily.date;
  return (t.objectives || []).map(o => ({ ...objectiveSnap(o, prev), id: o.id, title: o.title, weather: o.weather, dueDate: o.dueDate || '',
    comment: objectiveComment(o, today), achieved: !!o.achievedAt, achievedAt: o.achievedAt || '', missed: !!o.missedAt, missedAt: o.missedAt || '', sprintGoal: !!o.jiraSprintId, ...ticketInfo(t, o.jiraKey, o),
  }));
}

function objectiveSnap(o, prev) {
  const e = objectiveEvolution(o, prev);
  return { prevWeather: e.ref, evolution: e.evolution };
}

// Commentaire d'un objectif pour une date donnée (un commentaire par jour).
function objectiveComment(o, date) {
  const c = (o.comments || []).find(x => x.date === date);
  return c ? c.text : '';
}

// Les sous-tâches s'affichent au tableau mais pas dans la photo du jour ni dans l'historique.
const isSubtaskType = type => /sous[- ]?t[âa]che|sub[- ]?task/i.test(type || '');

const subjectLabel = s => (s.jiraKey ? `${s.jiraKey} ${s.title}` : s.title);

function buildPhoto(c, t, now, syncWarning) {
  const today = dateStr(now);
  const d = t.daily || {};
  const p = {
    id: newID(), date: today, takenAt: now.toISOString(), sprintId: 0, sprintName: '', sprintEnd: '', daysLeft: 0,
    clientName: c.name, teamName: t.boardName, replaced: false, lastSync: t.lastSync || null, syncWarning: syncWarning || '',
    subjects: [], team: teamStats(t), personal: {}, keyPoints: d.keyPoints || '',
    changes: { first: false, prevDate: '', degraded: [], improved: [], revised: [], alertsOpened: [], alertsResolved: [], moved: [], added: [], closed: [], teamAvgPrev: null },
  };
  if (t.sprint) {
    p.sprintId = t.sprint.id; p.sprintName = t.sprint.name; p.sprintEnd = t.sprint.end; p.sprintGoal = t.sprint.goal || '';
    p.daysLeft = daysLeft(now, t.sprint.end);
  } else {
    p.sprintName = 'Hors sprint';
  }
  for (const m of t.members || []) {
    const per = (d.personal || {})[m.id];
    if (per && m.active && !(d.absent || {})[m.id]) p.personal[m.name] = per.weather;
  }
  for (const s of t.subjects || []) {
    if ((s.status !== 'actif' && s.status !== 'termine') || !visible(s, t) || isSubtaskType(s.jiraType)) continue;
    const done = isDone(s);
    p.subjects.push({
      id: s.id, jiraKey: s.jiraKey || '', jiraType: s.jiraType || '', jiraStatus: s.jiraStatus || '', title: s.title,
      epic: s.jiraEpic ? { key: s.jiraEpic.key, summary: s.jiraEpic.summary || '' } : null, owner: s.owner || '', weather: s.weather,
      weatherComment: s.weatherComment || '', objective: s.objective || '', dailyObjective: s.dailyObjective || '',
      targetDate: s.targetDate || '', initialTargetDate: s.initialTargetDate || '', revisionCount: (s.revisions || []).length,
      overdue: !done && !!s.targetDate && s.targetDate < today, openAlerts: openAlerts(s).map(a => a.reason), rank: s.rank ?? null, done,
      closedAt: done ? (s.jiraDone && s.jiraClosedAt) || s.closedAt || '' : '',
    });
  }
  // Tri par gravité ; à météo égale, les sujets avec alerte d'abord ; les sujets terminés en dernier (tri stable).
  p.subjects.sort((a, b) => (a.done - b.done) || (gravity(a.weather) - gravity(b.weather)) || ((b.openAlerts.length > 0) - (a.openAlerts.length > 0)));

  let prev = null;
  for (const ph of t.photos || []) {
    if (!ph.replaced && ph.date < today && (!prev || ph.date > prev.date)) prev = ph;
  }
  p.objectives = objectivesSnapshot(t, prev);
  // Impediments ouverts à cet instant, figés dans la photo : les plus anciens en tête.
  p.impediments = (t.impediments || []).filter(x => !x.resolvedAt)
    .sort((x, y) => (x.openedAt < y.openedAt ? -1 : x.openedAt > y.openedAt ? 1 : 0))
    .map(x => ({ id: x.id, text: x.text, owner: x.owner || '', key: x.key || '', ...ticketInfo(t, x.key, x), openedAt: x.openedAt, ageDays: workdaysSince(x.openedAt, today) }));
  // Burndown et vélocité figés à cet instant (carte de la synthèse).
  p.burndown = t.sprint ? burndown((t.subjects || []).filter(s => inSprint(s, t)), t.sprint, today) : null;
  p.velocity = t.velocity || null;
  p.throughput = teamThroughput(t, today);   // équipe Kanban : débit à la place du burndown
  // Avancement des epics présentes dans la photo, figé à cet instant (barre de la synthèse, progression dans la rétro).
  p.epicProgress = {};
  for (const s of p.subjects) {
    const e = s.epic && (t.epicProgress || {})[s.epic.key];
    if (e && e.total) p.epicProgress[s.epic.key] = { done: e.done, total: e.total, delay: e.delay || null, risk: e.risk || null, onTime: e.onTime || null, forecast: e.forecast && e.forecast.endDate ? { endDate: e.forecast.endDate } : null, pace: e.pace ? { status: e.pace.status, pctTime: e.pace.pctTime, pctDone: e.pace.pctDone } : null };
  }
  if (!prev) { p.changes.first = true; return p; }
  p.changes.prevDate = prev.date;
  p.changes.teamAvgPrev = prev.team ? prev.team.avg ?? null : null;
  const prevByID = new Map((prev.subjects || []).map(s => [s.id, s]));
  for (const s of p.subjects) {
    const old = prevByID.get(s.id);
    if (!old || s.done) continue; // un sujet clos n'a plus de météo ni de date cible à suivre
    const label = subjectLabel(s);
    if (gravity(s.weather) < gravity(old.weather)) p.changes.degraded.push(`${label} : ${old.weather} → ${s.weather}`);
    else if (gravity(s.weather) > gravity(old.weather)) p.changes.improved.push(`${label} : ${old.weather} → ${s.weather}`);
    if (old.targetDate !== s.targetDate) p.changes.revised.push(`${label} : ${old.targetDate} → ${s.targetDate}`);
  }
  const prevTaken = new Date(prev.takenAt);
  // Mouvements Jira depuis la photo précédente : tickets arrivés dans le sprint, terminés, changés de statut.
  const byID = new Map((t.subjects || []).map(s => [s.id, s]));
  for (const s of p.subjects) {
    const old = prevByID.get(s.id), cur = byID.get(s.id) || {};
    const label = subjectLabel(s);
    if (!old) { if (s.jiraKey && new Date(cur.createdAt) > prevTaken) p.changes.added.push(label); continue; }
    if (s.done && !old.done) { p.changes.closed.push(label); continue; }
    const m = !s.done && moveSince(cur, prev.takenAt);
    if (m) p.changes.moved.push(`${label} : ${m.from} → ${m.to}`);
  }
  for (const s of t.subjects || []) {
    if (!visible(s, t)) continue;
    for (const a of s.alerts || []) {
      if (new Date(a.createdAt) > prevTaken) p.changes.alertsOpened.push(`${subjectLabel(s)} : ${a.reason}`);
      if (a.resolvedAt && new Date(a.resolvedAt) > prevTaken) p.changes.alertsResolved.push(`${subjectLabel(s)} : ${a.reason}`);
    }
  }
  return p;
}

module.exports = {
  WEATHERS, validWeather, gravity, score, newID, stableID, dateStr, isWeekend, nowISO, isZeroTime,
  rollover, inSprint, isDefaultType, shownType, visible, addSprint, record, openAlerts, isDone, doneByParent, workdaysSince, stalledDays, ageDays, teamWip, cycleTimes, cycleStats, periodCycle, teamCycle,
  applySync, importSprintGoal, epicForecast, teamVelocity, burndown, teamThroughput, epicStart, epicPace, isSprintZero, epicDelay, epicRisk, epicOnTime, epicVerdict, workdaysGap, goalLines, moveSince, previousWorkday, daysLeft, teamStats, buildPhoto, isSubtaskType, evolution, objectiveComment, objectiveEvolution,
};
