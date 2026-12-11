// twists-sim-v1 (Dec 10): how much each hunt twist stretches a hunt. Same approximate model as sim_hunts.mjs (per-task damage, misses and HP
// from the real constants and real pace), with the shipped rules (party-mate cap 20%, enrage x1.15, special every other night under 25%)
// and each twist modelled from its code in b_logic.js (huntMechDay/Task/Todo/Night, hitBoss).
const R = (s => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)(4242);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const P = {   // dpt = damage per finished task; dd = daily done rate; foc = chance of a focus session that day (and it lands midway); old = open to-dos over a week old; todo = to-dos finished a day; late = share of tasks after 9 pm; crit = crit chance
  newbie: {lv: 2, T: 5, done: .65, dd: .62, dpt: 20, hp: 55, def: .02, foc: .2, old: 2, todo: 1, late: .2, crit: .06},
  light:  {lv: 4, T: 6, done: .72, dd: .70, dpt: 25, hp: 66, def: .05, foc: .3, old: 3, todo: 1, late: .2, crit: .08},
  medium: {lv: 6, T: 9, done: .78, dd: .76, dpt: 30, hp: 80, def: .08, foc: .4, old: 4, todo: 2, late: .2, crit: .10},
  sean:   {lv: 8, T: 13, done: .85, dd: .80, dpt: 34, hp: 96, def: .10, foc: .7, old: 4, todo: 2, late: .15, crit: .12},
  vet:    {lv: 16, T: 13, done: .85, dd: .82, dpt: 52, hp: 150, def: .18, foc: .5, old: 5, todo: 2, late: .2, crit: .18},
  lv3:    {lv: 3, T: 6, done: .70, dd: .68, dpt: 23, hp: 62, def: .04, foc: .3, old: 2, todo: 1, late: .2, crit: .07},
  lv8:    {lv: 8, T: 9, done: .80, dd: .76, dpt: 34, hp: 96, def: .10, foc: .4, old: 4, todo: 2, late: .2, crit: .12},
  lv12:   {lv: 12, T: 11, done: .82, dd: .78, dpt: 44, hp: 122, def: .14, foc: .5, old: 4, todo: 2, late: .2, crit: .15},
  lv5:    {lv: 5, T: 7, done: .74, dd: .72, dpt: 27, hp: 72, def: .06, foc: .3, old: 3, todo: 1, late: .2, crit: .09},
  lv10:   {lv: 10, T: 11, done: .82, dd: .78, dpt: 40, hp: 110, def: .12, foc: .5, old: 4, todo: 2, late: .2, crit: .14},
  lv15:   {lv: 15, T: 12, done: .83, dd: .80, dpt: 49, hp: 142, def: .16, foc: .5, old: 4, todo: 2, late: .2, crit: .17},
  vetB:   {lv: 20, T: 11, done: .80, dd: .76, dpt: 58, hp: 170, def: .20, foc: .5, old: 5, todo: 2, late: .2, crit: .20},
};
const CAP = 0.2, ENR = 1.15, CRITX = 1.6, TIER = {cheap: {atk: 8, target: 6, mul: 0.6}, mid: {atk: 11, target: 10, mul: 1.0}, top: {atk: 15, target: 14, mul: 1.2}};
const LATE = {heal: 0.01, healCap: 3, shrug: 0.04, shrugCap: 0.3};
const TW = {
  wyrm: ['burrow', 'cheap'], moth: ['lure', 'cheap'], golem: ['hoard', 'cheap'], mimic: ['jammed', 'cheap'], sculptor: ['restart', 'cheap'], owl: ['nightwatch', 'cheap'],
  kraken: ['ninetynine', 'mid'], think: ['second', 'mid'], mirror: ['reflect', 'mid'], spider: ['redtape', 'mid'], apathy: ['weight', 'top'], pileup: ['avalanche', 'top']};
const hpMulL = L => Math.min(3.6, 1.2 + 0.15 * Math.min(10, Math.max(0, L - 5)) + 0.0225 * Math.max(0, L - 15));
const share = m => (1200 + 85 * (m.lv - 1)) * hpMulL(m.lv) * clamp(Math.sqrt(m.T / 10), 1, 2);
const WEIGHT = +(process.env.WEIGHT_RULE === 'someone' ? 1 : 0);
const V = {mirror: +(process.env.MIRROR || 0.25), wPer: +(process.env.WPER || 0.03), wMax: +(process.env.WMAX || 5), wDrop: process.env.WDROP || 'any', aPer: +(process.env.APER || 0.01), aCap: +(process.env.ACAP || 0.1), aShed: +(process.env.ASHED || 0.1), red: +(process.env.RED || 2)};   // twisttune-v1 defaults (shipped Dec 11)   // 0 = as coded (a layer when nobody cleared), 1 = as written (a layer when anyone missed)
// classes-v1 draft: always-on party auras, stacking full, half, quarter for the same class; caps +25% damage, 30% weaker hits
const AURA = {war: +(process.env.FL || 0.10), guard: +(process.env.SW || 0.10), rogue: +(process.env.SH || 0.25), cast: +(process.env.WS || 1)};
function auras(cls){ const n = c => cls.filter(x => x === c).length, st = (k, v) => [1, .5, .25, .125].slice(0, k).reduce((a, b) => a + b, 0) * v;
  return {dmg: Math.min(.25, st(n('war'), AURA.war)), guard: Math.min(.30, st(n('guard'), AURA.guard)), antiheal: Math.min(.5, st(n('rogue'), AURA.rogue)), mp: st(n('cast'), AURA.cast)}; }
