// Whirlfall rules and physics. No drawing in here, so it runs in Node too.
export const S3 = Math.sqrt(3), TIP = 0.13, DRAG = 1.15, BRAKE = 3.8;
export const CHARGE = 0.7, PERFECT = 0.17, OVER = 2.1, BRACE = 0.3, BRACE_CD = 1.2;
export const TYPES = {
  ace: { m: 1, r: .56, spd: 1, ch: 1, pts: 100 },
  drifter: { m: .9, r: .54, spd: .95, ch: 1.1, pts: 100 },
  dart: { m: .6, r: .42, spd: 1.2, ch: .7, pts: 150 },
  bruiser: { m: 2.1, r: .8, spd: .85, ch: 1.35, pts: 250 },
  bomber: { m: .9, r: .56, spd: .95, ch: 1, pts: 200 },
  colossus: { m: 3.3, r: 1.2, spd: .85, ch: 1.5, pts: 1000 },
};
const hexd = (q, r) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
export const SHAPES = {
  disc: () => true,
  ring: (q, r) => hexd(q, r) > 1,
  star: (q, r, R) => hexd(q, r) <= R - 2 || q === 0 || r === 0 || q + r === 0 || hexd(q, r) <= R - 1,
  holes: (q, r) => !(hexd(q, r) === 3 && (q === 0 || r === 0 || q + r === 0)),
  bridge: (q, r) => { const x = S3 * (q + r / 2), z = 1.5 * r; return Math.abs(x) > 2 || Math.abs(z) < 2; },
};
export function layout(shape, R) {
  const out = [];
  for (let r = -R; r <= R; r++) for (let q = -R; q <= R; q++) {
    if (hexd(q, r) > R || !SHAPES[shape](q, r, R)) continue;
    out.push({ q, r, ring: hexd(q, r), x: S3 * (q + r / 2), z: 1.5 * r, hp: 3, tm: 0, gone: false });
  }
  return out;
}
const key = (q, r) => q * 64 + r;

