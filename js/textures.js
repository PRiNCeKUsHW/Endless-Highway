/* Every texture is made here at load time, so there are no image files to go missing. */
(function (root) {
  'use strict';
  const G = root.G, T = root.THREE;
  const X = G.tex = {};

  /* Noise that repeats every `per` cells, for tiles without seams */
  const perm = new Uint8Array(512), gr = G.rng(99), gx = [], gy = [];
  for (let i = 0; i < 256; i++) { perm[i] = Math.floor(gr() * 256); const a = gr() * 6.2832; gx.push(Math.cos(a)); gy.push(Math.sin(a)); }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  function pn(x, y, per, sd) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per, x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
    const h = (a, b) => perm[(perm[(a + sd) & 255] + b) & 255], u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const A = h(x0, y0), B = h(x1, y0), C = h(x0, y1), D = h(x1, y1);
    const p = gx[A] * fx + gy[A] * fy, q = gx[B] * (fx - 1) + gy[B] * fy, r = gx[C] * fx + gy[C] * (fy - 1), s = gx[D] * (fx - 1) + gy[D] * (fy - 1);
    return (p + (q - p) * u) * (1 - v) + (r + (s - r) * u) * v;
  }
  function pf(x, y, per, oct, sd, ridge) {
    let a = .5, s = 0; for (let i = 0; i < oct; i++) { let n = pn(x, y, per, sd + i * 17) * 1.5; if (ridge) n = .5 - Math.abs(n) * 1.4; s += n * a; x *= 2; y *= 2; per *= 2; a *= .5; } return s;
  }
  function field(n, fn) { const o = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) o[y * n + x] = fn(x / n, y / n); return o; }
  function norm(a) { let lo = 1e9, hi = -1e9; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; } const k = 1 / (hi - lo); for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) * k; return a; }
  function data(n, fill, srgb) {
    const d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) fill(i, d, i * 4);
    const t = new T.DataTexture(d, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = G.aniso || 8;
    if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t;
  }
  /* Pack a height field as: normal x, normal y, brightness, extra */
  function relief(n, h, k, lum, ext) {
    return data(n, (i, d, o) => {
      const x = i % n, y = (i / n) | 0, dx = h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n], dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
      const nx = -dx * k, ny = -dy * k, l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      d[o] = (nx * l * .5 + .5) * 255; d[o + 1] = (ny * l * .5 + .5) * 255; d[o + 2] = G.sat(lum(i, x, y)) * 255; d[o + 3] = G.sat(ext(i, x, y)) * 255;
    });
  }
  X.canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  X.fromCanvas = function (c, srgb, opt) { const t = new T.CanvasTexture(c); t.anisotropy = G.aniso || 8; if (srgb) t.colorSpace = T.SRGBColorSpace; Object.assign(t, opt || {}); return t; };
  /* Spread leaf colour under transparent pixels so edges do not turn black */
  function bleed(c, rgb) {
    const w = c.width, h = c.height, im = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, d = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4, a = im[s + 3] / 255, k = Math.min(1, a * 1.6); for (let j = 0; j < 3; j++) d[o + j] = rgb[j] * (1 - k) + im[s + j] * k; d[o + 3] = im[s + 3]; }
    const t = new T.DataTexture(d, w, h, T.RGBAFormat); t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t;
  }

  /* Each step is short so the loading bar can move between them */
  X.steps = [
    () => {
      const n = 512, a = norm(field(n, (x, y) => pf(x * 4, y * 4, 4, 6, 3))), b = norm(field(n, (x, y) => pf(x * 9, y * 9, 9, 5, 60))), c = norm(field(n, (x, y) => pf(x * 5, y * 5, 5, 5, 120, true)));
      X.noise = data(n, (i, d, o) => { d[o] = a[i] * 255; d[o + 1] = b[i] * 255; d[o + 2] = c[i] * 255; d[o + 3] = gr() * 255; }); G.U.tNoise.value = X.noise;
    },
    () => {   // Asphalt: packed stones of mixed size in dark binder
      const n = 512, h = new Float32Array(n * n), tone = new Float32Array(n * n).fill(.36), r = G.rng(5);
      for (let k = 0; k < 15000; k++) {
        const cx = r() * n, cy = r() * n, R = 1.6 + Math.pow(r(), 3) * 5.4, H = .35 + r() * .65, br = .30 + r() * .42 + (r() < .06 ? .22 : 0), R2 = Math.ceil(R);
        for (let y = -R2; y <= R2; y++) for (let x = -R2; x <= R2; x++) { const q = (x * x + y * y) / (R * R); if (q >= 1) continue; const i = ((cy + y + n) % n | 0) * n + ((cx + x + n) % n | 0), v = H * Math.sqrt(1 - q); if (v > h[i]) { h[i] = v; tone[i] = br * (.8 + .2 * (1 - q)); } }
      }
      const m = field(n, (x, y) => pf(x * 8, y * 8, 8, 4, 9));
      X.asphalt = relief(n, h, 1.5, (i) => (h[i] < .12 ? .2 : tone[i]) * (1 + m[i] * .3), (i) => .62 + (1 - h[i]) * .3 + m[i] * .2); G.U.tAsphalt.value = X.asphalt;
    },
    () => {   // Rock: layered ridges with cracks
      const n = 512, h = norm(field(n, (x, y) => { const w = pf(x * 4, y * 4, 4, 3, 40) * .22; return pf((x + w) * 5, (y + w * .5) * 5, 5, 6, 21, true) + .3 * pf(x * 16, y * 16, 16, 4, 90); }));
      X.rock = relief(n, h, 9, i => .28 + h[i] * .62, i => h[i]); G.U.tRock.value = X.rock;
    },
    () => {   // Short grass seen from above: thousands of blades
      const n = 512, c = X.canvas(n, n), g = c.getContext('2d', { willReadFrequently: true }), r = G.rng(8); g.fillStyle = '#4a4a4a'; g.fillRect(0, 0, n, n); g.lineCap = 'round';
      for (let k = 0; k < 15000; k++) {
        const x = r() * n, y = r() * n, a = r() * 6.28, l = 5 + r() * 12, v = 45 + r() * 165 | 0; g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = .8 + r() * 1.2;
        for (const [ox, oy] of [[0, 0], [n, 0], [0, n], [-n, 0], [0, -n]]) { if (x + ox < -20 || x + ox > n + 20 || y + oy < -20 || y + oy > n + 20) continue; g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(a) * l * .5, y + oy + Math.sin(a) * l * .5 - 2, x + ox + Math.cos(a + .4) * l, y + oy + Math.sin(a + .4) * l); g.stroke(); }
      }
      const im = g.getImageData(0, 0, n, n).data, h = new Float32Array(n * n); for (let i = 0; i < n * n; i++) h[i] = im[i * 4] / 255;
      const m = norm(field(n, (x, y) => pf(x * 6, y * 6, 6, 5, 31)));
      X.grass = relief(n, h, 1.6, i => h[i], i => m[i]); G.U.tGrass.value = X.grass;
    },
    () => {   // Leaf atlas. Left: conifer branch. Right: leaf cluster. Bottom: grass tuft and bark
      const n = 1024, c = X.canvas(n, n), g = c.getContext('2d', { willReadFrequently: true }), r = G.rng(4); g.lineCap = 'round';
      // Conifer branch, stem running up from the bottom centre of its cell
      const needle = (x, y, a, l, w) => { const v = r(); g.strokeStyle = `rgb(${26 + v * 40 | 0},${52 + v * 62 | 0},${22 + v * 26 | 0})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); };
      const twig = (x, y, a, l, lv) => {
        const st = 3.2, k = l / st | 0; g.strokeStyle = '#4a3826'; g.lineWidth = lv ? 1.6 : 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
        for (let i = 0; i < k; i++) { const t = i / k, px = x + Math.cos(a) * l * t, py = y + Math.sin(a) * l * t, nl = (lv ? 17 : 14) * (1 - t * .45);
          for (const s of [-1, 1]) needle(px, py, a + s * (.75 + r() * .4), nl * (.7 + r() * .5), 1.5);
          if (!lv && i % 5 === 2 && t < .93) for (const s of [-1, 1]) twig(px, py, a + s * (.78 + r() * .22), l * .42 * Math.sin(Math.PI * (0.18 + t * .8)) + 12, 1); }
      };
      g.save(); g.beginPath(); g.rect(0, 0, 512, 512); g.clip(); twig(256, 508, -Math.PI / 2, 490, 0); g.restore();
      // Broad leaves
      g.save(); g.beginPath(); g.rect(512, 0, 512, 512); g.clip();
      for (let i = 0; i < 26; i++) { const a = r() * 6.28, l = 90 + r() * 130; g.strokeStyle = '#4b3a28'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(768, 256); g.lineTo(768 + Math.cos(a) * l, 256 + Math.sin(a) * l); g.stroke(); }
      for (let i = 0; i < 780; i++) {
        const a = r() * 6.28, R = Math.sqrt(r()) * 226, x = 768 + Math.cos(a) * R, y = 256 + Math.sin(a) * R, v = r(), L = 11 + r() * 12; g.save(); g.translate(x, y); g.rotate(r() * 6.28);
        g.fillStyle = `rgb(${40 + v * 62 | 0},${72 + v * 78 | 0},${22 + v * 28 | 0})`; g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, -L * .72, L, 0); g.quadraticCurveTo(0, L * .72, -L, 0); g.fill(); g.strokeStyle = 'rgba(220,235,150,.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); g.restore();
      }
      g.restore();
      // Grass tuft
      g.save(); g.beginPath(); g.rect(0, 514, 512, 510); g.clip();
      for (let i = 0; i < 230; i++) { const x = 60 + r() * 392, h = 170 + r() * 300 * (1 - Math.abs(x - 256) / 380), b = (r() - .5) * 150, w = 4 + r() * 6, v = r(), dry = r() < .18; g.fillStyle = dry ? `rgb(${150 + v * 50 | 0},${135 + v * 45 | 0},${75 + v * 20 | 0})` : `rgb(${58 + v * 62 | 0},${88 + v * 68 | 0},${30 + v * 26 | 0})`;
        g.beginPath(); g.moveTo(x - w / 2, 1024); g.quadraticCurveTo(x + b * .2, 1024 - h * .6, x + b, 1024 - h); g.quadraticCurveTo(x + b * .2 + w, 1024 - h * .6, x + w / 2, 1024); g.fill(); }
      g.restore();
      // Bark
      for (let y = 514; y < 1024; y += 2) for (let x = 514; x < 1024; x += 2) { const v = pf((x - 512) / 512 * 16, (y - 512) / 512 * 3, 48, 4, 50, true) + .4 + r() * .12, q = 46 + v * 95; g.fillStyle = `rgb(${q | 0},${q * .82 | 0},${q * .66 | 0})`; g.fillRect(x, y, 2, 2); }
      X.leaf = bleed(c, [44, 74, 32]);
    },
    () => { X.signs = makeSigns(); },
    () => {   // Soft round sprite, lit indicator (solid in the middle), smoke puff, blurred rim
      let c = X.canvas(128, 128), g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.25, 'rgba(255,255,255,.5)'); q.addColorStop(.6, 'rgba(255,255,255,.1)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); X.glow = X.fromCanvas(c);
      c = X.canvas(64, 64); g = c.getContext('2d'); q = g.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [k, v] of [[0, '255,255,255,1'], [.16, '236,226,200,1'], [.32, '116,100,30,.97'], [.43, '112,130,60,.42'], [.64, '112,170,100,.10'], [1, '112,180,120,0']]) q.addColorStop(k, `rgba(${v})`); g.fillStyle = q; g.fillRect(0, 0, 64, 64); X.lamp = X.fromCanvas(c);
      c = X.canvas(64, 128); g = c.getContext('2d'); const sd = g.createImageData(64, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const a = Math.max(0, Math.abs(x / 63 - .5) * 2 - .52) / .48, b = Math.max(0, Math.abs(y / 127 - .5) * 2 - .66) / .34; sd.data[(y * 64 + x) * 4 + 3] = 235 * Math.pow(Math.max(0, 1 - Math.hypot(a, b)), 1.4); } g.putImageData(sd, 0, 0); X.shade = X.fromCanvas(c);
      const n = 128, a = field(n, (x, y) => pf(x * 4, y * 4, 4, 5, 12));
      X.puff = data(n, (i, d, o) => { const x = (i % n) / n - .5, y = ((i / n) | 0) / n - .5, R = Math.sqrt(x * x + y * y) * 2; d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = G.sat((1 - R) * 1.3 + a[i] * 1.5 * (1 - R)) * G.sat((1 - R) * 4) * 255; });
      X.puff.wrapS = X.puff.wrapT = T.ClampToEdgeWrapping;
    }
  ];

  const FONT = 'Overpass, "Highway Gothic", Arial, sans-serif';
  /* Road sign atlas, 4 columns by 4 rows. Cells are listed in G.SIGN. */
  G.SIGN = { tunnel: [0, 0, 2, 1], bridge: [2, 0, 2, 1], town: [0, 1, 2, 1], pass: [2, 1, 2, 1], river: [0, 2, 2, 1], keep: [2, 2, 1, 1], s100: [3, 2, 1, 1], chevL: [0, 3, 1, 1], chevR: [1, 3, 1, 1], shield: [2, 3, 1, 1], falls: [3, 3, 1, 1] };
  function makeSigns() {
    const u = 256, c = X.canvas(1024, 1024), g = c.getContext('2d'); g.textBaseline = 'middle';
    const board = (cell, bg, fn) => { const [x, y, w, h] = cell; g.save(); g.translate(x * u, y * u); g.fillStyle = bg; g.fillRect(0, 0, w * u, h * u); fn(w * u, h * u); g.restore(); };
    const big = (cell, a, b, dist, arrow) => board(cell, '#0b5d3b', (w, h) => {
      g.strokeStyle = '#f3f6f2'; g.lineWidth = 7; g.beginPath(); g.roundRect(12, 12, w - 24, h - 24, 22); g.stroke(); g.fillStyle = '#f6f8f5'; g.font = '700 62px ' + FONT; g.textAlign = 'left'; g.fillText(a, 42, 88); g.font = '600 44px ' + FONT; g.fillText(b, 42, 170);
      g.textAlign = 'right'; g.font = '700 56px ' + FONT; g.fillText(dist, w - 42, 170); if (arrow) { g.save(); g.translate(w - 74, 84); g.beginPath(); g.moveTo(0, -36); g.lineTo(30, 4); g.lineTo(10, 4); g.lineTo(10, 38); g.lineTo(-10, 38); g.lineTo(-10, 4); g.lineTo(-30, 4); g.fill(); g.restore(); } });
    big(G.SIGN.tunnel, 'TUNNEL', 'Lights on', '500 m', true); big(G.SIGN.bridge, 'BRIDGE', 'High winds', '500 m', true); big(G.SIGN.town, 'Next town', 'Fuel · Food · Rooms', '1 km', false); big(G.SIGN.pass, 'High Pass', 'Snow line', '8 km', true); big(G.SIGN.river, 'River Road', 'Scenic route', '3 km', false);
    board(G.SIGN.keep, '#f4c20d', (w, h) => { g.fillStyle = '#16181a'; g.font = '900 54px ' + FONT; g.textAlign = 'center'; g.fillText('KEEP', w / 2, 80); g.fillText('LEFT', w / 2, 138); g.font = '700 26px ' + FONT; g.fillText('Overtake right', w / 2, 200); g.strokeStyle = '#16181a'; g.lineWidth = 7; g.strokeRect(10, 10, w - 20, h - 20); });
    const round = (cell, t) => board(cell, '#ffffff', w => { g.strokeStyle = '#c8201f'; g.lineWidth = 26; g.beginPath(); g.arc(w / 2, w / 2, 106, 0, 7); g.stroke(); g.fillStyle = '#111'; g.font = '900 104px ' + FONT; g.textAlign = 'center'; g.fillText(t, w / 2, w / 2 + 10); }); round(G.SIGN.s100, '100');
    const chev = (cell, s) => board(cell, '#141617', w => { g.fillStyle = '#ffce1a'; for (const o of [-46, 46]) { g.beginPath(); const p = (x, y) => g.lineTo(w / 2 + s * (x + o), y); g.moveTo(w / 2 + s * (-42 + o), 24); p(12, 24); p(56, 128); p(12, 232); p(-42, 232); p(2, 128); g.fill(); } }); chev(G.SIGN.chevL, -1); chev(G.SIGN.chevR, 1);
    board(G.SIGN.shield, '#f4c20d', (w, h) => { g.fillStyle = '#16181a'; g.font = '700 48px ' + FONT; g.textAlign = 'center'; g.fillText('NH', w / 2, 62); g.font = '900 150px ' + FONT; g.fillText('∞', w / 2, 158); });
    board(G.SIGN.falls, '#6a3b1c', (w, h) => { g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20); g.fillStyle = '#fff'; g.font = '700 42px ' + FONT; g.textAlign = 'center'; g.fillText('Waterfall', w / 2, 60); for (let i = 0; i < 5; i++) { g.fillRect(74 + i * 24, 96 + (i % 2) * 8, 12, 96); } g.beginPath(); g.ellipse(w / 2, 206, 78, 12, 0, 0, 7); g.fill(); });
    return X.fromCanvas(c, true);
  }
  X.FONT = FONT;
})(window);
