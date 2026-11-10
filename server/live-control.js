'use strict';
// Pilotage d'une séance ouverte côté serveur : démarre/arrête l'écouteur des participants et le tunnel, retrouve la séance ouverte.
// Une seule séance peut être ouverte à la fois (le tunnel et l'écouteur sont uniques).

const V = require('./live');
const { ParticipantServer } = require('./participants');
const { startTunnel, lanUrls } = require('./tunnel');

class LiveControl {
  constructor({ store, webDir, save, tunnel = startTunnel, makeServer = o => new ParticipantServer(o) }) {
    this.st = store; this.webDir = webDir; this.save = save; this.tunnel = tunnel; this.makeServer = makeServer;
    this.ref = null; this.server = null; this.port = 0; this.tun = null; this.tunnelError = '';
  }

  // Séance ouverte courante : { s, team, code } ou null (séance supprimée, fermée…).
  resolve() {
    if (!this.ref) return null;
    const c = this.st.client(this.ref.clientId);
    const team = c && (c.teams || []).find(t => t.id === this.ref.teamId);
    const s = team && (team.retroSessions || []).find(x => x.id === this.ref.sessionId);
    return s && s.live && s.live.open ? { s, team, code: s.live.code } : null;
  }

  isOpen(sessionId) { return !!this.ref && this.ref.sessionId === sessionId && !!this.resolve(); }

  info() {
    const cur = this.resolve();
    if (!cur) return { open: false, localUrl: '', lanUrls: [], publicUrl: null, tunnelError: '' };
    const base = `http://127.0.0.1:${this.port}/p/${cur.code}/`;
    return { open: true, localUrl: base, lanUrls: lanUrls(this.port, cur.code), publicUrl: this.tun ? `${this.tun.url}/p/${cur.code}/` : null, tunnelError: this.tunnelError };
  }

  async open(clientId, team, s, { tunnel = true } = {}) {
    if (this.ref && this.ref.sessionId !== s.id && this.resolve()) {
      const e = new V.LiveError(409, 'Une autre séance est déjà ouverte aux participants : fermez-la d’abord.'); throw e;
    }
    if (this.isOpen(s.id)) return this.info();
    await this.shutdown();
    V.openLive(s);
    this.ref = { clientId, teamId: team.id, sessionId: s.id };
    try {
      this.server = this.makeServer({ resolve: () => this.resolve(), save: this.save, webDir: this.webDir });
      this.port = await this.server.start();
    } catch (e) { V.closeLive(s); this.ref = null; this.server = null; throw e; }
    this.tunnelError = '';
    if (tunnel && process.env.HALO_TUNNEL !== 'off') {
      try {
        this.tun = await this.tunnel({ port: this.port, onExit: () => {   // le tunnel meurt en cours de séance : le SM doit le voir
          this.tun = null; this.tunnelError = 'Tunnel indisponible : le tunnel s’est arrêté. Rouvrez la séance pour en créer un nouveau, ou partagez l’adresse du réseau local.';
        } });
      } catch (e) { this.tun = null; this.tunnelError = e.message; }
    }
    this.save();
    return this.info();
  }

  // Ferme la séance ouverte (état conservé, code invalidé) et arrête l'écouteur et le tunnel.
  async close() {
    const cur = this.resolve();
    if (cur) V.closeLive(cur.s);
    await this.shutdown();
    if (cur) this.save();
  }

  async closeIfSession(sessionId) { if (this.ref && this.ref.sessionId === sessionId) await this.close(); }

  async shutdown() {
    if (this.tun) { this.tun.stop(); this.tun = null; }
    if (this.server) { const s = this.server; this.server = null; await s.stop(); }
    this.ref = null; this.port = 0; this.tunnelError = '';
  }
}

module.exports = { LiveControl };
