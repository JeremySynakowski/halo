'use strict';
// Pilotage d'une séance ouverte côté serveur : démarre/arrête l'écouteur des participants et le tunnel, retrouve la séance ouverte.
// Une seule séance peut être ouverte à la fois (le tunnel et l'écouteur sont uniques).

const V = require('./live');
const L = require('./logic');
const { ParticipantServer } = require('./participants');
const { startTunnel, lanUrls } = require('./tunnel');

class LiveControl {
  constructor({ store, webDir, sharedDir, save, tunnel = startTunnel, makeServer = o => new ParticipantServer(o) }) {
    this.st = store; this.webDir = webDir; this.sharedDir = sharedDir; this.save = save; this.tunnel = tunnel; this.makeServer = makeServer;
    this.ref = null; this.server = null; this.port = 0; this.tun = null; this.tunnelError = ''; this.lan = false;
  }

  // Séance ouverte courante : { kind, s, team, code } ou null (séance supprimée, fermée, journée terminée…).
  // Pour `daily`, `s` est `team.daily` (il porte `live`) : la météo du matin n'a pas de séance à part.
  resolve() {
    if (!this.ref) return null;
    const c = this.st.client(this.ref.clientId);
    const team = c && (c.teams || []).find(t => t.id === this.ref.teamId);
    if (!team) return null;
    if (this.ref.kind === 'daily') {
      const d = team.daily;
      return d && d.live && d.live.open && d.date === L.dateStr(new Date()) ? { kind: 'daily', s: d, team, code: d.live.code } : null;
    }
    const s = (team.retroSessions || []).find(x => x.id === this.ref.sessionId);
    return s && s.live && s.live.open ? { kind: 'retro', s, team, code: s.live.code } : null;
  }

  isOpen(sessionId) { return !!this.ref && this.ref.kind === 'retro' && this.ref.sessionId === sessionId && !!this.resolve(); }
  isDailyOpen(teamId) { return !!this.ref && this.ref.kind === 'daily' && this.ref.teamId === teamId && !!this.resolve(); }

  info() {
    const cur = this.resolve();
    if (!cur) return { open: false, kind: '', localUrl: '', lanUrls: [], publicUrl: null, tunnelError: '' };
    const base = `http://127.0.0.1:${this.port}/p/${cur.code}/`;
    return { open: true, kind: cur.kind, localUrl: base, lanUrls: this.lan ? lanUrls(this.port, cur.code) : [], publicUrl: this.tun ? `${this.tun.url}/p/${cur.code}/` : null, tunnelError: this.tunnelError };
  }

  async open(clientId, team, s, { tunnel = true } = {}) {
    if (this.ref && this.resolve()) {
      if (this.ref.kind === 'daily') throw new V.LiveError(409, 'La météo du matin est déjà ouverte aux participants : fermez-la d’abord.');
      if (this.ref.sessionId !== s.id) throw new V.LiveError(409, 'Une autre séance est déjà ouverte aux participants : fermez-la d’abord.');
    }
    if (this.isOpen(s.id)) return this.info();
    return this.start({ kind: 'retro', clientId, teamId: team.id, sessionId: s.id }, s, { tunnel });
  }

  // Météo du matin : ouvre le lien pour la journée en cours de l'équipe.
  async openDaily(clientId, team, { tunnel = true } = {}) {
    if (this.ref && this.resolve()) {
      if (this.ref.kind === 'retro') throw new V.LiveError(409, 'Une séance de rétrospective est déjà ouverte aux participants : fermez-la d’abord.');
      if (this.ref.teamId !== team.id) throw new V.LiveError(409, 'La météo du matin d’une autre équipe est déjà ouverte : fermez-la d’abord.');
    }
    if (this.isDailyOpen(team.id)) return this.info();
    return this.start({ kind: 'daily', clientId, teamId: team.id }, team.daily, { tunnel });
  }

  async start(ref, s, { tunnel }) {
    await this.shutdown();
    V.openLive(s);
    this.ref = ref;
    // Avec le tunnel, l'écouteur reste sur la boucle locale (le tunnel s'y connecte) ; toutes les interfaces seulement pour partager l'adresse du réseau local.
    const wantTunnel = !!tunnel && process.env.HALO_TUNNEL !== 'off';
    try { await this.listen(wantTunnel ? '127.0.0.1' : '0.0.0.0'); } catch (e) { V.closeLive(s); this.ref = null; this.server = null; this.port = 0; throw e; }
    this.tunnelError = '';
    if (wantTunnel) {
      try {
        this.tun = await this.tunnel({ port: this.port, onExit: () => {   // le tunnel meurt en cours de séance : le SM doit le voir
          this.tun = null; this.tunnelError = 'Tunnel indisponible : le tunnel s’est arrêté. Rouvrez la séance pour en créer un nouveau, ou rouvrez-la sans tunnel pour partager l’adresse du réseau local.';
        } });
      } catch (e) {
        this.tun = null; this.tunnelError = e.message;
        // Pas de tunnel : l'adresse du réseau local est le seul moyen de rejoindre, donc on écoute sur le réseau (nouveau port).
        try { await this.listen('0.0.0.0'); } catch (err) { V.closeLive(s); await this.shutdown(); throw err; }
      }
    }
    this.timer = setInterval(() => { this.sweep().catch(() => {}); }, 60000);
    this.timer.unref();
    this.save();
    return this.info();
  }

  // (Ré)ouvre l'écouteur des participants sur l'interface demandée ; remplace l'écouteur précédent s'il y en a un.
  async listen(host) {
    if (this.server) { const old = this.server; this.server = null; await old.stop(); }
    this.server = this.makeServer({ resolve: () => this.resolve(), save: this.save, webDir: this.webDir, sharedDir: this.sharedDir, host });
    this.port = await this.server.start();
    this.lan = host !== '127.0.0.1';
  }

  // Ferme la séance ouverte (état conservé, code invalidé) et arrête l'écouteur et le tunnel.
  async close() {
    const cur = this.resolve();
    if (cur) V.closeLive(cur.s);
    await this.shutdown();
    if (cur) this.save();
  }

  async closeIfSession(sessionId) { if (this.ref && this.ref.kind === 'retro' && this.ref.sessionId === sessionId) await this.close(); }
  async closeIfDaily(teamId) { if (this.ref && this.ref.kind === 'daily' && this.ref.teamId === teamId) await this.close(); }

  // Séance qui n'existe plus (journée terminée pour la météo du matin) : on arrête l'écouteur et le tunnel.
  async sweep() { if (this.ref && !this.resolve()) await this.shutdown(); }

  async shutdown() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.tun) { this.tun.stop(); this.tun = null; }
    if (this.server) { const s = this.server; this.server = null; await s.stop(); }
    this.ref = null; this.port = 0; this.tunnelError = ''; this.lan = false;
  }
}

module.exports = { LiveControl };