export class Sim {
  constructor(o = {}) {
    this.shape = o.shape || 'disc'; this.R = o.R || 5;
    this.tiles = layout(this.shape, this.R);
    this.map = new Map(this.tiles.map(t => [key(t.q, t.r), t]));
    this.tops = []; this.orbs = []; this.ev = []; this.t = 0; this.live = false;
    this.edge = this.R; this.shrinkAt = o.shrinkAt || 20; this.shrinkGap = o.shrinkGap || 6; this.minRing = Math.min(...this.tiles.map(k => k.ring));
    this.orbAt = 6; this.noOrbs = !!o.noOrbs; this.oid = 0; this.tileVer = 0;
  }
  tileAt(x, z) {
    const r = z / 1.5, q = x / S3 - r / 2, s = -q - r;
    let a = Math.round(q), b = Math.round(r), c = Math.round(s);
    const da = Math.abs(a - q), db = Math.abs(b - r), dc = Math.abs(c - s);
    if (da > db && da > dc) a = -b - c; else if (db > dc) b = -a - c;
    return this.map.get(key(a, b));
  }
  solid(x, z) { const t = this.tileAt(x, z); return !!t && !t.gone; }
  reach(x, z, dx, dz, max = 14) { // how far you can slide this way before the floor ends
    let d = 0; while (d < max && (this.solid(x + dx * (d + .4), z + dz * (d + .4)) || this.solid(x + dx * (d + 1.6), z + dz * (d + 1.6)))) d += .4; return d;
  }
  home(x, z) { // a safe point nearby: middle of the solid floor, weighted to close tiles
    let sx = 0, sz = 0, w = 0;
    for (const t of this.tiles) if (!t.gone && t.hp > 0 && !t.tm) { const k = 1 / (3 + Math.hypot(t.x - x, t.z - z)) / (1 + t.ring); sx += t.x * k; sz += t.z * k; w += k; }
    return w ? [sx / w, sz / w] : [0, 0];
  }
  add(o) {
    const T = TYPES[o.type || 'ace'];
    const t = Object.assign({ x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, ax: 0, az: -1, hold: 0, held: false, brace: 0, bcd: 0, stun: 0, air: 0, titan: 0, ghost: 0, fall: false, out: false, by: null, byT: -9, blaze: 0, type: 'ace', team: o.id, kos: 0 }, o);
    t.m0 = T.m; t.r0 = T.r; t.spd = T.spd; t.ch = T.ch; t.pk = Object.assign({ m: 1, spd: 1, ch: 1, brace: 1, knock: 1, light: 0, float: 1, shock: 0 }, o.pk);
    this.tops.push(t); return t;
  }
  spawn() { // spread everybody evenly
    const n = this.tops.length, rad = this.shape === 'bridge' ? 5.6 : Math.min(this.R * 1.05, 5.4), off = Math.PI / 2;
    this.tops.forEach((t, i) => {
      const a = off + i / n * Math.PI * 2; let x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      [t.x, t.z] = this.near(x, z);
    });
  }
  near(x, z) { let b = null, bd = 1e9; for (const t of this.tiles) if (!t.gone && !t.tm && t.hp > 0 && t.ring <= Math.max(this.minRing, this.edge - 1)) { const d = Math.hypot(t.x - x, t.z - z); if (d < bd) bd = d, b = t; } return b ? [b.x, b.z] : [0, 0]; }
  respawn(t) {
    let best = [0, 0], bs = -1e9;
    for (const k of this.tiles) if (!k.gone && !k.tm && k.ring <= Math.max(this.minRing, this.edge - 1)) {
      let d = 9; for (const o of this.tops) if (o !== t && !o.fall && !o.out) d = Math.min(d, Math.hypot(o.x - k.x, o.z - k.z));
      const s = d - k.ring * .8; if (s > bs) bs = s, best = [k.x, k.z];
    }
    Object.assign(t, { x: best[0], z: best[1], y: 7, vx: 0, vz: 0, vy: 0, fall: false, out: false, air: 0, hold: 0, held: false, stun: 0, ghost: 2, by: null, titan: 0 });
    const f = this.tileAt(t.x, t.z); if (f) this.mend(f, 1);
  }
  get(id) { return this.tops.find(t => t.id === id); }
  rad(t) { return t.r0 * (t.titan > 0 ? 1.35 : 1); }
  mass(t) { return t.m0 * t.pk.m * (t.titan > 0 ? 2.2 : 1); }
  chT(t) { return CHARGE * t.ch * t.pk.ch; }
  aim(id, ax, az) {
    const t = this.get(id); if (!t || t.fall || t.out) return;
    const l = Math.hypot(ax, az); if (l < .01) return;
    t.ax = ax / l; t.az = az / l; if (!t.held) { t.held = true; t.hold = 0; }
  }
  cancel(id) { const t = this.get(id); if (t) { t.held = false; t.hold = 0; } }
  release(id, held) {
    const t = this.get(id); if (!t || !t.held) return; t.held = false;
    if (t.fall || t.out || t.stun > 0 || !this.live || t.y > .3) { t.hold = 0; return; }
    const C = this.chT(t), h = held === undefined ? t.hold : Math.min(OVER, Math.max(0, held));
    const c = Math.min(1, h / C), perf = h >= C && h <= C + PERFECT;
    const v = (4.5 + 10 * c) * (perf ? 1.18 : 1) * t.spd * t.pk.spd;
    t.vx = t.vx * .25 + t.ax * v; t.vz = t.vz * .25 + t.az * v; t.hold = 0; t.blaze = perf ? .9 : 0;
    if (c > .55 && !t.pk.light) this.hurt(this.tileAt(t.x, t.z), t.type === 'colossus' ? 2 : 1);
    this.ev.push({ e: 'go', id, x: t.x, z: t.z, c, p: perf ? 1 : 0 });
  }
  doBrace(id) {
    const t = this.get(id); if (!t || t.fall || t.out || t.bcd > 0 || t.stun > 0 || !this.live) return;
    t.brace = BRACE * t.pk.brace; t.bcd = BRACE_CD; t.held = false; t.hold = 0; this.ev.push({ e: 'br', id, x: t.x, z: t.z });
  }
  hurt(k, n = 1) { if (!k || k.gone || k.tm) return; k.hp -= n; this.tileVer++; if (k.hp <= 0) { k.hp = 0; k.tm = .7; this.ev.push({ e: 'ck', x: k.x, z: k.z }); } }
  mend(k, rad) { for (const t of this.tiles) if (hexd(t.q - k.q, t.r - k.r) <= rad) { t.hp = 3; t.tm = 0; t.gone = false; } this.tileVer++; }
  nova(t, pow = 1) {
    for (const o of this.tops) if (o !== t && !o.fall && !o.out && o.ghost <= 0) {
      const dx = o.x - t.x, dz = o.z - t.z, d = Math.hypot(dx, dz) || .01; if (d > 6.5) continue;
      const v = (3.5 + 9 * (1 - d / 6.5)) * pow / Math.sqrt(this.mass(o)); o.vx += dx / d * v; o.vz += dz / d * v; o.by = t.id; o.byT = this.t; o.held = false; o.hold = 0;
    }
    this.ev.push({ e: 'nv', id: t.id, x: t.x, z: t.z });
  }
  boom(t) { // bombers go off when struck hard
    if (t.fused) return; t.fused = true; const hitter = t.by;
    for (const k of this.tiles) if (Math.hypot(k.x - t.x, k.z - t.z) < 2.1) this.hurt(k, 3);
    this.nova(t, .9); for (const o of this.tops) if (o.by === t.id && hitter !== null) o.by = hitter;
    this.ev.push({ e: 'bm', x: t.x, z: t.z }); this.lose(t);
  }
  lose(t) {
    t.fall = true; t.held = false; t.vy = 1.5; t.brace = 0;
    const k = this.t - t.byT < 5 ? t.by : null, killer = k !== null ? this.get(k) : null; if (killer) killer.kos++;
    t.diedAt = this.t; this.ev.push({ e: 'ko', id: t.id, by: killer ? k : null, x: t.x, z: t.z });
  }
  step(dt) {
    this.t += dt;
    for (const t of this.tops) {
      if (t.out) continue;
      if (t.fall) { t.vy -= 24 * dt; t.y += t.vy * dt; t.x += t.vx * dt; t.z += t.vz * dt; if (t.y < -13) { t.out = true; this.ev.push({ e: 'sp', x: t.x, z: t.z }); } continue; }
      if (t.y > 0) { t.vy -= 24 * dt; t.y += t.vy * dt; if (t.y <= 0) { t.y = 0; t.vy = 0; this.ev.push({ e: 'ld', x: t.x, z: t.z }); } continue; }
      for (const k of ['brace', 'bcd', 'stun', 'titan', 'ghost', 'blaze']) if (t[k] > 0) t[k] -= dt;
      if (t.held) { if (t.stun > 0) t.hold = 0; else if (this.live) t.hold += dt; if (t.hold > OVER) this.release(t.id); }
      const k = Math.exp(-(t.held && t.stun <= 0 ? BRAKE : t.brace > 0 ? 5 : DRAG) * dt); t.vx *= k; t.vz *= k;
      t.x += t.vx * dt; t.z += t.vz * dt;
      if (this.solid(t.x, t.z)) t.air = 0;
      else { const sp = Math.hypot(t.vx, t.vz); t.air += dt * (sp > 8 ? .5 : 1) / t.pk.float; if (t.air > TIP) this.lose(t); }
    }
    const A = this.tops;
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) this.clash(A[i], A[j]);
    if (this.live) this.world(dt);
  }
  clash(a, b) {
    if (a.fall || b.fall || a.out || b.out || a.y > .6 || b.y > .6 || a.ghost > 0 || b.ghost > 0) return;
    let nx = b.x - a.x, nz = b.z - a.z, d = Math.hypot(nx, nz), R = this.rad(a) + this.rad(b); if (d >= R) return;
    if (d < .001) { nx = 1; nz = 0; d = 1; } nx /= d; nz /= d;
    const ab = a.brace > 0, bb = b.brace > 0, ma = this.mass(a) * (ab && !bb ? 8 : 1), mb = this.mass(b) * (bb && !ab ? 8 : 1), pen = R - d;
    a.x -= nx * pen * mb / (ma + mb); a.z -= nz * pen * mb / (ma + mb); b.x += nx * pen * ma / (ma + mb); b.z += nz * pen * ma / (ma + mb);
    const an = a.vx * nx + a.vz * nz, bn = b.vx * nx + b.vz * nz, vn = an - bn; if (vn <= 0) return;
    const jn = 1.92 * vn / (1 / ma + 1 / mb);
    const pa = Math.max(0, an) * a.pk.knock * (a.blaze > 0 ? 1.7 : 1), pb = Math.max(0, -bn) * b.pk.knock * (b.blaze > 0 ? 1.7 : 1);
    const kb = pa * .3 * Math.min(1.6, ma / mb) * (b.held ? 1.3 : 1), ka = pb * .3 * Math.min(1.6, mb / ma) * (a.held ? 1.3 : 1);
    a.vx -= nx * (jn / ma + ka); a.vz -= nz * (jn / ma + ka); b.vx += nx * (jn / mb + kb); b.vz += nz * (jn / mb + kb);
    if (pb > 1) { a.by = b.id; a.byT = this.t; } if (pa > 1) { b.by = a.id; b.byT = this.t; }
    const x = a.x + nx * this.rad(a), z = a.z + nz * this.rad(a);
    if (ab !== bb && vn > 3) { // a braced top throws the attacker back
      const g = ab ? a : b, h = ab ? b : a, s = ab ? 1 : -1, v = (3 + vn * .55) / Math.sqrt(this.mass(h));
      h.vx += nx * s * v; h.vz += nz * s * v; h.stun = .45; h.held = false; h.hold = 0; h.by = g.id; h.byT = this.t; h.blaze = 0; g.bcd = 0; g.ghost = 0;
      this.ev.push({ e: 'pa', id: g.id, on: h.id, x, z, f: vn }); if (g.pk.shock) this.nova(g, .7);
    } else {
      this.ev.push({ e: 'hit', a: pa >= pb ? a.id : b.id, b: pa >= pb ? b.id : a.id, x, z, f: vn, p: a.blaze > 0 || b.blaze > 0 ? 1 : 0 });
      if (vn > 9) { this.hurt(this.tileAt(x, z)); if (a.held) { a.held = false; a.hold = 0; } if (b.held) { b.held = false; b.hold = 0; } }
    }
    if (vn > 5) { if (a.type === 'bomber' && b.type !== 'bomber') this.boom(a); if (b.type === 'bomber' && a.type !== 'bomber') this.boom(b); }
  }
  world(dt) {
    for (const k of this.tiles) if (k.tm > 0) { k.tm -= dt; if (k.tm <= 0) { k.tm = 0; k.gone = true; this.tileVer++; this.ev.push({ e: 'tg', x: k.x, z: k.z }); } }
    this.lt = (this.lt || 0) + dt;
    if (this.lt > this.shrinkAt && this.edge > this.minRing) {
      for (const k of this.tiles) if (k.ring === this.edge && !k.gone && !k.tm) { k.hp = 0; k.tm = 1.3 + ((k.q * 7 + k.r * 13) & 7) * .08; }
      this.edge--; this.shrinkAt += this.shrinkGap; this.tileVer++; this.ev.push({ e: 'sh' });
    }
    if (!this.noOrbs && this.lt > this.orbAt && this.orbs.length < 2) {
      const c = this.tiles.filter(k => !k.gone && !k.tm && k.ring <= Math.max(this.minRing, this.edge - 1) && !this.tops.some(t => !t.fall && Math.hypot(t.x - k.x, t.z - k.z) < 2.5));
      if (c.length) { const k = c[Math.random() * c.length | 0]; this.orbs.push({ id: ++this.oid, k: ['titan', 'nova', 'mend'][Math.random() * 3 | 0], x: k.x, z: k.z }); this.ev.push({ e: 'os', x: k.x, z: k.z }); }
      this.orbAt = this.lt + 7 + Math.random() * 4;
    }
    this.orbs = this.orbs.filter(o => {
      if (!this.solid(o.x, o.z)) return false;
      const t = this.tops.find(t => !t.fall && !t.out && t.y <= 0 && Math.hypot(t.x - o.x, t.z - o.z) < this.rad(t) + .45); if (!t) return true;
      this.ev.push({ e: 'og', id: t.id, k: o.k, x: o.x, z: o.z });
      if (o.k === 'titan') t.titan = 6; else if (o.k === 'nova') this.nova(t); else this.mend(this.tileAt(o.x, o.z), 2);
      return false;
    });
  }
  // ---- network form
  tileStr() { let s = ''; for (const k of this.tiles) s += k.gone ? 'x' : k.tm > 0 ? 's' : k.hp; return s; }
  snap() {
    const f = v => Math.round(v * 100) / 100;
    return { t: f(this.t), p: this.tops.map(t => [t.id, f(t.x), f(t.y), f(t.z), f(t.vx), f(t.vz), (t.held ? 1 : 0) | (t.brace > 0 ? 2 : 0) | (t.titan > 0 ? 4 : 0) | (t.fall ? 8 : 0) | (t.out ? 16 : 0) | (t.ghost > 0 ? 32 : 0) | (t.stun > 0 ? 64 : 0) | (t.blaze > 0 ? 128 : 0), f(t.hold), f(t.ax), f(t.az)]), o: this.orbs, live: this.live };
  }
}

