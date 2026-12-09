'use strict';

// Epics du Tableau : météo, avancement, prévision de fin, retard et rythme d'une epic, et lignes regroupées par epic.
// Utilise le socle (esc, keyBadge, fmtDate…), tableau-filtres.js (isDone, closedInJira) et ticketKind (socle-base.js) et, au moment
// des appels, S (app.js). Chargé après tableau-suggestions.js (qui appelle epicOf et delayText à l'exécution) et avant tableau.js.

// Météo d'une epic : la plus grave de ses tickets en cours (sous-tâches exclues), suivie entre parenthèses de la
// répartition de ses tickets, de la plus grave à la plus clémente pour que la cause se lise en premier.
// `done(s)` dit si un ticket est clos ; sans ticket en cours, l'epic est marquée terminée.
function epicWeatherHTML(items, done = isDone) {
  const open = items.filter(s => !done(s) && ticketKind(s.jiraType) !== 'subtask' && W[s.weather]);
  if (!open.length) return items.length ? '<span class="epic-w" title="Tous les tickets de l\'epic sont terminés">✅</span>' : '';
  const worst = open.reduce((w, s) => (GRAV[s.weather] < GRAV[w] ? s.weather : w), 'soleil');
  const counts = {}; open.forEach(s => { counts[s.weather] = (counts[s.weather] || 0) + 1; });
  return `<span class="epic-w" title="Météo de l'epic : la plus grave de ses ${open.length} ticket(s) en cours">${W[worst].i} ${W[worst].l}</span>
    <span class="epic-dist" title="Répartition des tickets en cours">(${[...ORDER].reverse().filter(w => counts[w]).map(w => `${W[w].i} ${counts[w]}`).join(' · ')})</span>`;
}
// Version courte (icône seule) pour les cellules jour par jour de l'historique.
function epicWeatherIcon(items) {
  const open = items.filter(s => !s.done && W[s.weather]);
  if (!open.length) return '<span title="Tous les tickets de l\'epic sont terminés">✅</span>';
  const worst = open.reduce((w, s) => (GRAV[s.weather] < GRAV[w] ? s.weather : w), 'soleil');
  return `<span title="Epic : ${W[worst].l} (la plus grave de ${open.length} ticket(s))">${W[worst].i}</span>`;
}

