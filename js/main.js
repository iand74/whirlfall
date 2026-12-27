import { Sim, think, SHAPES, TYPES, CHARGE, OVER } from './sim.js';
import { View } from './view.js';
import { Net } from './net.js';
import { wake, sfx, music, muted, setMute } from './audio.js';
import { wave, stageShape, stageSkill, PERKS } from './solo.js';

const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const COL = ['#38c8ff', '#ff5b4a', '#ffc52b', '#b1ec3c', '#c07bff', '#ff8fd0'], CN = ['Blue', 'Red', 'Gold', 'Lime', 'Violet', 'Pink'];
const RC = { drifter: '#ff8a3d', dart: '#ffe14a', bruiser: '#c04dff', bomber: '#ff3f22', colossus: '#ff4f8f' };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('wf-' + k)) ?? d; } catch (e) { return d; } }, save = (k, v) => { try { localStorage.setItem('wf-' + k, JSON.stringify(v)); } catch (e) { } };
const rnd = a => a[Math.random() * a.length | 0], VS = ['disc', 'disc', 'ring', 'star', 'holes', 'bridge'];
const buzz = n => { try { !muted() && navigator.vibrate && navigator.vibrate(n); } catch (e) { } };

let view; try { view = new View($('c')); } catch (e) { $('title').insertAdjacentHTML('beforeend', '<p class="err">This game needs WebGL, which this browser has turned off.</p>'); throw e; }
let mode = 'title', sim = null, phase = '', pt = 0, acc = 0, ts = 1, tsT = 0, stop = 0, paused = false, sky = 0;
let P = [], score = {}, target = 5, round = 0, me = 0, solo = null, net = null, cl = null;
let timers = []; const later = (t, f) => timers.push({ t, f });

