// Peer-to-peer rooms over WebRTC. The free PeerJS broker only introduces the players to each other.
const PFX = 'whirlfall-v1-', ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ', opts = () => Object.assign({ debug: 0 }, window.__PEER_OPTS || {});
export class Net {
  constructor(h) { this.h = h; this.conns = new Map(); this.dead = false; }
  host(tries = 0) {
    this.isHost = true; const code = Array.from({ length: 4 }, () => ABC[Math.random() * ABC.length | 0]).join(''), p = this.peer = new Peer(PFX + code, opts());
    p.on('open', () => { if (!this.code) { this.code = code; this.h.open(code); } });
    p.on('connection', c => { c.on('open', () => this.conns.set(c.peer, { c, seen: performance.now() })); c.on('data', d => { const k = this.conns.get(c.peer); if (k) { k.seen = performance.now(); this.h.msg(c.peer, d); } }); const bye = () => { if (this.conns.delete(c.peer)) this.h.leave(c.peer); }; c.on('close', bye); c.on('error', bye); });
    p.on('disconnected', () => { if (!this.dead) setTimeout(() => { try { if (!this.dead && !p.destroyed) p.reconnect(); } catch (e) { } }, 1500); });
    p.on('error', e => { if (this.dead) return; if (e.type === 'unavailable-id' && tries < 5) { p.destroy(); this.host(tries + 1); } else if (!this.code) this.h.error('Could not reach the matchmaking server. Check your connection and try again.'); });
  }
  join(code) {
    const p = this.peer = new Peer(opts()); this.code = code; const fail = t => { if (!this.dead && !this.up) { this.close(); this.h.error(t); } };
    const tm = setTimeout(() => fail('Could not connect. Some work, school and mobile networks block direct play, so try another Wi-Fi network.'), 15000);
    p.on('open', () => { const c = p.connect(PFX + code, { reliable: true, serialization: 'json' }); c.on('open', () => { this.up = true; clearTimeout(tm); this.conns.set('host', { c, seen: performance.now() }); this.h.open(code); }); c.on('data', d => { const k = this.conns.get('host'); if (k) k.seen = performance.now(); this.h.msg('host', d); }); c.on('close', () => { if (!this.dead) { this.close(); this.h.leave('host'); } }); });
    p.on('error', e => { clearTimeout(tm); fail(e.type === 'peer-unavailable' ? `There is no room ${code}. Check the code with the host.` : 'Could not connect. Check your connection and try again.'); });
  }
  send(m, to = 'host') { const k = this.conns.get(to); if (k && k.c.open) try { k.c.send(m); } catch (e) { } }
  cast(m) { for (const k of this.conns.values()) if (k.c.open) try { k.c.send(m); } catch (e) { } }
  idle(id = 'host') { const k = this.conns.get(id); return k ? performance.now() - k.seen : 1e9; }
  drop(id) { const k = this.conns.get(id); if (k) { this.conns.delete(id); try { k.c.close(); } catch (e) { } this.h.leave(id); } }
  close() { this.dead = true; this.conns.clear(); try { this.peer && this.peer.destroy(); } catch (e) { } }
}
