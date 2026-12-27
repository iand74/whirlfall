// Every sound is synthesised here; there are no audio files.
let A = null, out, mus, nz, on = true, step = 0, next = 0, heat = 0, playing = false;
try { on = localStorage.getItem('wf-mute') !== '1'; } catch (e) { }
export const muted = () => !on;
export function setMute(m) { on = !m; try { localStorage.setItem('wf-mute', m ? '1' : '0'); } catch (e) { } if (out) out.gain.value = on ? .7 : 0; }
export function wake() {
  if (!A) { const K = window.AudioContext || window.webkitAudioContext; if (!K) return; A = new K(); const c = A.createDynamicsCompressor(); out = A.createGain(); out.gain.value = on ? .7 : 0; out.connect(c); c.connect(A.destination); mus = A.createGain(); mus.gain.value = .32; mus.connect(out);
    nz = A.createBuffer(1, A.sampleRate, A.sampleRate); const d = nz.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; next = A.currentTime + .1; setInterval(tick, 40); }
  if (A.state !== 'running') A.resume();
}
function tone(f, d, { type = 'sine', v = .3, to, t = 0, dst } = {}) { if (!A || !on) return; const s = A.currentTime + t, o = A.createOscillator(), g = A.createGain(); o.type = type; o.frequency.setValueAtTime(f, s); if (to) o.frequency.exponentialRampToValueAtTime(to, s + d); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(v, s + .005); g.gain.exponentialRampToValueAtTime(.0008, s + d); o.connect(g); g.connect(dst || out); o.start(s); o.stop(s + d + .02); }
function noise(d, { f = 1200, to, q = 1, v = .3, t = 0, type = 'bandpass', dst } = {}) { if (!A || !on) return; const s = A.currentTime + t, b = A.createBufferSource(), l = A.createBiquadFilter(), g = A.createGain(); b.buffer = nz; b.loop = true; l.type = type; l.Q.value = q; l.frequency.setValueAtTime(f, s); if (to) l.frequency.exponentialRampToValueAtTime(to, s + d); g.gain.setValueAtTime(v, s); g.gain.exponentialRampToValueAtTime(.0008, s + d); b.connect(l); l.connect(g); g.connect(dst || out); b.start(s, Math.random() * .5); b.stop(s + d + .02); }
export const sfx = {
  hit(f, p) { const k = Math.min(1, f / 16), b = 900 + Math.random() * 300; for (const [m, v] of [[1, .22], [2.76, .14], [5.4, .08]]) tone(b * m * (1.2 - k * .5), .12 + k * .4, { v: v * (.35 + k), type: 'triangle' }); noise(.06 + k * .12, { f: 3000, v: .15 + k * .4 }); if (k > .5) tone(150, .3, { to: 40, v: .6 * k }); if (p) tone(1760, .5, { v: .15 }); },
  go(c, p) { noise(.2 + c * .15, { f: 500 + c * 600, to: 2600, v: .1 + c * .2, q: .8 }); if (p) { tone(880, .18, { v: .2, type: 'triangle' }); tone(1320, .3, { v: .2, type: 'triangle', t: .05 }); } },
  brace() { tone(420, .12, { to: 640, type: 'square', v: .06 }); }, parry() { tone(1200, .7, { v: .25, type: 'triangle' }); tone(1800, .9, { v: .2 }); tone(2690, .6, { v: .12 }); tone(90, .35, { to: 35, v: .7 }); },
  crack() { noise(.12, { f: 2600, v: .25, q: 2 }); noise(.08, { f: 1400, v: .2, q: 3, t: .06 }); }, tile() { noise(.35, { f: 900, to: 160, v: .16 }); },
  fall() { tone(760, .9, { to: 90, v: .22, type: 'sawtooth' }); }, splash() { noise(.8, { f: 700, to: 90, v: .5, type: 'lowpass' }); }, nova() { tone(70, .6, { to: 30, v: .8 }); noise(.5, { f: 300, to: 3000, v: .3 }); }, boom() { noise(.9, { f: 900, to: 60, v: .9, type: 'lowpass' }); tone(110, .7, { to: 28, v: .9 }); },
  orb() { [659, 880, 1175].forEach((f, i) => tone(f, .25, { t: i * .06, v: .16, type: 'triangle' })); }, tick() { tone(520, .09, { v: .2, type: 'square' }); }, start() { tone(1040, .4, { v: .22, type: 'square' }); }, ui() { tone(620, .06, { v: .12, type: 'triangle' }); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .5, { t: i * .09, v: .2, type: 'triangle' })); }, lose() { [440, 392, 330, 247].forEach((f, i) => tone(f, .5, { t: i * .14, v: .18, type: 'triangle' })); }, ready() { tone(1568, .05, { v: .07 }); },
};
export function music(p, h = 0) { playing = p; heat = h; }
const ROOT = [45, 45, 41, 43], SC = [0, 3, 5, 7, 10, 12, 15, 17], hz = n => 440 * 2 ** ((n - 69) / 12), ARP = [0, 3, 5, 7, 4, 3, 6, 2];
function tick() { // a small adaptive loop: more layers as the fight heats up
  if (!A || A.state !== 'running') return; if (next < A.currentTime - .3) next = A.currentTime + .05; const sp = 60 / (116 + heat * 14) / 4;
  while (next < A.currentTime + .12) {
    if (playing && on) { const s = step % 16, r = ROOT[(step >> 4) % 4], t = next - A.currentTime, m = { dst: mus, t };
      if (s % 4 === 0) { tone(130, .16, { ...m, to: 42, v: .9 }); } if (s === 4 || s === 12) noise(.14, { ...m, f: 1800, v: .45, q: .7 }); if (s % 2 && heat > .25) noise(.04, { ...m, f: 8000, v: .22, type: 'highpass' });
      if (s % 4 !== 0 && (s % 2 === 0 || heat > .6)) tone(hz(r), sp * 1.6, { ...m, type: 'sawtooth', v: .2 }); const a = ARP[(step * 3 + (step >> 5)) % 8]; if ((step * 5) % 16 < 7 + heat * 5) tone(hz(r + 24 + SC[a]), .22, { ...m, type: 'triangle', v: .22 }); if (s === 0) for (const k of [0, 7, 10]) tone(hz(r + 12 + k), sp * 15, { ...m, type: 'triangle', v: .1 }); }
    step++; next += sp;
  }
}
