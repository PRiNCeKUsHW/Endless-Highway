/* Guns, mines and blasts: the rules, without a browser. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
for (const f of ['core', 'path', 'physics', 'traffic', 'combat']) { const p = path.join(__dirname, '../js', f + '.js'); if (fs.existsSync(p)) require(p); }
const G = globalThis.G, DT = 1 / 60, lanes = G.ROAD.lanes;

/* An empty road with your car at 90 km/h, and helpers to add vehicles and run time */
const scene = (gun = 'mg', guns = { mg: 0, scatter: 0, cannon: 0, rocket: 0 }) => {
  const T = new G.Traffic(4), car = new G.Vehicle(G.CARS[0]), C = new G.Combat(7, guns); T.balance = () => { }; C.nextMine = 1e9; C.pick(gun);
  car.reset(1000, lanes[1]); car.vx = 25;
  const w = { T, car, C, ev: [],
    put(type, ds, lane) { const o = T.spawn(1, car.s + ds, lane, type); o.v = o.v0 = 25; o.think = 1e9; return o; },
    run(sec, fire, dens = 0) { for (let i = 0; i < sec / DT; i++) { car.s += car.vx * DT; T.update(DT, car, dens); C.update(DT, car, T, dens, fire); w.ev.push(...C.events); C.events.length = 0; } return w; },
    got(type) { return w.ev.filter(e => e.type === type); } };
  return w;
};