let CLS = [];
function hunt(ms, tier, mech){ const AU = auras(CLS);
  const T = TIER[tier], base = ms.reduce((s, m) => s + share(m), 0) * T.mul; let max = base, HP = base;
  const avgLv = ms.reduce((s, m) => s + m.lv, 0) / ms.length, st = ms.map(m => ({hp: m.hp, faints: 0}));
  let carved = false, tent = 0, layers = 0, best = 0;
  for (let day = 1; day <= 45; day++){
    const over = Math.max(0, day - T.target), shrug = Math.max(1 - LATE.shrugCap, 1 - LATE.shrug * over), under = mech === 'burrow' && day % 3 === 0;
    let dealt = 0, bestToday = 0; const missed = ms.map(() => 0), lines = [];
    ms.forEach((m, i) => { let done = 0; for (let t = 0; t < m.T; t++) if (R() < m.done) done++;
      const nd = Math.round(m.T * .7); for (let k = 0; k < nd; k++) if (R() >= m.dd) missed[i]++;
      const catchup = Math.min(.30, Math.max(0, avgLv - m.lv) * .05);
      let per = m.dpt * (1 + m.crit * (CRITX - 1)), tot = done * per;
      if (under) tot *= 0.5;
      if (mech === 'lure'){ const f = R() < m.foc; tot *= f ? (0.5 * 0.9 + 0.5) : 0.9; }
      if (mech === 'hoard'){ const plates = Math.min(10, Math.max(0, Math.round(m.old + (R() - .5) * 3))); tot *= 1 - 0.03 * plates; }
      if (mech === 'jammed'){ tot = done * m.dpt; st[i].hp = Math.min(m.hp, st[i].hp + Math.floor(done / 4) * m.hp * 0.05); }
      if (mech === 'nightwatch') tot *= 1 - m.late * 0.5;
      if (mech === 'second' && done) tot -= per * 0.5;
      if (mech === 'redtape') tot = (Math.max(0, done - V.red) + Math.min(done, V.red) * 0.5) * per * (1 + Math.min(.25, .05 * m.todo));
      tot *= (1 + catchup) * (day > T.target ? shrug : 1) * (1 + AU.dmg) * (1 + 0.015 * AU.mp * (CLS[i] === 'cast' ? 0 : 1)); lines.push(tot); bestToday = Math.max(bestToday, tot);
      st[i].hp = Math.min(m.hp, st[i].hp + done * 2); });
    dealt = lines.reduce((a, b) => a + b, 0);
    if (mech === 'reflect' && day > 1) dealt = Math.max(0, dealt - V.mirror * best);
    if (mech === 'weight') dealt *= 1 - V.wPer * layers;
    best = bestToday;
    HP -= dealt; if (HP <= 0) return {days: day, faints: st.map(s => s.faints)};
    // the night
    const pool = missed.reduce((a, b) => a + b, 0), frac = HP / max, enr = frac < .5 ? ENR : 1, everyone = pool === 0, nobody = missed.every(x => x > 0);
    if (mech === 'restart' && !carved && HP * 2 < max){ carved = true; if (!everyone) HP = Math.min(max, HP + max * 0.1); }
    if (mech === 'weight'){ const anyClear = missed.some(x => x === 0); if (everyone) layers = 0; else if (V.wDrop === 'any' && anyClear) layers = Math.max(0, layers - 1); else if ((WEIGHT ? pool > 0 : nobody) && layers < V.wMax) layers++; }
    if (mech === 'avalanche'){ const cap = base * V.aCap, now = max - base; if (pool){ const add = Math.min(cap - now, base * V.aPer * pool); if (add > 0){ max += add; HP += add; } } else if (now > 0){ const shed = now * V.aShed; max -= shed; HP = Math.max(1, HP - shed); } }
    const top = missed.indexOf(Math.max(...missed)), spOdds = frac < .25 ? (day % 2 ? 1 : 0) : 1 / 3;
    if (mech === 'ninetynine'){ tent = Math.max(0, tent + pool - (pool ? 0 : 1)); }
    ms.forEach((m, i) => { if (under) return; const hit = (T.atk + Math.floor(m.lv / 3)) * (1 - m.def) * enr * (1 - AU.guard), rook = m.lv < 5 ? .5 : 1;
      let own = missed[i] * hit * (R() < .1 ? 0 : 1), mates = ms.length > 1 ? Math.min(m.hp * CAP, (pool - missed[i]) * hit * 1.28) : 0;
      let sp = (i === top && missed[i] > 0 && R() < spOdds) ? hit * 3 : 0, grab = mech === 'ninetynine' && tent >= 5 && i === top && missed[i] > 0 ? m.hp * 0.08 : 0;
      st[i].hp -= (own + mates + sp + grab) * rook; if (st[i].hp <= 0){ st[i].faints++; st[i].hp = m.hp / 2; } });
    if (mech === 'ninetynine' && tent >= 5) tent = 0;
    HP = Math.min(max, HP + pool * 6 * (1 - AU.antiheal) + (over > 0 ? max * LATE.heal * Math.min(LATE.healCap, over) : 0));
  }
  return {days: 99, faints: st.map(s => s.faints)};
}
function run(names, tier, mech, n = 4000){ const ms = names.map(x => P[x]), d = [], f = ms.map(() => 0);
  for (let k = 0; k < n; k++){ const r = hunt(ms, tier, mech); d.push(r.days); r.faints.forEach((x, i) => f[i] += x); }
  d.sort((a, b) => a - b); const q = p => d[Math.floor(p * (d.length - 1))], mean = d.reduce((a, b) => a + b, 0) / n;
  return {med: q(.5), p90: q(.9), mean, faints: f.map(x => (x / n).toFixed(2))}; }
