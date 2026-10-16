'use strict';
// Import du classeur Excel « Tour de table » (généré par scripts/tour_de_table_xlsx.py et rempli par l'équipe).

const { readSheet, serialToDate } = require('./xlsx');
const L = require('./logic');

const SHEET = 'Tour de table';
const LABELS = { soleil: 'soleil', nuage: 'nuage', brouillard: 'brouillard', orage: 'orage', absent: 'absent' };

// Normalise un nom pour la comparaison : sans accents, sans casse, espaces réduits.
function normName(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function cellText(v) { return v == null ? '' : String(v).trim(); }

// Date de saisie : numéro de série Excel ou texte « jj/mm/aaaa » (ou « aaaa-mm-jj »).
function cellDate(v) {
  if (typeof v === 'number') return serialToDate(v);
  const s = cellText(v);
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

// Lit les lignes du tour de table. Les colonnes sont repérées par leur titre, pas par leur position.
function parseTourDeTable(buf) {
  const rows = readSheet(buf, SHEET);
  const header = rows.find(r => r.values.some(v => cellText(v) === 'Membre') && r.values.some(v => cellText(v) === 'Météo du jour'));
  if (!header) throw new Error("tableau du tour de table introuvable (colonnes « Membre » et « Météo du jour »)");
  const col = title => header.values.findIndex(v => cellText(v).toLowerCase().startsWith(title.toLowerCase()));
  const c = { name: col('Membre'), weather: col('Météo du jour'), help: col("J'ai besoin d'aide"), comment: col('Commentaire'), date: col('Date de saisie') };
  if (c.date < 0) throw new Error('colonne « Date de saisie » introuvable');
  const entries = [];
  for (const r of rows) {
    if (r.r <= header.r) continue;
    const name = cellText(r.values[c.name]);
    if (!name) continue;
    entries.push({
      row: r.r,
      name,
      weather: LABELS[normName(r.values[c.weather])] || '',
      rawWeather: cellText(r.values[c.weather]),
      needHelp: c.help >= 0 && normName(r.values[c.help]) === 'oui',
      comment: c.comment >= 0 ? cellText(r.values[c.comment]) : '',
      date: cellDate(r.values[c.date]),
    });
  }
  return entries;
}

// Prépare l'import : ce qui sera mis à jour, ignoré ou inconnu. Ne modifie rien.
function planImport(t, entries, today) {
  const byName = new Map((t.members || []).filter(m => m.active).map(m => [normName(m.name), m]));
  const plan = { updates: [], ignored: [], unknown: [], invalid: [] };
  for (const e of entries) {
    if (!e.weather) {
      if (e.rawWeather) plan.invalid.push({ name: e.name, value: e.rawWeather });
      else plan.ignored.push({ name: e.name, reason: 'Non renseignée' });
      continue;
    }
    if (e.date !== today) {
      plan.ignored.push({ name: e.name, reason: e.date ? `saisie du ${e.date.split('-').reverse().join('/')}` : 'date de saisie manquante' });
      continue;
    }
    const m = byName.get(normName(e.name));
    const item = { name: m ? m.name : e.name, memberId: m ? m.id : null, weather: e.weather,
      needHelp: e.weather === 'orage' && e.needHelp, comment: e.comment };
    if (m) {
      const cur = (t.daily.personal || {})[m.id];
      const wasAbsent = !!(t.daily.absent || {})[m.id];
      item.current = wasAbsent ? 'absent' : cur ? cur.weather : '';
      item.change = !item.current ? 'nouveau' : item.current === e.weather ? 'identique' : 'remplace';
      plan.updates.push(item);
    } else {
      plan.unknown.push(item);
    }
  }
  return plan;
}

// Applique l'import sur l'équipe ; `addUnknown` crée les membres absents de la liste.
function applyImport(t, plan, addUnknown) {
  const items = plan.updates.slice();
  if (addUnknown) {
    t.members = t.members || [];
    for (const u of plan.unknown) {
      const m = { id: L.newID(), name: u.name, active: true };
      t.members.push(m);
      items.push({ ...u, memberId: m.id });
    }
  }
  const now = L.nowISO();
  for (const it of items) {
    if (it.weather === 'absent') {
      t.daily.absent[it.memberId] = true;
      delete t.daily.personal[it.memberId];
    } else {
      t.daily.personal[it.memberId] = { weather: it.weather, comment: it.comment, needHelp: it.needHelp, bySM: false, source: 'excel', at: now };
      delete t.daily.absent[it.memberId];
    }
  }
  return items.length;
}

module.exports = { parseTourDeTable, planImport, applyImport, normName };