test('every gun can destroy the car ahead, and destroying it pays once', () => {
  for (const g of G.GUNS) {
    const w = scene(g.id), o = w.put('sedan', 30, 1); w.run(8, true);
    assert.ok(o.dead, g.name + ' did not destroy a car 30 m ahead in 8 s'); assert.ok(o.hit, 'it slides as a wreck');
    assert.strictEqual(w.got('kill').filter(e => e.o === o).length, 1, g.name);
  }
});
test('guns feel different: rate, reach and punch', () => {
  const by = Object.fromEntries(G.GUNS.map(g => [g.id, g]));
  assert.ok(by.mg.rate > by.cannon.rate && by.cannon.rate > by.rocket.rate); assert.ok(by.scatter.range < by.mg.range / 2); assert.ok(by.rocket.blast > 0 && !by.mg.blast);
});
test('nothing is hit without firing, and a car behind or two lanes away is safe', () => {
  const quiet = scene(), a = quiet.put('sedan', 25, 1); quiet.run(4, false); assert.strictEqual(a.hp, a.hp0);
  const w = scene(); w.car.d = lanes[2]; const side = w.put('sedan', 14, 0), back = w.put('sedan', -25, 2); w.run(3, true);
  assert.strictEqual(side.hp, side.hp0); assert.strictEqual(back.hp, back.hp0); assert.ok(w.got('shot').length > 5);
});
test('aim leads a car in the next lane when it is far enough ahead', () => { const w = scene('cannon'), o = w.put('van', 90, 0); w.run(2, true); assert.ok(o.hp < o.hp0); });
test('a bigger vehicle takes more shots', () => {
  const time = type => { const w = scene(), o = w.put(type, 30, 2); w.car.d = lanes[2]; let t = 0; while (!o.dead && t < 60) { w.run(.1, true); t += .1; } return t; };
  const bike = time('bike'), sedan = time('sedan'), truck = time('truck'); assert.ok(bike < sedan && sedan < truck, [bike, sedan, truck].join()); assert.ok(sedan < 3, 'sedan took ' + sedan); assert.ok(truck < 12, 'truck took ' + truck);
});
test('the machine gun overheats, then works again; other guns run out until a crate is picked up', () => {
  const w = scene('mg'); w.run(12, true); assert.ok(w.got('hot').length >= 1, 'never overheated'); const n = w.got('shot').length; w.run(4, true); assert.ok(w.got('shot').length > n);
  const r = scene('rocket'), max = r.C.gun.ammo; r.run(max / r.C.gun.rate + 5, true); assert.strictEqual(r.got('shot').length, max); r.C.refill(); r.run(3, true); assert.ok(r.got('shot').length > max);
});
test('upgrades add damage, and you only carry guns you own', () => {
  assert.ok(new G.Combat(1, { mg: 5 }).damage(G.GUNS[0]) > 1.5 * new G.Combat(1, { mg: 0 }).damage(G.GUNS[0]));
  const c = new G.Combat(1, { mg: 0, cannon: 0 }); assert.strictEqual(c.gun.id, 'mg'); c.next(); assert.strictEqual(c.gun.id, 'cannon'); c.next(); assert.strictEqual(c.gun.id, 'mg'); c.pick('rocket'); assert.strictEqual(c.gun.id, 'mg');
});
test('a blast throws cars into the air, they come down, and stay between the barriers', () => {
  const w = scene('rocket'), o = w.put('hatch', 40, 1), q = w.put('sedan', 40, 0); let top = 0, turned = 0;
  for (let i = 0; i < 480; i++) { w.run(DT, i < 60); top = Math.max(top, o.hop); turned = Math.max(turned, Math.abs(o.roll)); assert.ok(o.hop >= 0 && isFinite(o.s + o.d + o.psi)); assert.ok(o.d > G.ROAD.rail && o.d < -G.ROAD.median); }
  assert.ok(top > .8, 'rose ' + top); assert.ok(turned > 3, 'rolled ' + turned); assert.strictEqual(o.hop, 0); assert.ok(Math.abs(o.roll) < .01, 'ends on its wheels'); assert.ok(q.hp < q.hp0, 'its neighbour is hurt too');
});
test('mines always leave a lane open, are far enough apart, and appear far ahead', () => {
  for (const dens of [0, .5, 1]) {
    const w = scene(), rows = new Map(); w.C.nextMine = undefined; w.car.alive = false; w.car.d = 40; w.car.vx = 70; const seen = new Set();
    for (let i = 0; i < 60 * 240; i++) { w.run(DT, false, dens); for (const m of w.C.mines) if (!seen.has(m)) { seen.add(m); assert.ok(m.s - w.car.s > 330, 'appeared ' + (m.s - w.car.s) + ' m ahead'); rows.set(m.row, (rows.get(m.row) || new Set()).add(m.lane)); } }
    assert.ok(rows.size > 12, 'only ' + rows.size); const at = [...rows.keys()].sort((a, b) => a - b); for (const r of rows.values()) assert.ok(r.size <= 2, 'all lanes blocked'); for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] > 140);
    assert.ok(w.C.mines.length < 12, 'old ones are dropped');
  }
});
test('driving over a mine hurts you and throws your car up; the next lane is safe', () => {
  const hit = scene(); hit.C.mines.push({ s: hit.car.s + 40, d: lanes[1], lane: 1, row: 0, hp: 1 }); hit.run(3, false);
  assert.strictEqual(hit.got('boom').length, 1); const h = hit.got('hurt'); assert.strictEqual(h.length, 1); assert.ok(h[0].f > .2 && h[0].f < .5); assert.ok(hit.car.airV > 1);
  const by = scene(); by.C.mines.push({ s: by.car.s + 40, d: lanes[0], lane: 0, row: 0, hp: 1 }); by.run(3, false); assert.strictEqual(by.got('boom').length, 0);
});
test('a mine can be shot from a distance without hurting you', () => {
  const w = scene(); w.C.mines.push({ s: w.car.s + 90, d: lanes[1], lane: 1, row: 0, hp: 1 }); w.run(2, true); assert.strictEqual(w.got('mine').length, 1); assert.strictEqual(w.got('hurt').length, 0);
});
test('your car flies, has no grip in the air, and lands', () => {
  const c = new G.Vehicle(G.CARS[0]); c.reset(0, -8); c.vx = 40; c.airV = 4; const flat = { grip: 1, k: 0, slope: 0 }; let top = 0, side = 0;
  for (let i = 0; i < 60; i++) { c.step(1 / 120, { throttle: 1, brake: 0, steer: 1 }, flat); top = Math.max(top, c.air); side = Math.max(side, Math.abs(c.ay)); }
  assert.ok(top > .5, 'rose ' + top); assert.ok(side < 2, 'steered in the air ' + side); for (let i = 0; i < 240; i++) c.step(1 / 120, { throttle: 0, brake: 0, steer: 0 }, flat); assert.strictEqual(c.air, 0); assert.ok(isFinite(c.vx + c.heave));
});
test('dips press the tyres down and crests unload them', () => {
  const side = crest => { const c = new G.Vehicle(G.CARS[0]); c.reset(0, -8); c.vx = 60; let m = 0; for (let i = 0; i < 200; i++) { c.vx = 60; c.step(1 / 120, { throttle: .4, brake: 0, steer: 1 }, { grip: 1, k: 0, slope: 0, crest }); m = Math.max(m, Math.abs(c.ay)); } return m; };
  assert.ok(side(8e-4) > side(0) && side(0) > side(-8e-4));
});
test('a very hard crash flips a light car but not a lorry', () => {
  const hop = type => { const T = new G.Traffic(2), car = new G.Vehicle(G.CARS[5]); car.reset(0, -8); car.vx = 85; const o = T.spawn(1, G.TYPES[type].L / 2 + 3, 1, type); o.v = 22; let m = 0; for (let i = 0; i < 90; i++) { car.step(1 / 120, { throttle: 0, brake: 0, steer: 0 }, { grip: 1, k: 0, slope: 0 }); if (o.hit) T.slide(o, 1 / 120); G.collide(car, T, () => { }); m = Math.max(m, o.hop); } return m; };
  assert.ok(hop('hatch') > .5, 'hatch rose ' + hop('hatch')); assert.ok(hop('truck') < .05);
});
test('a busy run with constant fire stays finite and tidy', () => {
  for (const g of G.GUNS) { const w = scene(g.id); delete w.T.balance; w.C.nextMine = undefined; w.T.fill(w.car.s, 1); for (let i = 0; i < 60; i++) { w.C.refill(); w.run(1, true, 1); } for (const o of w.T.list) if (o.on) assert.ok(isFinite(o.s + o.d + o.psi + o.v + o.hop)); assert.ok(w.C.shots.length < 80, g.id + ' ' + w.C.shots.length); assert.ok(w.got('kill').length > 3, g.id + ' kills ' + w.got('kill').length); }
});
