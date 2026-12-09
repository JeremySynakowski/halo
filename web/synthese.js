'use strict';

// Photo du jour et synthèse (affichage, export PNG et PDF).
// Utilise le socle (esc, modal, ico…) et app.js (S, api, active, load, render…) au moment des appels, jamais au chargement.

// ---------- Photo du jour et synthèse ----------
paletteRegister(() => [{ id: 'photo', label: 'Prendre la photo du jour', group: 'Action', keywords: 'photo daily synthese', run: () => { S.view = DAILY_VIEWS.some(v => v.k === S.view) ? S.view : S.lastDaily; render(); return takePhoto(); } }]);

async function takePhoto() {
  const a = active();
  const missing = a.members.filter(m => m.active && !a.daily.absent?.[m.id] && !a.daily.personal?.[m.id]);
  if (missing.length && !await confirmBox('Météos personnelles manquantes',
    `Ces membres n'ont pas encore donné leur météo : <b>${missing.map(m => esc(m.name)).join(', ')}</b>.<br>Prendre la photo quand même ?`, 'Prendre la photo')) {
    S.view = 'team'; return render();
  }
  const linkWasOpen = await api('GET', '/daily/live').then(i => i.open, () => false);   // la photo ferme le lien de la météo du matin
  const btn = $('#photoBtn');
  btn.disabled = true; btn.innerHTML = `${ico('camera')}Photo en cours…`;
  let photo;
  try {
    photo = await api('POST', '/photo', { replace: false });
  } catch (e) {
    if (e.status === 409 && await confirmBox('Photo déjà prise', 'Une photo du jour existe déjà. La remplacer ? L\'ancienne reste tracée.', 'Remplacer')) {
      photo = await run(() => api('POST', '/photo', { replace: true }));
    } else if (e.status !== 409) toast(e.message, true);
  }
  await refresh();
  if (photo) {
    toast('📸 Photo du jour enregistrée.' + (linkWasOpen ? ' Le lien de la météo du matin a été fermé.' : ''));
    if (linkWasOpen) { ML.info = null; mlStop(); }
    showSynthese(photo);
  }
}

