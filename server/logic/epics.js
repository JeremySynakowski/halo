'use strict';
// Avancement, prévision et risque des epics.

const { addWorkdays, workdaysSince, workdaysGap } = require('./temps');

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

module.exports = { epicForecast, epicStart, epicPace, epicVerdict, epicDelay, epicRisk, epicOnTime };
