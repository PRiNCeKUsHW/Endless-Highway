/* The endless road: centre line, hills, and what surrounds it (tunnels, bridges, towns, rivers).
   Positions are (s, d): s = metres along the road, d = metres right of the median. */
(function (root) {
  'use strict';
  const G = root.G, { lerp, smooth, sat } = G;

  G.ROAD = {
    lanes: [-4.4, -8.0, -11.6],          // our lanes: fast, middle, slow (traffic keeps left)
    laneW: 3.6, inner: -2.6, outer: -13.4, median: 0.42, rail: -16.5, half: 17, lampGap: 40
  };
  const DS = 4;
  G.CHUNK = 160;

  // amp: mountain height, start: where slopes begin, roll: small hills, trees: density, town: buildings
  const BIOMES = {
    forest: { amp: 520, start: 70, roll: 9, trees: 1, town: 0, bluff: 0 },
    alpine: { amp: 760, start: 45, roll: 14, trees: 0.6, town: 0, bluff: 0 },
    meadow: { amp: 430, start: 190, roll: 6, trees: 0.28, town: 0, bluff: 0 },
    town: { amp: 460, start: 230, roll: 1.5, trees: 0.3, town: 1, bluff: 0 },
    river: { amp: 560, start: 170, roll: 5, trees: 0.8, town: 0, bluff: 0, river: 1 },
    falls: { amp: 620, start: 110, roll: 6, trees: 0.9, town: 0, bluff: 1 }
  };
  const KEYS = ['amp', 'start', 'roll', 'trees', 'town', 'bluff'];

  class Path {
    constructor(seed) {
      this.r = G.rng(seed);
      this.smp = []; this.base = 0;                 // samples; index 0 is sample number `base`
      this.zones = []; this.feats = [];
      this.zoneEnd = 0; this.sinceFeat = 0;
      this.seg = null; this.last = { x: 0, y: 0, z: 0, th: 0, k: 0, g: 0 };
      this.addZone('forest', 700);
      this.extend(400);
    }
    addZone(kind, len) {
      const z = { kind, a: this.zoneEnd, b: this.zoneEnd + len, p: BIOMES[kind], side: this.r.chance(0.5) ? 1 : -1, ph: this.r() * 9 };
      if (kind === 'falls') { z.fall = z.a + len / 2; z.pool = 70 + 10 * G.noise(z.fall * 0.03, 3.3); }
      this.zones.push(z); this.zoneEnd = z.b; this.sinceFeat += len;
    }
    planZones() {
      const r = this.r, prev = this.zones[this.zones.length - 1].kind;
      let kind; do { kind = r.pick(['forest', 'forest', 'alpine', 'meadow', 'town', 'town', 'river', 'falls']); } while (kind === prev);
      const len = Math.round((kind === 'falls' ? r.range(420, 560) : r.range(650, 1250)) / 8) * 8;
      const start = this.zoneEnd;
      this.addZone(kind, len);
      if (this.sinceFeat > 1300) {
        // A tunnel or bridge sits on the border between two zones
        const n = this.feats.length, last = n ? this.feats[n - 1].kind : 'bridge';
        const type = r.chance(0.75) ? (last === 'bridge' ? 'tunnel' : 'bridge') : last;
        const L = Math.round((type === 'tunnel' ? r.range(260, 460) : r.range(300, 400)) / 16) * 16;
        const a = Math.round((start + 40) / 8) * 8;
        this.feats.push({ kind: type, a, b: a + L, depth: r.range(38, 52), ph: r() * 6, id: n });
        this.sinceFeat = 0;
      }
    }
    extend(sEnd) {
      const r = this.r;
      while ((this.base + this.smp.length) * DS < sEnd + 8) {
        const s = (this.base + this.smp.length) * DS, L = this.last;
        while (this.zoneEnd < s + 1800) this.planZones();
        this.smp.push({ x: L.x, y: L.y, z: L.z, th: L.th, k: L.k, g: L.g });
        if (!this.seg || s >= this.seg.end) {
          const f = this.feats.find(f => s < f.b + 20 && s > f.a - 160);
          let k = 0, len = r.range(140, 380);
          if (f) len = Math.max(24, f.b + 20 - s);
          else if (s > 300 && r.chance(0.78)) {
            k = 1 / r.range(560, 1500);
            const dir = Math.abs(L.th) > 0.22 ? -Math.sign(L.th) : (r.chance(0.5) ? 1 : -1);
            k *= dir; len = Math.min(len, 0.5 / Math.abs(k));
          }
          let g = r.range(-0.035, 0.035) - L.y * 0.0006;
          if (f) g *= 0.3;
          if (s < 200) g = 0;
          this.seg = { end: s + len, k, g: G.clamp(g, -0.045, 0.045) };
        }
        // Ease curvature and slope so the wheel never has to jump
        L.k = G.approach(L.k, this.seg.k, 0.0000135 * DS);
        L.g = G.approach(L.g, this.seg.g, 0.00028 * DS);
        const thm = L.th + L.k * DS * 0.5;
        L.x += Math.sin(thm) * DS; L.z -= Math.cos(thm) * DS; L.y += L.g * DS; L.th += L.k * DS;
      }
    }
    trim(sMin) {
      const n = Math.floor(sMin / DS) - this.base;
      if (n > 200) { this.smp.splice(0, n); this.base += n; }
      while (this.zones.length > 2 && this.zones[1].b < sMin - 600) this.zones.shift();
      while (this.feats.length > 1 && this.feats[0].b < sMin - 600) this.feats.shift();
    }
    at(s, out) {
      out = out || {};
      if (s > (this.base + this.smp.length - 3) * DS) this.extend(s + 200);
      const f = Math.max(0, s / DS - this.base), i = Math.min(Math.floor(f), this.smp.length - 2), t = f - i;
      const a = this.smp[i], b = this.smp[i + 1];
      out.x = lerp(a.x, b.x, t); out.y = lerp(a.y, b.y, t); out.z = lerp(a.z, b.z, t);
      out.th = lerp(a.th, b.th, t); out.k = lerp(a.k, b.k, t); out.g = lerp(a.g, b.g, t);
      return out;
    }
    /* World point. Beyond 60 m sideways it runs along world X, so ground rows never cross on bends. */
    point(s, d, h, out) {
      const p = this.at(s, _p), c = Math.cos(p.th), sn = Math.sin(p.th), n = G.clamp(d, -60, 60), e = d - n;
      out.x = p.x + c * n + e; out.z = p.z + sn * n; out.y = p.y + h;
      return out;
    }
    feat(s, pad) { pad = pad || 0; for (const f of this.feats) if (s >= f.a - pad && s <= f.b + pad) return f; return null; }
    tunnelAt(s) { const f = this.feat(s); return f && f.kind === 'tunnel' ? sat(Math.min(s - f.a, f.b - s) / 14) : 0; }
    zoneAt(s) { for (const z of this.zones) if (s < z.b) return z; return this.zones[this.zones.length - 1]; }
    env(s, out) {
      out = out || {};
      while (this.zoneEnd < s + 200) this.planZones();
      let i = 0; while (i < this.zones.length - 1 && s >= this.zones[i].b) i++;
      const z = this.zones[i], n = this.zones[i + 1], q = this.zones[i - 1];
      const tn = n ? smooth(z.b - 110, z.b + 110, s) : 0, tp = q ? 1 - smooth(z.a - 110, z.a + 110, s) : 0;
      for (const k of KEYS) out[k] = lerp(lerp(z.p[k], n ? n.p[k] : 0, tn), q ? q.p[k] : 0, tp);
      out.river = z.p.river ? smooth(z.a + 30, z.a + 170, s) * (1 - smooth(z.b - 170, z.b - 30, s)) : 0;
      out.side = z.side; out.zone = z; out.lit = z.kind === 'town' ? 1 : 0;
      const f = this.feat(s, 90); out.feat = f;
      if (f && f.kind === 'bridge' && s > f.a - 60 && s < f.b + 60) out.lit = 1;
      return out;
    }
    /* Ground height relative to the road at this s. wx, wz are world coordinates for the noise. */
    ground(s, d, wx, wz, e, detail) {
      const a = Math.abs(d), sd = Math.sign(d);
      const near = smooth(17, 70, a);
      let h = -0.35 - 1.1 * smooth(17, 22, a) + near * e.roll * (G.fbm(wx * 0.011, wz * 0.011, 3) + 0.25);
      let start = e.start, amp = e.amp, edge = 0, mound = 0, dip = 0;
      const f = e.feat;
      if (f && f.kind === 'tunnel') {
        const inn = smooth(f.a - 75, f.a - 1, s) * (1 - smooth(f.b + 1, f.b + 75, s));
        edge = 13.6 * inn; start = lerp(start, 16, inn); amp = lerp(amp, amp * 1.15, inn);
        const mid = Math.min(s - f.a, f.b - s);
        mound = mid > 0 ? 34 * smooth(0, 120, mid) * (1 - smooth(0, 240, a)) : 0;
        h = lerp(h, near * 5 * G.fbm(wx * 0.02, wz * 0.02, 3), inn);
      }
      const m = smooth(start, start + 1150, a);
      if (m > 0) {
        const lo = G.fbm(wx * 0.0011 + 5, wz * 0.0011, 2);
        const rg = G.ridged(wx * 0.00165, wz * 0.00165, detail || 5);
        h += amp * Math.pow(m, 0.8) * sat(0.12 + rg * 1.05 + lo * 0.7) + 24 * smooth(start, start + 120, a) * rg;
      }
      if (e.bluff > 0 && e.zone.fall !== undefined && sd === e.zone.side) {
        const w = Math.exp(-Math.pow((s - e.zone.fall) / 120, 2));
        const rim = 74 + 10 * G.noise(s * 0.03, 3.3) + 26 * smooth(8, 60, Math.abs(s - e.zone.fall));
        h += 62 * w * smooth(rim, rim + 20, a) * (1 + 0.16 * G.noise(wx * 0.05, wz * 0.05));
        h -= 3.4 * (1 - smooth(9, 19, Math.hypot(s - e.zone.fall, a - e.zone.pool)));   // the bowl the falls have cut
      }
      if (e.river > 0 && sd === e.side) {
        const c = 92 + 14 * Math.sin(s * 0.011 + e.zone.ph), w = 1 - smooth(20, 52, Math.abs(a - c));
        dip = w * e.river; h = lerp(h, -11 + 0.8 * G.noise(wx * 0.05, wz * 0.05), dip);
      }
      if (f && f.kind === 'bridge') {
        const c = (f.a + f.b) / 2, u = Math.abs(s - c - 45 * Math.sin(d * 0.0045 + f.ph) * smooth(10, 160, a)), W = (f.b - f.a) / 2;
        const v = 1 - smooth(W * 0.3, W * 1.0, u);
        h = lerp(h, -f.depth + 3 * G.noise(wx * 0.03, wz * 0.03), v);
      }
      return h + edge + mound;
    }
    edge(s) {
      const f = this.feat(s, 90);
      if (!f || f.kind !== 'tunnel') return 0;
      return 13.6 * smooth(f.a - 75, f.a - 1, s) * (1 - smooth(f.b + 1, f.b + 75, s));
    }
  }
  const _p = {};
  G.Path = Path;
  G.DS = DS;
})(typeof window !== 'undefined' ? window : globalThis);