// ---- computer players
export function think(sim, b, dt) {
  if (b.fall || b.out || b.y > 0 || !sim.live) return;
  const B = b.brain || (b.brain = { wait: .4 + Math.random() * .8, want: 0, seen: new Map() }), sk = b.skill ?? .5;
  for (const o of sim.tops) { // brace against incoming hits
    if (o === b || o.team === b.team || o.fall || o.out) continue;
    const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz), cl = ((o.vx - b.vx) * dx + (o.vz - b.vz) * dz) / d;
    if (cl > 6 && (d - sim.rad(b) - sim.rad(o)) / cl < .16) { if (!B.seen.get(o.id)) { B.seen.set(o.id, 1); if (Math.random() < sk * .62) { sim.doBrace(b.id); B.wait = .15; } } }
    else B.seen.delete(o.id);
  }
  const sp = Math.hypot(b.vx, b.vz), aimAt = (x, z, err) => { const a = Math.atan2(z - b.z, x - b.x) + err; sim.aim(b.id, Math.cos(a), Math.sin(a)); };
  const C = sim.chT(b);
  if (sp > 1.5 && !b.held) { // about to slide off: brake and head for the middle
    if (sp / DRAG > sim.reach(b.x, b.z, b.vx / sp, b.vz / sp) - .3 && Math.random() < .25 + sk) { const h = sim.home(b.x, b.z); aimAt(h[0], h[1], 0); B.want = C * (.35 + Math.random() * .3); B.t = null; return; }
  }
  if (b.held) {
    const t = B.t !== null ? sim.get(B.t) : null;
    if (t && !t.fall && !t.out) { const d = Math.hypot(t.x - b.x, t.z - b.z), l = Math.min(.5, d / 14) * sk; aimAt(t.x + t.vx * l, t.z + t.vz * l, B.err); }
    if (b.hold >= B.want) { sim.release(b.id); B.wait = .15 + (1 - sk) * (.5 + Math.random() * .9); }
    return;
  }
  if ((B.wait -= dt) > 0) return;
  const here = sim.tileAt(b.x, b.z);
  if (here && here.tm > 0) { const h = sim.home(b.x, b.z); aimAt(h[0], h[1], 0); B.t = null; B.want = C * .45; return; }
  let best = null, bs = -1e9;
  for (const o of sim.tops) if (o.team !== b.team && !o.fall && !o.out && o.ghost <= 0) {
    const dx = o.x - b.x, dz = o.z - b.z, d = Math.hypot(dx, dz) || 1, s = -d - sim.reach(o.x, o.z, dx / d, dz / d) * .7 + Math.random() * 4; if (s > bs) bs = s, best = o;
  }
  const orb = sim.orbs.find(o => Math.hypot(o.x - b.x, o.z - b.z) < 5); B.err = (Math.random() - .5) * (1 - sk) * .7;
  if (orb && Math.random() < .5) { aimAt(orb.x, orb.z, 0); B.t = null; B.want = C * Math.min(1, Math.max(.1, Math.hypot(orb.x - b.x, orb.z - b.z) * DRAG / 12)); return; }
  if (!best) { B.wait = .4; return; }
  const dx = best.x - b.x, dz = best.z - b.z, d = Math.hypot(dx, dz) || 1; let c = Math.min(1, Math.max(.2, (d * DRAG + 5 - 4.5) / 10)) + Math.random() * .2;
  const safe = sim.reach(b.x, b.z, dx / d, dz / d); if ((4.5 + 10 * c) / DRAG > safe + 5 && Math.random() < sk) c = Math.max(.2, c - .25);
  B.t = best.id; B.want = c >= .95 && Math.random() < sk * .6 ? C + .05 : C * Math.min(1, c) * (c >= 1 ? 1.35 : 1); aimAt(best.x, best.z, B.err);
}
