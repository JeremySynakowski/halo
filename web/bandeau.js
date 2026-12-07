'use strict';
// Bandeau de l'écran Accueil : salutation, date, jour du sprint, puis la liste « À faire ».
// Adapté du bandeau d'accueil de Prism (js/accueil.js et js/afaire.js), avec des rappels propres au Scrum Master.
//
// « À faire » réunit deux sortes de lignes :
//  - des tâches saisies à la main (enregistrées sur le serveur, dans le dossier de données : S.state.todo.items) ;
//  - des rappels automatiques, jamais enregistrés : recalculés à chaque affichage par BD_RULES à partir de l'état du
//    tableau (photo du jour, tour de table, tickets qui n'avancent plus, epics en retard, alertes, fin du sprint).
//    Seules les décisions du Scrum Master sont gardées (S.state.todo.auto) : « C'est fait » (pour aujourd'hui) ou
//    « Plus tard » (masqué jusqu'à demain). Un rappel dont l'action est constatée reste affiché, barré, avec sa preuve.
// Rien n'est reporté ni effacé tout seul, et rien n'est envoyé à Jira.

const BD_SHOW = 5, BD_DONE_DAYS = 7;
// État de l'affichage (non enregistré) : saisie ouverte et son brouillon, liste entière, tâches faites dépliées
const BD = { open: false, all: false, doneOpen: false, draft: null };
const bdDraft = () => BD.draft || (BD.draft = { text: '', due: 'today', date: '', key: '' });

/* ----------------------------- Dates ----------------------------- */
const bdAdd = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
// Rétrospective : le dernier jour (ouvré) du sprint ; sa préparation commence 3 jours ouvrés avant
const bdIsOff = d => { const w = new Date(d + 'T12:00:00').getDay(); return w === 0 || w === 6; };
const bdRetroDate = end => { let d = end; while (bdIsOff(d)) d = bdAdd(d, -1); return d; };
const bdWorkdaysBefore = (d, n) => { while (n > 0) { d = bdAdd(d, -1); if (!bdIsOff(d)) n--; } return d; };
const bdUntil = (d, t) => Math.round((new Date(d + 'T12:00:00') - new Date(t + 'T12:00:00')) / 86400000);
// Dimanche de la semaine (lundi à dimanche) de la date d, k semaines plus tard
const bdWeekEnd = (d, k = 0) => bdAdd(d, 6 - ((new Date(d + 'T12:00:00').getDay() + 6) % 7) + 7 * k);
const bdShort = d => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
// Numéro de semaine ISO 8601 (semaine du jeudi)
function bdWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
// « jour 3 sur 6 du Sprint 3 » : jours ouvrés du sprint affiché, seulement s'il est en cours aujourd'hui
function bdSprintDay(a, today) {
  const sp = a.sprint;
  if (!sp || !sp.start || !sp.end || today < sp.start || today > sp.end) return '';
  const days = weekdaysBetween(sp.start, sp.end);
  if (!days.length) return '';
  const k = Math.max(1, days.filter(d => d <= today).length);
  return `jour ${k} sur ${days.length} du ${esc(sp.name)}`;
}
const bdLate = (x, t) => !x.done && !!x.due && x.due < t;
function bdWhen(x, t) {
  if (x.done) return x.done === t ? '' : `faite le ${bdShort(x.done)}`;
  if (!x.due) return '';
  if (x.due < t) return `En retard · ${bdShort(x.due)}`;
  if (x.week) return x.due === bdWeekEnd(t) ? 'cette semaine' : x.due === bdWeekEnd(t, 1) ? 'semaine prochaine' : `semaine du ${bdShort(bdAdd(x.due, -6))}`;
  const k = bdUntil(x.due, t);
  return k === 0 ? 'aujourd’hui' : k === 1 ? `demain · ${bdShort(x.due)}` : bdShort(x.due);
}
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