// ---------- screens
const SCR = ['title', 'how', 'local', 'online', 'lobby', 'perk', 'paused', 'over'];
function show(id) { for (const s of SCR) $(s).hidden = s !== id; $('hud').hidden = !['solo', 'local', 'host', 'client'].includes(mode) || id === 'title' || id === 'lobby'; const b = id && $(id).querySelector('.main'); if (b && matchMedia('(hover:hover)').matches) b.focus({ preventScroll: true }); }
function big(t, sub = '', hold = 1.2, col = '') { const b = $('big'); b.innerHTML = esc(t) + (sub ? `<small>${esc(sub)}</small>` : ''); b.style.color = col; b.classList.remove('in'); void b.offsetWidth; b.classList.add('in'); clearTimeout(big.t); big.t = setTimeout(() => b.textContent = '', hold * 1000); }
const hint = t => { if ($('hint').textContent !== t) $('hint').textContent = t; };
function pop(x, y, z, t, c = '') { const [a, b] = view.screen(x, y, z), e = document.createElement('div'); e.className = 'pop ' + c; e.textContent = t; e.style.left = Math.min(innerWidth - 60, Math.max(60, a)) + 'px'; e.style.top = Math.max(90, b) + 'px'; $('pops').append(e); setTimeout(() => e.remove(), 960); }
function muteUI() { $('tmute').textContent = muted() ? 'Turn sound on' : 'Turn sound off'; $('bmute').innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/>${muted() ? '<path d="M17 9l5 6M22 9l-5 6"/>' : '<path d="M17 8.5a5 5 0 010 7"/>'}</svg>`; }
for (const b of ['tmute', 'bmute']) $(b).onclick = () => { setMute(!muted()); muteUI(); };
document.addEventListener('click', e => { if (e.target.closest('button')) { wake(); sfx.ui(); } });
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => { const g = b.dataset.go; if (g === 'solo') startSolo(); else { if (g === 'title') bestUI(); show(g); } };
function seg(id, vals, get, set) { const el = $(id); const draw = () => { el.innerHTML = ''; for (const [v, l] of vals) { const b = document.createElement('button'); b.textContent = l; b.setAttribute('aria-pressed', v === get()); b.onclick = () => { set(v); draw(); }; el.append(b); } }; draw(); }
const cfg = Object.assign({ n: 2, bots: 0, skill: .45, to: 5, obots: 0, oto: 5 }, load('cfg', {}));
const num = a => a.map(v => [v, String(v)]);
const keysUI = () => { $('lkeys').textContent = 'Touch: each player gets their own part of the screen. Keys: WASD + Space, arrows + Enter' + (cfg.n > 2 ? ', IJKL + O' : '') + (cfg.n > 3 ? ', numpad 8456 + 0' : '') + '. Gamepads work too.'; save('cfg', cfg); };
seg('lp', num([2, 3, 4]), () => cfg.n, v => { cfg.n = v; keysUI(); }); seg('lb', num([0, 1, 2]), () => cfg.bots, v => { cfg.bots = v; keysUI(); });
seg('ls', [[.15, 'Easy'], [.45, 'Fair'], [.85, 'Hard']], () => cfg.skill, v => { cfg.skill = v; keysUI(); }); seg('lt', num([3, 5, 7]), () => cfg.to, v => { cfg.to = v; keysUI(); });
seg('ob', num([0, 1, 2, 3]), () => cfg.obots, v => { cfg.obots = v; keysUI(); lobby(); }); seg('ot', num([3, 5, 7]), () => cfg.oto, v => { cfg.oto = v; keysUI(); });
function bestUI() { const b = load('best', null); $('best').textContent = b ? `Best ${b.s.toLocaleString('en')}, stage ${b.n}` : 'Start here'; }

// ---------- shared setup
function reset() { timers = []; paused = false; ts = 1; stop = 0; acc = 0; $('big').textContent = ''; hint(''); $('pops').textContent = ''; ptr.clear(); hold.clear(); }
function arena(shape, R, s, o = {}) { sky = s; view.setSky(s); view.arena(shape, R); view.wide = true; sim = new Sim({ shape, R, ...o }); }
function drops() { sim.tops.forEach((t, i) => { t.y = 9 + i * .8; t.vy = 0; }); }
function toMenu() { if (net) { net.close(); net = null; } cl = null; solo = null; mode = 'title'; reset(); view.title = 1; music(false); attract(); bestUI(); show('title'); }
function attract() { arena('disc', 5, Math.random() * 5 | 0, { shrinkAt: 14 }); ['ace', 'bruiser', 'dart', 'bomber', 'ace'].forEach((type, i) => sim.add({ id: i, type, color: COL[i], skill: .7 })); sim.spawn(); drops(); view.setTops(sim.tops); phase = 'attract'; later(1.8, () => sim.live = true); }

// ---------- solo
function startSolo() { wake(); reset(); mode = 'solo'; view.title = 0; me = 0; solo = { n: 0, lives: 3, score: 0, pk: { m: 1, spd: 1, ch: 1, brace: 1, knock: 1, light: 0, float: 1, shock: 0 }, got: [], combo: 0, ct: 0, kos: 0, perf: 0, par: 0, tut: load('tut', 0) ? 9 : 0 }; music(true, .1); show(null); nextStage(); }
function nextStage() {
  const n = ++solo.n, [sh, R] = stageShape(n), w = wave(n); reset(); arena(sh, R, Math.floor((n - 1) / 2), { shrinkAt: 26, shrinkGap: 9 });
  sim.add({ id: 0, team: 0, color: COL[0], me: true, pk: solo.pk }); w.forEach((type, i) => sim.add({ id: i + 1, type, team: 1, color: RC[type], skill: stageSkill(n), bot: true }));
  sim.spawn(); drops(); view.setTops(sim.tops); phase = 'intro'; show(null); hud();
  const boss = w[0] === 'colossus'; big(boss ? 'Colossus' : 'Stage ' + n, boss ? 'Too heavy to rush. Let it miss, then hit it near the edge.' : n === 2 ? 'Darts are light and quick' : n === 3 ? 'Bruisers hit back harder' : n === 6 ? 'Bombers blow up when hit hard' : '', 1.9); music(true, Math.min(1, .1 + n * .06 + (boss ? .4 : 0)));
  later(1.9, () => { sim.live = true; phase = 'fight'; sfx.start(); view.wide = false; });
}
function add(p, x, y, z, t, c) { solo.score += p; pop(x, y, z, t ? `${t} +${p}` : '+' + p, c); hud(); }
function soloEvent(e) {
  const S = solo; if (phase === 'over') return;
  if (e.e === 'hit' && e.a === 0 && e.p && e.f > 8) { S.perf++; add(50, e.x, 1.4, e.z, 'Perfect', 'g'); }
  if (e.e === 'pa' && e.id === 0) { S.par++; add(75, e.x, 1.4, e.z, 'Braced', 'c'); }
  if (e.e === 'go' && e.id === 0 && S.tut < 2) S.tut = Math.max(S.tut, e.p ? 2 : 1), S.tt = 0;
  if (e.e === 'ko') {
    if (e.id === 0) { S.lives--; S.combo = 0; hud(); buzz(200); if (S.lives <= 0) { phase = 'over'; ts = .35; tsT = .8; later(1.1, soloOver); } else later(.9, () => { if (phase === 'fight') { sim.respawn(sim.get(0)); big(S.lives === 1 ? 'Last top' : S.lives + ' tops left', '', .9); } }); }
    else { const t = sim.get(e.id); S.kos++; S.combo = S.ct > 0 ? S.combo + 1 : 1; S.ct = 3.5; const own = e.by === 0; add(TYPES[t.type].pts * S.combo * (own ? 1 : .5), e.x, 1.6, e.z, S.combo > 1 ? '×' + S.combo : '', S.combo > 1 ? 'g' : ''); buzz(40);
      if (!sim.tops.some(o => o.team === 1 && !o.fall && !o.out)) { phase = 'clear'; ts = .3; tsT = .6; if (S.tut < 9) { S.tut = 9; save('tut', 1); } if (S.n % 5 === 0) { S.lives++; hud(); later(1.2, () => big('Clear', 'Extra life', 1)); } later(.9, () => { sfx.win(); big('Clear', '', 1.1); }); later(2.2, () => S.n % 2 === 0 || S.n % 5 === 0 ? perks() : nextStage()); } }
  }
}
function soloTick(dt) {
  solo.ct -= dt; if (phase !== 'fight') { hint(''); return; } const S = solo; S.tt = (S.tt || 0) + dt;
  hint(S.tut === 0 ? 'Drag anywhere, then let go to dash' : S.tut === 1 ? 'Let go when the ring turns gold for a perfect dash' : S.tut === 2 && S.tt < 6 ? 'Tap just before a hit to brace' : '');
}
function perks() {
  phase = 'perk'; const c = PERKS.filter(p => !(p.one && solo.got.includes(p.n))).sort(() => Math.random() - .5).slice(0, 3), box = $('perks'); $('ptitle').textContent = solo.n % 5 === 0 ? 'Colossus down. Pick an upgrade' : 'Pick an upgrade'; box.innerHTML = '';
  for (const p of c) { const b = document.createElement('button'); b.innerHTML = `<b>${p.n}</b>${p.d}`; b.onclick = () => { if (phase !== 'perk') return; phase = ''; solo.got.push(p.n); if (p.life) solo.lives++; else p.f(solo.pk); sfx.orb(); nextStage(); }; box.append(b); } show('perk');
}
function soloOver() {
  const S = solo, b = load('best', null), nb = !b || S.score > b.s; if (nb) save('best', { s: S.score, n: S.n }); music(false); nb && S.score ? sfx.win() : sfx.lose();
  over(nb ? 'New best' : `You reached stage ${S.n}`, [['Score', S.score.toLocaleString('en')], ['Stage', S.n], ['Knocked off', S.kos], ['Perfect hits', S.perf], ['Good braces', S.par]].map(r => `<div class="st"><span>${r[0]}</span><b>${r[1]}</b></div>`).join(''), 'Play again', startSolo);
}
function over(t, html, btn, f) { $('ot1').textContent = t; $('ostats').innerHTML = html; $('oagain').hidden = !btn; $('oagain').textContent = btn || ''; $('oagain').onclick = f; show('over'); }

// ---------- versus (one screen, or hosting online)
$('lgo').onclick = () => { reset(); mode = 'local'; target = cfg.to; P = []; for (let i = 0; i < cfg.n; i++) P.push({ id: i, c: i, name: CN[i], kind: 'pad', pad: i }); for (let i = 0; i < cfg.bots; i++) P.push({ id: cfg.n + i, c: cfg.n + i, name: CN[cfg.n + i], kind: 'bot', skill: cfg.skill }); match(); };
function match() { score = {}; for (const p of P) score[p.id] = 0; round = 0; view.title = 0; music(true, .3); show(null); nextRound(); }
function nextRound() {
  if (mode === 'host') { syncPlayers(); if (P.length < 2) { reset(); phase = 'lobby'; view.title = 1; music(false); attract(); phase = 'lobby'; show('lobby'); lobby(); return; } } round++; reset(); const s = round === 1 ? 'disc' : rnd(VS), R = P.length > 4 ? 6 : 5, k = Math.random() * 5 | 0; arena(s, R, k, { shrinkAt: 16, shrinkGap: 5 });
  for (const p of P) sim.add({ id: p.id, color: COL[p.c], name: mode === 'host' ? p.name : '', me: p.kind === 'pad' || p.id === me && mode === 'host', skill: p.skill, bot: p.kind === 'bot' }); sim.spawn(); drops(); view.setTops(sim.tops);
  phase = 'intro'; show(null); hud(); if (net) net.cast({ k: 'round', s, R, y: k, n: round, to: target, pl: pub(), sc: score }); if (mode === 'local' && round === 1) zones();
  sent = ''; for (let i = 0; i < 3; i++) later(.7 + i * .55, () => { big(3 - i, i === 0 ? `Round ${round}` : '', .5); sfx.tick(); net && net.cast({ k: 'n', n: 3 - i }); });
  later(2.35, () => { sim.live = true; phase = 'fight'; big('Go', '', .6); sfx.start(); view.wide = false; net && net.cast({ k: 'n', n: 0 }); });
}
const zoneRect = i => { const n = cfg.n, port = innerHeight > innerWidth; if (n === 2) return port ? [0, i ? 0 : .5, 1, .5] : [i ? .5 : 0, 0, .5, 1]; return [[0, .5], [.5, 0], [.5, .5], [0, 0]][i].concat(.5, .5); };
function zones() { for (let i = 0; i < cfg.n; i++) { const [x, y, w, h] = zoneRect(i), e = document.createElement('div'); e.className = 'zone'; e.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%;border-color:${COL[i]};background:${COL[i]}22`; e.innerHTML = '<b style="background:' + COL[i] + '">' + CN[i] + '<br>' + (matchMedia('(pointer:coarse)').matches ? 'Drag here' : ['WASD, Space', 'Arrows, Enter', 'IJKL, O', 'Numpad'][i]) + '</b>'; $('pops').append(e); setTimeout(() => e.remove(), 2700); } }
function vsEvent(e) {
  if (e.e === 'ko') { hud(); buzz(40); }
}
function vsTick() { // checked every frame, so a round also ends when someone leaves during the countdown
  if (phase === 'fight' && sim.tops.filter(t => !t.fall && !t.out).length <= 1) { phase = 'end'; if (mode === 'local') { ts = .3; tsT = .7; } later(.95, endRound); }
}
function endRound() {
  const w = sim.tops.find(t => !t.fall && !t.out); phase = 'done'; sim.live = false; const p = w && P.find(q => q.id === w.id); if (p) score[p.id]++; hud(); const won = p && score[p.id] >= target;
  const m = { k: 'res', w: p ? p.id : -1, sc: score, f: won ? 1 : 0 }; net && net.cast(m); result(m); if (won) later(1.6, () => finish(p)); else later(1.9, nextRound);
}
function result(m) { const p = P.find(q => q.id === m.w), my = p && (p.id === me && mode !== 'local'); big(p ? (my ? 'You win' : p.name + (m.f ? ' takes it' : ' wins')) : 'Nobody survives', '', 1.6, p ? COL[p.c] : ''); (p && (mode === 'local' || my)) ? sfx.win() : sfx.lose(); }
function board() { return [...P].sort((a, b) => score[b.id] - score[a.id]).map(p => `<div class="st"><span><i style="background:${COL[p.c]}"></i>${esc(p.name)}</span><b>${score[p.id] | 0}</b></div>`).join(''); }
function finish(p) { music(false); phase = 'over'; over(`${p.name} wins the match`, board(), mode === 'client' ? '' : 'Play again', () => match()); }

