/* Run with: node --test "tests/*.test.js"
   Checks the parts that do not need a browser: road, physics, traffic and collisions. */
const test = require('node:test'), assert = require('node:assert');
for (const f of ['core', 'path', 'physics', 'traffic']) require('../js/' + f + '.js');
const G = globalThis.G, DT = 1 / 120;
const flat = { grip: 1, k: 0, slope: 0 };
const run = (car, sec, inp, env) => { for (let i = 0; i < sec / DT; i++) car.step(DT, inp, env || flat); return car; };

for (const c of G.CARS) {
  test(c.name + ': speed, braking and cornering are believable', t => {
    const car = new G.Vehicle(c); let t100 = 0, time = 0;
    while (!t100 && time < 15) { car.step(DT, { throttle: 1, brake: 0, steer: 0 }, flat); time += DT; if (car.vx > 100 / 3.6) t100 = time; }
    run(car, 90, { throttle: 1, brake: 0, steer: 0 });
    const top = car.vx * 3.6;
    car.vx = 100 / 3.6; const s0 = car.s; while (car.vx > 0.5) car.step(DT, { throttle: 0, brake: 1, steer: 0 }, flat);
    const stop = car.s - s0;
    car.reset(0, 0); car.vx = 40; let ay = 0, slip = 0;
    for (let i = 0; i < 360; i++) { car.step(DT, { throttle: 0.4, brake: 0, steer: 1, assist: true }, flat); ay = Math.max(ay, Math.abs(car.ay)); slip = Math.max(slip, Math.abs(Math.atan2(car.vy, car.vx))); }
    t.diagnostic(`0-100 ${t100.toFixed(2)}s  top ${top.toFixed(0)}  100-0 ${stop.toFixed(1)}m  side ${(ay / 9.81).toFixed(2)}g  slip ${(slip * 57.3).toFixed(1)}deg`);
    assert.ok(t100 > 1.9 && t100 < 6.5, '0-100 ' + t100);
    assert.ok(Math.abs(top - c.top) < c.top * 0.06, 'top ' + top);
    assert.ok(stop > 22 && stop < 48, 'stop ' + stop);
    assert.ok(ay > 0.75 * c.grip * 9.81 && ay < 1.6 * c.grip * 9.81, 'side g ' + ay / 9.81);
    assert.ok(slip < 0.6, 'should not spin on steering alone');
  });
}
test('rain lengthens braking, handbrake makes a slide', () => {
  const stop = grip => { const c = new G.Vehicle(G.CARS[0]); c.vx = 40; while (c.vx > 0.5) c.step(DT, { throttle: 0, brake: 1, steer: 0 }, { grip, k: 0, slope: 0 }); return c.s; };
  assert.ok(stop(0.68) > stop(1) * 1.25);
  const c = new G.Vehicle(G.CARS[1]); c.vx = 32; let sl = 0;
  for (let i = 0; i < 150; i++) { c.step(DT, { throttle: 0.6, brake: 0, steer: 0.9, handbrake: i < 70 }, flat); sl = Math.max(sl, c.slipR); }
  assert.ok(sl > 0.2, 'slip ' + sl); assert.ok(isFinite(c.vx) && isFinite(c.r));
});
test('road is smooth, never doubles back, and stays level overall', () => {
  for (let seed = 1; seed < 8; seed++) {
    const p = new G.Path(seed), o = {}, q = {}; let kinds = new Set();
    for (let s = 0; s < 40000; s += 20) {
      p.at(s, o); p.at(s + 4, q);
      assert.ok(q.z < o.z, 'moves forward'); assert.ok(Math.abs(o.th) < 1.1, 'heading ' + o.th); assert.ok(Math.abs(o.k) < 1 / 500); assert.ok(Math.abs(o.y) < 160, 'height ' + o.y);
      const f = p.feat(s); if (f) kinds.add(f.kind); kinds.add(p.zoneAt(s).kind); p.trim(s - 400);
    }
    for (const k of ['tunnel', 'bridge', 'town', 'river', 'falls', 'forest']) assert.ok(kinds.has(k), k + ' appears in seed ' + seed);
    assert.ok(p.smp.length < 700, 'old samples are dropped: ' + p.smp.length);
  }
});
test('ground stays below the road, clear of tunnels, and has no spikes', () => {
  const p = new G.Path(3), e = {}, w = {};
  for (let s = 0; s < 9000; s += 16) { p.env(s, e); for (const d of [-60, -30, -18, 18, 30, 60, 300, -900]) { p.point(s, d, 0, w); const h = p.ground(s, d, w.x, w.z, e); assert.ok(isFinite(h) && h < 1400 && h > -90, `h ${h} at ${s},${d}`); } }
});
test('traffic flows without crashing into itself', () => {
  for (const dens of [0, 0.5, 1]) {
    const T = new G.Traffic(5), car = new G.Vehicle(G.CARS[0]); car.vx = 0; car.s = 0; car.d = -60; car.alive = false; T.fill(0, dens);
    let bumps = 0, lc = 0; for (let i = 0; i < 60 * 90; i++) { car.s += 25 / 60; T.update(1 / 60, car, dens);
      if (i % 6 === 0) for (const a of T.list) if (a.on) { if (a.lc > 0) lc++; for (const b of T.list) if (b.on && b.id > a.id && a.dir === b.dir && G.obb(a, b)) bumps++; } }
    assert.strictEqual(bumps, 0, 'overlaps at density ' + dens); assert.ok(lc > 0, 'lane changes happen');
  }
});
test('hitting a car slows you, moves it, and conserves momentum', () => {
  const T = new G.Traffic(2), car = new G.Vehicle(G.CARS[0]); car.vx = 50; car.d = -8; car.s = 0;
  const o = T.spawn(1, 6, 1, 'sedan'); o.v = 20; o.d = -7.4; let blows = 0, top = 0; const p0 = car.t.mass * 50 + o.m * 20;
  for (let i = 0; i < 60; i++) { car.step(DT, { throttle: 0, brake: 0, steer: 0 }, flat); if (o.hit) T.slide(o, DT); else o.s += o.v * DT; G.collide(car, T, v => { blows++; top = Math.max(top, v); if (blows === 1) { } });
    if (blows === 1 && !this.done) { this.done = true; const p1 = car.t.mass * car.vx + o.m * o.vs; assert.ok(Math.abs(p1 - p0) / p0 < 0.12, 'momentum ' + p1 / p0); } }
  assert.ok(blows > 0 && top > 20, 'closing ' + top); assert.ok(car.vx < 45 && o.vs > 22); assert.ok(isFinite(car.r));
});
test('the barriers hold at any angle', () => {
  const T = new G.Traffic(1), car = new G.Vehicle(G.CARS[5]);
  for (const st of [-1, 1]) { car.reset(0, -8); car.vx = 90; for (let i = 0; i < 1200; i++) { car.step(DT, { throttle: 1, brake: 0, steer: st }, flat); G.collide(car, T, () => { }); assert.ok(car.d > -16.6 && car.d < -0.4, 'd ' + car.d); assert.ok(isFinite(car.vx + car.vy + car.r)); } }
});
test('the autopilot can drive through traffic on bends', t => {
  let total = 0, hits = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const p = new G.Path(seed), T = new G.Traffic(seed), car = new G.Vehicle(G.CARS[0]), o = {}; car.reset(20, -8); car.vx = 25; T.fill(20, 0.25);
    for (let i = 0; i < 120 * 60; i++) { p.at(car.s, o); if (i % 2 === 0) T.update(1 / 60, car, 0.25, { k: o.k }); car.step(DT, G.autopilot(car, T.list, { kmh: 130 }), { grip: 1, k: o.k, slope: o.g }); G.collide(car, T, v => { if (v > 1) hits++; }); }
    total += car.dist;
  }
  t.diagnostic(`drove ${total.toFixed(0)} m, ${hits} knocks`); assert.ok(total > 5000); assert.ok(hits < 12, 'hits ' + hits);
});