const parties = {cheap: [['sean', 'medium'], ['medium', 'light'], ['sean', 'newbie']], mid: [['sean', 'medium'], ['sean', 'sean'], ['sean', 'medium', 'light']], top: [['vet', 'sean'], ['vet', 'vetB']]};
const out = [];
for (const [mon, [mech, tier]] of Object.entries(TW).filter(([k]) => !process.env.ONLY || process.env.ONLY.split(',').includes(k))) for (const p of parties[tier]){
  const b = run(p, tier, null), t = run(p, tier, mech);
  out.push({mon, mech, tier, target: TIER[tier].target, party: p.join('+'), base: b.med, twist: t.med, p90: t.p90, stretch: +(t.mean / b.mean - 1).toFixed(3), faints: t.faints.join('/'), baseFaints: b.faints.join('/')}); }
console.table(out);
const by = {}; for (const r of out){ (by[r.mon] = by[r.mon] || []).push(r.stretch); }
console.log('average stretch by monster:'); for (const [k, v] of Object.entries(by)) console.log(k.padEnd(9), (100 * v.reduce((a, b) => a + b, 0) / v.length).toFixed(0).padStart(4) + '%');

if (process.env.LEVELS){ console.log('\n-- level gates: no twist, then the hardest twist of the tier --');
  const L = {cheap: [['newbie', 'newbie'], ['lv3', 'lv3'], ['light', 'light'], ['lv5', 'lv5'], ['sean', 'newbie']], mid: [['lv5', 'lv5'], ['lv8', 'lv5'], ['lv8', 'lv8'], ['lv10', 'lv10'], ['sean', 'medium']], top: [['lv8', 'lv8'], ['lv10', 'lv10'], ['lv12', 'lv12'], ['lv15', 'lv15'], ['vet', 'vetB']]};
  const hard = {cheap: 'burrow', mid: 'redtape', top: 'weight'};
  for (const [tier, ps] of Object.entries(L)) for (const p of ps){ const b = run(p, tier, null), t = run(p, tier, hard[tier]);
    console.log(`${tier.padEnd(5)} ${p.join('+').padEnd(12)} days ${b.med} (p90 ${b.p90}), with ${hard[tier]} ${t.med} (p90 ${t.p90})  faints per hero ${b.faints.join('/')} → ${t.faints.join('/')}`); } }

if (process.env.CLASSES){ console.log('\n-- class auras: days and faints per hero, no auras vs with auras --');
  const comps = [['sean+medium', ['sean', 'medium'], 'mid'], ['sean+lv3', ['sean', 'lv3'], 'cheap'], ['lv10+lv10', ['lv10', 'lv10'], 'top'], ['sean+medium+light', ['sean', 'medium', 'light'], 'mid']];
  const sets = [[], ['war', 'war'], ['war', 'guard'], ['war', 'cast'], ['war', 'rogue'], ['guard', 'cast'], ['war', 'guard', 'cast'], ['war', 'guard', 'cast', 'rogue']];
  for (const [nm, p, tier] of comps) for (const cs of sets){ if (cs.length && cs.length !== p.length && !(cs.length > p.length)) continue; if (cs.length > p.length) continue; CLS = cs; const r = run(p, tier, null); CLS = [];
    console.log(`${tier.padEnd(5)} ${nm.padEnd(18)} ${(cs.join('+') || 'no auras').padEnd(22)} days ${String(r.med).padStart(2)} (p90 ${r.p90})  faints ${r.faints.join('/')}`); } }