/* ----------------------------- Rappels automatiques ----------------------------- */
// Rappel : { id: 'règle|occurrence', text, sub, due, done (preuve, '' si à faire), go: { act, label } }
const bdRem = (rule, occ, o) => Object.assign({ id: `${rule}|${occ}`, sub: '', due: '', done: '', go: null }, o);
const bdGo = (act, label) => ({ act, label });
const bdKeys = (list, f) => list.slice(0, 3).map(x => esc(f(x))).join(', ') + (list.length > 3 ? '…' : '');
// Condensé court et stable d'un ensemble d'éléments : l'identifiant d'un rappel change quand l'ensemble change.
function bdOcc(sprintId, list) {
  let h = 5381;
  for (const ch of list.map(x => x.id).sort().join(',')) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return `${sprintId}:${h.toString(36)}`;
}
const BD_RULES = [
  // Photo du jour : à prendre à la fin du daily, du lundi au vendredi
  { id: 'photo', test: c => {
    if (c.weekend) return null;
    return c.a.photoToday ? bdRem('photo', c.t, { text: 'Prendre la photo du jour', done: 'Photo prise aujourd’hui' })
      : bdRem('photo', c.t, { text: 'Prendre la photo du jour', sub: 'À faire à la fin du daily.', due: c.t, go: bdGo('photo', 'Prendre') });
  } },
  // Tour de table : météos personnelles du jour
  { id: 'tour', test: c => {
    const tm = c.a.team;
    if (c.weekend || !tm.present) return null;
    const miss = tm.present - tm.responses;
    return miss > 0 ? bdRem('tour', c.t, { text: `Tour de table : ${plural(miss, 'membre')} sans météo personnelle aujourd’hui`, sub: `${tm.responses} réponse${tm.responses > 1 ? 's' : ''} sur ${tm.present} présent${tm.present > 1 ? 's' : ''}.`, due: c.t, go: bdGo('team', 'Voir') })
      : bdRem('tour', c.t, { text: 'Tour de table', done: `Les ${tm.present} présents ont saisi leur météo` });
  } },
  // Tickets en cours dont le statut n'a pas bougé (ou signalés) et sans alerte ouverte
  { id: 'stall', test: c => {
    const list = suggestions(c.a);
    return list.length ? bdRem('stall', c.sprintId, { text: `${plural(list.length, 'ticket')} n’avance${list.length > 1 ? 'nt' : ''} plus`, sub: `${bdKeys(list, s => s.jiraKey || s.title)} : à évoquer au daily.`, go: bdGo('suggest', 'Voir') }) : null;
  } },
  // Epics dont la prévision dépasse l'échéance
  { id: 'epics', test: c => {
    const list = lateEpics(c.a);
    return list.length ? bdRem('epics', c.sprintId, { text: `${plural(list.length, 'epic')} en retard prévisible sur ${list.length > 1 ? 'leur' : 'son'} échéance`, sub: bdKeys(list, e => e.key), go: bdGo('suggest', 'Voir') }) : null;
  } },
  // Alertes ouvertes sur les sujets en cours
  { id: 'alerts', test: c => {
    const n = c.a.subjects.filter(s => s.status === 'actif' && !isDone(s) && (s.alerts || []).some(x => !x.resolvedAt)).length;
    return n ? bdRem('alerts', c.sprintId, { text: `${plural(n, 'alerte')} ouverte${n > 1 ? 's' : ''} à suivre`, sub: 'Sujets en cours avec une alerte non résolue.', go: bdGo('alerts', 'Voir') }) : null;
  } },
  // Impediments ouverts : ceux qui durent (3 jours ouvrés ou plus) remontent en tête de la liste
  { id: 'impediments', test: c => {
    const open = (c.a.impediments || []).filter(x => !x.resolvedAt);
    if (!open.length) return null;
    const old = open[0], stale = open.filter(x => x.stale).length;   // triés du plus ancien au plus récent par le serveur
    return bdRem('impediments', c.sprintId, { text: `${plural(open.length, 'impediment')} ouvert${open.length > 1 ? 's' : ''}${stale ? `, dont ${stale} depuis plus de ${STALE_DAYS_UI} jours` : ''}`,
      sub: `Le plus ancien : « ${esc(old.text)} » (${ageLabel(old.ageDays)}).`, due: stale ? c.t : '', go: bdGo('impediments', 'Voir') });
  } },
  // Actions de rétrospective encore ouvertes (échéance dépassée : en retard)
  { id: 'actions', test: c => {
    const open = (c.a.actions || []).filter(x => x.status === 'open');
    if (!open.length) return null;
    const dues = open.filter(x => x.due).map(x => x.due).sort(), late = open.filter(x => x.due && x.due < c.t).length;
    return bdRem('actions', c.sprintId, { text: `${plural(open.length, 'action')} de rétrospective à suivre${late ? `, dont ${late} en retard` : ''}`,
      sub: dues.length ? `Prochaine échéance : ${bdShort(dues[0])}.` : 'Aucune échéance fixée.', due: dues[0] || '', go: bdGo('retro', 'Voir') });
  } },
  // Signaux faibles tirés de l'historique des photos du jour (calculés par le serveur, seuils réglables par équipe).
  // L'occurrence contient un condensé de l'ensemble concerné : « C'est fait » ou « Plus tard » ne masque pas un nouveau cas.
  { id: 'sigmeteo', test: c => {
    const list = (c.a.signals || {}).meteo || [];
    if (!list.length) return null;
    const top = list[0];
    return bdRem('sigmeteo', bdOcc(c.sprintId, list), { text: `${plural(list.length, 'sujet')} en brouillard ou en orage depuis plusieurs jours`,
      sub: `${bdKeys(list, x => `${x.label} (${x.days} jours)`)} : à évoquer au daily${top.days >= 5 ? ', avant que cela ne s’installe' : ''}.`, go: bdGo('board', 'Voir') });
  } },
  { id: 'sigmembre', test: c => {
    const list = (c.a.signals || {}).membre || [];
    if (!list.length) return null;
    return bdRem('sigmembre', bdOcc(c.sprintId, list), { text: `${plural(list.length, 'membre')} en orage depuis plusieurs jours`,
      sub: `${bdKeys(list, x => `${x.label} (${x.days} jours)`)} : un point individuel peut aider. Visible de vous seul.`, go: bdGo('team', 'Voir') });
  } },
  { id: 'sigobjjour', test: c => {
    const list = (c.a.signals || {}).objectifJour || [];
    if (!list.length) return null;
    return bdRem('sigobjjour', bdOcc(c.sprintId, list), { text: `${plural(list.length, 'sujet')} avec le même objectif du jour depuis plusieurs jours`,
      sub: `${bdKeys(list, x => `${x.label} (${x.days} jours)`)} : l’objectif n’avance pas, ou n’est plus mis à jour.`, go: bdGo('board', 'Voir') });
  } },
  { id: 'sigobjechu', test: c => {
    const list = (c.a.signals || {}).objectifsEchus || [];
    if (!list.length) return null;
    return bdRem('sigobjechu', bdOcc(c.sprintId, list), { text: `${plural(list.length, 'objectif')} échu${list.length > 1 ? 's' : ''} sans être atteint${list.length > 1 ? 's' : ''} ni marqué${list.length > 1 ? 's' : ''} manqué${list.length > 1 ? 's' : ''}`,
      sub: `${bdKeys(list, x => x.label)} : à clore ou à replanifier.`, due: list[0].dueDate, go: bdGo('objectives', 'Voir') });
  } },
  { id: 'sigderive', test: c => {
    const d = (c.a.signals || {}).derive;
    if (!d) return null;
    return bdRem('sigderive', c.sprintId, { text: `Le sprint dérive : ${d.remaining} point${d.remaining > 1 ? 's' : ''} restant${d.remaining > 1 ? 's' : ''} pour ${d.ideal} attendus`,
      sub: `${d.pct} % du total du sprint (${d.total} points) au-dessus de la trajectoire idéale.`, go: bdGo('board', 'Voir') });
  } },
  // Préparer la rétrospective : de 3 jours ouvrés avant la rétro (dernier jour du sprint) jusqu'à la rétro
  { id: 'retro', test: c => {
    const sp = c.a.sprint;
    if (!sp || !sp.end || sp.state === 'closed') return null;
    const retro = bdRetroDate(sp.end);
    if (c.t > retro || c.t < bdWorkdaysBefore(retro, 3)) return null;
    const n = (c.a.actions || []).filter(x => x.status === 'open').length;
    return bdRem('retro', sp.id, { text: 'Préparer la rétrospective', sub: `Rétrospective le ${bdShort(retro)}, dernier jour du ${esc(sp.name)}${n ? ` · ${plural(n, 'action')} précédente${n > 1 ? 's' : ''} à relire` : ''}.`, due: retro });
  } },
  // Fin du sprint : le dernier jour ouvré et la veille
  { id: 'end', test: c => {
    const sp = c.a.sprint;
    if (!sp || !sp.end || sp.state === 'closed' || c.t > sp.end) return null;
    const left = weekdaysBetween(c.t, sp.end).length - (c.weekend ? 0 : 1);   // jours ouvrés restants après aujourd'hui
    if (c.weekend || left > 1) return null;
    const when = c.t === sp.end ? 'aujourd’hui' : bdUntil(sp.end, c.t) === 1 ? 'demain' : `le ${bdShort(sp.end)}`;
    return bdRem('end', sp.id, { text: `Le ${esc(sp.name)} se termine ${when}`, sub: 'Dernière photo du sprint.', due: sp.end });
  } },
];
// Rappels du jour, après les décisions du Scrum Master : { open, done }
function bdAutos(a, t) {
  const out = { open: [], done: [] }, auto = (S.state.todo || {}).auto || {};
  const c = { a, t, weekend: S.state.weekend, sprintId: a.sprint ? a.sprint.id : 0 };
  BD_RULES.forEach(rule => {
    let x = null;
    try { x = rule.test(c); } catch (e) { console.error('Rappel « ' + rule.id + ' » : ' + e.message); }
    if (!x) return;
    const d = auto[x.id];
    if (x.done) return out.done.push(x);
    if (d && d.done) return d.done === t ? out.done.push(Object.assign(x, { done: 'Marqué fait aujourd’hui' })) : null;
    if (d && d.until && d.until > t) return null;
    out.open.push(x);
  });
  return out;
}

