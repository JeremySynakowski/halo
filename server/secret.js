'use strict';
// Chiffrement du jeton d'API Jira.
// Sous Windows : DPAPI (seul le compte Windows courant peut le déchiffrer), via PowerShell intégré à Windows.
// Le format « dpapi:<base64> » est le même que celui de la version Go, les données restent compatibles.
// Ailleurs (développement) : simple encodage « b64: ».

const { spawnSync } = require('node:child_process');

const isWindows = process.platform === 'win32';

function powershell(script, input) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  // Le secret passe par l'entrée standard, jamais par la ligne de commande (visible des autres processus).
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { input, encoding: 'utf8', windowsHide: true, timeout: 20000 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error((r.stderr || '').trim() || `PowerShell a échoué (code ${r.status})`);
  return r.stdout.trim();
}

const PROTECT = `Add-Type -AssemblyName System.Security
$in = [Console]::In.ReadToEnd()
$b = [Security.Cryptography.ProtectedData]::Protect([Convert]::FromBase64String($in), $null, 'CurrentUser')
[Console]::Out.Write([Convert]::ToBase64String($b))`;

const UNPROTECT = `Add-Type -AssemblyName System.Security
$in = [Console]::In.ReadToEnd()
$b = [Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($in), $null, 'CurrentUser')
[Console]::Out.Write([Convert]::ToBase64String($b))`;

function protect(plain) {
  if (!isWindows) return 'b64:' + Buffer.from(plain, 'utf8').toString('base64');
  return 'dpapi:' + powershell(PROTECT, Buffer.from(plain, 'utf8').toString('base64'));
}

function unprotect(enc) {
  if (enc.startsWith('b64:')) return Buffer.from(enc.slice(4), 'base64').toString('utf8');
  if (enc.startsWith('dpapi:')) {
    if (!isWindows) throw new Error('jeton chiffré sous Windows');
    return Buffer.from(powershell(UNPROTECT, enc.slice(6)), 'base64').toString('utf8');
  }
  throw new Error('format de jeton inconnu');
}

module.exports = { protect, unprotect, isWindows };
