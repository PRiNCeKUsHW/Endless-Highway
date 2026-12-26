/* Run with: node --test "tests/*.test.js"
   The automatic picture quality, tried on a pretend graphics chip whose speed we choose. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
globalThis.window = globalThis; for (const f of ['assets/lib/three.min.js', 'js/core.js', 'js/shaders.js', 'js/render.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), { filename: f });
const G = globalThis.G;

/* speed(t) says how many times slower than a good laptop chip the pretend one is at second t */
function drive(level, seconds, speed, o = {}) {
  const R = Object.create(G.Render.prototype), log = []; let seed = 7, owed = 0, t = 0, sizes = 0; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  G.Q = Object.assign({}, G.LEVELS[level]); R.auto = o.auto !== false; R.timer = o.timer === false ? null : {}; R.gpu = []; R.resize = () => { sizes++; R.gpu.length = 0; }; R.settle();
  while (t < seconds) {
    const q = G.Q, s = R.scale, k = speed(t), cost = k * (2.4 + s * s * (q.msaa ? 6.4 : 4.8) + (q.ao ? 1.8 : 0) + (q.rays ? .6 : 0) + (q.blur ? .8 : 0) + (q.lean ? -.7 : 0)) * (.94 + rnd() * .12);
    owed += Math.max(16.667, cost + 1.5, o.cpu || 0) - 16.667; const skip = Math.round(owed / 16.667); owed -= skip * 16.667; const ms = 16.667 * (1 + skip);   // the screen only shows a picture every 16.7 ms
    R.gpu.push(cost); if (R.gpu.length > 24) R.gpu.shift(); t += ms / 1000; R.pace(ms); log.push({ t, ms, cost, s: R.scale, shed: R.shed, sizes });
  }
  const from = a => log.filter(x => x.t >= a), fps = a => { const l = from(a); return l.length / (seconds - a); }; return { R, log, fps, at: a => from(a)[0], sizes };
}

test('a fast chip keeps every pixel and every effect', () => {
  for (const level of ['medium', 'high']) { const r = drive(level, 40, () => .8); assert.equal(r.R.scale, 1); assert.equal(r.R.shed, 0); assert.equal(r.sizes, 0); }
});
test('a somewhat slow chip gets fewer pixels, reaches 60 and then stays put', t => {
  const r = drive('medium', 60, () => 1.7); t.diagnostic(`fps ${r.fps(20).toFixed(1)} scale ${r.R.scale.toFixed(2)} shed ${r.R.shed} changes ${r.sizes}`);
  assert.ok(r.fps(20) > 57, 'fps ' + r.fps(20)); assert.ok(r.R.scale > .5 && r.R.scale < 1); assert.ok(r.sizes - r.at(20).sizes <= 6, 'keeps changing');
});
test('a very slow chip is at its lightest within five seconds', t => {
  const r = drive('medium', 40, () => 5); const a = r.at(5.5); t.diagnostic(`after 5.5 s: scale ${a.s.toFixed(2)} shed ${a.shed}, fps before ${(r.log.filter(x => x.t < 1.4).length / 1.4).toFixed(0)} after ${r.fps(10).toFixed(0)}`);
  assert.ok(a.s <= .5 && a.shed >= 3, JSON.stringify(a)); assert.ok(r.fps(10) > 1.7 * r.log.filter(x => x.t < 1.4).length / 1.4); assert.ok(r.sizes - r.at(12).sizes <= 1, 'keeps changing');
});
test('quality comes back when the computer is free again', t => {
  const r = drive('high', 150, x => x < 30 ? 5 : .8), a = r.at(29); t.diagnostic(`busy: scale ${a.s.toFixed(2)} shed ${a.shed}; free: scale ${r.R.scale.toFixed(2)} shed ${r.R.shed}`);
  assert.ok(a.s <= .5 && a.shed >= 3); assert.ok(r.R.scale > .95, 'scale ' + r.R.scale); assert.equal(r.R.shed, 0); const q = G.LEVELS.high; for (const k in q) assert.equal(G.Q[k], q[k], k);
});
test('when the processor is the slow part, the picture is not spoiled for nothing', () => {
  for (const timer of [true, false]) { const r = drive('medium', 40, () => .8, { cpu: 26, timer }); assert.ok(r.at(30).s > .9, 'scale ' + r.at(30).s); }
});
test('browsers without a graphics clock still settle', t => {
  const r = drive('medium', 60, () => 1.7, { timer: false }); t.diagnostic(`fps ${r.fps(25).toFixed(1)} scale ${r.R.scale.toFixed(2)} shed ${r.R.shed}`); assert.ok(r.fps(25) > 54, 'fps ' + r.fps(25));
});
test('a level picked by hand keeps its effects', () => { const r = drive('high', 30, () => 5, { auto: false }); assert.equal(r.R.shed, 0); assert.ok(r.R.scale <= .5); });