// ---------- online
const nameOf = () => { const n = $('nm').value.trim().slice(0, 10) || 'Player'; save('name', n); return n; };
$('nm').value = load('name', '');
function pub() { return P.map(p => ({ id: p.id, c: p.c, name: p.name, bot: p.kind === 'bot' })); }
let nid = 1, roster = [];
function syncPlayers() { P = roster.slice(0, 6); const n = Math.min(cfg.obots, 6 - P.length); for (let i = 0; i < n; i++) P.push({ id: 100 + i, name: 'Bot ' + (i + 1), kind: 'bot', skill: [.4, .6, .8][i] }); P.forEach((p, i) => { if (p.c === undefined || P.some((q, j) => j < i && q.c === p.c)) p.c = COL.findIndex((_, k) => !P.some(q => q !== p && q.c === k)); score[p.id] = score[p.id] || 0; }); }
function lobby() {
  if (mode !== 'host' && mode !== 'client') return; if (mode === 'host') { syncPlayers(); net.cast({ k: 'lobby', pl: pub() }); }
  $('plist').innerHTML = P.map(p => `<li><i style="background:${COL[p.c]}"></i>${esc(p.name)}<span>${p.id === me ? 'you' : p.bot || p.kind === 'bot' ? 'computer' : ''}</span></li>`).join('');
  $('hostopts').hidden = $('ostart').hidden = mode !== 'host'; $('ostart').disabled = P.length < 2; $('owait').textContent = mode === 'client' ? 'Waiting for the host to start.' : P.length < 2 ? 'Waiting for someone to join. You can also add computer rivals.' : 'Keep this screen open: your device runs the match.';
}
function busy(b) { $('ohost').disabled = $('ojoin').disabled = b; }
const netFail = t => { busy(false); if (net) net.close(); net = null; if (mode !== 'title') toMenu(); $('oerr').textContent = t; show('online'); };
$('ohost').onclick = () => {
  if (!window.Peer) return netFail('Online play could not load. Refresh the page and try again.'); $('oerr').textContent = ''; busy(true); const nm = nameOf(); nid = 1; me = 0; roster = [{ id: 0, name: nm, kind: 'me' }]; score = {};
  net = new Net({
    open(code) { busy(false); reset(); mode = 'host'; phase = 'lobby'; $('code').textContent = code; show('lobby'); lobby(); }, error: netFail,
    msg(pid, m) {
      if (!m || typeof m !== 'object') return; let p = roster.find(q => q.pid === pid);
      if (m.k === 'hi') { if (p) return; if (roster.length >= 6) { net.send({ k: 'full' }, pid); setTimeout(() => net && net.drop(pid), 400); return; } p = { id: nid++, pid, name: String(m.n || 'Player').slice(0, 10), kind: 'net' }; roster.push(p); net.send({ k: 'you', id: p.id, run: phase !== 'lobby' }, pid); sfx.orb(); if (phase === 'lobby') lobby(); return; }
      if (!p || !sim || phase === 'lobby') return; if (m.k === 'a' && isFinite(m.x) && isFinite(m.z)) sim.aim(p.id, +m.x, +m.z); else if (m.k === 'r') sim.release(p.id, isFinite(m.h) ? +m.h : undefined); else if (m.k === 'b') sim.doBrace(p.id); else if (m.k === 'c') sim.cancel(p.id);
    },
    leave(pid) { const i = roster.findIndex(q => q.pid === pid); if (i < 0) return; const [p] = roster.splice(i, 1); if (phase === 'lobby') return lobby(); big(p.name + ' left', '', 1); const t = sim && sim.get(p.id); if (t && !t.fall && !t.out) sim.lose(t); },
  }); net.host();
};
function join(code) {
  if (!window.Peer) return netFail('Online play could not load. Refresh the page and try again.'); code = code.toUpperCase().replace(/[^A-Z]/g, ''); if (code.length !== 4) { $('oerr').textContent = 'A room code is 4 letters.'; return; }
  $('oerr').textContent = ''; busy(true); const nm = nameOf();
  net = new Net({ open() { busy(false); reset(); mode = 'client'; phase = 'lobby'; P = []; score = {}; cl = null; $('code').textContent = code; show('lobby'); lobby(); net.send({ k: 'hi', n: nm }); }, error: netFail, leave() { netFail('The host closed the room.'); }, msg(_, m) { if (m && typeof m === 'object') fromHost(m); } }); net.join(code);
}
$('ojoin').onclick = () => join($('cd').value); $('cd').onkeydown = e => { if (e.key === 'Enter') join($('cd').value); };
$('ostart').onclick = () => { target = cfg.oto; score = {}; match(); }; $('oleave').onclick = toMenu;
$('oshare').onclick = async () => { const url = location.origin + location.pathname + '?r=' + $('code').textContent; try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title: 'Whirlfall', text: 'Play me at Whirlfall', url }); else { await navigator.clipboard.writeText(url); $('oshare').textContent = 'Link copied'; setTimeout(() => $('oshare').textContent = 'Share invite link', 1600); } } catch (e) { if (e.name !== 'AbortError') $('owait').textContent = url; } };
const cleanPl = a => (Array.isArray(a) ? a : []).slice(0, 6).map(p => ({ id: p.id | 0, c: Math.abs(p.c | 0) % 6, name: String(p.name).slice(0, 10), bot: !!p.bot }));
function fromHost(m) {
  if (m.k === 'you') { me = m.id; if (m.run) $('owait').textContent = 'A match is on. You join at the next round.'; }
  else if (m.k === 'full') netFail('That room is full.');
  else if (m.k === 'lobby') { P = cleanPl(m.pl); phase = 'lobby'; if ($('lobby').hidden) { view.title = 1; show('lobby'); } lobby(); }
  else if (m.k === 'round') { reset(); P = cleanPl(m.pl); score = m.sc || {}; round = m.n | 0; target = m.to | 0; const s = SHAPES[m.s] ? m.s : 'disc'; view.title = 0; arena(s, Math.min(6, Math.max(2, m.R | 0)), Math.abs(m.y | 0) % 5); sim = null; view.setTops(P.map(p => ({ id: p.id, type: 'ace', color: COL[p.c], name: p.name, me: p.id === me }))); cl = { buf: [], t: null, tiles: null, ev: [], hold: 0, held: false }; phase = 'intro'; music(true, .3); show(null); hud(); }
  else if (m.k === 'n') { if (m.n) { big(m.n, m.n === 3 ? 'Round ' + round : '', .5); sfx.tick(); } else { big('Go', '', .6); sfx.start(); phase = 'fight'; view.wide = false; } }
  else if (m.k === 's' && cl && Array.isArray(m.p)) { cl.buf.push(m); if (cl.buf.length > 40) cl.buf.shift(); if (m.e) for (const e of m.e) cl.ev.push({ t: m.t, e }); if (typeof m.g === 'string') cl.ev.push({ t: m.t, g: m.g }); }
  else if (m.k === 'res') { score = m.sc || {}; phase = 'done'; hud(); result(m); const p = P.find(q => q.id === m.w); if (m.f && p) later(1.6, () => finish(p)); }
}
let sent = '', st0 = 0, evq = [];
function hostSend(now) { if (now - st0 < 45) return; st0 = now; const s = sim.snap(), g = sim.tileStr(); s.k = 's'; if (g !== sent) s.g = sent = g; if (evq.length) { s.e = evq; evq = []; } net.cast(s); }
function clientState(dt) {
  const b = cl.buf; if (!b.length) return { tops: [], orbs: [], tiles: cl.tiles }; const last = b[b.length - 1].t; if (cl.t === null) cl.t = last - .1; const err = last - .1 - cl.t; cl.t += dt * (1 + Math.max(-.5, Math.min(.5, err * 4))); if (Math.abs(err) > .6) cl.t = last - .1;
  while (cl.ev.length && cl.ev[0].t <= cl.t) { const q = cl.ev.shift(); if (q.g) cl.tiles = q.g; else { fx(q.e); if (q.e.e === 'ko') hud(q.e.id); if (q.e.e === 'hit' && q.e.f > 9 && (q.e.a === me || q.e.b === me)) cl.hold = 0; } }
  while (b.length > 2 && b[1].t <= cl.t) b.shift(); const A = b[0], B = b[1] || A, k = B.t > A.t ? Math.min(1.5, Math.max(0, (cl.t - A.t) / (B.t - A.t))) : 0;
  const tops = B.p.map((q, i) => { const p = A.p[i] && A.p[i][0] === q[0] ? A.p[i] : q, l = j => p[j] + (q[j] - p[j]) * k, f = q[6]; return { id: q[0], x: l(1), y: l(2), z: l(3), vx: q[4], vz: q[5], held: f & 1, brace: f & 2, titan: f & 4, fall: f & 8, out: f & 16, ghost: f & 32, stun: f & 64, blaze: f & 128, hold: q[7], ax: q[8], az: q[9] }; });
  const t = tops.find(t => t.id === me); if (t) { if (t.stun) cl.hold = 0; if (cl.held && !t.fall) { cl.hold += dt; if (cl.hold > OVER) cl.hold = 0; t.held = 1; t.hold = cl.hold; t.ax = cl.ax; t.az = cl.az; } else t.held = 0; } return { tops, orbs: B.o || [], tiles: cl.tiles };
}