function syntheseHTML(p) {
  const counts = {}; (p.subjects || []).filter(s => !s.done).forEach(s => { counts[s.weather] = (counts[s.weather] || 0) + 1; });
  const t = p.team || {};
  const ch = p.changes || {};
  const items = [];
  if (!ch.first) {
    if (t.avg != null && ch.teamAvgPrev != null) items.push(`🌡️ Météo de l'équipe : ${fmtAvg(ch.teamAvgPrev)} → <b>${fmtAvg(t.avg)}</b>`);
    (ch.degraded || []).forEach(x => items.push(`↘ ${prettyChange(x)}`));
    (ch.improved || []).forEach(x => items.push(`↗ ${prettyChange(x)}`));
    (ch.revised || []).forEach(x => items.push(`📅 ${esc(x).replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3/$2/$1')}`));
    (ch.closed || []).forEach(x => items.push(`✅ Terminé — ${esc(x)}`));
    (ch.moved || []).forEach(x => items.push(`🔀 ${esc(x)}`));
    (ch.added || []).forEach(x => items.push(`🆕 Arrivé dans le sprint — ${esc(x)}`));
    (ch.alertsOpened || []).forEach(x => items.push(`⚠️ Nouvelle alerte — ${esc(x)}`));
    (ch.alertsResolved || []).forEach(x => items.push(`✅ Alerte résolue — ${esc(x)}`));
  }
  const teamBlock = t.avg == null ? '<p>Météo de l\'équipe non disponible.</p>' : `
    <div class="avg"><span class="i">${W[avgWeather(t.avg)].i}</span><div><div class="v">${fmtAvg(t.avg)} / 4</div><div>${W[avgWeather(t.avg)].l}</div></div></div>
    <div style="margin-top:8px">${ORDER.map(w => `${W[w].i} ${t.counts?.[w] || 0}`).join(' &nbsp; ')}</div>
    <div style="margin-top:4px;color:#4a5568">${t.responses} réponse(s) sur ${t.present} présent(s)</div>`;
  return `<div class="synthese" id="synth">
    <div class="s-head">
      <div><h1>⛅ Météo du jour — ${esc(p.teamName || p.clientName)}</h1><div style="margin-top:4px;font-size:16px">${p.teamName ? esc(p.clientName) + ' · ' : ''}${esc(p.sprintName)}</div></div>
      <div class="meta"><b style="font-size:16px;color:#1c2433">${fmtLong(p.date)}</b><br>${p.sprintId ? `${p.daysLeft} jour(s) ouvré(s) restant(s) dans le sprint` : ''}</div>
    </div>
    ${p.syncWarning ? `<div class="warn">⚠️ ${esc(p.syncWarning)}</div>` : ''}
    <div class="s-cards">
      <div class="s-card"><h3>Sujets par météo</h3>${ORDER.map(w => `<div style="font-size:16px;margin-bottom:3px">${W[w].i} <b>${counts[w] || 0}</b> ${W[w].l}</div>`).join('')}</div>
      <div class="s-card"><h3>Météo de l'équipe</h3>${teamBlock}</div>
      <div class="s-card"><h3>Ce qui a changé${ch.prevDate ? ' depuis le ' + fmtDate(ch.prevDate) : ''}</h3>
        ${ch.first ? '<p>Première photo : pas encore de comparaison.</p>' : items.length ? `<ul>${items.map(x => `<li>${x}</li>`).join('')}</ul>` : '<p>Aucun changement.</p>'}</div>
    </div>
    ${p.burndown ? `<div class="s-card" style="margin-bottom:14px"><h3>Burndown du sprint</h3>${burndownHTML(p.burndown, p.velocity, true)}</div>` : ''}
    ${p.throughput ? `<div class="s-card" style="margin-bottom:14px"><h3>Débit de l'équipe</h3>${throughputHTML(p.throughput, true)}</div>` : ''}
    ${(p.objectives || []).length ? `<div class="s-card objs"><h3>Objectifs</h3><table>
      <thead><tr><th>Objectif</th><th>Météo</th><th>Échéance</th><th class="evo-col">Évolution</th></tr></thead>
      <tbody>${synthObjectivesHTML(p)}</tbody></table></div>` : ''}
    ${(p.impediments || []).length ? `<div class="s-card imps"><h3>Impediments en cours (${p.impediments.length})</h3><ul>${synthImpedimentsHTML(p)}</ul></div>` : ''}
    ${p.keyPoints?.trim() ? `<h3 style="font-size:13px;text-transform:uppercase;color:#4a5568;margin-bottom:6px">Points clés du daily</h3><div class="kp">${esc(p.keyPoints.trim())}</div>` : ''}
    <table class="s-subjects"><thead><tr><th class="brace-col"></th><th>Météo</th><th>Sujet</th><th>Responsable</th><th class="obj">Objectif du jour</th><th>Date cible</th><th>Alertes</th></tr></thead>
    <tbody>${synthRowsHTML(p.subjects || [], p.epicProgress || {}, s => `
      <td class="w">${s.done ? '<span class="muted-cell">—</span>' : `${W[s.weather].i} ${W[s.weather].l}${s.weatherComment ? `<div style="font-weight:400;color:#4a5568;font-size:12px;white-space:normal">${esc(s.weatherComment)}</div>` : ''}`}</td>
      <td>${s.jiraKey ? keyBadge(s.jiraKey, s.jiraType) + ' ' : ''}<span class="stitle">${esc(s.title)}</span>${s.done ? ' ' + doneTag(s.jiraStatus) : ''}${s.jiraType ? `<div class="type${isBug(s.jiraType) ? ' bug' : ''}">${isBug(s.jiraType) ? '🐞 ' : ''}${esc(s.jiraType)}</div>` : ''}</td>
      <td>${esc(s.owner)}</td>
      <td>${esc(s.dailyObjective) || '—'}</td>
      <td>${s.done ? `<span class="closed-at${isIgnored(s.jiraStatus) ? ' ignored' : ''}">${isIgnored(s.jiraStatus) ? 'Ignoré' : 'Clôturé'}${s.closedAt ? ' le ' + fmtDate(s.closedAt) : ''}</span>`
        : `${fmtDate(s.targetDate)}${s.overdue ? '<div class="late">Date dépassée</div>' : ''}${s.revisionCount ? `<div style="font-size:12px;color:#4a5568">révisée ${s.revisionCount}× (initiale ${fmtDate(s.initialTargetDate)})</div>` : ''}`}</td>
      <td class="alert">${(s.openAlerts || []).map(x => '⚠️ ' + esc(x)).join('<br>')}</td>`) || '<tr><td colspan="7">Aucun sujet actif.</td></tr>'}</tbody></table>
    <div class="foot"><span>Photo prise le ${fmtTime(p.takenAt)}</span><span>Halo</span></div>
  </div>`;
}

// Miniature de la photo du jour dans l'encadré du tableau ; un clic l'ouvre en plein écran.
async function photoThumb(id, maxH = 96) {
  if (S.thumb?.id !== id) {
    const [p] = await api('GET', `/photos?id=${encodeURIComponent(id)}`).catch(() => []);
    if (!p) return;
    S.thumb = { id, photo: p };
  }
  const btn = $('#photoThumb');
  if (!btn) return;
  const p = S.thumb.photo;
  btn.innerHTML = `<div class="thumb-in">${syntheseHTML(p).replace('id="synth"', '')}</div>`;
  const inner = btn.firstElementChild;
  if (btn.closest('.hero-photo')) {
    // Dans le bandeau : la miniature remplit la hauteur du panneau (celle de « À faire »), photo entière et centrée
    const k = Math.min(btn.clientWidth / inner.offsetWidth, btn.clientHeight / inner.offsetHeight);
    inner.style.transform = `scale(${k})`;
    inner.style.left = (btn.clientWidth - inner.offsetWidth * k) / 2 + 'px';
  } else {
    const k = btn.clientWidth / inner.offsetWidth;
    inner.style.transform = `scale(${k})`;
    btn.style.height = Math.min(inner.offsetHeight * k, maxH) + 'px';
  }
  btn.onclick = () => showSynthese(p, { full: true });
}

// Impediments de la photo : ceux rattachés à un ticket Jira sont rangés sous leur ticket (clé + libellé, couleur du type), indentés.
function synthImpedimentsHTML(p) {
  const item = (x, kind) => `<li${kind !== undefined ? ` class="imp-child" data-kind="${kind}"` : ''}>${esc(x.text)}${x.owner ? ` <span class="imp-owner">— ${esc(x.owner)}</span>` : ''} <span class="imp-age${x.ageDays >= 3 ? ' stale' : ''}">ouvert depuis ${x.ageDays} j ouvré${x.ageDays > 1 ? 's' : ''}</span></li>`;
  const list = p.impediments || [], done = new Set();
  return [...list.filter(x => !x.key).map(x => item(x)), ...list.filter(x => x.key).map(x => {
    if (done.has(x.key)) return '';
    done.add(x.key);
    const kids = list.filter(y => y.key === x.key);
    const label = kids.map(y => y.jiraSummary).find(Boolean) || '', type = kids.map(y => y.jiraType).find(Boolean) || '', kind = ticketKind(type);
    return `<li class="imp-parent" data-kind="${kind}">${keyBadge(x.key, type)}${label ? ` <b>${esc(label)}</b>` : ''}${kids.length > 1 ? ` <span class="obj-count">· ${kids.length} impediments</span>` : ''}</li>`
      + kids.map(y => item(y, kind)).join('');
  })].join('');
}

// Objectifs de la photo : ceux rattachés à un ticket Jira sont rangés sous leur ticket (clé + libellé, couleur du type), indentés.
function synthObjectivesHTML(p) {
  const row = (o, kind) => `<tr${o.achieved ? ' class="achieved"' : ''}${kind !== undefined ? ` data-child="1" data-kind="${kind}"` : ''}${o.sprintGoal ? ' data-sprint="1"' : ''}><td>${o.sprintGoal ? '<div class="sprint-goal-tag">🎯 Objectif du sprint</div>' : ''}${esc(o.title)} ${achievedChip(o)}${o.comment ? `<div class="obj-comment">${esc(o.comment)}</div>` : ''}</td><td class="w">${W[o.weather].i} ${W[o.weather].l}</td>
        <td>${fmtDate(o.dueDate)}${!o.achieved && !o.missed && o.dueDate && o.dueDate < p.date ? ' <span class="late">Échéance dépassée</span>' : ''}</td>
        <td class="evo-col">${evoCell(o)}</td></tr>`;
  const list = [...(p.objectives || []).filter(o => o.sprintGoal), ...(p.objectives || []).filter(o => !o.sprintGoal)], done = new Set();   // l'objectif du sprint (Jira) en tête
  return list.map(o => {
    if (!o.jiraKey) return row(o);
    if (done.has(o.jiraKey)) return '';
    done.add(o.jiraKey);
    const kids = list.filter(x => x.jiraKey === o.jiraKey);
    const label = kids.map(x => x.jiraSummary).find(Boolean) || '', type = kids.map(x => x.jiraType).find(Boolean) || '', kind = ticketKind(type);
    return `<tr class="obj-parent" data-kind="${kind}"><td colspan="4">${keyBadge(o.jiraKey, type)}${label ? ` <b>${esc(label)}</b>` : ''}${kids.length > 1 ? ` <span class="obj-count">· ${kids.length} objectifs</span>` : ''}</td></tr>`
      + kids.map(x => row(x, kind)).join('');
  }).join('');
}

// Lignes des sujets de la synthèse : les tickets d'une même epic sont regroupés, au rang de leur ticket le plus
// prioritaire, sous une accolade violette portant la clé et le titre de l'epic. `cells` rend les cellules d'un sujet.
function synthRowsHTML(subjects, progress, cells) {
  const blocks = [], byEpic = new Map();
  for (const s of subjects) {
    if (!s.epic?.key) { blocks.push({ items: [s] }); continue; }
    if (!byEpic.has(s.epic.key)) { const b = { epic: s.epic, items: [] }; byEpic.set(s.epic.key, b); blocks.push(b); }
    byEpic.get(s.epic.key).items.push(s);
  }
  const tr = s => `<tr${s.done ? ' class="done"' : ''}>`;
  return blocks.map(b => b.epic
    ? `<tr class="epic-label"><td class="brace" rowspan="${b.items.length + 1}"><div class="brace-line"></div></td>
        <td colspan="6"><span class="epic-meteo">${epicWeatherHTML(b.items)}</span> <span class="epic-sep"></span> <span class="epic-key">${esc(b.epic.key)}</span> ${esc(b.epic.summary)}${synthProgressHTML(progress[b.epic.key])}</td></tr>`
      + b.items.map(s => tr(s) + cells(s) + '</tr>').join('')
    : b.items.map(s => tr(s) + '<td></td>' + cells(s) + '</tr>').join('')).join('');
}

// Avancement d'une epic dans la synthèse : mini-barre et pourcentage écrit (lisible imprimé en noir et blanc).
function synthProgressHTML(e) {
  if (!e || !e.total) return '';
  const pct = Math.round((100 * e.done) / e.total);
  return ` <span class="s-progress"><span class="bar"><span style="width:${pct}%"></span></span> ${pct} % <span class="detail">(${e.done}/${e.total})</span></span>`
    + (e.delay ? ` <span class="s-delay">⚠️ ${esc(delayText(e.delay))}</span>` : e.risk ? ` <span class="s-delay" title="${esc(riskText(e.risk, true))}">⚠️ À risque</span>`
      : onTimeInfo(e) ? ` <span class="s-ok" title="${esc(onTimeInfo(e).tip)}">✓ ${onTimeInfo(e).label}</span>` : '');
}

function showSynthese(p, { full = false } = {}) {
  const m = modal(`<div class="row" style="margin-bottom:12px"><h2 style="margin:0">Synthèse du ${fmtDate(p.date)}</h2><span class="spacer"></span>
      <button class="btn primary" id="dlPdf">${ico('download')}PDF</button><button class="btn" id="dlPng">${ico('download')}PNG</button><button class="btn" id="cpPng">${ico('copy')}Copier l'image</button><button class="btn" data-close>Fermer</button></div>
    <div class="synth-wrap">${syntheseHTML(p)}</div>`, { wide: true, full });
  const el = $('#synth', m.el);
  const base = `meteo-${slug(p.clientName)}-${p.date}`;
  $('#dlPdf', m.el).addEventListener('click', () => run(() => exportPDF(el, base + '.pdf')));
  $('#dlPng', m.el).addEventListener('click', () => run(() => exportPNG(el, base + '.png')));
  $('#cpPng', m.el).addEventListener('click', () => run(() => copyPNG(el)));
}

const SNAP_SCALE = 2;
// Éléments qu'une coupe de page du PDF ne doit pas traverser : lignes de tableau, puces, titres, paragraphes, courbes, tuiles.
const PDF_ATOMS = 'tr, li, h2, h3, h4, p, svg, img, .s-head, .retro-tiles > .card';
// `atoms` (facultatif) reçoit la position de ces éléments dans l'image produite, mesurée sur la copie que html2canvas
// met en page (donc sans les contrôles exclus du PDF, qui décalent le reste).
async function snapshot(el, atoms) {
  return html2canvas(el, { scale: SNAP_SCALE, backgroundColor: '#ffffff', useCORS: true, logging: false,
    onclone: atoms ? (doc, root) => {
      const top = root.getBoundingClientRect().top;
      root.querySelectorAll(PDF_ATOMS).forEach(n => {
        const r = n.getBoundingClientRect();
        if (r.height > 0) atoms.push({ top: (r.top - top) * SNAP_SCALE, bottom: (r.bottom - top) * SNAP_SCALE });
      });
    } : undefined });
}
// Ordonnées de coupe des pages : au plus pagePx de haut, remontées au début de l'élément qu'une coupe traverserait.
// Un élément plus haut que 60 % d'une page (grand graphique…) n'est pas déplacé : la coupe le traverse.
function pageCuts(total, pagePx, atoms) {
  const cuts = [0];
  let y = 0;
  while (total - y > pagePx) {
    let cut = y + pagePx, moved = true;
    while (moved) {
      moved = false;
      for (const a of atoms) if (a.top < cut && a.bottom > cut + 2 && a.top > y + pagePx * 0.4) { cut = a.top; moved = true; }
    }
    y = Math.floor(cut);
    cuts.push(y);
  }
  cuts.push(total);
  return cuts;
}
function download(url, name) {
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
async function exportPNG(el, name) {
  const canvas = await snapshot(el);
  download(canvas.toDataURL('image/png'), name);
}
async function copyPNG(el) {
  const canvas = await snapshot(el);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  toast('Image copiée : collez-la dans Teams, Slack ou un email.');
}
// `data` (facultatif) est glissé dans les propriétés du PDF pour pouvoir être réimporté (PDF des objectifs).
async function exportPDF(el, name, data) {
  const atoms = [];
  const canvas = await snapshot(el, atoms);
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  if (data) pdf.setProperties({ title: name.replace(/\.pdf$/, ''), subject: 'Objectifs - Halo', creator: 'Halo', keywords: OBJ_PDF_MARK + toBase64(JSON.stringify(data)) });
  const pageW = 297, pageH = 210;
  const pxPerMm = canvas.width / pageW;
  const pagePx = Math.floor(pageH * pxPerMm);
  const cuts = pageCuts(canvas.height, pagePx, atoms);
  for (let i = 0; i < cuts.length - 1; i++) {
    const y = cuts[i], h = cuts[i + 1] - y;
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, h);
    ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    if (i) pdf.addPage();
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pageW, h / pxPerMm);
  }
  pdf.save(name);
}

