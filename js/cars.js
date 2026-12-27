/* Cars, built from curves. A body is lofted from cross-sections, a cabin from a second loft on top,
   and the details (glass, lamps, panel gaps, vents) are drawn into its colour, height and lamp maps. */
(function (root) {
  'use strict';
  const G = root.G, T = root.THREE, { lerp, smooth, sat, clamp, curve } = G, Geo = G.Geo;

  /* ---------- shapes: t runs from nose (0) to tail (1); heights and half-widths in metres ---------- */
  const SHAPES = {
    kestrel: {
      H: 1.29, fo: .86, R: .335, tw: .245, ym: .58, n: 3.3, tuck: .10, fend: [.055, .06], flare: [.035, .05], waist: .035, sweep: [.30, .20], rake: [.10, -.10], roofBlack: false,
      top: [[0, .62], [.05, .70], [.14, .775], [.30, .90], [.5, .92], [.74, .955], [.90, .975], [.965, .99], [1, .955]], w: [[0, .80], [.06, .865], [.2, .915], [.5, .895], [.78, .93], [.93, .895], [1, .845]], bot: [[0, .19], [.08, .135], [.5, .125], [.88, .15], [1, .27]],
      cab: { a: .30, b: .895, roof: 1.29, h: [[0, 0], [.08, .30], [.20, .68], [.32, .93], [.43, 1], [.58, .955], [.76, .67], [.90, .32], [1, 0]], w: [[0, .70], [.25, .755], [.6, .755], [.85, .66], [1, .56]], n: 2.9, p: [.345, .60, .52] },
      front: 'eye', rear: 'twin', wing: 'lip', exh: [[.52, .27], [-.52, .27]], rim: 'five', door: [.36, .655]
    },
    brute: {
      H: 1.37, fo: .93, R: .355, tw: .27, ym: .62, n: 4.6, tuck: .07, fend: [.03, .055], flare: [.02, .045], waist: .03, sweep: [.12, .10], rake: [-.06, -.16], stripe: true,
      top: [[0, .74], [.03, .815], [.12, .885], [.34, .965], [.55, .97], [.76, 1.0], [.93, 1.03], [.975, 1.06], [1, 1.02]], w: [[0, .87], [.05, .925], [.25, .945], [.5, .925], [.78, .975], [.95, .945], [1, .90]], bot: [[0, .20], [.08, .16], [.5, .15], [.9, .17], [1, .31]],
      cab: { a: .365, b: .875, roof: 1.37, h: [[0, 0], [.09, .36], [.20, .74], [.30, .95], [.42, 1], [.62, .97], [.80, .66], [.92, .28], [1, 0]], w: [[0, .72], [.25, .77], [.62, .775], [.85, .70], [1, .62]], n: 3.2, p: [.31, .63, .50] },
      front: 'wide', rear: 'bars', wing: 'duck', exh: [[.62, .29], [.50, .29], [-.50, .29], [-.62, .29]], rim: 'mesh', door: [.42, .69], hoodScoop: true
    },
    summit: {
      H: 1.78, fo: .88, R: .405, tw: .285, ym: .80, n: 4.8, tuck: .06, fend: [.03, .04], flare: [.03, .035], waist: .025, sweep: [.14, .10], rake: [-.04, -.06], clad: true,
      top: [[0, .88], [.03, .98], [.10, 1.06], [.27, 1.135], [.5, 1.15], [.8, 1.16], [.95, 1.14], [1, 1.08]], w: [[0, .88], [.05, .95], [.25, .975], [.5, .965], [.78, .985], [.95, .95], [1, .91]], bot: [[0, .33], [.08, .27], [.5, .25], [.9, .28], [1, .40]],
      cab: { a: .265, b: .985, roof: 1.78, h: [[0, 0], [.06, .30], [.14, .68], [.22, .92], [.32, 1], [.6, 1], [.82, .94], [.92, .76], [.975, .36], [1, 0]], w: [[0, .78], [.2, .835], [.7, .845], [.9, .80], [1, .76]], n: 4.4, p: [.235, .83, .555], s: [.80, .775] },
      front: 'block', rear: 'ell', wing: 'roof', exh: [[.58, .38], [-.58, .38]], rim: 'split', door: [.345, .555, .755], rails: true
    },
    monsoon: {
      H: 1.27, fo: .84, R: .35, tw: .27, ym: .57, n: 3.1, tuck: .11, fend: [.07, .075], flare: [.03, .055], waist: .045, sweep: [.34, .22], rake: [.06, -.13],
      top: [[0, .60], [.05, .69], [.15, .775], [.36, .895], [.55, .905], [.78, .935], [.92, .935], [.97, .945], [1, .90]], w: [[0, .81], [.06, .885], [.22, .945], [.5, .92], [.79, .97], [.94, .915], [1, .85]], bot: [[0, .17], [.08, .125], [.5, .115], [.88, .15], [1, .27]],
      cab: { a: .385, b: .925, roof: 1.27, h: [[0, 0], [.08, .32], [.19, .71], [.30, .95], [.40, 1], [.55, .94], [.74, .65], [.90, .27], [1, 0]], w: [[0, .71], [.25, .765], [.6, .765], [.85, .655], [1, .52]], n: 2.8, p: [.315, .56, .52] },
      front: 'slim', rear: 'hoop', wing: 'lip', exh: [[.10, .30], [-.10, .30]], rim: 'ten', door: [.435, .70], vent: true, hoodVent: true
    },
    vesper: {
      H: 1.16, fo: .98, R: .35, tw: .29, ym: .54, n: 3.0, tuck: .10, fend: [.105, .10], flare: [.025, .05], waist: .055, sweep: [.42, .20], rake: [.22, -.10],
      top: [[0, .46], [.05, .545], [.14, .65], [.25, .755], [.5, .84], [.74, .895], [.90, .925], [.97, .935], [1, .895]], w: [[0, .84], [.06, .91], [.2, .965], [.46, .925], [.76, .99], [.93, .955], [1, .90]], bot: [[0, .13], [.08, .10], [.5, .10], [.88, .14], [1, .30]],
      cab: { a: .205, b: .835, roof: 1.16, h: [[0, 0], [.08, .26], [.20, .60], [.34, .90], [.45, 1], [.58, .93], [.76, .63], [.90, .30], [1, 0]], w: [[0, .66], [.22, .735], [.5, .745], [.75, .62], [1, .44]], n: 2.7, p: [.40, .60, .54] },
      front: 'blade', rear: 'why', wing: 'wing', exh: [[.17, .50], [-.17, .50]], rim: 'yspoke', door: [.33, .60], mid: true, vent: true
    },
    zenith: {
      H: 1.19, fo: .96, R: .365, tw: .315, ym: .56, n: 2.8, tuck: .10, fend: [.115, .115], flare: [.03, .055], waist: .07, sweep: [.44, .24], rake: [.12, -.04], two: true,
      top: [[0, .50], [.05, .60], [.14, .71], [.25, .81], [.5, .87], [.74, .92], [.90, .915], [.97, .90], [1, .86]], w: [[0, .85], [.06, .93], [.2, .99], [.46, .955], [.76, 1.02], [.93, .97], [1, .90]], bot: [[0, .12], [.08, .10], [.5, .10], [.88, .15], [1, .33]],
      cab: { a: .215, b: .875, roof: 1.19, h: [[0, 0], [.08, .28], [.19, .62], [.32, .92], [.43, 1], [.56, .94], [.76, .66], [.90, .32], [1, 0]], w: [[0, .67], [.22, .745], [.5, .745], [.75, .60], [1, .40]], n: 2.6, p: [.375, .58, .54] },
      front: 'quad', rear: 'line', wing: 'big', exh: [[.0, .52]], rim: 'turbine', door: [.335, .60], mid: true, arc: true, vent: true
    },
    sedan: {
      H: 1.46, fo: .88, R: .325, tw: .21, ym: .66, n: 3.9, tuck: .07, fend: [.02, .025], flare: [.015, .02], waist: .02, sweep: [.24, .16], rake: [-.02, -.08], L: 4.6, W: 1.82, wb: 2.72,
      top: [[0, .72], [.04, .80], [.12, .87], [.27, .96], [.5, .98], [.78, 1.02], [.94, 1.04], [1, .98]], w: [[0, .79], [.06, .87], [.25, .90], [.5, .90], [.8, .905], [.95, .87], [1, .82]], bot: [[0, .22], [.08, .18], [.5, .17], [.9, .2], [1, .31]],
      cab: { a: .26, b: .90, roof: 1.46, h: [[0, 0], [.08, .33], [.18, .70], [.28, .94], [.38, 1], [.60, .985], [.78, .72], [.91, .34], [1, 0]], w: [[0, .71], [.2, .755], [.65, .76], [.88, .69], [1, .61]], n: 3.2, p: [.285, .66, .53] }, front: 'eye', rear: 'ell', exh: [], rim: 'five', door: [.335, .535, .735]
    },
    hatch: {
      H: 1.53, fo: .76, R: .305, tw: .19, ym: .68, n: 4, tuck: .06, fend: [.02, .02], flare: [.015, .02], waist: .02, sweep: [.24, .14], rake: [-.04, -.03], L: 4.0, W: 1.74, wb: 2.5,
      top: [[0, .76], [.04, .85], [.12, .93], [.24, 1.01], [.5, 1.02], [.85, 1.04], [.96, 1.03], [1, .97]], w: [[0, .76], [.06, .83], [.25, .86], [.5, .86], [.8, .865], [.95, .83], [1, .79]], bot: [[0, .24], [.08, .2], [.5, .19], [.9, .22], [1, .34]],
      cab: { a: .235, b: .985, roof: 1.53, h: [[0, 0], [.08, .36], [.17, .73], [.26, .95], [.36, 1], [.62, .985], [.82, .87], [.93, .56], [1, 0]], w: [[0, .68], [.2, .73], [.7, .735], [.9, .68], [1, .63]], n: 3.4, p: [.265, .80, .54], s: [.86, .82] }, front: 'block', rear: 'ell', exh: [], rim: 'five', door: [.33, .545, .76]
    },
    suv: { from: 'summit', L: 4.7, W: 1.9, wb: 2.8, front: 'wide', rear: 'ell', exh: [] },
    van: {
      H: 2.24, fo: .86, R: .345, tw: .22, ym: 1.02, n: 9, tuck: .04, fend: [0, 0], flare: [.01, .01], waist: .01, sweep: [.16, .05], rake: [0, -.01], L: 5.3, W: 1.98, wb: 3.2,
      top: [[0, 1.0], [.03, 1.12], [.10, 1.24], [.14, 1.40], [.24, 2.02], [.30, 2.18], [.4, 2.24], [.96, 2.24], [1, 2.18]], w: [[0, .86], [.05, .94], [.2, .985], [.9, .985], [1, .95]], bot: [[0, .28], [.08, .24], [1, .32]], front: 'block', rear: 'van', exh: [], rim: 'steel', door: [.17, .36, .62], van: true
    },
    bus: {
      H: 3.2, fo: 2.5, R: .49, tw: .28, ym: 1.6, n: 16, tuck: .02, fend: [0, 0], flare: [0, 0], waist: 0, sweep: [.10, .05], rake: [.02, 0], L: 11.4, W: 2.52, wb: 5.9,
      top: [[0, 3.02], [.012, 3.14], [.05, 3.2], [.98, 3.2], [1, 3.12]], w: [[0, 1.2], [.01, 1.25], [.05, 1.26], [.97, 1.26], [1, 1.22]], bot: [[0, .36], [1, .42]], front: 'bus', rear: 'bus', exh: [], rim: 'steel', door: [], bus: true
    },
    truck: {
      H: 3.7, fo: 1.32, R: .51, tw: .30, ym: 1.7, n: 14, tuck: .02, fend: [0, 0], flare: [0, 0], waist: 0, sweep: [.12, 0], rake: [.03, 0], L: 9.6, W: 2.5, wb: 5.6, top: [[0, 2.8], [1, 3.7]], w: [[0, 1.19], [1, 1.25]], bot: [[0, .55], [1, 1.12]], front: 'truck', rear: 'truck', exh: [], rim: 'steel', door: [], truck: true
    }
  };
  for (const k in SHAPES) { const s = SHAPES[k]; if (s.from) SHAPES[k] = Object.assign({}, SHAPES[s.from], s); }
  /* Indicator lenses on traffic, in metres: inner edge, outer edge, bottom, top. First at the back, then at the front. */
  const TURN = {
    sedan: [[.53, .87, .575, .655], [.56, .80, .455, .515]], hatch: [[.51, .84, .585, .665], [.53, .77, .465, .525]], suv: [[.58, .96, .660, .745], [.60, .88, .565, .630]], van: [[.83, .94, 1.27, 1.43], [.64, .90, .59, .67]],
    bus: [[.88, 1.08, 1.40, 1.62], [.66, 1.06, .62, .70]], truck: [[1.01, 1.19, .85, 1.02], [.82, 1.12, 1.15, 1.23]], bike: [[.16, .25, .80, .88], [.20, .28, .92, .98]]
  };

  /* ---------- texture layout: one sheet with side, top, front, rear and cabin charts ---------- */
  function sheet(L, H, W, both) {   // both: the two sides get their own charts, so lettering reads properly on each
    const w = W / 2 + .1, h = H + .06, ch = { S: [0, 0, 1, .32, -L / 2 - .12, L / 2 + .12, 0, h], T: [0, .32, 1, .23, -L / 2 - .12, L / 2 + .12, -.05, w], F: [0, .55, .30, .45, -.05, w, 0, h], R: [.30, .55, .30, .45, -.05, w, 0, h], K: [.60, .55, .40, .45, 0, 1, -.01, 1.04] }; if (both) { ch.T = ch.K; ch.S = [0, 0, 1, .274, ...ch.S.slice(4)]; ch.S2 = [0, .275, 1, .274, ...ch.S.slice(4)]; }
    const at = (c, x, y) => { const q = ch[c]; return [q[0] + sat((x - q[4]) / (q[5] - q[4])) * q[2], q[1] + (1 - sat((y - q[6]) / (q[7] - q[6]))) * q[3]]; };
    return { ch, at };
  }

  /* ---------- lofts ---------- */
  function hull(sp, L, NT, NM) {
    const top = curve(sp.top), w = curve(sp.w), bot = curve(sp.bot), zf = -L / 2 + sp.fo, zr = zf + sp.wbv, tf = sp.fo / L, tr = (sp.fo + sp.wbv) / L, P = [], ring = 2 * NM, sig = .115 * 4.5 / L * (sp.R / .34);
    const g = (t, c) => Math.exp(-Math.pow((t - c) / sig, 2)), st = [], CAP = 9;
    for (let k = CAP; k >= 1; k--) st.push([0, k]); for (let i = 0; i <= NT; i++) { const u = i / NT; st.push([lerp(u, .5 - .5 * Math.cos(u * Math.PI), .35), 0]); } for (let k = 1; k <= CAP; k++) st.push([1, k]);
    for (const [t, cap] of st) {
      const W = w(t) + sp.flare[0] * g(t, tf) + sp.flare[1] * g(t, tr), y1 = top(t), y0 = bot(t), ym = lerp(y0, y1, .56) * .4 + sp.ym * .6, end = t < .5 ? 1 : -1, ez = t < .5 ? Math.pow(sat(1 - t / .17), 1.6) : Math.pow(sat(1 - (1 - t) / .14), 1.6), cy = (y0 + y1) / 2, hh = (y1 - y0) / 2;
      let ins = 0, dz = 0, k2 = 1; if (cap) { const r = Math.min(.085, hh * .5); if (cap <= 4) { const a = cap / 4 * Math.PI / 2; ins = r * (1 - Math.cos(a)); dz = r * Math.sin(a) * .8; } else { ins = r; dz = r * .8 + .02 * (1 - Math.pow((CAP - cap) / (CAP - 4), 2)); k2 = (CAP - cap) / (CAP - 4); } }
      const half = [];
      for (let j = 0; j <= NM; j++) {
        const v = j / NM; let x, y;
        if (v < .10) { x = (W - sp.tuck) * v / .10; y = y0; }
        else if (v < .48) { const u = (v - .10) / .38, q = 1 - u; y = lerp(y0, Math.max(ym, y0 + .05), 1 - Math.pow(q, 1.15)); x = W - sp.tuck * Math.pow(q, 2.2); const mid = 1 - sat(g(t, tf) * 1.25) - sat(g(t, tr) * 1.25); x -= sp.waist * Math.sin(Math.PI * sat((u - .1) / .9)) * sat(mid) * sat(1 - ez * 2) * (1 - .5 * u); }
        else { const a = (v - .48) / .52 * Math.PI / 2, n = lerp(sp.n, sp.n * .8, ez), m = Math.max(ym, y0 + .05); x = W * Math.pow(Math.cos(a), 2 / n); y = m + (y1 - m) * Math.pow(Math.sin(a), 2 / n); if (j === NM) x = 0; const q = x / W; y += (sp.fend[0] * g(t, tf) + sp.fend[1] * g(t, tr)) * smooth(.42, .80, q) * (1 - .55 * smooth(.90, 1, q)) - sp.fend[0] * .25 * smooth(.5, 0, q) * g(t, tf); }
        half.push([x, y]);
      }
      for (let j = 0; j < ring; j++) {
        const jj = j <= NM ? j : ring - j, s = j <= NM ? 1 : -1; let [x, y] = half[jj];
        if (cap) { x = x * (1 - ins / W) * k2; y = cy + (y - cy) * (1 - ins / hh) * k2; }
        const q = x / W; let z = -L / 2 + t * L - end * dz; z += end * (sp.sweep[end > 0 ? 0 : 1] * q * q * q * q * .6 + sp.sweep[end > 0 ? 0 : 1] * q * q * .4) * ez; z += (y - cy) * (end > 0 ? sp.rake[0] : sp.rake[1]) * 2 * ez * (end > 0 ? 1 : 1);
        P.push(s * x, y, z);
      }
    }
    return grid(P, st.length, ring, true, zf, zr);
  }
  function cabin(sp, L, NT, NM) {
    const c = sp.cab, top = curve(sp.top), h = curve(c.h), w = curve(c.w), P = [], uv = [];
    for (let i = 0; i <= NT; i++) { const t = lerp(i / NT, .5 - .5 * Math.cos(i / NT * Math.PI), .6), tt = lerp(c.a, c.b, t), base = top(tt) - .045, H = (c.roof - top(tt)) * h(t) + .045 * smooth(0, .06, Math.min(t, 1 - t)) + (h(t) > 0 ? 0 : -.02), W = w(t) * lerp(.94, 1, sat(h(t) * 2));
      for (let j = 0; j <= 2 * NM; j++) { const a = j / (2 * NM) * Math.PI, x = Math.cos(a), y = Math.sin(a), e = 2 / c.n; P.push(Math.sign(x) * W * Math.pow(Math.abs(x), e), base + H * Math.pow(Math.max(y, 0), e), -L / 2 + tt * L); uv.push(t, 1 - Math.abs(j / NM - 1)); } }
    const m = grid(P, NT + 1, 2 * NM + 1, false); m.kuv = uv; return m;
  }
  function grid(P, nr, nc, closed) {
    const ix = [], M = closed ? nc : nc - 1; for (let i = 0; i < nr - 1; i++) for (let j = 0; j < M; j++) { const a = i * nc + j, b = i * nc + (j + 1) % nc, c = b + nc, d = a + nc; if (closed) ix.push(a, d, b, b, d, c); else ix.push(a, b, d, b, c, d); }
    // Make sure faces point outward
    let vol = 0; for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3; vol += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); }
    if (vol < 0) for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(ix); g.computeVertexNormals(); return { P, ix, N: g.attributes.normal.array };
  }
  /* Unroll a loft into the texture sheet, choosing a chart for each triangle from the way it faces */
  function unroll(m, sh, out, isCab) {
    for (let i = 0; i < m.ix.length; i += 3) {
      const id = [m.ix[i], m.ix[i + 1], m.ix[i + 2]]; let nx = 0, ny = 0, nz = 0; for (const k of id) { nx += m.N[k * 3]; ny += m.N[k * 3 + 1]; nz += m.N[k * 3 + 2]; } const right = nx > 0; nx = Math.abs(nx);
      const c = isCab ? 'K' : nx > Math.abs(nz) * 1.7 && nx > Math.abs(ny) * .85 ? 'S' : Math.abs(ny) > Math.max(Math.abs(nz) * 2.1, nx * .9) ? 'T' : nx > Math.abs(nz) * 1.7 ? 'S' : nz < 0 ? 'F' : 'R', two = c === 'S' && right && sh.ch.S2 ? 'S2' : c;
      for (const k of id) { const x = m.P[k * 3], y = m.P[k * 3 + 1], z = m.P[k * 3 + 2]; out.p.push(x, y, z); out.n.push(m.N[k * 3], m.N[k * 3 + 1], m.N[k * 3 + 2]); const q = c === 'K' ? sh.at('K', m.kuv[k * 2], m.kuv[k * 2 + 1]) : c === 'S' ? sh.at(two, z, y) : c === 'T' ? sh.at('T', z, Math.abs(x)) : sh.at(c, Math.abs(x), y); out.u.push(q[0], 1 - q[1]); out.w.push(k + out.base); }
    }
    out.base += m.P.length / 3;
  }

  /* ---------- drawing on the sheet ---------- */
  class Paint {
    constructor(sh, n) { this.sh = sh; this.n = n; this.c = ['C', 'M', 'E'].map((k, i) => { const c = G.tex.canvas(n, n), g = c.getContext('2d'); g.fillStyle = ['#ffffff', 'rgb(128,92,105)', '#000'][i]; g.fillRect(0, 0, n, n); g.lineJoin = g.lineCap = 'round'; return g; }); }
    pt(c, p) { if ((c === 'F' || c === 'R') && p[0] <= 0) p = [-.2, p[1]]; else if (c === 'T' && p[1] <= 0) p = [p[0], -.2]; else if (c === 'K' && p[1] >= 1) p = [p[0], 1.1]; const q = this.sh.at(c, p[0], p[1]); return [q[0] * this.n, q[1] * this.n]; }
    px(c) { const q = this.sh.ch[c]; return (q[2] * this.n / (q[5] - q[4]) + q[3] * this.n / (q[7] - q[6])) / 2; }
    path(g, c, P, o) {
      const Q = P.map(p => this.pt(c, p)), n = Q.length; g.beginPath();
      if (o.round && !o.open) { const r = o.round * this.px(c); const m = i => [(Q[i][0] + Q[(i + 1) % n][0]) / 2, (Q[i][1] + Q[(i + 1) % n][1]) / 2]; g.moveTo(...m(n - 1)); for (let i = 0; i < n; i++) g.arcTo(Q[i][0], Q[i][1], ...m(i), Math.min(r, Math.hypot(Q[i][0] - m(i)[0], Q[i][1] - m(i)[1]), Math.hypot(Q[i][0] - m((i + n - 1) % n)[0], Q[i][1] - m((i + n - 1) % n)[1]))); g.closePath(); }
      else if (o.curve) { g.moveTo(...Q[0]); for (let i = 0; i < n - 1; i++) { const a = Q[Math.max(0, i - 1)], b = Q[i], d = Q[i + 1], e = Q[Math.min(n - 1, i + 2)]; g.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]); } if (!o.open) g.closePath(); }
      else { Q.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); if (!o.open) g.closePath(); }
    }
    /* o: col, m [height, rough, metal], e [tail, brake, head]; line = stroke width in metres */
    draw(c, P, o) {
      if (c === 'S' && this.sh.ch.S2) this.draw('S2', P, o);
      const lay = [o.col, o.m && `rgb(${o.m.map(x => x * 255 | 0).join()})`, o.e && `rgb(${o.e.map(x => x * 255 | 0).join()})`];
      lay.forEach((s, i) => { if (!s) return; const g = this.c[i]; g.save(); g.globalAlpha = o.alpha || 1; const q = this.sh.ch[c]; g.beginPath(); g.rect(q[0] * this.n, q[1] * this.n, q[2] * this.n, q[3] * this.n); g.clip(); this.path(g, c, P, o); if (o.line) { g.strokeStyle = s; g.lineWidth = Math.max(1, o.line * this.px(c)); g.stroke(); } else { g.fillStyle = s; g.fill(); } g.restore(); });
    }
    circle(c, x, y, r, o) { const P = []; for (let i = 0; i < 28; i++) P.push([x + Math.cos(i / 28 * 6.283) * r, y + Math.sin(i / 28 * 6.283) * r]); this.draw(c, P, o); }
    gap(c, P, o) { this.draw(c, P, Object.assign({ open: true, line: .011, col: 'rgba(0,0,0,.80)', m: [.18, .8, 0] }, o)); }
    text(c, s, x, y, size, col, bold) { if (c === 'S' && this.sh.ch.S2) this.text('S2', s, x, y, size, col, bold); const [a, b] = this.pt(c, [x, y]), g = this.c[0], q = this.sh.ch[c]; g.save(); g.translate(a, b); g.scale((c === 'S2' ? -1 : 1) * (q[2] / (q[5] - q[4])) / (q[3] / (q[7] - q[6])), 1); g.fillStyle = col; g.font = `${bold || 900} ${size * q[3] * this.n / (q[7] - q[6])}px ${G.tex.FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 0, 0); g.restore(); }
  }
  const GLASS = { col: '#06080a', m: [.42, .03, .0] }, TRIM = { col: '#0b0c0d', m: [.36, .50, 0] }, GLOSS = { col: '#050506', m: [.40, .10, 0] }, MESH = { col: '#060607', m: [.12, .7, .1] }, CHROME = { col: '#c9ced2', m: [.62, .12, 1] };
  const mix = (a, b) => Object.assign({}, a, b);

  function paintCar(P, sp, L) {
    const zf = -L / 2 + sp.fo, zr = zf + sp.wbv, top = curve(sp.top), bot = curve(sp.bot), w = curve(sp.w), Z = t => -L / 2 + t * L, R = sp.R, yT = top(1), yB = bot(1), WR = w(1), WF = w(0), fT = top(0), fB = bot(0), c = sp.cab;
    const side = (t, k) => lerp(bot(t), top(t), k);
    // ----- cabin chart: x along the cabin, y from the belt (0) to the roof centre (1)
    if (c) {
      const [pa, pb, ph] = c.p, g = sp.two || sp.roofBlack ? GLOSS : null;
      if (sp.arc) P.draw('K', [[0, 0], [1, 0], [1, 1], [0, 1]], GLOSS); else if (g) P.draw('K', [[pa - .02, ph], [pb + .02, ph], [pb + .02, 1], [pa - .02, 1]], GLOSS);
      P.draw('K', [[.006, .08], [pa - .012, ph + .03], [pa + .004, 1.02], [.004, 1.02]], mix(GLASS, { round: .015 }));                                // windscreen
      P.draw('K', [[.075, .045], [pa + .006, ph - .045], [Math.min(pb - .004, c.s ? c.s[0] - .01 : 1), ph - .045], [c.s ? c.s[0] : .915, .06], [c.s ? c.s[1] : .85, .035], [.2, .03]], mix(GLASS, { round: .02 }));           // side windows
      if (!sp.mid) P.draw('K', [[pb + .015, ph + .06], [.985, .17], [.992, 1.02], [pb + .008, 1.02]], mix(GLASS, { round: .02 }));                      // rear window
      else { P.draw('K', [[pb + .02, ph + .10], [.97, .22], [.98, 1.02], [pb + .012, 1.02]], mix(GLASS, { round: .02 })); for (let i = 0; i < 6; i++) { const x = lerp(pb + .05, .95, i / 6); P.draw('K', [[x, lerp(ph + .16, .34, i / 6)], [x + .028, lerp(ph + .14, .32, i / 6)], [x + .028, 1.02], [x, 1.02]], { col: '#111214', m: [.75, .35, .2] }); } }
      const dv = sp.door.slice(1, sp.door.length > 2 ? -1 : undefined).map(t => (t - c.a) / (c.b - c.a)); for (const x of sp.door.length > 2 ? dv : [Math.min(pb - .02, dv[0] || pb)]) P.draw('K', [[x - .012, .0], [x + .012, 0], [x + .005, ph + .01], [x - .016, ph + .01]], GLOSS);
      P.gap('K', [[.07, .022], [.2, .012], [.85, .016], [.94, .04]], { line: .012, curve: true, col: '#0a0a0b' });
      if (sp.stripe) for (const y of [.86]) P.draw('K', [[pa + .01, y - .08], [pb, y - .08], [pb, y + .05], [pa + .01, y + .05]], { col: '#101113', m: [.5, .4, .1] });
    }
    // ----- top: bonnet, boot, and black under the cabin
    const cw = c ? curve(c.w) : null;
    if (c) {
      const q = []; for (let i = 0; i <= 14; i++) { const t = i / 14; q.push([Z(lerp(c.a, c.b, t)) + (t < .5 ? .05 : -.05), Math.max(0, cw(t) - .07)]); } P.draw('T', [[Z(c.a) + .05, -.1], ...q, [Z(c.b) - .05, -.1]], TRIM);
      P.draw('T', [[Z(c.a) - .10, -.1], [Z(c.a) - .10, cw(0) * .8], [Z(c.a) - .02, cw(0) * .97], [Z(c.a) + .1, cw(0)], [Z(c.a) + .1, -.1]], TRIM);
      const hx = w(.12) * .80; P.gap('T', [[Z(c.a) - .11, w(c.a) * .80], [Z(.16), hx], [Z(.055), hx * .82], [Z(.035), 0]], { curve: true });
      if (!sp.mid) P.gap('T', [[Z(c.b) - .01, w(c.b) * .74], [Z(.965), WR * .80], [Z(.98), 0]], { curve: true });
      else { for (let i = 0; i < 5; i++) { const z = Z(lerp(c.b + .005, .955, i / 5)); P.draw('T', [[z, .05], [z + .035, .05], [z + .045, .46 - i * .02], [z + .01, .48 - i * .02]], MESH); } P.gap('T', [[Z(c.b) - .2, .62], [Z(.90), .66], [Z(.965), .60], [Z(.97), 0]], { curve: true }); }
      if (sp.hoodVent) P.draw('T', [[Z(.23), .28], [Z(.235), .46], [Z(.29), .50], [Z(.285), .30]], mix(MESH, { round: .03 })); if (sp.hoodScoop) { P.draw('T', [[Z(.16), 0], [Z(.16), .20], [Z(.29), .25], [Z(.29), 0]], { col: '#141517', m: [.85, .5, .1], round: .04 }); P.draw('T', [[Z(.155), 0], [Z(.155), .17], [Z(.17), .18], [Z(.17), 0]], MESH); }
      if (sp.stripe) P.draw('T', [[Z(-.1), .10], [Z(-.1), .30], [Z(1.1), .30], [Z(1.1), .10]], { col: '#101113', m: [.5, .4, .1] });
      for (const s of [.30, .55]) if (!sp.mid && !sp.hoodScoop && !sp.hoodVent) P.gap('T', [[Z(.07), hx * s * .8], [Z(c.a) - .14, w(c.a) * .8 * s]], { line: .03, col: 'rgba(0,0,0,.0)', m: [.60, .36, .41], alpha: .6 });
    }
    // ----- side: doors, sills, vents, handles, repeater
    if (c) {
      const d = sp.door, y0 = side(.5, .20), yb = top(.5) + .06; for (let i = 0; i < d.length; i++) { const lean = i === 0 ? -.03 : i === d.length - 1 ? .10 : .02; P.gap('S', [[Z(d[i]) + lean, yb], [Z(d[i]), lerp(y0, yb, .5)], [Z(d[i]) + (i === d.length - 1 ? -.10 : .02), y0]], { curve: true }); if (i) { P.gap('S', [[Z(d[i - 1]) + .02, y0], [Z(d[i]) - (i === d.length - 1 ? .10 : -.02), y0]]); const hx = Z(d[i]) - .17, hy = lerp(y0, yb, .80); P.draw('S', [[hx - .10, hy + .014], [hx + .09, hy + .022], [hx + .09, hy - .012], [hx - .10, hy - .018]], sp.mid ? mix(GLOSS, { round: .012 }) : { col: '#e8e8e8', m: [.95, .3, .5], round: .012 }); } }
      P.draw('S', [[zf + R + .06, side(.5, .02)], [zr - R - .06, side(.5, .02)], [zr - R - .05, side(.5, .14)], [zf + R + .06, side(.5, .10)]], sp.clad ? TRIM : GLOSS);
      P.gap('S', [[zf + R * .9, side(.36, .74)], [Z(.5), side(.5, .70)], [zr + R * .4, side(.8, .80)]], { curve: true, line: .02, col: 'rgba(0,0,0,.05)', m: [.30, .36, .41] });
      if (sp.vent) { const a = sp.mid ? Z(d[1]) + .02 : zf + R + .12; if (sp.mid) P.draw('S', [[a - .16, .40], [a + .10, .70], [a + .24, .80], [a + .30, .66], [a + .20, .36], [a - .02, .30]], mix(MESH, { round: .05 })); else P.draw('S', [[a, .42], [a + .04, .72], [a + .13, .74], [a + .07, .42]], mix(MESH, { round: .02 })); }
      if (sp.arc) P.gap('S', [[Z(.42), .20], [Z(.60), .22], [Z(.665), .50], [Z(.655), .82], [Z(.58), .93], [Z(.44), .90]], { curve: true, line: .045, col: '#c9ced2', m: [.8, .15, 1] });
      P.circle('S', zr - .02, side(.8, .985) - .02, .075, { line: .008, open: true, col: 'rgba(0,0,0,.7)', m: [.2, .8, 0] }); P.draw('S', [[zf + R + .05, .60], [zf + R + .16, .605], [zf + R + .15, .63], [zf + R + .05, .625]], { col: '#c46a10', m: [.6, .2, 0], round: .01 });
      if (sp.clad) for (const z of [zf, zr]) P.circle('S', z, R, R * 1.32, mix(TRIM, { m: [.62, .6, 0] })); if (sp.clad) { P.draw('S', [[Z(-.02), .1], [Z(1.02), .1], [Z(1.02), .46], [Z(.9), .46], [Z(.9), .40], [Z(.1), .40], [Z(.1), .46], [Z(-.02), .46]], TRIM); for (const z of [zf, zr]) P.circle('S', z, R, R * 1.32, mix(TRIM, { m: [.62, .6, 0] })); }
    }
    // ----- front
    const F = (x, y) => [x * WF, lerp(fB, fT, y)], lampH = (pts, o) => { P.draw('F', pts, mix(GLOSS, Object.assign({ round: .02 }, o))); }, led = (pts, k, ln) => P.draw('F', pts, { open: true, line: ln || .018, col: '#eef3f8', m: [.7, .1, .2], e: [0, 0, k || .6] });
    const sLamp = (pts) => P.draw('S', pts, mix(GLOSS, { round: .02 })), sLed = (pts, k) => P.draw('S', pts, { open: true, line: .016, col: '#eef3f8', e: [0, 0, k || .6] }), dot = (x, y, r) => { const q = F(x, y); P.circle('F', q[0], q[1], r * 1.35, CHROME); P.circle('F', q[0], q[1], r, { col: '#dfe8f0', m: [.8, .05, .3], e: [0, 0, 1] }); };
    if (sp.front === 'eye' || sp.front === 'slim') { const s = sp.front === 'slim'; P.draw('F', [F(0, .10), F(.44, .10), F(.54, .34), F(.46, .58), F(0, .62)], mix(MESH, { round: .04 })); P.draw('F', [F(.62, .08), F(.92, .14), F(.94, .44), F(.72, .40)], mix(MESH, { round: .04 })); lampH([F(.60, s ? .70 : .60), F(.98, .74), F(1.06, .96), F(.98, 1.02), F(.62, .86)]); led([F(.63, s ? .72 : .64), F(.99, .77), F(1.03, .92)], .55); dot(.74, .77, .030); dot(.88, .83, .030); sLamp([[Z(0) - .1, side(0, .72)], [Z(.045), side(.04, .74)], [Z(.10), side(.08, .92)], [Z(.05), side(.05, .97)], [Z(0) - .1, side(0, .98)]]); sLed([[Z(0), side(0, .78)], [Z(.05), side(.04, .78)], [Z(.085), side(.08, .90)]]); for (let i = 0; i < 5; i++) P.gap('F', [F(0, .16 + i * .095), F(.5, .16 + i * .095)], { line: .008, col: '#26282b', m: [.5, .3, .8] }); }
    else if (sp.front === 'wide' || sp.front === 'block') { const b = sp.front === 'block'; P.draw('F', [F(0, b ? .30 : .52), F(b ? .54 : .62, b ? .34 : .52), F(b ? .60 : .64, .86), F(0, .92)], mix(MESH, { round: .03 })); for (let i = 0; i < 4; i++) P.gap('F', [F(0, (b ? .42 : .60) + i * (b ? .13 : .08)), F(.58, (b ? .42 : .60) + i * (b ? .13 : .08))], { line: b ? .02 : .010, col: b ? '#9ea4a8' : '#2a2c2f', m: [.7, .2, .9] }); P.draw('F', [F(0, .06), F(.60, .06), F(.56, b ? .22 : .38), F(0, b ? .22 : .38)], mix(MESH, { round: .03 })); P.draw('F', [F(.70, .10), F(.94, .14), F(.92, .40), F(.74, .36)], mix(MESH, { round: .03 })); lampH([F(.65, .56), F(1.04, .60), F(1.06, .92), F(.66, .88)]); led([F(.67, .60), F(1.02, .64), F(1.03, .88), F(.69, .85), F(.67, .60)], .5, .014); dot(.76, .73, .036); dot(.90, .755, .036); sLamp([[Z(0) - .1, side(0, .60)], [Z(.04), side(.03, .64)], [Z(.06), side(.05, .90)], [Z(0) - .1, side(0, .94)]]); sLed([[Z(0), side(0, .66)], [Z(.045), side(.03, .70)], [Z(.052), side(.05, .86)]]); }
    else if (sp.front === 'blade' || sp.front === 'quad') { const q = sp.front === 'quad'; P.draw('F', [F(.36, .10), F(.90, .14), F(.98, .56), F(.60, .52)], mix(MESH, { round: .05 })); P.draw('F', q ? [F(0, .10), F(.20, .14), F(.26, .62), F(.12, .92), F(0, .96)] : [F(0, .12), F(.26, .12), F(.34, .34), F(0, .38)], mix(MESH, { round: .05 })); if (q) P.gap('F', [F(.0, .99), F(.14, .95), F(.29, .63), F(.23, .10)], { curve: true, line: .02, col: '#c9ced2', m: [.8, .15, 1] }); if (q) { lampH([F(.52, .68), F(1.0, .78), F(1.06, 1.0), F(.54, .90)]); for (let i = 0; i < 4; i++) dot(.60 + i * .115, .80 + i * .028, .026); } else { P.draw('T', [[Z(.045), .50], [Z(.06), .80], [Z(.155), .86], [Z(.12), .70]], mix(GLOSS, { round: .02 })); P.draw('T', [[Z(.055), .54], [Z(.075), .74], [Z(.14), .83]], { open: true, line: .022, col: '#eef3f8', e: [0, 0, .8] }); P.draw('T', [[Z(.07), .60], [Z(.10), .66]], { open: true, line: .05, col: '#dfe8f0', e: [0, 0, 1] }); lampH([F(.66, .74), F(1.02, .86), F(1.04, 1.02), F(.68, .90)]); led([F(.68, .80), F(1.02, .94)], .8); } sLamp([[Z(0) - .1, side(0, .78)], [Z(.07), side(.06, .84)], [Z(.13), side(.12, .98)], [Z(.04), side(.04, 1.0)]]); sLed([[Z(.01), side(0, .86)], [Z(.07), side(.06, .89)], [Z(.12), side(.12, .97)]], .7); }
    if (c) { P.draw('F', [F(-.1, -.06), F(1.1, -.06), F(1.1, .055), F(-.1, .055)], TRIM); }
    // ----- rear
    const B = (x, y) => [x * WR, lerp(yB, yT, y)], tail = (pts, e, ln, o) => P.draw('R', pts, Object.assign({ open: true, line: ln, col: '#8e0a08', m: [.68, .10, .1], e }, o)), sT = (pts, e, o) => P.draw('S', pts, Object.assign({ open: true, line: .022, col: '#8e0a08', e }, o)), RUN = [.8, .55, 0], BR = [.25, 1, 0];
    if (c) {
      P.draw('R', [B(-.1, -.08), B(.90, -.08), B(.86, .14), B(.70, .30), B(-.1, .30)], mix(TRIM, { round: .03 })); P.gap('R', [B(0, .62), B(.70, .64), B(.86, .97)], { curve: true });
      P.draw('R', [B(0, .36), B(.27, .36), B(.29, .60), B(0, .60)], mix(TRIM, { round: .02, m: [.25, .5, 0] }));
    }
    const r = sp.rear;
    if (r === 'twin') { P.draw('R', [B(.42, .62), B(.93, .58), B(.94, .94), B(.42, .92)], mix(GLOSS, { round: .06 })); for (const x of [.555, .79]) { const q = B(x, .77); P.circle('R', q[0], q[1], .078, { col: '#5e0705', m: [.6, .08, 0], e: BR }); P.circle('R', q[0], q[1], .066, { open: true, line: .018, col: '#c0140e', e: RUN }); P.circle('R', q[0], q[1], .026, { col: '#3a0403', e: [.3, 1, 0] }); } sT([[Z(.955), side(.96, .74)], [Z(1.0), side(1, .72)]], RUN, { line: .06 }); }
    if (r === 'bars') { P.draw('R', [B(-.1, .60), B(.91, .58), B(.91, .90), B(-.1, .90)], mix(GLOSS, { round: .03 })); for (let i = 0; i < 3; i++) { const x = .50 + i * .15; tail([B(x, .65), B(x + .012, .85)], i === 1 ? BR : RUN, .085); tail([B(x - .045, .655), B(x - .035, .845)], RUN, .014, { col: '#e02018' }); } sT([[Z(.965), side(.97, .66)], [Z(.97), side(.97, .84)]], RUN, { line: .05 }); }
    if (r === 'ell') { P.draw('R', [B(.60, .52), B(1.08, .50), B(1.08, 1.0), B(.76, .98), B(.74, .76), B(.60, .74)], mix(GLOSS, { col: '#2a0504', round: .03 })); tail([B(.66, .62), B(.92, .60), B(.95, .92)], RUN, .035); tail([B(.80, .68), B(.86, .90)], BR, .06); tail([B(.66, .55), B(.92, .54)], [0, 0, 0], .03, { col: '#d8d8d8' }); sT([[Z(.955), side(.96, .60)], [Z(1), side(1, .62)], [Z(.985), side(.99, .92)]], RUN, { line: .03 }); if (sp.clad) tail([B(0, .80), B(.70, .80)], [.35, .2, 0], .016); }
    if (r === 'hoop') { P.draw('R', [B(-.1, .66), B(.93, .60), B(.93, .96), B(-.1, .92)], mix(GLOSS, { round: .04 })); tail([B(.42, .70), B(.84, .67), B(.89, .77), B(.85, .89), B(.46, .87), B(.42, .70)], RUN, .022, { curve: true }); tail([B(.50, .79), B(.81, .775)], BR, .042); tail([B(0, .80), B(.40, .80)], [.5, .8, 0], .012); sT([[Z(.95), side(.96, .76)], [Z(1), side(1, .72)]], RUN, { line: .03 }); }
    if (r === 'why') { P.draw('R', [B(-.1, .34), B(.82, .36), B(.90, .56), B(.88, .90), B(-.1, .86)], mix(MESH, { round: .04 })); for (const [x, k] of [[.44, 1], [.62, 1], [.79, .8]]) { tail([B(x, .70), B(x - .06, .82)], RUN, .022); tail([B(x, .70), B(x + .07, .82)], RUN, .022); tail([B(x, .70), B(x + .005, .58)], BR, .028); void k; } tail([B(.40, .90), B(1.02, .905)], BR, .014); sT([[Z(.95), side(.95, .78)], [Z(.985), side(1, .70)], [Z(1.01), side(1, .78)]], RUN); }
    if (r === 'line') { P.draw('R', [B(-.1, .10), B(.62, .14), B(.75, .38), B(.72, .82), B(-.1, .84)], mix(MESH, { round: .06 })); tail([B(-.1, .70), B(.86, .70), B(1.04, .60)], RUN, .024, { curve: true }); tail([B(-.1, .755), B(.86, .755), B(1.05, .66)], BR, .014, { curve: true }); for (let i = 0; i < 4; i++) P.gap('R', [B(0, .22 + i * .1), B(.9, .24 + i * .1)], { line: .012, col: '#1c1e21', m: [.55, .35, .6] }); sT([[Z(.95), side(.95, .72)], [Z(1.01), side(1, .62)]], RUN); }
    if (sp.van) paintVan(P, sp, L, Z, zf, zr, R); if (sp.bus) paintBus(P, sp, L, zf, zr); if (sp.truck) paintTruck(P, sp, L, zf); if (sp.turn) paintTurn(P, sp, L);
  }
  function paintTurn(P, sp, L) {   // carried round the corner, so it also shows from the next lane
    const box = (a, b, c, d) => [[a, c], [b, c], [b, d], [a, d]], lens = e => ({ col: '#c8650c', m: [.62, .12, .05], e }), [r, f] = sp.turn;
    if (!sp.truck) { P.draw('R', box(r[0] - .02, r[1] + .3, r[2] - .015, r[3] + .015), GLOSS); P.draw('S', box(L / 2 - .24, L / 2 + .1, r[2] - .015, r[3] + .015), GLOSS); P.draw('R', box(r[0], r[1] + .3, r[2], r[3]), lens([0, 0, 1])); P.draw('S', box(L / 2 - .22, L / 2 + .1, r[2], r[3]), lens([0, 0, 1])); }
    P.draw('F', box(f[0] - .015, f[1] + .015, f[2] - .012, f[3] + .012), GLOSS); P.draw('F', box(...f), lens([1, 0, 0]));
  }
  const WARM = [.8, .55, 0];
  function paintVan(P, sp, L, Z, zf, zr, R) {
    P.draw('F', [[0, 1.33], [.74, 1.33], [.62, 2.02], [0, 2.06]], mix(GLASS, { round: .05 })); P.draw('S', [[Z(.165), 1.34], [Z(.255), 1.96], [Z(.355), 1.98], [Z(.355), 1.32]], mix(GLASS, { round: .04 })); for (const x of [.36, .62]) P.gap('S', [[Z(x), .45], [Z(x), 2.05]]); P.gap('S', [[Z(.16), .5], [Z(.17), 1.3]]); P.gap('S', [[Z(.62), 1.15], [Z(.97), 1.15]], { line: .03, col: '#222' }); P.draw('S', [[Z(.02), .2], [Z(1), .2], [Z(1), .50], [Z(.02), .50]], TRIM); for (const z of [zf, zr]) P.circle('S', z, R, R * 1.25, TRIM);
    P.draw('R', [[.05, 1.35], [.80, 1.35], [.78, 1.96], [.05, 1.96]], mix(GLASS, { round: .05 })); P.gap('R', [[0, .45], [0, 2.1]], { line: .02 }); P.draw('R', [[0, .2], [1.1, .2], [1.1, .52], [0, .52]], TRIM); P.draw('R', [[.82, .72], [.95, .72], [.95, 1.24], [.82, 1.24]], mix(GLOSS, { col: '#3a0504', round: .02 })); P.draw('R', [[.885, .78], [.885, .96]], { open: true, line: .10, col: '#8e0a08', e: WARM }); P.draw('R', [[.885, 1.03], [.885, 1.18]], { open: true, line: .10, col: '#8e0a08', e: [.2, 1, 0] });
    P.draw('F', [[0, .62], [.55, .62], [.55, .92], [0, .95]], mix(MESH, { round: .03 })); P.draw('F', [[.60, .70], [.93, .74], [.92, 1.0], [.62, .96]], mix(GLOSS, { round: .03 })); P.circle('F', .72, .84, .06, { col: '#dfe8f0', e: [0, 0, 1] }); P.draw('F', [[0, .2], [1.1, .2], [1.1, .48], [0, .48]], TRIM);
  }
  function paintBus(P, sp, L, zf, zr) {
    P.draw('S', [[-L / 2 + .55, 1.55], [L / 2 - .5, 1.55], [L / 2 - .5, 2.62], [-L / 2 + .25, 2.62]], mix(GLASS, { round: .08 })); for (let i = 1; i < 7; i++) { const z = lerp(-L / 2 + 1.4, L / 2 - .5, i / 7); P.draw('S', [[z - .03, 1.5], [z + .03, 1.5], [z + .03, 2.66], [z - .03, 2.66]], { col: '#17191b', m: [.6, .4, 0] }); }
    P.draw('S', [[-L / 2 - .1, .3], [L / 2 + .1, .3], [L / 2 + .1, .62], [-L / 2 - .1, .62]], { col: '#2a2d30', m: [.45, .5, 0] }); P.draw('S', [[-L / 2 + 1.2, .75], [-L / 2 + 3.4, 1.42], [L / 2 + .1, 1.42], [L / 2 + .1, 1.0], [-L / 2 + 3.8, 1.0], [-L / 2 + 2.6, .75]], { col: '#d08a1c', m: [.5, .34, .2] }); P.text('S', 'HILL LINE', .8, 2.88, .30, '#1b2a3a'); for (const z of [zf, zr]) P.circle('S', z, sp.R, sp.R * 1.2, TRIM);
    P.draw('F', [[0, 1.25], [1.12, 1.25], [1.08, 2.62], [0, 2.66]], mix(GLASS, { round: .12 })); P.draw('F', [[0, 2.72], [.8, 2.72], [.8, 2.98], [0, 2.98]], { col: '#0a0a0a', e: [0, 0, 0] }); P.draw('F', [[.62, .72], [1.08, .74], [1.06, 1.0], [.64, .98]], mix(GLOSS, { round: .05 })); for (const x of [.74, .93]) P.circle('F', x, .86, .075, { col: '#dfe8f0', e: [0, 0, 1] });
    P.draw('R', [[0, 1.75], [.95, 1.75], [.92, 2.70], [0, 2.72]], mix(GLASS, { round: .1 })); for (let i = 0; i < 6; i++) P.draw('R', [[0, .78 + i * .09], [.62, .78 + i * .09], [.62, .82 + i * .09], [0, .82 + i * .09]], MESH); P.draw('R', [[.86, .85], [1.10, .85], [1.10, 1.68], [.86, 1.68]], mix(GLOSS, { col: '#2a0504', round: .03 })); P.circle('R', .98, 1.02, .085, { col: '#8e0a08', e: WARM }); P.circle('R', .98, 1.26, .085, { col: '#8e0a08', e: [.2, 1, 0] }); P.draw('R', [[0, 2.86], [.3, 2.86]], { open: true, line: .05, col: '#8e0a08', e: [.1, 1, 0] });
  }
  function paintTruck(P, sp, L, zf) {
    const cb = -L / 2 + 2.25, wd = { col: '#ffffff' }; void wd;
    P.draw('F', [[0, 1.75], [1.08, 1.75], [1.04, 2.52], [0, 2.56]], mix(GLASS, { round: .08 })); P.draw('F', [[0, .95], [.72, .95], [.72, 1.58], [0, 1.58]], mix(MESH, { round: .04 })); for (let i = 0; i < 5; i++) P.gap('F', [[0, 1.05 + i * .11], [.70, 1.05 + i * .11]], { line: .03, col: '#b9bec2', m: [.75, .2, .9] }); P.draw('F', [[.78, .82], [1.14, .82], [1.14, 1.12], [.78, 1.12]], mix(GLOSS, { round: .04 })); P.circle('F', .96, .97, .095, { col: '#dfe8f0', e: [0, 0, 1] }); P.draw('F', [[0, .4], [1.2, .4], [1.2, .74], [0, .74]], { col: '#c8a21a', m: [.6, .45, .2] });
    P.draw('F', [[0, 2.64], [1.0, 2.64], [1.0, 2.84], [0, 2.84]], { col: '#c8a21a' });
    P.draw('S', [[-L / 2 + .42, 1.78], [-L / 2 + 1.45, 1.78], [-L / 2 + 1.45, 2.50], [-L / 2 + .30, 2.50]], mix(GLASS, { round: .06 })); P.gap('S', [[-L / 2 + .36, .95], [-L / 2 + .30, 2.6], [-L / 2 + 1.52, 2.6], [-L / 2 + 1.52, .95]]); P.circle('S', zf, sp.R, sp.R * 1.22, TRIM);
    // Cargo body: painted panels and borders, in the style of Indian highway lorries
    P.draw('S', [[cb + .10, 1.15], [L / 2 + .1, 1.15], [L / 2 + .1, 3.75], [cb + .10, 3.75]], { col: '#8c3b1e', m: [.5, .62, 0] }); const n = 9; for (let i = 0; i < n; i++) { const a = lerp(cb + .14, L / 2, i / n), b = lerp(cb + .14, L / 2, (i + 1) / n); P.draw('S', [[a + .05, 1.42], [b - .05, 1.42], [b - .05, 3.36], [a + .05, 3.36]], { col: i % 2 ? '#a8481f' : '#9a4220', m: [.36, .6, 0], round: .03 }); } for (const y of [1.28, 3.52]) P.draw('S', [[cb + .1, y], [L / 2 + .1, y]], { open: true, line: .13, col: '#d9ab22', m: [.6, .5, 0] }); for (let i = 0; i < 38; i++) P.circle('S', lerp(cb + .25, L / 2 - .1, i / 37), 3.52, .035, { col: i % 2 ? '#1d7a4a' : '#b3261c' }); P.text('S', 'GOODS CARRIER', cb + 3.7, 2.42, .46, '#f3e6c4');
    P.draw('R', [[0, 1.12], [1.3, 1.12], [1.3, 3.75], [0, 3.75]], { col: '#8c3b1e', m: [.5, .62, 0] }); P.draw('R', [[.04, 1.95], [1.12, 1.95], [1.12, 3.3], [.04, 3.3]], { col: '#1f5a43', m: [.40, .55, 0], round: .04 }); for (const y of [1.84, 3.42]) P.draw('R', [[0, y], [1.3, y]], { open: true, line: .11, col: '#d9ab22' }); P.draw('R', [[1.19, 1.12], [1.19, 3.7]], { open: true, line: .09, col: '#d9ab22' }); for (let i = 0; i < 13; i++) P.circle('R', 1.19, 1.3 + i * .19, .028, { col: i % 2 ? '#1d7a4a' : '#b3261c' });
    P.draw('R', [[0, .62], [1.3, .62], [1.3, 1.12], [0, 1.12]], { col: '#17181a', m: [.45, .6, .2] }); for (let i = 0; i < 8; i++) P.draw('R', [[i * .16, .64], [i * .16 + .08, .64], [i * .16 + .16, .78], [i * .16 + .08, .78]], { col: i % 2 ? '#d8d8d8' : '#c22318', m: [.5, .4, 0] }); P.draw('R', [[.78, .86], [1.14, .86], [1.14, 1.08], [.78, 1.08]], mix(GLOSS, { col: '#2a0504', round: .03 })); P.circle('R', .87, .97, .075, { col: '#8e0a08', e: WARM }); P.circle('R', 1.05, .97, .075, { col: '#8e0a08', e: [.2, 1, 0] });
  }

  /* ---------- wheels and small parts ---------- */
  const add3 = (g, geo, m4, col, mat, w) => { const p = geo.attributes.position, n = geo.attributes.normal, b = g.p.length / 3, v = new T.Vector3(), q = new T.Matrix3().getNormalMatrix(m4); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m4); g.p.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(q).normalize(); g.n.push(v.x, v.y, v.z); g.c.push(...col); g.m.push(...mat); if (g.w) g.w.push(...(w || [0, 0, 0])); } const ix = geo.index; if (ix) for (let i = 0; i < ix.count; i++) g.i.push(ix.getX(i) + b); else for (let i = 0; i < p.count; i++) g.i.push(i + b); };
  const M4 = (x, y, z, rx, ry, rz, sx, sy, sz) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
  const ID = { at: (x, y, z) => [x, y, z] }, RUB = [.022, .022, .024], RIMC = [.40, .41, .43], BLK = [.015, .015, .017], MET = [.55, .56, .58];
  /* x is the axle; the outer face looks toward +x */
  function wheel(R, tw, style, hi) {
    const g = new Geo(), seg = hi ? 40 : 14, h = tw / 2, rr = R * .70, prof = [[-h * .86, rr], [-h, rr + .02], [-h, R * .93], [-h * .84, R * .985], [-h * .5, R], [h * .5, R], [h * .84, R * .985], [h, R * .93], [h, rr + .02], [h * .86, rr]];
    const lathe = (P, col, mat) => { const b = g.p.length / 3; for (let k = 0; k < P.length - 1; k++) { const [x0, r0] = P[k], [x1, r1] = P[k + 1], l = Math.hypot(x1 - x0, r1 - r0) || 1, nx = -(r1 - r0) / l, nr = (x1 - x0) / l; for (let i = 0; i <= seg; i++) { const a = i / seg * 6.28319, c = Math.cos(a), s = Math.sin(a); g.vert(x0, r0 * c, r0 * s, nx, nr * c, nr * s, col, mat); g.vert(x1, r1 * c, r1 * s, nx, nr * c, nr * s, col, mat); } } for (let k = 0; k < P.length - 1; k++) for (let i = 0; i < seg; i++) { const a = b + (k * (seg + 1) + i) * 2; g.i.push(a, a + 1, a + 3, a, a + 3, a + 2); } };
    lathe(prof, RUB, [.92, 0, 0, 0]); if (hi) for (const x of [-.55, -.18, .18, .55]) lathe([[x * h * .8 - .006, R + .001], [x * h * .8 + .006, R + .001]], [.006, .006, .006], [1, 0, 0, 0]);
    lathe([[h * .98, rr + .004], [h * .80, rr - .012], [-h * .8, rr - .02]].map(p => p), RIMC, [.25, .9, 0, 0]); lathe([[h * 1.0, rr + .016], [h * .98, rr - .006]], [.75, .76, .78], [.12, 1, 0, 0]);
    const dark = style === 'turbine' || style === 'yspoke' || style === 'mesh', C = dark ? [.055, .057, .062] : RIMC, m = dark ? [.28, .75, 0, 0] : [.20, .92, 0, 0];
    if (style === 'steel') { lathe([[h * .55, rr], [h * .42, rr * .62], [h * .72, rr * .40], [h * .74, 0]], [.40, .41, .42], [.45, .6, 0, 0]); for (let i = 0; i < 8; i++) { const a = i * .7854; add3(g, new T.CylinderGeometry(rr * .09, rr * .09, .012, 8), M4(h * .52, Math.cos(a) * rr * .78, Math.sin(a) * rr * .78, 0, 0, Math.PI / 2), BLK, [.9, 0, 0, 0]); } return g; }
    const n = { five: 5, mesh: 10, split: 6, ten: 10, yspoke: 7, turbine: 12 }[style] || 5, bar = (a, r0, r1, w0, w1, x0, x1, tw2) => { const c = Math.cos(a), s = Math.sin(a), c2 = Math.cos(a + (tw2 || 0)), s2 = Math.sin(a + (tw2 || 0)), P = (r, w, x, cc, ss) => [x, cc * r - ss * w, ss * r + cc * w], d = .030; const A = [P(r0, -w0, x0, c, s), P(r0, w0, x0, c, s), P(r1, w1, x1, c2, s2), P(r1, -w1, x1, c2, s2)], B = A.map(p => [p[0] - d, p[1], p[2]]); g.face([A[0], A[1], A[2], A[3]], C, m); g.face([A[1], B[1], B[2], A[2]], C, m); g.face([B[0], A[0], A[3], B[3]], C, m); if (hi) g.face([B[1], B[0], B[3], B[2]], C, m); };
    for (let i = 0; i < n; i++) { const a = i / n * 6.28319, xo = h * .86, xi = h * .56; if (style === 'five') { bar(a, rr * .16, rr * .98, rr * .15, rr * .10, xi, xo); } else if (style === 'split' || style === 'mesh') { const q = .5 * 6.283 / n * .62; bar(a, rr * .16, rr * .98, rr * .055, rr * .036, xi, xo, q); bar(a, rr * .16, rr * .98, rr * .055, rr * .036, xi, xo, -q); } else if (style === 'yspoke') { bar(a, rr * .16, rr * .58, rr * .075, rr * .06, xi, lerp(xi, xo, .6)); bar(a, rr * .55, rr * .98, rr * .05, rr * .032, lerp(xi, xo, .55), xo, .22); bar(a, rr * .55, rr * .98, rr * .05, rr * .032, lerp(xi, xo, .55), xo, -.22); } else if (style === 'turbine') bar(a, rr * .18, rr * .98, rr * .05, rr * .085, xi, xo, .32); else bar(a, rr * .16, rr * .98, rr * .062, rr * .038, xi, xo); }
    add3(g, new T.CylinderGeometry(rr * .20, rr * .24, .05, hi ? 20 : 8), M4(h * .56, 0, 0, 0, 0, -Math.PI / 2), C, m); add3(g, new T.CylinderGeometry(rr * .10, rr * .10, .012, 12), M4(h * .56 + .03, 0, 0, 0, 0, -Math.PI / 2), [.8, .55, .05], [.3, .6, 0, 0]);
    add3(g, new T.CylinderGeometry(rr * .80, rr * .80, .028, hi ? 32 : 12), M4(h * .16, 0, 0, 0, 0, Math.PI / 2), [.30, .30, .31], [.34, .95, 0, 0]);
    return g;
  }

  /* ---------- materials ---------- */
  const uni = v => ({ value: v }), AMBER = 'vec3(4., .85, .04)';
  // At night your headlights must not turn the back of a van into a white mirror that drowns its lamps
  const DIM = 'float nite = max(uLamp, gTun); vec3 dd = reflectedLight.directDiffuse; reflectedLight.directDiffuse /= 1. + nite * 1.8 * max(dd.r, max(dd.g, dd.b)); reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(mix(40., .4, nite)));';
  function bodyMat(maps, sp, L, inst, live) {
    const zf = -L / 2 + sp.fo, zr = zf + sp.wbv, U = { uArch: uni(new T.Vector4(zf, zr, sp.R * (sp.archY || 1), sp.R * (sp.truck || sp.bus ? 1.13 : 1.105))), uXin: uni(sp.W / 2 * .55), tE: uni(maps.E), uS: uni(new T.Vector4()), uLive: uni(null), uHurt: uni(0), uTunnel: uni(0), uHead: uni(0) };
    const m = new T.MeshPhysicalMaterial({ color: 0xffffff, map: maps.C, roughnessMap: maps.M, metalnessMap: maps.M, bumpMap: maps.M, bumpScale: 1.1, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: .035, side: T.FrontSide });
    G.mat(m, {
      key: 'body' + (inst ? 1 : 0) + (live ? 1 : 0), uniforms: U, defines: Object.assign({}, inst ? { INST: 1 } : {}, live ? { LIVE: 1 } : {}, inst ? {} : { SELF: 1 }),
      vPars: 'varying vec3 vO; varying vec4 vS;\n#ifdef INST\nattribute vec4 iS;\n#else\nuniform vec4 uS;\n#endif', vPos: 'vO = position;\n#ifdef INST\nvS = iS;\n#else\nvS = uS;\n#endif',
      fPars: 'varying vec3 vO; varying vec4 vS; uniform vec4 uArch; uniform float uXin, uHurt, uHead; uniform sampler2D tE; float gScr = 0.;\n#ifdef LIVE\nuniform samplerCube uLive;\n#endif',
      fColor: /* glsl */`
        if (abs(vO.x) > uXin) { float a = min(length(vO.zy - vec2(uArch.x, uArch.z)), length(vO.zy - vec2(uArch.y, uArch.z))); if (a < uArch.w) discard; diffuseColor.rgb *= smoothstep(uArch.w, uArch.w + .014, a) * .85 + .15; }
        gTun = vS.w; gSun = 1. - gTun * .9; gEnv = 1. - .86 * gTun; gIrr += vec3(1., .74, .46) * gTun * 1.5;
        #ifndef INST
          gIrr += vec3(.55, .65, .85) * .5 * uNight;
          if (uHurt > .01) { float n = texture2D(tNoise, vO.zy * .9 + vO.x * .4).b * .7 + texture2D(tNoise, vO.zx * 3.1 + vO.y).g * .4; gScr = smoothstep(1.02 - uHurt * .55, 1.12 - uHurt * .5, n); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .155, .15) * (.5 + n * .6), gScr * .85); }
        #endif
        float dirt = smoothstep(.55, .12, vO.y) * (.10 + .25 * uWet) * texture2D(tNoise, vO.zy * .5).r; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09, .08, .065), dirt);`,
      fRough: 'roughnessFactor = mix(roughnessFactor, .8, max(gScr, dirt)); metalnessFactor *= 1. - gScr * .4;',
      // Lamp map: red is the tail lamp and green the brake lamp at the back, blue the headlamp at the front. The indicator uses the colour left over at each end: blue at the back, red at the front.
      fEmit: 'vec3 lt = texture2D(tE, vMapUv).rgb; float on = max(uLamp, gTun), aft = step(0., vO.z), turn = step(.3, max(vS.z * vO.x, vS.z - 1.5)); totalEmissiveRadiance += vec3(1., .022, .010) * (lt.r * mix(.16, 1.7, on) + lt.g * vS.y * 7.5) * aft + vec3(1., .96, .90) * lt.b * mix(1.4, 9., max(on, uHead)) * (1. - aft) + ' + AMBER + ' * mix(lt.r, lt.b, aft) * turn;',
      fMaps: live ? /* glsl */`
        { vec3 rv = toWorld(reflect(-geometryViewDir, geometryClearcoatNormal)); vec3 lc = textureLod(uLive, rv, .4 + gScr * 4.).rgb; clearcoatRadiance = min(lc, vec3(14.)); float edge = mix(.22, 1., smoothstep(.02, .42, dot(geometryClearcoatNormal, geometryViewDir))); clearcoatRadiance *= edge; vec3 r2 = toWorld(reflect(-geometryViewDir, geometryNormal)); radiance = mix(radiance, min(textureLod(uLive, r2, 1. + material.roughness * 6.).rgb, vec3(10.)), .75);
          float rim = smoothstep(.0, .5, uRain); if (rim > .01) { float b = texture2D(tNoise, vO.zy * 7. + vO.x * 5.).b; clearcoatRadiance *= 1. + (b - .5) * rim * .8; } }` : DIM + ' clearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(mix(40., 1.5, nite)));'
    });
    m.userData.u = U; return m;
  }
  G.partMat = function (inst, dark) {   // dark: stays dark even in your headlights
    const U = { uS: uni(new T.Vector4()), uTint: uni(new T.Color(1, 1, 1)) }, m = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide });
    G.mat(m, { key: 'part' + (dark ? 2 : inst ? 1 : 0), uniforms: U, defines: inst ? { INST: 1 } : { SELF: 1 }, vPars: 'attribute vec4 aM; varying vec4 vM, vS;\n#ifdef INST\nattribute vec4 iS; attribute vec3 aW;\n#else\nuniform vec4 uS;\n#endif',
      vPos: 'vM = aM;\n#ifdef INST\nvS = iS; if (aW.z > .5) { float c = cos(iS.x), s = sin(iS.x); vec2 q = transformed.yz - aW.xy; transformed.yz = aW.xy + vec2(q.x * c + q.y * s, -q.x * s + q.y * c); }\n#ifdef USE_INSTANCING_COLOR\nif (aM.w < .5 || aM.w > 1.5) vColor.xyz /= max(instanceColor.xyz, vec3(.001));\n#endif\n#else\nvS = uS;\n#endif', fPars: 'varying vec4 vM, vS; uniform vec3 uTint;',
      fColor: 'gTun = vS.w; gSun = 1. - gTun * .9; gEnv = 1. - .86 * gTun; gIrr += vec3(1., .74, .46) * gTun * 1.5;\n#ifndef INST\nif (vM.w > .5 && vM.w < 1.5) diffuseColor.rgb *= uTint;\n#endif',
      fRough: 'roughnessFactor = vM.x; metalnessFactor = vM.y;', fMaps: inst ? DIM : dark ? DIM + ' reflectedLight.directDiffuse *= 1. - .95 * nite; reflectedLight.directSpecular *= 1. - .97 * nite; reflectedLight.indirectSpecular *= 1. - .8 * nite; reflectedLight.indirectDiffuse *= 1. - .5 * nite;' : '', fEmit: 'totalEmissiveRadiance += vColor.rgb * vM.z; if (vM.w > 3.5) totalEmissiveRadiance += vec3(1., .022, .010) * (mix(.16, 1.7, max(uLamp, gTun)) + vS.y * 7.5); else if (vM.w > 1.5 && (vS.z > 1.5 || vS.z * (vM.w - 2.5) > .3)) totalEmissiveRadiance += ' + AMBER + ';' });
    m.userData.u = U; return m;
  };
  function mapsOf(P, small) { const o = { anisotropy: small ? 4 : 8 }; return { C: G.tex.fromCanvas(P.c[0].canvas, true, o), M: G.tex.fromCanvas(P.c[1].canvas, false, o), E: G.tex.fromCanvas(P.c[2].canvas, false, o) }; }
  const norm = (id, L, W, wb) => { const s = Object.assign({ archY: 1 }, SHAPES[id]); s.L = L || s.L; s.W = W || s.W; s.wbv = wb || s.wb; return s; };
  function bodyGeo(sp, L, sh, NT, NM) {
    const o = { p: [], n: [], u: [], w: [], base: 0 };
    if (sp.truck) { const cab = Object.assign({}, sp, { top: [[0, 2.72], [.03, 2.84], [.9, 2.86], [1, 2.80]], w: [[0, 1.12], [.04, 1.19], [1, 1.19]], bot: [[0, .55], [1, .7]], n: 10 }), a = hull(cab, 2.15, 14, NM); for (let i = 2; i < a.P.length; i += 3) a.P[i] -= (L - 2.15) / 2; unroll(a, sh, o); const box = Object.assign({}, sp, { top: [[0, 3.7], [1, 3.7]], w: [[0, 1.25], [1, 1.25]], bot: [[0, 1.12], [1, 1.12]], n: 40, sweep: [0, 0], rake: [0, 0], tuck: 0, ym: 2.4 }), b = hull(box, L - 2.35, 6, NM); for (let i = 2; i < b.P.length; i += 3) b.P[i] += 2.35 / 2; unroll(b, sh, o); }
    else { unroll(hull(sp, L, NT, NM), sh, o); if (sp.cab) unroll(cabin(sp, L, NT * .7 | 0, NM * .7 | 0), sh, o, true); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(o.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(o.u, 2)); g.userData.weld = o.w; g.userData.count = o.base; return g;
  }
  /* Everything that is not painted body: arches, underside, mirrors, wing, pipes, plate frame */
  function parts(sp, L, g, hi) {
    const zf = -L / 2 + sp.fo, zr = zf + sp.wbv, W = sp.W / 2, R = sp.R * 1.10, m = [.95, 0, 0, 0], top = curve(sp.top || [[0, 1], [1, 1]]), bot = curve(sp.bot || [[0, .6], [1, .7]]), Z = t => -L / 2 + t * L, sg = hi ? 18 : 8, w = curve(sp.w || [[0, 1.2], [1, 1.2]]);
    for (const z of [zf, zr]) for (const s of [-1, 1]) { const x0 = W * .52, x1 = W - .015, n = sg; for (let i = 0; i < n; i++) { const a0 = -.35 + i / n * 3.84, a1 = -.35 + (i + 1) / n * 3.84, p = (x, a) => [s * x, sp.R + Math.sin(a) * R, z + Math.cos(a) * R]; g.face(s > 0 ? [p(x0, a0), p(x1, a0), p(x1, a1), p(x0, a1)] : [p(x1, a0), p(x0, a0), p(x0, a1), p(x1, a1)], BLK, m); } const C = [s * x0, sp.R, z]; for (let i = 0; i < n; i++) { const a0 = i / n * 6.283, a1 = (i + 1) / n * 6.283; g.face([C, [s * x0, sp.R + Math.sin(a0) * R, z + Math.cos(a0) * R], [s * x0, sp.R + Math.sin(a1) * R, z + Math.cos(a1) * R]], BLK, m); } }
    if (sp.truck) for (const s of [-1, 1]) { const z = L / 2 - .05, [a, b, c, d] = sp.turn[0], y = (c + d) / 2; g.box(ID, s * .98, y, z - .05, .48, .24, .10, BLK, [.5, .2, 0, 0]); g.box(ID, s * (a + b) / 2, y, z, b - a, d - c, .04, [.55, .13, .006], [.2, 0, 0, s < 0 ? 2 : 3]); g.box(ID, s * .88, y, z, .22, d - c, .04, [.27, .004, .003], [.2, 0, 0, 4]); }
    if (sp.truck) { g.box(ID, 0, .88, .4, 1.0, .34, L - 1.6, [.05, .05, .055], [.8, .2, 0, 0]); g.box(ID, 0, .72, L / 2 - .12, 2.3, .14, .12, [.5, .1, .06], [.6, .2, 0, 0]); for (const s of [-1, 1]) g.box(ID, s * .95, .78, .6, .5, .5, 1.3, [.12, .12, .13], [.5, .6, 0, 0]); }
    for (const s of [-1, 1]) {   // mirrors
      const big = sp.bus || sp.truck, mt = sp.cab ? sp.cab.a + (sp.cab.b - sp.cab.a) * .17 : .13, my = sp.cab ? top(mt) + .10 : sp.van ? 1.42 : 2.2, mx = big ? W + .16 : sp.cab ? w(mt) + .045 : W + .12, mz = big ? -L / 2 + .15 : Z(mt);
      if (big) { g.box(ID, s * mx, my, mz, .10, .5, .22, BLK, [.4, .2, 0, 0]); g.box(ID, s * (W + .05), my + .2, mz, .2, .04, .04, BLK, [.5, .2, 0, 0]); } else { add3(g, new T.SphereGeometry(1, hi ? 18 : 8, hi ? 12 : 6), M4(s * mx, my, mz, 0, -s * .16, 0, .105, .062, .075), [1, 1, 1], [.28, .4, 0, 1]); g.box({ at: (x, y, z) => [s * mx + x, my + y, mz + z] }, 0, 0, .062, .155, .085, .012, [.5, .55, .6], [.03, 1, 0, 0]); g.box({ at: (x, y, z) => [s * mx + x, my + y, mz + z] }, -s * .13, -.05, 0, .17, .028, .05, BLK, [.4, .2, 0, 0]); }
      if (!hi) continue;   // traffic has its indicators painted on
      const by = lerp(bot(1), top(1), .66), bx = w(1) * .93, fy = lerp(bot(0), top(0), .60), fx = w(0) * .95;
      const zb = L / 2 - sp.sweep[1] * .80 + .012, zz = -L / 2 + sp.sweep[0] * .86 - .004; g.box(ID, s * bx * .97, by, zb, .06, .022, .05, [.35, .12, .02], [.2, 0, 0, s < 0 ? 2 : 3]); g.box(ID, s * fx * .97, fy, zz, .06, .02, .05, [.35, .14, .02], [.2, 0, 0, s < 0 ? 2 : 3]);
    }
    if (!hi) return;
    for (const [x, y] of sp.exh) { const z = L / 2 + (sp.mid ? .02 : -.03) - sp.sweep[1] * .3 * (x * x), r = sp.exh.length === 1 ? .075 : .052, ox = sp.exh.length === 1 ? 1.7 : 1; add3(g, new T.CylinderGeometry(r, r * .96, .20, 24, 1, true), M4(x, y, z - .04, Math.PI / 2, 0, 0, ox, 1, 1), [.55, .53, .50], [.16, 1, 0, 0]); add3(g, new T.CylinderGeometry(r * .84, r * .84, .16, 24, 1, true), M4(x, y, z - .02, Math.PI / 2, 0, 0, ox, 1, 1), [.10, .09, .08], [.5, .8, 0, 0]); add3(g, new T.CircleGeometry(r * .9, 24), M4(x, y, z - .06, 0, 0, 0, ox, 1, 1), [.004, .004, .004], [1, 0, 0, 0]); }
    const yb = bot(1), nf = sp.mid ? 7 : 5; for (let i = 0; i < nf; i++) { const x = (i / (nf - 1) - .5) * 1.05; g.box({ at: (a, b, c) => [x + a, yb - .035 + b - (c < 0 ? .06 : 0), L / 2 - .16 + c - sp.sweep[1] * .25 * x * x] }, 0, 0, 0, .012, .11, .30, [.02, .02, .022], [.5, .1, 0, 0]); } g.box(ID, 0, yb - .05, L / 2 - .30, 1.3, .02, .42, BLK, [.6, 0, 0, 0]);
    g.box(ID, 0, bot(0) - .015, -L / 2 + .24, w(0) * 1.72, .022, .5, [.018, .018, .02], [.45, .1, 0, 0]); for (const s of [-1, 1]) g.box(ID, s * (w(.5) - .035), bot(.5) + .012, (zf + zr) / 2, .10, .035, sp.wbv - R * 2 - .06, [.018, .018, .02], [.45, .1, 0, 0]);
    const wingBar = (y, z, half, ch, th, col, mt) => { const n = 18, pr = [[-.5, 0], [-.32, .5], [0, .62], [.3, .36], [.5, .12], [.3, .02], [0, -.18], [-.32, -.24]]; for (let i = 0; i < n; i++) { const xa = lerp(-half, half, i / n), xb = lerp(-half, half, (i + 1) / n), dy = x => -.030 * Math.pow(Math.abs(x) / half, 3), dz = x => .05 * Math.pow(Math.abs(x) / half, 2) * -1; for (let k = 0; k < pr.length; k++) { const a = pr[k], b = pr[(k + 1) % pr.length], v = (x, q) => [x, y + q[1] * th - q[0] * ch * -.10 + dy(x), z + q[0] * ch + dz(x)]; g.face([v(xa, a), v(xa, b), v(xb, b), v(xb, a)], col, mt); } } };
    const PNT = [1, 1, 1], PM = [.26, .35, 0, 1], CF = [.022, .022, .025], CM = [.32, .25, 0, 0];
    if (sp.wing === 'wing') { wingBar(1.10, L / 2 - .17, .80, .28, .045, CF, CM); for (const s of [-1, 1]) { g.box(ID, s * .80, 1.10, L / 2 - .18, .012, .10, .27, CF, CM); g.box({ at: (x, y, z) => [s * .44 + x, y, z + (1 - y) * .15] }, 0, 1.0, L / 2 - .19, .022, .24, .12, CF, CM); } }
    if (sp.wing === 'big') { wingBar(1.17, L / 2 - .15, .86, .34, .040, CF, CM); for (const s of [-1, 1]) { g.box(ID, s * .86, 1.15, L / 2 - .16, .014, .11, .30, CF, CM); g.box({ at: (x, y, z) => [s * .40 + x, y, z + (1 - y) * .25] }, 0, 1.02, L / 2 - .20, .035, .30, .16, [.045, .045, .05], [.30, .55, 0, 0]); } wingBar(.905, L / 2 - .06, .72, .16, .02, PNT, PM); }
    if (sp.wing === 'lip') wingBar(top(.985) + .028, L / 2 - .075, w(1) * .78, .15, .018, CF, CM); if (sp.wing === 'duck') wingBar(top(.98) + .035, L / 2 - .07, w(1) * .88, .17, .028, CF, CM); if (sp.wing === 'roof') wingBar(sp.cab.roof - .035, Z(sp.cab.b) - .34, .62, .26, .026, PNT, PM);
    if (sp.rails) for (const s of [-1, 1]) g.tube([s * .60, sp.cab.roof - .015, Z(.44)], [s * .60, sp.cab.roof - .03, Z(.84)], .017, .017, 8, MET, [.25, .9, 0, 0]);
    if (sp.hoodScoop) g.box({ at: (x, y, z) => [x * (1 - (z + .25) * .12), top(.22) + .012 + y + (z > 0 ? .012 : 0), Z(.225) + z] }, 0, .012, 0, .40, .05, .56, [.03, .03, .033], [.4, .1, 0, 0]);
  }

  /* Soft dark patch where a car meets the road */
  function shadeMat() { return G.mat(new T.MeshBasicMaterial({ map: G.tex.shade, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { key: 'glow', defines: { HAZE_FADE: 1 } }); }

  /* ---------- the player's car ---------- */
  class Car {
    constructor(spec, paint) {
      this.spec = spec; const sp = this.sp = norm(spec.id, spec.L, spec.W, spec.wb), L = spec.L, sh = sheet(L, sp.H, spec.W), P = new Paint(sh, G.Q.name === 'low' ? 1024 : 2048); paintCar(P, sp, L); this.maps = mapsOf(P);
      this.root = new T.Group(); this.body = new T.Group(); this.root.add(this.body); this.live = !!G.Q.cube;
      this.geo = bodyGeo(sp, L, sh, 92, 44); this.mat = bodyMat(this.maps, sp, L, false, this.live); this.shell = new T.Mesh(this.geo, this.mat); this.shell.castShadow = true; this.shell.receiveShadow = true; this.shell.customDepthMaterial = this.depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });   // its own, or the shared one would bring a discarded paint sheet back to life
      this.body.add(this.shell);
      const g = new Geo(); parts(sp, L, g, true); this.pmat = G.partMat(false); this.bits = new T.Mesh(g.build(), this.pmat); this.bits.castShadow = false; this.bits.receiveShadow = true; this.body.add(this.bits);
      const wg = this.wg = wheel(sp.R, sp.tw, sp.rim, true).build(), cg = this.cg = (() => { const q = new Geo(), rr = sp.R * .70; for (let i = 0; i < 5; i++) { const a = -.45 + i * .22; q.box({ at: (x, y, z) => { const r = rr * .68 + y; return [x, Math.cos(a + 1.1) * r - Math.sin(a + 1.1) * z, Math.sin(a + 1.1) * r + Math.cos(a + 1.1) * z]; } }, sp.tw * .10, 0, 0, .075, rr * .26, .055, [.75, .06, .03], [.35, .2, 0, 0]); } return q.build(); })();
      this.wheels = []; const tx = spec.W / 2 - sp.tw / 2 - .012; for (const [z, s] of [[-L / 2 + sp.fo, -1], [-L / 2 + sp.fo, 1], [-L / 2 + sp.fo + sp.wbv, -1], [-L / 2 + sp.fo + sp.wbv, 1]]) { const hub = new T.Group(), spin = new T.Mesh(wg, this.pmat), cal = new T.Mesh(cg, this.pmat); hub.position.set(s * tx, sp.R, z); if (s < 0) { hub.userData.flip = Math.PI; } spin.castShadow = false; cal.receiveShadow = spin.receiveShadow = true; const st = new T.Group(); st.rotation.y = s < 0 ? Math.PI : 0; st.add(spin, cal); hub.add(st); this.root.add(hub); this.wheels.push({ hub, spin, s, y: sp.R }); }
      const pc = G.tex.canvas(512, 128), c2 = pc.getContext('2d'); c2.fillStyle = '#f4f4ef'; c2.fillRect(0, 0, 512, 128); c2.strokeStyle = '#111'; c2.lineWidth = 6; c2.strokeRect(6, 6, 500, 116); c2.fillStyle = '#0c2f8a'; c2.fillRect(12, 12, 40, 104); c2.fillStyle = '#111'; c2.font = '900 64px ' + G.tex.FONT; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillText('NH 01 ' + spec.name.slice(0, 2).toUpperCase() + ' 27', 278, 70);
      this.plateT = G.tex.fromCanvas(pc, true); this.plateM = G.mat(new T.MeshStandardMaterial({ map: this.plateT, roughness: .5 }), { key: 'plate', defines: { SELF: 1 }, fEmit: 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .18;' }); const top = curve(sp.top), bot = curve(sp.bot), py = lerp(bot(1), top(1), sp.mid ? .20 : .48), plate = this.plate = new T.Mesh(new T.PlaneGeometry(.46, .115), this.plateM); this.body.add(plate); plate.position.set(0, py, this.surface(py) + .012); plate.rotation.x = sp.rake[1] * -.6;
      this.shade = new T.Mesh(new T.PlaneGeometry(spec.W * 1.55, L * 1.28).rotateX(-Math.PI / 2), shadeMat()); this.shade.position.y = .018; this.shade.renderOrder = 2; this.root.add(this.shade);
      this.color = new T.Color(); this.setPaint(paint || spec.color); this.save = this.geo.attributes.position.array.slice(); this.saveN = this.geo.attributes.normal.array.slice(); this.radius = Math.hypot(L, spec.W) / 2; if (this.live) this.mat.userData.u.uLive.value = null;
    }
    surface(y) { const p = this.geo.attributes.position; let z = 0; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < .22 && Math.abs(p.getY(i) - y) < .09 && p.getZ(i) > z) z = p.getZ(i); return z; }
    setPaint(c) { this.paint = c; this.color.set(c); this.mat.color.copy(this.color); this.pmat.userData.u.uTint.value.copy(this.color); }
    setLive(cube) { if (this.live && cube) this.mat.userData.u.uLive.value = cube.texture; }
    light(brake, tun, blink) { const a = this.mat.userData.u.uS.value, b = this.pmat.userData.u.uS.value; a.set(0, brake, blink || 0, tun); b.copy(a); }
    /* Push panels in around a hit at local point (x, y, z), then rebuild smooth normals */
    dent(x, y, z, depth, r) {
      const p = this.geo.attributes.position, a = p.array, n = this.geo.attributes.normal, W = this.geo.userData.weld, l = Math.hypot(x, z) || 1, dx = -x / l, dz = -z / l; let hit = false;
      for (let i = 0; i < p.count; i++) { const k = i * 3, q = Math.hypot(a[k] - x, (a[k + 1] - y) * .8, a[k + 2] - z); if (q > r) continue; hit = true; const f = Math.pow(1 - q / r, 1.5) * depth, j = 1 + G.noise(a[k] * 7 + a[k + 1] * 3, a[k + 2] * 7) * 1.1, off = Math.hypot(a[k] - this.save[k], a[k + 2] - this.save[k + 2]); if (off > .30) continue; a[k] += dx * f * j; a[k + 2] += dz * f * j; a[k + 1] += G.noise(a[k] * 9, a[k + 2] * 9) * f * .5; }
      if (!hit) return; const N = new Float32Array(this.geo.userData.count * 3); for (let i = 0; i < W.length; i += 3) { const A = i * 3, ux = a[A + 3] - a[A], uy = a[A + 4] - a[A + 1], uz = a[A + 5] - a[A + 2], vx = a[A + 6] - a[A], vy = a[A + 7] - a[A + 1], vz = a[A + 8] - a[A + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (let q = 0; q < 3; q++) { const w = W[i + q] * 3; N[w] += nx; N[w + 1] += ny; N[w + 2] += nz; } }
      for (let i = 0; i < W.length; i++) { const w = W[i] * 3, m = Math.hypot(N[w], N[w + 1], N[w + 2]) || 1; n.setXYZ(i, N[w] / m, N[w + 1] / m, N[w + 2] / m); } p.needsUpdate = n.needsUpdate = true;
    }
    repair() { this.geo.attributes.position.array.set(this.save); this.geo.attributes.normal.array.set(this.saveN); this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true; this.mat.userData.u.uHurt.value = 0; }
    dispose() { this.root.removeFromParent(); this.geo.dispose(); this.bits.geometry.dispose(); this.wg.dispose(); this.cg.dispose(); this.mat.dispose(); this.depth.dispose(); this.pmat.dispose(); this.plateT.dispose(); this.plateM.dispose(); this.plate.geometry.dispose(); this.shade.geometry.dispose(); this.shade.material.dispose(); for (const k in this.maps) this.maps[k].dispose(); }
  }

  /* ---------- traffic models: one instanced mesh per type and detail level ---------- */
  function bikeGeo() {
    const g = new Geo(); g.w = []; const R = .31, S = (x, y, z, a, b, c, col, m, rx) => add3(g, new T.SphereGeometry(1, 12, 9), M4(x, y, z, rx || 0, 0, 0, a, b, c), col, m), tube = (a, b, r0, r1, c, m) => { const n = g.p.length / 3; g.tube(a, b, r0, r1, 8, c, m); while (g.w.length < g.p.length) g.w.push(0, 0, 0); void n; };
    for (const z of [-.68, .66]) { add3(g, new T.TorusGeometry(R - .05, .055, 8, 20), M4(0, R, z, 0, Math.PI / 2, 0), RUB, [.9, 0, 0, 0], [R, z, 1]); for (let i = 0; i < 5; i++) add3(g, new T.BoxGeometry(.03, R * 1.6, .025), M4(0, R, z, i * .628, 0, 0), RIMC, [.3, .9, 0, 0], [R, z, 1]); }
    const P = [1, 1, 1], pm = [.25, .3, 0, 1], K = [.03, .03, .035], jk = [.05, .055, .07]; S(0, .78, -.16, .17, .16, .34, P, pm); S(0, .80, .42, .13, .09, .34, K, [.6, 0, 0, 0]); S(0, .86, .74, .10, .07, .20, P, pm, .3); S(0, .52, 0, .17, .19, .30, [.2, .2, .21], [.4, .7, 0, 0]); S(0, .92, -.56, .15, .20, .17, P, pm, -.4); tube([.09, .85, -.50], [.09, .31, -.70], .03, .03, MET, [.3, .9, 0, 0]); tube([-.09, .85, -.50], [-.09, .31, -.70], .03, .03, MET, [.3, .9, 0, 0]); tube([.12, .32, .1], [.15, .46, .85], .035, .05, MET, [.25, .9, 0, 0]);
    tube([-.34, 1.02, -.42], [.34, 1.02, -.42], .017, .017, K, [.5, 0, 0, 0]); S(0, 1.12, .16, .20, .31, .16, jk, [.8, 0, 0, 0], .42); S(0, 1.50, -.06, .135, .15, .165, [.85, .85, .87], [.12, .1, 0, 0]); S(0, 1.50, -.16, .10, .07, .09, [.02, .02, .025], [.05, 0, 0, 0]); for (const s of [-1, 1]) { tube([s * .19, 1.30, .04], [s * .27, 1.12, -.22], .065, .05, jk, [.8, 0, 0, 0]); tube([s * .27, 1.12, -.22], [s * .30, 1.03, -.42], .05, .04, jk, [.8, 0, 0, 0]); tube([s * .12, .88, .28], [s * .19, .72, -.10], .09, .07, [.04, .05, .09], [.9, 0, 0, 0]); tube([s * .19, .72, -.10], [s * .16, .36, .16], .06, .05, [.04, .05, .09], [.9, 0, 0, 0]); for (const [[a, b, c, d], z] of [[TURN.bike[0], .84], [TURN.bike[1], -.52]]) { add3(g, new T.BoxGeometry(b - a, d - c, .06), M4(s * (a + b) / 2, (c + d) / 2, z), [.55, .13, .006], [.2, 0, 0, s < 0 ? 2 : 3]); add3(g, new T.BoxGeometry(a, .02, .02), M4(s * a / 2, (c + d) / 2, z), K, [.6, 0, 0, 0]); } }
    add3(g, new T.BoxGeometry(.14, .05, .03), M4(0, .87, .93), [.9, .03, .02], [.2, 0, 1.6, 0]); add3(g, new T.SphereGeometry(.075, 12, 8), M4(0, .90, -.72, 0, 0, 0, 1, .8, .5), [1, .96, .9], [.1, 0, 2.2, 0]); while (g.w.length < g.p.length) g.w.push(0, 0, 0); return g;
  }
  class Fleet {
    constructor(scene) {
      this.scene = scene; this.sets = {}; this.pm = G.partMat(true); this.depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); const n = 26, low = G.Q.name === 'low';
      for (const id of G.TYPE_IDS) {
        const TT = G.TYPES[id], set = this.sets[id] = { hi: [], lo: [] };
        if (id === 'bike') { const g = bikeGeo(), b = g.build(); b.setAttribute('aW', new T.Float32BufferAttribute(g.w, 3)); set.hi.push(this.inst(b, this.pm, n)); set.lo = set.hi; set.one = true; continue; }
        const sp = norm(id, TT.L, TT.W); sp.turn = TURN[id]; const sh = sheet(sp.L, sp.H, sp.W, sp.truck || sp.bus), P = new Paint(sh, id === 'truck' || id === 'bus' ? 1024 : low ? 512 : 1024); paintCar(P, sp, sp.L); const mp = mapsOf(P, true), mat = bodyMat(mp, sp, sp.L, true, false); mat.bumpScale = .8; set.maps = mp; set.mat = mat; set.sp = sp;
        for (const [k, a, b] of [['hi', low ? 30 : 44, low ? 14 : 20], ['lo', 18, 9]]) {
          const bg = bodyGeo(sp, sp.L, sh, a, b), g = new Geo(); g.w = []; parts(sp, sp.L, g, false); while (g.w.length < g.p.length) g.w.push(0, 0, 0);
          const zf = -sp.L / 2 + sp.fo, zr = zf + sp.wbv, tx = sp.W / 2 - sp.tw / 2 - .015, wz = id === 'truck' ? [zf, zr, zr - 1.25] : [zf, zr]; if (k === 'hi') for (const z of wz) for (const s of [-1, 1]) { const w = wheel(sp.R, sp.tw, sp.rim, false), base = g.p.length / 3; for (let i = 0; i < w.p.length; i += 3) { g.p.push(w.p[i] * s + s * tx, w.p[i + 1] + sp.R, w.p[i + 2] + z); g.n.push(w.n[i] * s, w.n[i + 1], w.n[i + 2]); g.c.push(w.c[i], w.c[i + 1], w.c[i + 2]); g.w.push(sp.R, z, 1); } g.m.push(...w.m); for (const q of w.i) g.i.push(q + base); }
          else for (const z of wz) for (const s of [-1, 1]) { const base = g.p.length; add3(g, new T.CylinderGeometry(sp.R, sp.R, sp.tw, 12), M4(s * tx, sp.R, z, 0, 0, Math.PI / 2), RUB, [.9, 0, 0, 0]); add3(g, new T.CylinderGeometry(sp.R * .66, sp.R * .66, .02, 10), M4(s * (tx + sp.tw / 2), sp.R, z, 0, 0, Math.PI / 2), RIMC, [.35, .8, 0, 0]); void base; }
          const pg = g.build(); pg.setAttribute('aW', new T.Float32BufferAttribute(g.w, 3)); const pair = [this.inst(bg, mat, n), this.inst(pg, this.pm, n)]; if (k === 'lo') { for (const m of pair) m.castShadow = false; if (id === 'truck' || id === 'bus') pair[0].castShadow = true; } else pair[1].castShadow = false; set[k].push(...pair);
        }
      }
      // Night glow: a soft sprite over each lamp and a pool of light on the road
      const q = new T.PlaneGeometry(1, 1); this.glow = new T.InstancedMesh(q, G.mat(new T.MeshBasicMaterial({ map: G.tex.glow, blending: T.AdditiveBlending, transparent: true, depthWrite: false }), { key: 'glow', defines: { HAZE_FADE: 1 } }), 200); const q2 = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.pool = new T.InstancedMesh(q2, G.mat(new T.MeshBasicMaterial({ map: G.tex.glow, blending: T.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { key: 'glow', defines: { HAZE_FADE: 1 } }), 100);
      // A lit indicator gets a glare that covers what is behind it, so it still reads as amber on a white van in full sun or in your headlights
      this.turn = new T.InstancedMesh(q, G.mat(new T.MeshBasicMaterial({ map: G.tex.lamp, transparent: true, depthWrite: false }), { key: 'glow', defines: { HAZE_FADE: 1 } }), 96);
      this.shade = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadeMat(), 46); this.shade.renderOrder = 2;
      for (const m of [this.glow, this.pool, this.turn, this.shade]) { m.frustumCulled = false; m.count = 0; if (m !== this.shade) m.renderOrder = 20; m.setColorAt(0, new T.Color(1, 1, 1)); scene.add(m); }
    }
    inst(g, m, n) { const o = new T.InstancedMesh(g, m, n), a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute('iS', a); o.instanceMatrix.setUsage(T.DynamicDrawUsage); o.setColorAt(0, new T.Color(1, 1, 1)); o.castShadow = true; o.customDepthMaterial = this.depth; o.receiveShadow = true; o.frustumCulled = false; o.count = 0; o.userData.s = a; this.scene.add(o); return o; }
    update(list, path, org, cam, expo) {
      for (const k in this.sets) { const s = this.sets[k]; s.nh = s.nl = 0; } const night = G.U.uLamp.value, pt = {}, at = {}; let ng = 0, np = 0, ns = 0, nt = 0; const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
      for (const o of list) {
        if (!o.on) continue; path.at(o.s, at); path.point(o.s, o.d, 0, pt); const x = pt.x - org.x, y = pt.y - org.y + (o.hop || 0), z = pt.z - org.z, s = this.sets[o.type], dist = Math.hypot(x - cx, z - cz), hi = s.one || dist < 62, back = o.dir < 0 && !o.hit ? Math.PI : 0, th = at.th + o.psi + back;
        _e.set(Math.atan(at.g) * (back ? -1 : 1), -th, o.dir > 0 && o.type === 'bike' ? -o.psi * 4 : 0, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); if (o.roll) { _q.multiply(_qr.setFromAxisAngle(_ax, -o.roll)); _p.y += o.H / 2; _p.sub(_s.set(0, o.H / 2, 0).applyQuaternion(_q)); } _m.compose(_p, _q, o.size > 1 ? _s.set(o.size, o.size, o.size) : _s1); const i = hi ? s.nh++ : s.nl++, set = hi ? s.hi : s.lo; if (i >= 26) { if (hi) s.nh--; else s.nl--; continue; }
        const tun = path.tunnelAt(o.s), P = PAL[Math.floor(o.color * PAL.length) % PAL.length]; _c.set(o.type === 'truck' ? TRK[Math.floor(o.color * 5)] : o.type === 'bus' ? BUS[Math.floor(o.color * 4)] : P); if (o.dead) _c.setRGB(.012, .011, .011); else if (o.foe === 'boss') _c.setRGB(.20, .003, .003); else if (o.foe) _c.setRGB(.62, .004, .004);   // burnt out, or out to get you
        for (const m of set) { m.setMatrixAt(i, _m); m.setColorAt(i, _c); m.userData.s.setXYZW(i, o.spin % 6.28318, o.brake, o.lamp, tun); }
        if (o.lamp && nt < 95 && dist < 180) {
          const front = (cx - x) * Math.sin(th) - (cz - z) * Math.cos(th) > 0, [a, b, c, d] = TURN[o.type][front ? 1 : 0], k = .45 / Math.max(dist, 1), sz = (.62 + dist * .021) * (1 + .5 * night) * sat((180 - dist) / 50);   // drawn a little nearer, clear of the bodywork; grows with distance so it can be seen from far behind
          _mt.copy(_m); for (const sd of o.lamp === 2 ? [-1, 1] : [o.lamp]) { _p.set(sd * (a + b) / 2, (c + d) / 2, front ? -o.hl : o.hl).applyMatrix4(_mt); _p.lerp(cam.position, k); _m.compose(_p, cam.quaternion, _s.set(sz, sz, sz)); this.turn.setMatrixAt(nt, _m); this.turn.setColorAt(nt++, _c.setRGB(5, 1.05, .05).multiplyScalar(1 / expo)); }
        }
        if (dist < 220 && ns < 46) { _m.compose(_p.set(x, y + .02 - (o.hop || 0), z), _q.setFromEuler(_e), _s.set(o.hw * 3.1, 1, o.hl * 2.45)); this.shade.setMatrixAt(ns++, _m); }
        const lit = Math.max(night, tun); if (lit > .05 && !o.dead && ng < 196) {
          const T0 = G.TYPES[o.type], fx = Math.sin(th), fz = -Math.cos(th), rx = Math.cos(th), rz = Math.sin(th), front = (cx - x) * fx + (cz - z) * fz > 0, off = (front ? 1 : -1) * (o.hl + .06), hy = o.type === 'truck' ? .97 : o.type === 'bus' ? (front ? .86 : 1.15) : o.type === 'van' ? .85 : o.type === 'suv' ? .82 : .68, hx = o.type === 'bike' ? 0 : T0.W * .38;
          for (const sd of o.type === 'bike' ? [0] : [-1, 1]) { const sz = (front ? .75 : .42 + o.brake * .5) * (1 + dist * .013); _m.compose(_p.set(x + fx * off + rx * hx * sd, y + hy, z + fz * off + rz * hx * sd), cam.quaternion, _s.set(sz, sz, sz)); this.glow.setMatrixAt(ng, _m); if (front) _c.setRGB(1, .93, .82).multiplyScalar(lit * 1.5); else _c.setRGB(1, .05, .02).multiplyScalar(lit * (.65 + o.brake * 2.2)); this.glow.setColorAt(ng++, _c); }
          if (np < 98 && dist < 260) { const f = o.hl + 8.5; _q.setFromEuler(_e); _m.compose(_p.set(x + fx * f, y + .035 + at.g * f * 0, z + fz * f), _q, _s.set(6.5, 1, 19)); this.pool.setMatrixAt(np, _m); _c.setRGB(.34, .30, .24).multiplyScalar(lit); this.pool.setColorAt(np++, _c); _m.compose(_p.set(x - fx * (o.hl + 1.6), y + .035, z - fz * (o.hl + 1.6)), _q, _s.set(4, 1, 4.5)); this.pool.setMatrixAt(np, _m); _c.setRGB(.17, .008, .003).multiplyScalar(lit * (1 + o.brake * 3)); this.pool.setColorAt(np++, _c); }
        }
      }
      for (const k in this.sets) { const s = this.sets[k]; const up = (set, n) => { for (const m of set) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = m.userData.s.needsUpdate = true; } } }; up(s.hi, s.nh); if (!s.one) up(s.lo, s.nl); }
      this.shade.count = ns; this.shade.visible = ns > 0; this.shade.instanceMatrix.needsUpdate = true; this.turn.count = nt; this.turn.visible = nt > 0; if (nt) this.turn.instanceMatrix.needsUpdate = this.turn.instanceColor.needsUpdate = true; this.glow.count = ng; this.pool.count = np; this.glow.visible = ng > 0; this.pool.visible = np > 0; if (ng) this.glow.instanceMatrix.needsUpdate = this.glow.instanceColor.needsUpdate = true; if (np) this.pool.instanceMatrix.needsUpdate = this.pool.instanceColor.needsUpdate = true;
    }
    dispose() { for (const m of [...this.meshes, this.glow, this.pool, this.turn, this.shade]) { m.removeFromParent(); m.geometry.dispose(); m.dispose(); } for (const k in this.sets) { const s = this.sets[k]; if (s.mat) s.mat.dispose(); for (const j in s.maps || {}) s.maps[j].dispose(); } this.pm.dispose(); this.depth.dispose(); this.glow.material.dispose(); this.pool.material.dispose(); this.turn.material.dispose(); this.shade.material.dispose(); }
    get meshes() { const a = []; for (const k in this.sets) a.push(...this.sets[k].hi, ...(this.sets[k].one ? [] : this.sets[k].lo)); return a; }
  }
  const PAL = ['#e9ebec', '#e9ebec', '#b9bec3', '#8b9197', '#3b4046', '#121417', '#8f1318', '#17386e', '#c8ccd0', '#5a6b4e', '#a8842c', '#6b1f2a', '#2b5f86', '#d9d4c8'], TRK = ['#c8541c', '#1f5fa8', '#b8961f', '#8a1c1c', '#23704a'], BUS = ['#e6e8ea', '#2f6fb0', '#c43a2a', '#e0b030'];
  const _e = new T.Euler(), _q = new T.Quaternion(), _qr = new T.Quaternion(), _ax = new T.Vector3(0, 0, 1), _m = new T.Matrix4(), _mt = new T.Matrix4(), _p = new T.Vector3(), _s = new T.Vector3(), _s1 = new T.Vector3(1, 1, 1), _c = new T.Color();
  G.PAINTS = ['#d3202a', '#e88a12', '#f2c200', '#1f7a43', '#1f4a37', '#0d3f8f', '#2aa0d8', '#5b2a86', '#e9ebec', '#9aa1a8', '#3b4046', '#15181d'];
  G.Car = Car; G.Fleet = Fleet; G.SHAPES = SHAPES; void clamp;
})(window);
