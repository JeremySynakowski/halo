'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startTunnel, lanUrls } = require('../tunnel');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'halo-tun-'));
const fake = (dir, body) => { const f = path.join(dir, 'fake.js'); fs.writeFileSync(f, body); return f; };
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };
const wait = ms => new Promise(r => setTimeout(r, ms));

test('startTunnel renvoie l’adresse affichée par le binaire (sur stderr comme cloudflared)', async () => {
  const dir = tmp();
  const script = fake(dir, `console.error('2026 INF |  https://abc-def-123.trycloudflare.com  |'); setInterval(() => {}, 1000);`);
  const t = await startTunnel({ port: 1234, bin: process.execPath, args: [script], timeoutMs: 5000 });
  try { assert.equal(t.url, 'https://abc-def-123.trycloudflare.com'); } finally { t.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('rejette avec « Tunnel indisponible » si le binaire est introuvable', async () => {
  await assert.rejects(startTunnel({ port: 1234, bin: path.join(os.tmpdir(), 'absent-halo-cloudflared'), timeoutMs: 2000 }), /Tunnel indisponible/);
});

test('rejette après timeoutMs si aucune adresse n’est affichée et tue le sous-processus', async () => {
  const dir = tmp(), pidFile = path.join(dir, 'pid');
  const script = fake(dir, `require('fs').writeFileSync(process.argv[2], String(process.pid)); setInterval(() => {}, 1000);`);
  await assert.rejects(startTunnel({ port: 1234, bin: process.execPath, args: [script, pidFile], timeoutMs: 400 }), /Tunnel indisponible/);
  const pid = Number(fs.readFileSync(pidFile, 'utf8'));
  await wait(300);
  assert.equal(alive(pid), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejette si le binaire s’arrête avant d’avoir donné une adresse', async () => {
  const dir = tmp(), script = fake(dir, `console.error('erreur'); process.exit(1);`);
  await assert.rejects(startTunnel({ port: 1234, bin: process.execPath, args: [script], timeoutMs: 3000 }), /Tunnel indisponible/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('stop() termine le sous-processus', async () => {
  const dir = tmp(), pidFile = path.join(dir, 'pid');
  const script = fake(dir, `require('fs').writeFileSync(process.argv[2], String(process.pid)); console.log('https://x-y.trycloudflare.com'); setInterval(() => {}, 1000);`);
  const t = await startTunnel({ port: 1234, bin: process.execPath, args: [script, pidFile], timeoutMs: 5000 });
  const pid = Number(fs.readFileSync(pidFile, 'utf8'));
  assert.equal(alive(pid), true);
  t.stop(); await wait(300);
  assert.equal(alive(pid), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('l\u2019API de Cloudflare n\u2019est pas prise pour l\u2019adresse du tunnel', async () => {
  const dir = tmp();
  const script = fake(dir, `console.error('failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": dial tcp: lookup'); setTimeout(() => process.exit(1), 100);`);
  await assert.rejects(startTunnel({ port: 1234, bin: process.execPath, args: [script], timeoutMs: 3000 }), /Tunnel indisponible/);
  const both = fake(dir, `console.error('Post "https://api.trycloudflare.com/tunnel" ok'); console.error('https://vrai-lien-1.trycloudflare.com'); setInterval(() => {}, 1000);`);
  const t = await startTunnel({ port: 1234, bin: process.execPath, args: [both], timeoutMs: 3000 });
  try { assert.equal(t.url, 'https://vrai-lien-1.trycloudflare.com'); } finally { t.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('onExit est appelé si le tunnel s\u2019arrête après avoir donné son adresse', async () => {
  const dir = tmp(), script = fake(dir, `console.log('https://ephemere-1.trycloudflare.com'); setTimeout(() => process.exit(0), 300);`);
  let exited = 0;
  const t = await startTunnel({ port: 1234, bin: process.execPath, args: [script], timeoutMs: 3000, onExit: () => { exited++; } });
  await wait(900);
  assert.equal(exited, 1); t.stop(); fs.rmSync(dir, { recursive: true, force: true });
});

test('lanUrls ne contient que des adresses IPv4 au bon format', () => {
  for (const u of lanUrls(8800, 'CODE')) assert.match(u, /^http:\/\/\d+\.\d+\.\d+\.\d+:8800\/p\/CODE\/$/);
});
