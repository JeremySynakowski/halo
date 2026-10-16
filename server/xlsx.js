'use strict';
// Lecture minimale d'un classeur .xlsx (Excel bureau ou en ligne), sans dépendance :
// un .xlsx est une archive zip de fichiers XML ; on en extrait les valeurs des cellules d'une feuille.

const zlib = require('node:zlib');

// Extrait les fichiers d'une archive zip (méthodes « stocké » et « deflate »).
function unzip(buf) {
  // Fin du répertoire central : signature 0x06054b50, cherchée depuis la fin (commentaire éventuel).
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("ce fichier n'est pas un classeur Excel (.xlsx)");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('archive .xlsx endommagée');
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(dataStart, dataStart + compSize);
    if (method === 0) files.set(name, data);
    else if (method === 8) files.set(name, zlib.inflateRawSync(data));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

function decodeXml(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()];
  });
}

// Texte d'un élément pouvant contenir plusieurs morceaux <t> (texte enrichi).
const textOf = xml => decodeXml([...xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => m[1]).join(''));

function attr(tag, name) {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? decodeXml(m[1]) : null;
}

// Numéro de colonne (base 0) d'une référence de cellule, par ex. « C12 » -> 2.
function colIndex(ref) {
  const letters = /^[A-Z]+/.exec(ref)[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// Renvoie les lignes (tableaux de valeurs : chaîne ou nombre) de la feuille nommée `sheetName`.
function readSheet(buf, sheetName) {
  const files = unzip(buf);
  const get = n => { const f = files.get(n); return f ? f.toString('utf8') : null; };
  const workbook = get('xl/workbook.xml');
  const rels = get('xl/_rels/workbook.xml.rels');
  if (!workbook || !rels) throw new Error("ce fichier n'est pas un classeur Excel (.xlsx)");

  const sheets = [...workbook.matchAll(/<(?:\w+:)?sheet\s[^>]*\/?>/g)].map(m => ({ name: attr(m[0], 'name'), rid: attr(m[0], 'r:id') }));
  const sheet = sheets.find(s => s.name === sheetName);
  if (!sheet) throw new Error(`onglet « ${sheetName} » introuvable (onglets présents : ${sheets.map(s => s.name).join(', ')})`);
  const rel = [...rels.matchAll(/<Relationship\s[^>]*\/?>/g)].map(m => m[0]).find(t => attr(t, 'Id') === sheet.rid);
  let target = attr(rel || '', 'Target') || '';
  target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
  const xml = get(target);
  if (!xml) throw new Error('contenu de la feuille introuvable');

  const shared = [];
  const ss = get('xl/sharedStrings.xml');
  if (ss) for (const m of ss.matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)) shared.push(textOf(m[1]));

  const rows = [];
  for (const rm of xml.matchAll(/<(?:\w+:)?row\s[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const r = Number(attr(rm[0], 'r'));
    const values = [];
    for (const cm of (rm[1] || '').matchAll(/<(?:\w+:)?c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const tag = ' ' + cm[1], body = cm[2] || '';
      const ref = attr(tag, 'r'), type = attr(tag, 't');
      const v = /<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body);
      let value = null;
      if (type === 's' && v) value = shared[Number(v[1])] ?? '';
      else if (type === 'inlineStr') value = textOf(body);
      else if ((type === 'str' || type === 'e') && v) value = decodeXml(v[1]);
      else if (type === 'b' && v) value = v[1] === '1';
      else if (v) value = Number(v[1]);
      if (ref) values[colIndex(ref)] = value;
    }
    rows.push({ r, values });
  }
  return rows;
}

// Convertit un numéro de série Excel (calendrier 1900) en date AAAA-MM-JJ.
function serialToDate(n) {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
  return d.toISOString().slice(0, 10);
}

module.exports = { unzip, readSheet, serialToDate };