// ---------- controls. Everything becomes aim / release / brace for one top
const act = {
  aim(id, x, z) { if (mode === 'client') { if (!cl) return; const l = Math.hypot(x, z) || 1; x /= l; z /= l; const n = performance.now(); if (!cl.held) { cl.held = true; cl.hold = 0; } else if (n - (cl.at || 0) < 33) { cl.ax = x; cl.az = z; return; } cl.ax = x; cl.az = z; cl.at = n; net.send({ k: 'a', x: +x.toFixed(3), z: +z.toFixed(3) }); } else if (sim) sim.aim(id, x, z); },
  rel(id) { if (mode === 'client') { if (cl && cl.held) { cl.held = false; net.send({ k: 'a', x: +cl.ax.toFixed(3), z: +cl.az.toFixed(3) }); net.send({ k: 'r', h: +cl.hold.toFixed(3) }); } } else if (sim) sim.release(id); },
  brace(id) { if (mode === 'client') { if (cl) { cl.held = false; net.send({ k: 'b' }); } } else if (sim) sim.doBrace(id); },
  cancel(id) { if (mode === 'client') { if (cl) { cl.held = false; net.send({ k: 'c' }); } } else if (sim) sim.cancel(id); },
};
const ptr = new Map(), hold = new Map(), playing = () => !paused && ['solo', 'local', 'host', 'client'].includes(mode) && ['intro', 'fight', 'clear', 'end'].includes(phase);
const zoneOf = (x, y) => { for (let i = 0; i < cfg.n; i++) { const [a, b, w, h] = zoneRect(i); x /= 1; if (x / innerWidth >= a && x / innerWidth <= a + w && y / innerHeight >= b && y / innerHeight <= b + h) return i; } return -1; };
const pad = $('pad');
pad.onpointerdown = e => { wake(); if (!playing()) return; e.preventDefault(); const id = mode === 'local' ? zoneOf(e.clientX, e.clientY) : me; if (id < 0) return; for (const p of ptr.values()) if (p.id === id) { act.brace(id); return; } try { pad.setPointerCapture(e.pointerId); } catch (_) { } ptr.set(e.pointerId, { id, x0: e.clientX, y0: e.clientY, t: performance.now(), on: false }); };
pad.onpointermove = e => { const p = ptr.get(e.pointerId); if (!p) return; let dx = e.clientX - p.x0, dy = e.clientY - p.y0, l = Math.hypot(dx, dy); if (l > 80) { p.x0 += dx * (1 - 80 / l); p.y0 += dy * (1 - 80 / l); } if (p.on || l > 14) { if (l > 8) { p.dx = dx; p.dy = dy; } p.on = true; } };
const up = (e, c) => { const p = ptr.get(e.pointerId); if (!p) return; ptr.delete(e.pointerId); if (!playing()) return; if (c) act.cancel(p.id); else if (p.on) { act.aim(p.id, p.dx, p.dy); act.rel(p.id); } else if (performance.now() - p.t < 350) act.brace(p.id); };
pad.onpointerup = e => up(e); pad.onpointercancel = e => up(e, true); addEventListener('contextmenu', e => e.preventDefault()); for (const g of ['gesturestart', 'dblclick']) document.addEventListener(g, e => e.preventDefault());
const down = new Set(), KEYS = [['KeyW', 'KeyS', 'KeyA', 'KeyD', ['Space', 'KeyQ']], ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ['Enter', 'ShiftRight', 'Slash']], ['KeyI', 'KeyK', 'KeyJ', 'KeyL', ['KeyO', 'KeyU']], ['Numpad8', 'Numpad5', 'Numpad4', 'Numpad6', ['Numpad0', 'NumpadEnter']]];
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (e.code === 'Escape' || e.code === 'KeyP') return pauseBtn(); if (!playing()) return; if (KEYS.some(k => k.flat().includes(e.code))) e.preventDefault(); if (e.repeat) return; wake(); down.add(e.code); KEYS.forEach((k, i) => { if (k[4].includes(e.code)) { if (mode !== 'local') act.brace(me); else if (i < cfg.n) act.brace(i); } }); });
addEventListener('keyup', e => down.delete(e.code)); addEventListener('blur', () => { down.clear(); });
const gpb = {};
function stick(src, id, x, y, on) { // letting go uses the direction from just before the keys came up
  const n = performance.now(), h = hold.get(src) || { a: [], on: false }; hold.set(src, h); if (on) { h.on = true; h.a.push([n, x, y]); while (h.a.length > 2 && n - h.a[1][0] > 75) h.a.shift(); act.aim(id, x, y); } else if (h.on) { h.on = false; const q = h.a[0]; act.aim(id, q[1], q[2]); act.rel(id); h.a = []; }
}
function controls() {
  if (!playing()) return; for (const p of ptr.values()) if (p.on && p.dx !== undefined) act.aim(p.id, p.dx, p.dy);
  KEYS.forEach((k, i) => { if (mode === 'local' ? i >= cfg.n : i > 1) return; const y = down.has(k[1]) - down.has(k[0]), x = down.has(k[3]) - down.has(k[2]); stick('k' + i, mode === 'local' ? i : me, x, y, !!(x || y)); });
  const gs = navigator.getGamepads ? navigator.getGamepads() : []; let gi = 0; for (const g of gs) { if (!g || !g.connected) continue; const id = mode === 'local' ? gi : me; if (mode === 'local' && gi >= cfg.n) break; const x = g.axes[0] || 0, y = g.axes[1] || 0, was = (hold.get('g' + gi) || {}).on; stick('g' + gi, id, x, y, Math.hypot(x, y) > (was ? .35 : .55)); const b = g.buttons.slice(0, 6).some(b => b.pressed); if (b && !gpb[gi]) act.brace(id); gpb[gi] = b; gi++; }
}
function pauseBtn() { if (!['solo', 'local', 'host', 'client'].includes(mode) || ['lobby', 'over', 'perk'].includes(phase)) return; const s = !$('paused').hidden; if (s) { paused = false; show(null); } else { paused = mode === 'solo' || mode === 'local'; ptr.clear(); if (paused && sim) sim.tops.forEach(t => { if (!t.bot) sim.cancel(t.id); }); $('paused').querySelector('h2').textContent = paused ? 'Paused' : 'Leave the match?'; show('paused'); } music(!paused, .2); }
$('bpause').onclick = pauseBtn; $('presume').onclick = pauseBtn; $('pquit').onclick = toMenu; $('omenu').onclick = toMenu;
document.addEventListener('visibilitychange', () => { if (document.hidden && (mode === 'solo' || mode === 'local') && !paused && playing()) pauseBtn(); });

