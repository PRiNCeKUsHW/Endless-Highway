/* Shared helpers: maths, random numbers, noise, saved progress.
   Every file attaches to one global object, G, so the game also runs from file:// */
(function (root) {
  'use strict';
  const G = root.G = root.G || {};

  G.clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  G.sat = x => x < 0 ? 0 : x > 1 ? 1 : x;
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.smooth = (a, b, x) => { const t = G.sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  G.damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
  G.approach = (a, b, step) => a < b ? Math.min(a + step, b) : Math.max(a - step, b);
  G.KMH = 3.6;

  G.rng = function (seed) {
    let a = seed >>> 0;
    const f = () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.range = (lo, hi) => lo + (hi - lo) * f();
    f.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * f());
    f.pick = arr => arr[Math.floor(f() * arr.length)];
    f.chance = p => f() < p;
    return f;
  };

  /* Gradient noise, seeded once per run so each run gets its own mountains. */
  const P = new Uint8Array(512), GX = new Float32Array(256), GY = new Float32Array(256);
  G.seedNoise = function (seed) {
    const r = G.rng(seed), p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) { p[i] = i; const a = r() * Math.PI * 2; GX[i] = Math.cos(a); GY[i] = Math.sin(a); }
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  };
  G.seedNoise(7);

  G.noise = function (x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = P[P[X] + Y], b = P[P[X + 1] + Y], c = P[P[X] + Y + 1], d = P[P[X + 1] + Y + 1];
    const n0 = GX[a] * fx + GY[a] * fy, n1 = GX[b] * (fx - 1) + GY[b] * fy;
    const n2 = GX[c] * fx + GY[c] * (fy - 1), n3 = GX[d] * (fx - 1) + GY[d] * (fy - 1);
    const p = n0 + (n1 - n0) * u, q = n2 + (n3 - n2) * u;
    return (p + (q - p) * v) * 1.5;
  };
  G.fbm = function (x, y, oct) {
    let a = 0.5, s = 0;
    for (let i = 0; i < oct; i++) { s += a * G.noise(x, y); const t = x * 1.62 - y * 1.18; y = x * 1.18 + y * 1.62; x = t; a *= 0.5; }
    return s;
  };
  G.ridged = function (x, y, oct) {
    let a = 0.5, s = 0, w = 1;
    for (let i = 0; i < oct; i++) {
      let n = 1 - Math.abs(G.noise(x, y)); n *= n;
      s += a * n * w; w = G.sat(n * 1.6);
      const t = x * 1.62 - y * 1.18; y = x * 1.18 + y * 1.62; x = t; a *= 0.5;
    }
    return s;
  };

  /* Piecewise curve through [t, value] keys, smooth and without overshoot. */
  G.curve = function (keys) {
    const n = keys.length, m = new Array(n).fill(0), d = [];
    for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
    m[0] = d[0]; m[n - 1] = d[n - 2];
    return t => {
      if (t <= keys[0][0]) return keys[0][1];
      if (t >= keys[n - 1][0]) return keys[n - 1][1];
      let i = 0; while (t > keys[i + 1][0]) i++;
      const h = keys[i + 1][0] - keys[i][0], u = (t - keys[i][0]) / h, u2 = u * u, u3 = u2 * u;
      return keys[i][1] * (2 * u3 - 3 * u2 + 1) + m[i] * h * (u3 - 2 * u2 + u) + keys[i + 1][1] * (3 * u2 - 2 * u3) + m[i + 1] * h * (u3 - u2);
    };
  };

  /* Progress and settings. Private browsing can block storage, so every access is guarded. */
  const KEY = 'nh-infinity-save-v1';
  const fresh = () => ({
    coins: 0, best: 0, bestDist: 0, runs: 0, car: 'kestrel', owned: ['kestrel'], paint: {}, upgrades: {}, guns: { mg: 0 }, gun: 'mg',
    settings: { quality: 'auto', time: 'dynamic', weather: 'dynamic', sound: true, music: 0.55, sfx: 0.8, assist: true, camera: 0, shake: true, units: 'km', autofire: false, heal: true }
  });
  G.save = fresh();
  G.loadSave = function () {
    try {
      const raw = JSON.parse(root.localStorage.getItem(KEY) || 'null');
      if (raw && typeof raw === 'object') {
        const base = fresh();
        G.save = Object.assign(base, raw, { settings: Object.assign(base.settings, raw.settings) });
        if (!Array.isArray(G.save.owned) || !G.save.owned.includes('kestrel')) G.save.owned = ['kestrel'];
        if (!G.save.guns || typeof G.save.guns !== 'object' || G.save.guns.mg === undefined) G.save.guns = Object.assign({ mg: 0 }, G.save.guns);
        for (const k of ['coins', 'best', 'bestDist', 'runs']) if (!isFinite(G.save[k]) || G.save[k] < 0) G.save[k] = 0;
      }
    } catch (e) { G.save = fresh(); }
    return G.save;
  };
  G.storeSave = function () { try { root.localStorage.setItem(KEY, JSON.stringify(G.save)); return true; } catch (e) { return false; } };
  G.resetSave = function () { const s = G.save.settings; G.save = fresh(); G.save.settings = s; G.storeSave(); };
})(typeof window !== 'undefined' ? window : globalThis);