// Barre d'avancement d'une epic : US, bugs et enablers terminés / US, bugs et enablers de l'epic dans Jira (tous sprints
// confondus ; tâches et sous-tâches exclues) ; à défaut, parmi ceux du sprint. Le pourcentage s'affiche au survol.
function epicProgressHTML(key, a) {
  const jira = (a.epicProgress || {})[key];
  // Repli : tous les tickets du sprint rattachés à l'epic, y compris les terminés masqués du tableau.
  const byKey = new Map(a.subjects.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const open = a.subjects.filter(s => s.status !== 'archive' && ['us', 'bug', 'enabler'].includes(ticketKind(s.jiraType)) && epicOf(s, byKey)?.key === key);
  const p = jira && jira.total ? jira : { done: open.filter(s => isDone(s) || closedInJira(s)).length, total: open.length };
  if (!p.total) return '';
  const pct = Math.round((100 * p.done) / p.total);
  const tip = `Avancement de l'epic : ${pct} % (${p.done} US, bug(s) ou enabler(s) terminé(s) sur ${p.total}${jira && jira.total ? ', tous sprints confondus' : ' dans ce sprint'})`
    + (jira && jira.total ? `\nPérimètre : ${scopeText(jira.total, (a.epicScopeStart || {})[key])}` : '')
    + (jira?.forecast ? '\n' + forecastText(jira.forecast) : '')
    + (jira?.pace && jira.pace.status !== 'late' && !(jira.forecast && jira.forecast.endDate) ? `\nRythme : ${jira.pace.status === 'ahead' ? 'en avance' : 'dans le rythme'} (${jira.pace.pctDone} % du travail terminé pour ${jira.pace.pctTime} % du temps écoulé)` : '')
    + (jira?.dueDate ? `\nÉchéance de l'epic : ${fmtDate(jira.dueDate)}` : '');
  return `<span class="epic-progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(tip)}" title="${esc(tip)}"><span style="width:${pct}%"></span></span>`;
}

// Prévision de fin d'une epic, en clair (calculée au serveur : rythme réel en jours ouvrés depuis le début du travail).
function forecastText(f) {
  if (!f) return '';
  if (f.daysLeft === 0) return 'Epic terminée';
  if (f.daysLeft == null) return 'Pas de fin estimée : aucun ticket de l\'epic clos récemment pour mesurer le rythme';
  if (f.mode === 'velocity') {
    const v = String(f.velocity).replace('.', ',');
    const n1 = x => String(x).replace('.', ',');
    const range = f.optEndDate ? ` · fourchette : ${fmtDate(f.optEndDate)} (vélocité haute, ${n1(f.velocityHigh)} pts/sprint) à ${f.pesEndDate ? `${fmtDate(f.pesEndDate)} (vélocité basse, ${n1(f.velocityLow)} pts/sprint)` : 'indéterminée (vélocité basse nulle)'}` : '';
    return `Fin estimée : vers le ${fmtDate(f.endDate)} (≈ ${f.daysLeft} jour(s) ouvré(s)) · ${f.pointsLeft} point(s) restant(s) à la vélocité de ${v} point(s) par sprint (moyenne des ${f.sprints} dernier(s) sprint(s))${range}`
      + (f.unestimated ? ` · ${f.unestimated} ticket(s) sans estimation non comptés` : '');
  }
  const rate = String(f.rate || '< 0,1').replace('.', ',');
  return `Fin estimée : vers le ${fmtDate(f.endDate)} (≈ ${f.daysLeft} jour(s) ouvré(s)) · rythme ${rate} ticket(s) clos par jour ouvré depuis le ${fmtDate(f.since)}`;
}

// Retard d'une epic sur son échéance Jira, en clair (court pour les pastilles, long pour les infobulles).
function delayText(d, long = false) {
  if (!d) return '';
  if (d.overdue) return long ? `Échéance de l'epic dépassée (${fmtDate(d.dueDate)}) et epic non terminée` : `Échéance dépassée (${fmtDate(d.dueDate)})`;
  // Retard enregistré avant le calcul au rythme (en attendant la prochaine synchronisation Jira).
  if (d.pctDone == null) return long ? `Fin estimée le ${fmtDate(d.endDate)}, ${d.days} jour(s) ouvré(s) après l'échéance de l'epic (${fmtDate(d.dueDate)})` : `+${d.days} j après l'échéance (${fmtDate(d.dueDate)})`;
  const lost = d.lost ? ` ; ≈ ${d.lost} ${d.unit === 'points' ? 'point(s)' : 'ticket(s)'} probablement non terminé(s) à l'échéance` : '';
  return long ? `En retard sur l'échéance de l'epic (${fmtDate(d.dueDate)}) : ${d.pctDone} % du travail terminé (${d.unit}) pour ${d.pctTime} % du temps écoulé${lost}`
    : `En retard : ${d.pctDone} % fait pour ${d.pctTime} % du temps`;
}
// Epic à risque : la fin estimée moyenne tombe 1 jour ouvré après l'échéance.
function riskText(r, long = false) {
  if (!r) return '';
  if (!long) return 'À risque';
  return `À risque : fin estimée le ${fmtDate(r.endDate)}, ${r.days} jour ouvré après l'échéance de l'epic (${fmtDate(r.dueDate)})`;
}
// « Dans les temps » / « En avance » d'une epic : d'après la fin estimée moyenne face à l'échéance, à défaut d'après le rythme
// (sans fin estimée). Renvoie { label, tip } ou null.
function onTimeInfo(e) {
  if (!e) return null;
  if (e.onTime) return { label: e.onTime.status === 'ahead' ? 'En avance' : 'Dans les temps', tip: `Fin estimée le ${fmtDate(e.onTime.endDate)} (moyenne), ${e.onTime.status === 'ahead' ? `${-e.onTime.days} jour(s) ouvré(s) avant` : 'pile à'} l'échéance de l'epic (${fmtDate(e.onTime.dueDate)})` };
  if (e.pace && e.pace.status !== 'late' && !(e.forecast && e.forecast.endDate)) return { label: paceText(e.pace), tip: paceTip(e.pace) };
  return null;
}
// Verdict de rythme d'une epic quand il n'y a pas de retard : « Dans les temps » ou « En avance » (rien avant 20 % du temps écoulé).
function paceText(pace) { return pace ? (pace.status === 'ahead' ? 'En avance' : 'Dans les temps') : ''; }
function paceTip(pace) { return `${paceText(pace)} : ${pace.pctDone} % du travail terminé pour ${pace.pctTime} % du temps écoulé`; }
// Échéance de l'epic et fin estimée (moyenne de la prévision), côte à côte pour les comparer ; la fourchette du verdict est dans l'infobulle.
function datesNote(e) {
  if (!e || !e.dueDate) return '';
  const f = e.forecast || {};
  const end = f.endDate ? ` · fin estimée ${fmtDate(f.endDate)}` : '';
  const tip = f.optEndDate ? `Fourchette des derniers sprints : du meilleur rythme (${fmtDate(f.optEndDate)}) au plus lent (${f.pesEndDate ? fmtDate(f.pesEndDate) : 'indéterminé'}) ; le verdict (en retard, à risque, dans les temps, en avance) est fondé sur la fin estimée affichée, la moyenne` : '';
  return ` <span class="muted small epic-dates"${tip ? ` title="${esc(tip)}"` : ''}>échéance ${fmtDate(e.dueDate)}${end}</span>`;
}
function paceChip(e) {
  if (!e) return '';
  const dates = datesNote(e);
  if (e.delay) return delayChip(e.delay) + dates;
  if (e.risk) return ` <span class="chip worse" title="${esc(riskText(e.risk, true))}">⚠️ À risque</span>${dates}`;
  const ot = onTimeInfo(e);
  return (ot ? ` <span class="chip done" title="${esc(ot.tip)}">✓ ${ot.label}</span>` : '') + dates;
}
function delayChip(d) { return d ? ` <span class="chip late" title="${esc(delayText(d, true))}">⚠️ ${esc(delayText(d))}</span>` : ''; }

// Évolution du périmètre d'une epic depuis la première photo du sprint : « 11 tickets (+3 depuis le début du sprint) ».
function scopeText(total, start) {
  if (start == null || start === total) return `${total} ticket(s)`;
  return `${total} ticket(s) (${total > start ? '+' : ''}${total - start} depuis le début du sprint)`;
}

// Epic d'un sujet : la sienne, sinon celle de son parent (une sous-tâche hérite de l'epic de sa story).
function epicOf(s, byKey) {
  for (let x = s, i = 0; x && i < 5; x = byKey.get(x.jiraParent), i++) if (x.jiraEpic?.key) return x.jiraEpic;
  return null;
}

// Range les tickets sous un en-tête par epic, dans l'ordre de leur premier ticket ; les tickets sans epic suivent,
// sous « Sans epic ». Un ticket et ses sous-tâches forment un bloc indivisible. Une epic présente elle-même dans la
// liste n'a pas d'en-tête : ses tickets sont ses enfants.
const NO_EPIC = '__sans_epic__';
function epicRowsHTML(nested, group, byKey, collapsed, row, a) {
  if (!S.byEpic) return nested.map(s => row(s, group)).join('');
  const keys = new Set(group.map(s => s.jiraKey).filter(Boolean));
  const units = [];
  for (const s of nested) {
    if (s.jiraParent && keys.has(s.jiraParent) && units.length) units[units.length - 1].push(s);
    else units.push([s]);
  }
  const blocks = new Map();
  for (const u of units) {
    const e = epicOf(u[0], byKey);
    const k = e && !keys.has(e.key) ? e.key : NO_EPIC;
    if (!blocks.has(k)) blocks.set(k, { epic: k === NO_EPIC ? null : e, items: [] });
    blocks.get(k).items.push(...u);
  }
  const loose = blocks.get(NO_EPIC);
  blocks.delete(NO_EPIC);
  if (!blocks.size) return nested.map(s => row(s, group)).join(''); // aucune epic : pas d'en-tête
  const header = (key, label, n, folded) => `<tr class="epic${key === NO_EPIC ? ' none' : ''}" data-epic="${esc(key)}" title="Cliquez pour ${folded ? 'déplier' : 'replier'} ces tickets"><td colspan="6">
      <span class="fold-icon" aria-hidden="true">${folded ? '▸' : '▾'}</span> ${label}</td></tr>`;
  const block = (key, label, items) => {
    const folded = collapsed.has(key);
    return header(key, label, items.length, folded) + (folded ? '' : items.map(s => row(s, group, key !== NO_EPIC)).join(''));
  };
  return [...blocks].map(([k, b]) => block(k, `${epicWeatherHTML(b.items, s => isDone(s) || closedInJira(s))} <span class="epic-sep"></span> ${keyBadge(k, 'Epic', b.epic.url)} <b>${esc(b.epic.summary)}</b> ${epicProgressHTML(k, a)}${paceChip((a.epicProgress || {})[k])}`, b.items)).join('')
    + (loose ? block(NO_EPIC, '<b>Sans epic</b>', loose.items) : '');
}