// ---------- drawing and sound for one event
function fx(e) {
  view.event(e); if (mode === 'title') return; const mine = mode === 'local' ? 1 : e.a === me || e.b === me || e.id === me || e.on === me;
  if (e.e === 'hit') { if (e.f > 1.5) sfx.hit(e.f * (mine ? 1 : .6), e.p); if (mine && e.f > 8) buzz(e.f * 2 | 0); if (mine && e.f > 9 && mode !== 'host' && mode !== 'client') stop = Math.min(.09, e.f * .004); if (e.p && e.f > 8 && mode !== 'solo') pop(e.x, 1.4, e.z, 'Perfect', 'g'); }
  else if (e.e === 'go') sfx.go(e.c * (mine ? 1 : .5), mine && e.p); else if (e.e === 'br') mine && sfx.brace(); else if (e.e === 'pa') { sfx.parry(); if (mode !== 'solo') pop(e.x, 1.4, e.z, 'Braced', 'c'); if (mode === 'solo' || mode === 'local') stop = .08; }
  else if (e.e === 'ck') sfx.crack(); else if (e.e === 'tg') sfx.tile(); else if (e.e === 'ko') sfx.fall(); else if (e.e === 'sp') sfx.splash(); else if (e.e === 'nv') sfx.nova(); else if (e.e === 'bm') sfx.boom(); else if (e.e === 'og') { sfx.orb(); pop(e.x, 1.5, e.z, { titan: 'Titan', nova: 'Shockwave', mend: 'Floor mended' }[e.k] || ''); }
}
const dead = new Set();
function hud(ko) {
  if (mode === 'solo') { const n = sim ? sim.tops.filter(t => t.team === 1 && !t.fall && !t.out).length : 0; $('hl').innerHTML = `<div class="big">${solo.score.toLocaleString('en')}</div><span class="lf">${`<i style="background:${COL[0]}"></i>`.repeat(Math.max(0, Math.min(6, solo.lives)))}</span><span>Stage ${solo.n}</span><span>${n} left</span>`; return; }
  if (ko === undefined && phase === 'intro') dead.clear(); if (ko !== undefined) dead.add(ko); $('hl').innerHTML = P.map(p => { const t = sim && sim.get(p.id), d = sim ? t && (t.fall || t.out) : dead.has(p.id); return `<span class="pc ${d ? 'dead' : ''}"><i style="background:${COL[p.c]}"></i>${mode === 'local' ? '' : esc(p.name) + ' '}${score[p.id] | 0}</span>`; }).join('');
}

