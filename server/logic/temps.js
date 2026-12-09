'use strict';
// Dates et jours ouvrés.


function pad(n) { return String(n).padStart(2, '0'); }

// Date du jour au format AAAA-MM-JJ, dans le fuseau du poste.
function dateStr(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

function isWeekend(d) { return d.getDay() === 0 || d.getDay() === 6; }

function nowISO() { return new Date().toISOString(); }

// Les dates « zéro » écrites par la version Go valent « jamais ».
function isZeroTime(t) { return !t || String(t).startsWith('0001-'); }

// Début du jour ouvré précédent (ISO) : point de comparaison des mouvements Jira tant qu'aucune photo n'existe.
function previousWorkday(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  do d.setDate(d.getDate() - 1); while (d.getDay() === 0 || d.getDay() === 6);
  return d.toISOString();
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

// Jours ouvrés de `from` à `to`, bornes incluses (au moins 1) : un ticket commencé et fini le même jour a pris 1 jour.
function workdaysSpan(from, to) {
  const d = new Date(from + 'T12:00:00Z').getUTCDay();
  return Math.max(1, workdaysSince(from, to) + (d % 6 !== 0 ? 1 : 0));
}

// Écart signé en jours ouvrés entre la fin estimée et l'échéance : positif si la fin estimée est après l'échéance.
function workdaysGap(dueDate, endDate) {
  return endDate > dueDate ? workdaysSince(dueDate, endDate) : -workdaysSince(endDate, dueDate);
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

module.exports = { dateStr, isWeekend, nowISO, isZeroTime, previousWorkday, addWorkdays, workdaysSince, workdaysSpan, workdaysGap, daysLeft };
