// Solo climb: who you meet on each stage, and the upgrades between them.
const COST = { drifter: 1, dart: 1.3, bruiser: 2, bomber: 1.7 }, FROM = { drifter: 1, dart: 2, bruiser: 3, bomber: 6 };
export const stageShape = n => n % 5 === 0 ? ['disc', 5] : [['disc', 4], ['disc', 4], ['disc', 5], ['ring', 5], ['holes', 5], ['star', 5], ['bridge', 5], ['holes', 5]][(n - 1) % 8];
export const stageSkill = n => Math.min(.88, .03 + n * .042);
export function wave(n) {
  const out = []; let b = .6 + n * .5; if (n % 5 === 0) { out.push('colossus'); if (n > 5) out.push('colossus'); b = Math.max(0, n / 5 - 1) * 1.5; }
  const kinds = Object.keys(COST).filter(k => FROM[k] <= n); const fresh = kinds.find(k => FROM[k] === n && n > 1); if (fresh) { out.push(fresh); b -= COST[fresh]; }
  while (b >= .8 && out.length < 6) { const c = kinds.filter(k => COST[k] <= b + .3); if (!c.length) break; const k = c[Math.random() * c.length | 0]; out.push(k); b -= COST[k]; }
  return out;
}
export const PERKS = [
  { n: 'Flywheel', d: 'You are heavier, so hits move you less.', f: p => p.m *= 1.22 },
  { n: 'Turbine', d: 'Your dashes are faster.', f: p => p.spd *= 1.1 },
  { n: 'Quick wind', d: 'You wind up in less time.', f: p => p.ch *= .84 },
  { n: 'Iron stance', d: 'Your brace lasts longer.', f: p => p.brace *= 1.4 },
  { n: 'Spiked rim', d: 'Your hits send rivals further.', f: p => p.knock *= 1.45 },
  { n: 'Updraft', d: 'You stay up longer over gaps.', f: p => p.float *= 1.8 },
  { n: 'Featherfoot', d: 'Your dashes no longer crack the floor.', f: p => p.light = 1, one: 1 },
  { n: 'Shock stance', d: 'A good brace sends out a shockwave.', f: p => p.shock = 1, one: 1 },
  { n: 'Spare top', d: 'One extra life.', life: 1 },
];