// ---------- main loop
const H = 1 / 60; let lastT = performance.now(), chk = 0;
function stateOf() { return { tops: sim.tops.map(t => ({ id: t.id, x: t.x + (t.fall ? 0 : t.vx * acc), y: t.y, z: t.z + (t.fall ? 0 : t.vz * acc), vx: t.vx, vz: t.vz, held: t.held, hold: t.hold, ax: t.ax, az: t.az, chT: sim.chT(t), brace: t.brace > 0, titan: t.titan > 0, fall: t.fall, out: t.out, ghost: t.ghost > 0, stun: t.stun > 0, blaze: t.blaze > 0 })), orbs: sim.orbs, tiles: sim.tileStr() }; }
let wasPerf = false;
function frame(now, forced) {
  const rdt = forced || Math.min(.1, (now - lastT) / 1000); lastT = now; let dt = paused ? 0 : rdt; if (stop > 0) { stop -= rdt; dt *= .05; } if (tsT > 0) { tsT -= rdt; dt *= ts; }
  if (!paused) { for (const t of timers) t.t -= rdt; const due = timers.filter(t => t.t <= 0); if (due.length) { timers = timers.filter(t => t.t > 0); for (const t of due) t.f(); } }
  controls(); let st;
  if (sim) {
    acc += dt; while (acc >= H) { acc -= H; for (const t of sim.tops) if (t.bot || mode === 'title') think(sim, t, H); sim.step(H); const ev = sim.ev; sim.ev = []; for (const e of ev) { fx(e); if (mode === 'solo') soloEvent(e); else if (mode !== 'title') vsEvent(e); if (net) evq.push(e); if (!sim) break; } }
    if (mode === 'solo') soloTick(dt); if (mode === 'local' || mode === 'host') vsTick(); if (mode === 'host' && phase !== 'lobby') hostSend(now); if (mode === 'title' || phase === 'lobby') { if (phase === 'attract' || phase === 'lobby') if (sim.live && sim.tops.filter(t => !t.fall && !t.out).length <= 1) { sim.live = false; const ph = phase; later(1.5, () => { if (mode === 'title' || phase === 'lobby') { attract(); phase = ph; } }); } }
    st = stateOf();
  } else if (mode === 'client' && cl) st = clientState(rdt); else st = { tops: [], orbs: [], tiles: null };
  st.me = mode === 'local' ? P.filter(p => p.kind === 'pad').map(p => p.id) : mode === 'title' ? [] : [me]; if (mode === 'solo' || mode === 'client' || mode === 'host') { const t = st.tops.find(t => t.id === me), pf = t && t.held && t.hold >= (t.chT || CHARGE); if (pf && !wasPerf) { sfx.ready(); buzz(12); } wasPerf = pf; }
  view.draw(st, dt, rdt);
  if (net && now - chk > 1000) { chk = now; if (mode === 'client') { net.send({ k: 'p' }); const q = net.idle(); if (q > 9000) netFail('Lost the connection to the host.'); else if (q > 2500 && phase !== 'lobby') hint('Waiting for the host'); else hint(''); } else for (const p of [...roster]) if (p.pid && net.idle(p.pid) > 9000) net.drop(p.pid); net && mode === 'host' && phase === 'lobby' && net.cast({ k: 'p' }); }
}
let off = false; const loop = n => { if (!off) { requestAnimationFrame(loop); frame(n); } };
addEventListener('resize', () => view.resize());
muteUI(); keysUI(); toMenu(); requestAnimationFrame(loop);
const rc = new URLSearchParams(location.search).get('r'); if (rc) { history.replaceState(null, '', location.pathname); $('cd').value = rc.slice(0, 4).toUpperCase(); show('online'); }
if (/^(localhost|127\.)/.test(location.hostname)) window.__wf = { view, get s() { return { sim, mode, phase, solo, P, score, cl, view, me, roster }; }, act, frame, stopLoop() { off = true; }, sky: i => view.setSky(i), nextStage, later };
