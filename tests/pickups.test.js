/* What lies on the road: a health pickup about every 1.7 km, at even gaps, so a damaged car always has one to reach. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
globalThis.window = globalThis; for (const f of ['assets/lib/three.min.js', 'js/core.js', 'js/path.js', 'js/physics.js', 'js/shaders.js', 'js/effects.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), { filename: f });
const G = globalThis.G;

test('health comes every 1.7 km on average, never far apart, and nitro, ammo and coins still come', () => {
  let km = 0; const gaps = [], n = { fix: 0, nitro: 0, ammo: 0, coin: 0 };
  for (let seed = 1; seed <= 20; seed++) {
    const fx = Object.create(G.Effects.prototype), r = G.rng(seed); fx.items = []; let last = 40;
    for (let s = 40; s < 30000; s += 5) { fx.lay(s, null, r); fx.items = fx.items.filter(o => { if (o.s > s) return true; n[o.k]++; if (o.k === 'fix') { gaps.push(o.s - last); last = o.s; } return false; }); }
    km += 30;
  }
  const mean = gaps.reduce((a, b) => a + b) / gaps.length; assert.ok(mean > 1550 && mean < 1850, 'mean ' + mean); assert.ok(Math.max(...gaps) < 2600, 'longest ' + Math.max(...gaps)); assert.ok(Math.min(...gaps) > 700, 'shortest ' + Math.min(...gaps));
  for (const k of ['nitro', 'ammo']) assert.ok(km / n[k] > 2.8 && km / n[k] < 4.2, k + ' every ' + km / n[k]); assert.ok(n.coin / km > 22, 'coins ' + n.coin / km);
});