/* ----------------------------- Affichage ----------------------------- */
function bdAutoRow(x, t) {
  const id = esc(x.id), late = !x.done && !!x.due && x.due < t, when = x.due && !x.done ? bdWhen({ due: x.due, done: '' }, t) : '';
  const go = x.go ? `<button class="btn small go" data-bd="go" data-go="${esc(x.go.act)}">${esc(x.go.label)}${ico('arrow')}</button>` : '';
  const acts = x.done ? '' : `${go}<button class="btn small quiet" data-bd="auto" data-id="${id}" data-do="done">C’est fait</button><button class="btn small quiet" data-bd="auto" data-id="${id}" data-do="later">Plus tard</button>`;
  return `<li class="todo-item todo-mark auto${x.done ? ' done' : ''}"><span class="todo-ico">${ico(x.done ? 'check' : 'bell')}</span>
    <span class="todo-txt"><span class="todo-main" title="${x.text}">${x.done ? `<s>${x.text}</s>` : x.text}</span>
      ${x.done || x.sub ? `<span class="todo-sub">${x.done || x.sub}</span>` : ''}</span>
    <span class="todo-when${late ? ' late' : ''}">${late ? ico('warn') + ' ' : ''}${esc(when)}</span>
    <span class="todo-acts">${acts}</span></li>`;
}
function bdRow(x, t, a) {
  const id = esc(x.id), late = bdLate(x, t), when = bdWhen(x, t), sub = x.key && a.subjects.find(s => s.jiraKey === x.key);
  const key = !x.key ? '' : sub ? keyBadge(x.key, sub.jiraType, sub.jiraUrl) : `<span class="key" title="Pas dans le sprint affiché">${esc(x.key)}</span>`;
  const move = late ? `<button class="btn small" data-bd="move" data-id="${id}" data-to="tomorrow">Demain</button><button class="btn small" data-bd="move" data-id="${id}" data-to="week">Semaine prochaine</button>` : '';
  return `<li class="todo-item${x.done ? ' done' : ''}" data-td-id="${id}"><input type="checkbox" id="td-${id}" data-bd="check" data-id="${id}"${x.done ? ' checked' : ''}>
    <span class="todo-txt" title="${esc(x.text)}"><label for="td-${id}">${x.done ? `<s>${esc(x.text)}</s>` : esc(x.text)}</label>${key}</span>
    <span class="todo-when${late ? ' late' : ''}">${late ? ico('warn') + ' ' : ''}${esc(when)}</span>
    <span class="todo-acts">${move}<button class="btn small quiet" data-bd="del" data-id="${id}" title="Supprimer" aria-label="Supprimer la tâche « ${esc(x.text)} »">${ico('x')}</button></span></li>`;
}
function bdForm(t) {
  const d = bdDraft(), opt = (v, l) => `<option value="${v}"${d.due === v ? ' selected' : ''}>${l}</option>`;
  return `<div class="todo-form" id="todo-form" role="group" aria-label="Nouvelle tâche">
    <label class="sr-only" for="td-text">Nouvelle tâche</label><input type="text" class="td-text" id="td-text" data-td="text" maxlength="300" value="${esc(d.text)}" placeholder="Nouvelle tâche, par exemple « Relancer le PO sur la story bloquée »">
    <select class="td-due" data-td="due" aria-label="Échéance">${opt('today', 'Aujourd’hui')}${opt('week', 'Cette semaine')}${opt('date', 'Date…')}${opt('none', 'Sans date')}</select>
    <input type="date" class="td-date" id="td-date" data-td="date" aria-label="Date d’échéance" min="${t}" value="${esc(d.date)}"${d.due === 'date' ? '' : ' hidden'}>
    <input type="text" class="td-key" id="td-key" data-td="key" maxlength="40" aria-label="Ticket Jira (facultatif)" placeholder="Ticket (facultatif)" value="${esc(d.key)}">
    <button class="btn small primary" data-bd="add">Ajouter</button><button class="btn small quiet" data-bd="cancel">Annuler</button></div>`;
}
// Carte « À faire »
function bdTodoHTML(a, t) {
  const todo = S.state.todo || { items: [], auto: {} }, from = bdAdd(t, -BD_DONE_DAYS), au = bdAutos(a, t);
  const tasks = todo.items.filter(x => !x.done);
  // À faire : en retard et plus proches d'abord ; à échéance égale, les rappels avant les tâches
  const open = [...au.open.map(x => ({ auto: x, due: x.due })), ...tasks.map(x => ({ task: x, due: x.due }))]
    .map((e, n) => Object.assign(e, { n })).sort((p, q) => (p.due || '9999').localeCompare(q.due || '9999') || (!p.auto - !q.auto) || p.n - q.n);
  const today = [...todo.items.filter(x => x.done === t).map(x => ({ task: x })), ...au.done.map(x => ({ auto: x }))];
  const past = todo.items.filter(x => x.done && x.done < t && x.done >= from).sort((p, q) => q.done.localeCompare(p.done));
  const rows = [...open, ...today], shown = BD.all ? rows : rows.slice(0, BD_SHOW), more = rows.length - BD_SHOW;
  const n = open.length, line = e => e.auto ? bdAutoRow(e.auto, t) : bdRow(e.task, t, a);
  const list = rows.length ? `<ul class="todo-list">${shown.map(line).join('')}</ul>`
    : '<p class="todo-empty">Rien à faire pour l’instant : les rappels du daily et du sprint apparaîtront ici.</p>';
  const moreBtn = more > 0 ? `<button class="btn link" data-bd="more" aria-expanded="${BD.all}">${BD.all ? 'Réduire la liste' : `+ ${more} autre${more > 1 ? 's' : ''}`}</button>` : '';
  const done = past.length ? `<details class="todo-done"${BD.doneOpen ? ' open' : ''}><summary data-bd="done">${plural(past.length, 'tâche')} faite${past.length > 1 ? 's' : ''}</summary>
    <ul class="todo-list">${past.map(x => bdRow(x, t, a)).join('')}</ul></details>` : '';
  return `<section class="todo" id="todo" aria-labelledby="todo-h">
    <div class="todo-head"><h3 id="todo-h" tabindex="-1">À faire${n ? ` <span class="muted">(${n})</span>` : ''}</h3>
      <button class="btn small" data-bd="open" aria-expanded="${BD.open}" aria-controls="todo-form">${ico('plus')}Ajouter une tâche</button></div>
    ${BD.open ? bdForm(t) : ''}${list}${moreBtn || done ? `<div class="todo-foot">${moreBtn}${done}</div>` : ''}</section>`;
}
// Le bandeau : salutation (nom du compte Jira du profil actif), date, semaine, jour du sprint ; dessous « À faire »
function bandeauHTML(a) {
  const now = new Date(), t = S.state.today, name = a.client.userName || '';
  const hi = `${now.getHours() >= 18 ? 'Bonsoir' : 'Bonjour'}${name ? ' ' + esc(name) : ''}`;
  const day = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const line = [`Nous sommes le ${esc(day)}`, `semaine ${bdWeek(now)}`, bdSprintDay(a, t)].filter(Boolean).join(' · ');
  // « Photo du jour » : à droite de « À faire », une fois prise (la miniature s'ouvre en plein écran)
  const photo = a.photoTodayId ? `<aside class="hero-photo" aria-label="Photo du jour"><h3>Photo du jour</h3>
    <button class="thumb" id="photoThumb" title="Afficher la photo du jour en plein écran" aria-label="Afficher la photo du jour en plein écran"><span class="muted small">⏳ Chargement…</span></button>
    <div class="hero-photo-foot"><span class="muted small">✓ Prise aujourd’hui</span><button class="btn small" id="homePhotoOpen">Agrandir</button></div></aside>` : '';
  return `<section class="hero cfg${photo ? ' has-photo' : ''}" id="bandeau"><h2 id="hero-hello">${hi}</h2><p class="hero-day">${line}</p>${bdTodoHTML(a, t)}${photo}</section>`;
}
// Miniature de la photo du jour dans le bandeau (à rappeler chaque fois que le bandeau est redessiné)
function bdPhoto(a) {
  if (!a.photoTodayId) return;
  photoThumb(a.photoTodayId, 340);
  $('#homePhotoOpen').addEventListener('click', () => $('#photoThumb').click());
}

