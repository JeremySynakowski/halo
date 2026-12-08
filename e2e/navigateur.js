'use strict';
// Recherche et lance un navigateur pour les parcours e2e (Edge, Chrome du poste, ou Chromium de Playwright ; HALO_E2E_BROWSER prime).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');

function cachedBrowsers() {
  const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH, path.join(os.homedir(), '.cache', 'ms-playwright'), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'ms-playwright')].filter(Boolean);
  const found = [];
  for (const r of roots) {
    let dirs = []; try { dirs = fs.readdirSync(r).sort().reverse(); } catch (e) { continue; }
    for (const d of dirs) {
      for (const rel of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-headless-shell-win64/chrome-headless-shell.exe', 'chrome-linux64/chrome', 'chrome-win/chrome.exe']) {
        const p = path.join(r, d, rel);
        if (/^chromium/.test(d) && fs.existsSync(p)) found.push(p);
      }
    }
  }
  return found;
}

async function launch(headless) {
  const tries = [];
  if (process.env.HALO_E2E_BROWSER) tries.push({ executablePath: process.env.HALO_E2E_BROWSER });
  else {
    tries.push({ channel: 'msedge' }, { channel: 'chrome' });
    for (const p of cachedBrowsers()) tries.push({ executablePath: p });
  }
  const errors = [];
  for (const t of tries) {
    try { return await chromium.launch({ headless, ...t }); } catch (e) { errors.push(`${t.channel || t.executablePath} : ${e.message.split('\n')[0]}`); }
  }
  throw new Error('Aucun navigateur utilisable.\n' + errors.join('\n') + '\nIndiquez-en un avec HALO_E2E_BROWSER.');
}

module.exports = { launch };
