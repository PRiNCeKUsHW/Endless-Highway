/* Red cars that attack: they must warn first, be possible to dodge, and be possible to destroy. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
for (const f of ['core', 'path', 'physics', 'traffic', 'combat', 'rivals']) { const p = path.join(__dirname, '../js', f + '.js'); if (fs.existsSync(p)) require(p); }
const G = globalThis.G, DT = 1 / 60, lanes = G.ROAD.lanes;

const scene = (opt = {}) => {
  const T = new G.Traffic(4), car = new G.Vehicle(G.CARS[0]), C = new G.Combat(7, { mg: 0, scatter: 0, cannon: 0, rocket: 0 }), F = new G.Rivals(opt.seed || 3); if (!opt.traffic) T.balance = () => { }; C.nextMine = 1e9; F.next = opt.waves ? undefined : 1e9;
  car.reset(1000, lanes[1]); car.vx = opt.v || 45; const w = { T, car, C, F, ev: [], hits: [], t: 0, v: car.vx, d: car.d, fire: false,
    run(sec, each) { for (let i = 0; i < sec / DT; i++) { if (opt.bot) for (let j = 0, inp = G.autopilot(car, T.list.filter(o => !o.foe), { kmh: 140 }); j < 2; j++) { car.step(DT / 2, inp, { grip: 1, k: 0, slope: 0 }); } else { car.vx = w.v; car.d = w.d; car.psi = car.vy = car.r = 0; car.s += car.vx * DT; if (opt.far) car.dist += car.vx * DT; } T.update(DT, car, opt.dens || 0); F.update(DT, car, T, C, opt.dens || 0); G.collide(car, T, (v, c, o) => { if (o) w.hits.push({ v, o, t: w.t }); }); C.update(DT, car, T, opt.dens || 0, w.fire); for (const e of C.events) w.ev.push(Object.assign({ t: w.t }, e)); C.events.length = 0; T.events.length = 0; w.t += DT; if (each) each(); } return w; },
    got(k) { return w.ev.filter(e => e.type === k); } };
  return w;
};
test('the road is calm at first, then one red car comes, and never more than three', () => {
  const w = scene({ waves: 1 }); w.run(15); assert.strictEqual(w.got('foe').length, 0, 'attacked after ' + (w.car.s - 1000) + ' m'); w.run(25); assert.strictEqual(w.got('foe').length, 1);
  const b = scene({ waves: 1, dens: 1 }); let most = 0; b.run(150, () => { most = Math.max(most, b.T.list.filter(o => o.on && o.foe && !o.dead).length); }); assert.ok(most >= 2 && most <= 3, 'most ' + most);
});
test('a rammer comes alongside, warns for a second, then hits you if you do nothing', () => {
  const w = scene(), o = w.F.add('ram', w.car, w.T); assert.ok(o && o.s < w.car.s - 30, 'comes from behind'); w.run(16);
  const a = w.got('warn')[0]; assert.ok(a, 'never attacked'); assert.ok(w.hits.length, 'never touched'); assert.ok(w.hits[0].t - a.t >= 1, 'hit after ' + (w.hits[0].t - a.t)); assert.strictEqual(a.side, Math.sign(w.hits[0].o.d - w.car.d)); assert.ok(!o.hit && o.on, 'keeps driving after a bump'); assert.ok(w.hits[0].v > 3, 'soft ' + w.hits[0].v);
});
for (const [how, dv] of [['braking', -16], ['speeding up', 16]]) test(how + ' when it warns makes a rammer miss', () => {
  const w = scene(); w.F.add('ram', w.car, w.T); let at = 0; w.run(16, () => { if (!at && w.got('warn').length) at = w.t; if (at && w.t - at < 2.4) w.v = 45 + dv * Math.min(1, (w.t - at) / 1); else if (at) { w.v = 45; } if (at && w.t - at > 2.4) w.car.alive = false; });
  assert.ok(at); assert.strictEqual(w.hits.filter(h => h.t < at + 2.4).length, 0); assert.strictEqual(w.got('dodge').length, 1);
});
test('a red car never hits you, or brakes in front of you, outside an announced attack', () => {
  let n = 0; for (const seed of [1, 2, 3, 4, 5, 6]) for (const kind of ['ram', 'gun']) { const w = scene({ seed }); w.F.add(kind, w.car, w.T); let last = -9, seen = 0; w.run(40, () => { for (const o of w.T.list) if (o.on && o.foe && o.mode === 'act') last = w.t; for (; seen < w.hits.length; seen++) { n++; assert.ok(w.hits[seen].t - last < .5, `${kind} ${seed}: hit at ${w.hits[seen].v.toFixed(1)} m/s, ${(w.hits[seen].t - last).toFixed(1)} s after its last attack`); } }); }
  assert.ok(n > 10, 'only ' + n);
});
test('a gunner drives ahead, shows its line of fire, and hits you only if you stay in it', () => {
  const go = move => { const w = scene(), o = w.F.add('gun', w.car, w.T); let at = 0; w.run(20, () => { if (!at && w.got('warn').length) at = w.t; if (at && move) w.d = lanes[1] + Math.min(3, Math.max(0, w.t - at - .9) * 4.5) * (o.d > w.car.d ? -1 : 1); if (at && w.t - at > 3.2) w.car.alive = false; }); return w; };
  const stay = go(false), warn = stay.got('warn')[0], first = stay.got('struck')[0]; assert.ok(warn && first, 'never hit'); assert.ok(first.t - warn.t > 1.2, 'hit after ' + (first.t - warn.t)); assert.ok(stay.got('foeshot').length >= 4); const sum = stay.got('struck').reduce((a, e) => a + e.f, 0); assert.ok(sum > .08 && sum < .3, 'one burst cost ' + sum);
  assert.strictEqual(go(true).got('struck').length, 0);
});
test('your gun turns to a red car beside or just behind you, and it takes real work to destroy', () => {
  for (const g of G.GUNS) { const w = scene(), o = w.F.add('ram', w.car, w.T); w.C.pick(g.id); w.fire = true; let t0 = 0; w.run(25, () => { if (!t0 && o.hp < o.hp0) t0 = w.t; if (o.dead && !w.end) w.end = w.t; }); assert.ok(o.dead, g.name + ' could not destroy it'); assert.strictEqual(w.got('kill').filter(e => e.o === o).length, 1); if (g.id === 'mg') assert.ok(w.end - t0 > .9, 'died in ' + (w.end - t0)); }
});
test('ordinary cars beside you are still not targets', () => { const w = scene({ v: 25 }), o = w.T.spawn(1, w.car.s, 0, 'sedan'); o.v = o.v0 = 25; o.think = 1e9; w.C.fire = w.C.fire.bind(w.C); w.fire = true; w.run(3); assert.strictEqual(o.hp, o.hp0); });
test('red cars give up when you are wrecked', () => { const w = scene(); w.F.add('ram', w.car, w.T); w.run(6); w.car.alive = false; w.v = 0; const n = w.got('warn').length; w.run(12); assert.strictEqual(w.got('warn').length, n); assert.strictEqual(w.T.list.filter(o => o.on && o.foe).length, 0); });
test('in heavy traffic red cars stay on the road and finite, and hardly ever drive through others', t => {
  let bad = 0, n = 0, warns = 0; for (const seed of [1, 2, 3]) { const w = scene({ waves: 1, traffic: 1, bot: 1, dens: .7, seed }); w.T.fill(w.car.s, .7); w.run(120, () => { for (const o of w.T.list) if (o.on && o.foe && !o.hit) { n++; assert.ok(isFinite(o.s + o.d + o.v + o.psi)); assert.ok(o.d > G.ROAD.rail && o.d < -G.ROAD.median, 'd ' + o.d); for (const q of w.T.list) if (q.on && q !== o && q.dir > 0 && !q.hop && !q.hit && G.obb(o, q)) bad++; } }); warns += w.got('warn').length; }
  t.diagnostic(`${warns} attacks in 6 minutes, overlapping ${(bad / n * 100).toFixed(2)} % of the time`); assert.ok(bad / n < .01, bad + ' of ' + n); assert.ok(warns > 15, 'only ' + warns);
});

const boss = w => w.T.list.find(o => o.on && !o.dead && o.foe === 'boss');
test('a boss comes at stage 3 and stage 6, from ahead, and alone', () => {
  const w = scene({ waves: 1, far: 1, v: 60 }), came = []; let was = false, others = 0;
  w.run(170, () => { const b = boss(w); if (b && !b.dead && !was) { came.push(w.car.dist); assert.ok(b.s - w.car.s > 200, 'appeared ' + (b.s - w.car.s) + ' m ahead'); } if (b && !b.dead) { if (w.F.alive(w.T).length > 1) others++; if (b.mt > 0 && b.age > 25) b.hp = 0; } was = !!(b && !b.dead); });
  assert.strictEqual(came.length, 2, came.join()); assert.ok(came[0] >= 3000 && came[0] < 4500, came[0]); assert.ok(came[1] >= 7500 && came[1] < 9000, came[1]); assert.strictEqual(others, 0);
});
test('the boss stays in front, announces every attack, and its bombs give you time and a free lane', () => {
  const w = scene(), o = w.F.boss(w.car, w.T); assert.ok(o); w.car.air = 5; const rows = new Map(), born = new Map(); let least = 9;
  w.run(80, () => { w.car.air = 5; w.car.airV = 0; if (o.age > 14) assert.ok(o.s - w.car.s > 18 && o.s - w.car.s < 80, 'at ' + (o.s - w.car.s)); if (o.age > 40) o.hp = Math.min(o.hp, o.hp0 * .3);
    for (const m of w.C.mines) { if (!born.has(m)) { born.set(m, w.t); rows.set(m.row, (rows.get(m.row) || new Set()).add(m.lane)); } if (!m.met && m.s - w.car.s < w.car.hl) { m.met = 1; least = Math.min(least, w.t - born.get(m)); } } });
  const warns = w.got('warn').length; assert.ok(warns >= 10, 'only ' + warns + ' attacks'); assert.ok(rows.size >= 6, 'only ' + rows.size + ' rows of bombs'); for (const r of rows.values()) assert.ok(r.size <= 2); assert.ok(least > 1.4, 'a bomb reached you after ' + least); assert.ok(w.got('foeshot').length > 5);
  const first = w.got('warn')[0].t, drop = w.got('bomb')[0].t; assert.ok(drop - first > .9);
});
test('a boss is a real fight with every gun, and falls once', () => {
  for (const g of G.GUNS) { const w = scene(), o = w.F.boss(w.car, w.T); w.car.air = 5; w.C.pick(g.id); w.fire = true; let t0 = 0, end = 0; w.run(100, () => { w.car.air = 5; w.car.airV = 0; if (Math.floor(w.t) % 15 === 0) w.C.refill(); if (!t0 && o.hp < o.hp0) t0 = w.t; if (o.dead && !end) end = w.t; }); assert.ok(end, g.name + ' left it with ' + Math.round(o.hp)); assert.ok(end - t0 > 8, g.name + ' killed it in ' + (end - t0)); assert.strictEqual(w.got('kill').filter(e => e.o === o).length, 1); }
});
test('ordinary bombs stop while the boss is here, and come back later', () => {
  const w = scene(); w.C.nextMine = undefined; const o = w.F.boss(w.car, w.T); let plain = 0; w.run(30, () => { plain += w.C.mines.filter(m => m.v === undefined).length; }); assert.strictEqual(plain, 0); o.hp = 0; w.run(25, () => { plain += w.C.mines.filter(m => m.v === undefined).length; }); assert.ok(plain > 0);
});
test('after a boss there is a quiet stretch', () => {
  const w = scene({ waves: 1, far: 1, v: 60 }); let end = 0; w.run(100, () => { const b = boss(w); if (b && b.age > 25) { b.hp = 0; end = w.t; } }); const next = w.got('foe').find(e => e.t > end); assert.ok(end && next); assert.ok(next.t - end > 6, 'red cars came ' + (next.t - end) + ' s after');
});