/* ----------------------------- Actions ----------------------------- */
// Annonce pour les lecteurs d'écran
function bdSay(msg) {
  let z = $('#todo-live');
  if (!z) { z = document.createElement('div'); z.id = 'todo-live'; z.className = 'sr-only'; z.setAttribute('aria-live', 'polite'); document.body.appendChild(z); }
  z.textContent = '';
  setTimeout(() => { z.textContent = msg; }, 30);
}
// Redessine le bandeau seul (le reste du tableau, et la saisie des points clés, ne bougent pas)
function bdRedraw(a) {
  const el = $('#bandeau');
  if (!el) return;
  el.outerHTML = bandeauHTML(a);
  bdBind(a);
  bdPhoto(a);
}
async function bdReload(a, msg, focus) {
  S.state = await api('GET', '/state');
  const na = active();
  if (!na) return render();
  bdRedraw(na);
  if (msg) bdSay(msg);
  (focus ? $(focus) : null)?.focus();
  return na;
}
function bdGoto(act) {
  if (act === 'photo') { if (!$('#photoBtn')) { S.view = S.lastDaily; render(); } return $('#photoBtn').click(); } // le bouton vit dans le sous-menu du Daily
  if (act === 'team') { S.view = 'team'; return render(); }
  if (act === 'board') { S.view = 'board'; return render(); }
  if (act === 'objectives') { S.view = 'objectives'; return render(); }
  if (act === 'impediments') { S.view = 'impediments'; return render(); }
  if (act === 'retro') { S.view = 'retro'; return render(); }
  if (act === 'alerts') { S.view = 'board'; S.filter = 'alerte'; return render(); }
  if (act === 'suggest') { S.view = 'board'; render(); const el = $('.banner.suggest'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
}
function bdAddTask(a) {
  const d = bdDraft(), t = S.state.today, text = d.text.replace(/\s+/g, ' ').trim(), key = d.key.trim().toUpperCase();
  if (!text) { toast('Indiquez la tâche à faire', true); return $('#td-text').focus(); }
  if (d.due === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) || d.date < t)) { toast('Choisissez une date d’échéance, aujourd’hui ou plus tard', true); return $('#td-date').focus(); }
  if (key && !/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) { toast('Ticket Jira : indiquez une clé comme PAY-12, ou laissez vide', true); return $('#td-key').focus(); }
  const due = d.due === 'today' ? t : d.due === 'week' ? bdWeekEnd(t) : d.due === 'date' ? d.date : '';
  run(async () => {
    await api('POST', '/todo', { text, due, week: d.due === 'week', key });
    BD.draft = { text: '', due: d.due, date: d.date, key: '' };   // l'échéance choisie reste pour la tâche suivante
    await bdReload(a, `Tâche ajoutée : ${text}`, '#td-text');
  });
}
// Cocher, reporter ou supprimer une tâche, puis focus sur la ligne suivante (ou précédente), sinon sur le titre
function bdTaskAct(a, id, call, msg) {
  const li = $(`#todo [data-td-id="${CSS.escape(id)}"]`), sib = li && (li.nextElementSibling || li.previousElementSibling), next = sib && sib.dataset.tdId;
  run(async () => {
    await call();
    await bdReload(a, msg);
    const el = next && $(`#todo [data-td-id="${CSS.escape(next)}"] input[type="checkbox"]`);
    (el || $('#todo-h')).focus();
  });
}
function bdBind(a) {
  const root = $('#bandeau');
  if (!root) return;
  const t = S.state.today, find = id => (S.state.todo.items || []).find(x => x.id === id);
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-bd]');
    if (!b) return;
    const k = b.dataset.bd, id = b.dataset.id;
    if (k === 'check') return;   // géré par « change »
    if (k === 'open') { BD.open = !BD.open; bdRedraw(a); return BD.open ? $('#td-text').focus() : $('[data-bd="open"]').focus(); }
    if (k === 'cancel') { BD.open = false; BD.draft = null; bdRedraw(a); return $('[data-bd="open"]').focus(); }
    if (k === 'add') return bdAddTask(a);
    if (k === 'more') { BD.all = !BD.all; bdRedraw(a); return $('[data-bd="more"]')?.focus(); }
    if (k === 'done') { e.preventDefault(); BD.doneOpen = !BD.doneOpen; bdRedraw(a); return $('[data-bd="done"]')?.focus(); }
    if (k === 'go') return bdGoto(b.dataset.go);
    if (k === 'del') { const x = find(id); return x && bdTaskAct(a, id, () => api('DELETE', `/todo/${id}`), `Tâche supprimée : ${x.text}`); }
    if (k === 'move') {
      const x = find(id), week = b.dataset.to === 'week';
      return x && bdTaskAct(a, id, () => api('PUT', `/todo/${id}`, { due: week ? bdWeekEnd(t, 1) : bdAdd(t, 1), week }), `Tâche reportée ${week ? 'à la semaine prochaine' : 'à demain'} : ${x.text}`);
    }
    if (k === 'auto') {
      run(async () => { await api('POST', '/todo/auto', { id, what: b.dataset.do }); await bdReload(a, b.dataset.do === 'done' ? 'Rappel marqué fait' : 'Rappel reporté à demain', '#todo-h'); });
    }
  });
  root.addEventListener('change', e => {
    const b = e.target.closest('[data-bd="check"]');
    if (b) { const x = find(b.dataset.id), on = b.checked; return x && bdTaskAct(a, x.id, () => api('PUT', `/todo/${x.id}`, { done: on }), `${on ? 'Tâche faite' : 'Tâche rouverte'} : ${x.text}`); }
    const f = e.target.closest('[data-td]');
    if (!f) return;
    bdDraft()[f.dataset.td] = f.value;
    if (f.dataset.td === 'due') { const d = $('#td-date'); d.hidden = f.value !== 'date'; if (!d.hidden) d.focus(); }
  });
  root.addEventListener('input', e => { const f = e.target.closest('[data-td]'); if (f && f.dataset.td !== 'due') bdDraft()[f.dataset.td] = f.value; });
  root.addEventListener('keydown', e => {
    if (e.target.closest('#todo-form')) {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); bdAddTask(a); }
      if (e.key === 'Escape') { e.stopPropagation(); BD.open = false; BD.draft = null; bdRedraw(a); $('[data-bd="open"]').focus(); }
    }
  });
}
