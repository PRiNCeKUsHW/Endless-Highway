/* Traffic that keeps its distance, changes lanes with indicators, brakes for you, and can be hit. */
(function (root) {
  'use strict';
  const G = root.G, { clamp, lerp, sat } = G;

  // L, W, H metres; m kg; hp: how much gunfire it takes; v = usual km/h range; lanes it likes (0 fast .. 2 slow)
  G.TYPES = {
    sedan: { L: 4.6, W: 1.82, H: 1.45, m: 1450, hp: 90, v: [82, 122], lanes: [0, 1, 1, 2], w: 30 },
    hatch: { L: 4.0, W: 1.74, H: 1.52, m: 1150, hp: 75, v: [76, 112], lanes: [0, 1, 2], w: 24 },
    suv: { L: 4.7, W: 1.9, H: 1.78, m: 1950, hp: 125, v: [80, 120], lanes: [0, 1, 1, 2], w: 20 },
    van: { L: 5.3, W: 1.98, H: 2.25, m: 2300, hp: 140, v: [72, 98], lanes: [1, 2], w: 10 },
    bike: { L: 2.1, W: 0.78, H: 1.55, m: 260, hp: 30, v: [80, 125], lanes: [0, 1, 2], w: 9 },
    truck: { L: 9.6, W: 2.5, H: 3.7, m: 14000, hp: 420, v: [58, 76], lanes: [2, 2, 1], w: 13 },
    bus: { L: 11.4, W: 2.52, H: 3.2, m: 12500, hp: 380, v: [66, 88], lanes: [2, 1], w: 8 }
  };
  G.TYPE_IDS = Object.keys(G.TYPES);
  const WT = G.TYPE_IDS.reduce((a, k) => a + G.TYPES[k].w, 0);
  const MAX = 46;
  const FLASH = G.FLASH = 1.5, SIGNAL = 3 / FLASH;   // indicator flashes a second, and how long a driver signals before moving over: three flashes

  class Traffic {
    constructor(seed) { this.r = G.rng(seed || 1); this.list = []; this.events = []; for (let i = 0; i < MAX; i++) this.list.push({ on: false, id: i }); this.level = 0; this.t = 0; }
    clear() { for (const o of this.list) o.on = false; this.events.length = 0; }
    pickType(heavy) { let x = this.r() * WT; for (const k of G.TYPE_IDS) { x -= G.TYPES[k].w; if (x < 0) return k; } return 'sedan'; }
    spawn(dir, s, lane, type) {
      const o = this.list.find(o => !o.on); if (!o) return null;
      type = type || this.pickType(); const T = G.TYPES[type], R = G.ROAD, r = this.r;
      if (lane === undefined) lane = r.pick(T.lanes);
      const d = R.lanes[lane] * dir, hl = T.L / 2;
      for (const q of this.list) if (q.on && q.dir === dir && (Math.abs(q.d - d) < 2.4 || Math.abs(q.dTo - d) < 2.4) && Math.abs(q.s - s) < q.hl + hl + 16) return null;
      const v0 = r.range(T.v[0], T.v[1]) / 3.6 * [1.10, 1.0, 0.9][lane];
      Object.assign(o, { on: true, type, dir, lane, s, d, dFrom: d, dTo: d, lc: 0, blink: 0, lamp: 0, wait: 0, think: r() * 1.5, v: v0, v0, a: 0, psi: 0, hl, hw: T.W / 2, H: T.H, m: T.m,
        brake: 0, spin: r() * 6, hit: false, vs: 0, vd: 0, w: 0, hitT: 0, passed: s < (this.ps || 0), color: r(), near: 99, wob: r() * 9, uid: (this.uid = (this.uid || 0) + 1), honk: 0,
        hp: T.hp, hp0: T.hp, dead: false, foe: null, size: 1, hop: 0, hopV: 0, roll: 0, rollV: 0 });
      return o;
    }
    fill(ps, dens) { this.ps = ps; for (let i = 0; i < 40; i++) this.balance(ps, dens, true); }
    balance(ps, dens, first) {
      const n = this.list.reduce((a, o) => (o.on ? (o.dir > 0 ? a[0]++ : a[1]++) : 0, a), [0, 0]), r = this.r;
      if (n[0] < (dens < 0 ? 4 : Math.round(lerp(9, 27, dens)))) { const s = first ? ps + r.range(130, 640) : (r.chance(0.86) ? ps + r.range(560, 700) : ps - r.range(120, 170)); this.spawn(1, s); }
      if (n[1] < Math.round(lerp(8, 17, Math.max(0, dens)))) this.spawn(-1, first ? ps + r.range(-80, 660) : ps + r.range(620, 720));
    }
    update(dt, car, dens, opt) {
      const ps = car.s; this.ps = ps; this.t += dt; opt = opt || {};
      this.balance(ps, dens);
      const L = this.list, R = G.ROAD, aggr = Math.max(0, dens);
      for (const o of L) {
        if (!o.on) continue;
        if (o.s < ps - 190 || o.s > ps + 760) { o.on = false; continue; }
        if (o.hit) { this.slide(o, dt); this.lamps(o); continue; }
        if (o.foe) continue;   // driven by rivals.js
        // Follow the vehicle ahead (intelligent driver model)
        let gap = 1e3, lv = 0, lead = null;
        const see = q => {
          const g = (q.s - o.s) * o.dir - q.hl - o.hl;
          if (g > -4 && g < gap && (Math.abs(q.d - o.d) < q.hw + o.hw + 0.35 || (o.lc > 0 && Math.abs(q.d - o.dTo) < q.hw + o.hw + 0.3))) { gap = g; lv = q.hit ? Math.abs(q.vs) : q.v; lead = q; }
        };
        for (const q of L) if (q.on && q !== o && q.dir === o.dir) see(q);
        if (o.dir > 0 && car.alive !== false && Math.abs(car.s - o.s) < 160) see({ s: car.s, d: car.d, hl: car.hl, hw: car.hw, v: Math.max(0, car.vx), player: true });
        const v0 = o.v0 * (opt.slow || 1), am = o.m > 9000 ? 0.7 : 1.6, b = 2.4, g = Math.max(gap, 0.4);
        const sStar = 3 + Math.max(0, o.v * 1.15 + o.v * (o.v - lv) / (2 * Math.sqrt(am * b)));
        o.a = am * (1 - Math.pow(o.v / v0, 4) - (lead ? Math.pow(sStar / g, 2) : 0));
        o.a = clamp(o.a, o.m > 9000 ? -6 : -8.5, am);
        o.v = Math.max(0, o.v + o.a * dt);
        o.brake = G.damp(o.brake, o.a < -0.7 ? 1 : 0, 12, dt);
        // Change lane when stuck behind someone slower, after checking the gap
        o.think -= dt;
        if (o.lc === 0 && o.think < 0) {
          o.think = lerp(1.6, 0.6, aggr) * (0.6 + this.r());
          const slow = lead && lv < v0 * 0.93 && gap < 55 + o.v, drift = this.r() < 0.05 + 0.05 * aggr;
          if ((slow || drift) && o.wait <= 0) {
            const opts = [o.lane - 1, o.lane + 1].filter(l => l >= 0 && l < 3 && !(l === 0 && o.m > 9000));
            let best = null, bs = slow ? gap + 10 : 40;
            for (const l of opts) { const f = this.room(o, l, car, SIGNAL); if (f > bs) { bs = f; best = l; } }
            if (best !== null) { o.next = best; o.lc = 0.001; o.dFrom = o.d; o.dTo = R.lanes[best] * o.dir; o.blink = Math.sign(o.dTo - o.d); o.wait = 6; }
          }
        }
        o.wait -= dt;
        const pd = o.d;
        if (o.lc > 0) {
          const dur = lerp(3.0, 2.1, aggr); o.lc += dt;
          if (o.lc < SIGNAL) { if (this.room(o, o.next, car, SIGNAL - o.lc) < 0) { o.lc = 0; o.dTo = o.d; o.blink = 0; } }   // someone moved in: give up
          else { const t = sat((o.lc - SIGNAL) / dur); o.d = lerp(o.dFrom, o.dTo, t * t * (3 - 2 * t)); if (t >= 1) { o.lc = 0; o.lane = o.next; o.blink = 0; } }
        } else o.d = lerp(o.d, R.lanes[o.lane] * o.dir + Math.sin(this.t * 0.5 + o.wob) * 0.14, sat(dt * 0.8));
        o.psi = o.v > 1 ? clamp((o.d - pd) / dt / o.v, -0.2, 0.2) * o.dir : 0;
        const k = opt.k || 0; o.s += o.dir * o.v * dt / (1 - k * o.d); o.spin += o.v / 0.33 * dt;
        this.lamps(o); this.watch(o, car, dt);
      }
      this.carCar(dt);
    }
    /* Which indicators are lit at this moment, as the driver would say it: -1 left, 1 right, 2 both, 0 none */
    lamps(o) { o.lamp = o.blink && !o.dead && (o.hit ? o.hitT : o.lc) * FLASH % 1 < 0.5 ? (o.blink === 2 ? 2 : o.blink * o.dir) : 0; }
    /* Free road ahead in another lane, or -1 if there is no room for a car that will move over in "wait" seconds */
    room(o, lane, car, wait) {
      const d = G.ROAD.lanes[lane] * o.dir; let ahead = 200;
      const chk = q => {
        if (Math.abs(q.d - d) > 2.5 && !(q.lc > 0 && Math.abs(q.dTo - d) < 2.5)) return true;
        const g = (q.s - o.s) * o.dir, body = q.hl + o.hl;
        if (g > 0) { const free = g - body; if (free < 7 + Math.max(0, o.v - q.v) * (1.6 + wait)) return false; ahead = Math.min(ahead, free); }
        else if (-g - body < 6 + Math.max(0, q.v - o.v) * ((q.player ? 1.5 : 1.9) + wait)) return false;
        return true;
      };
      for (const q of this.list) if (q.on && q !== o && q.dir === o.dir && !chk(q)) return -1;
      if (o.dir > 0 && !chk({ s: car.s, d: car.d, hl: car.hl, hw: car.hw, v: car.vx, lc: 0, player: true })) return -1;
      return ahead;
    }
    /* Overtakes and near misses */
    watch(o, car, dt) {
      if (o.dir < 0 || !car.alive) return;
      const ds = car.s - o.s, gapD = Math.abs(car.d - o.d) - car.hw - o.hw;
      if (Math.abs(ds) < o.hl + car.hl) o.near = Math.min(o.near, gapD);
      if (!o.passed && ds > o.hl + car.hl * 0.4) {
        o.passed = true; const rel = (car.vx - o.v) * 3.6;
        if (rel > 8) this.events.push({ type: o.near < 0.85 && rel > 25 ? 'near' : 'pass', gap: o.near, rel, o });
        if (o.near < 0.7 && rel > 30) o.honk = 1;
        o.near = 99;
      } else if (o.passed && ds < -o.hl - car.hl) { o.passed = false; o.near = 99; }
      if (car.vx * 3.6 > 90 && ds < 0 && ds > -26 && gapD < 0 && car.vx > o.v + 14 && !o.honk && this.r() < dt * 0.5) o.honk = 1;
    }
    /* A vehicle that has been hit slides and spins until friction stops it */
    slide(o, dt) {
      o.hitT += dt; const sp = Math.hypot(o.vs, o.vd), mu = o.m > 9000 ? 4.6 : 6.2;
      if (o.hop > 0 || o.hopV > 0) {   // in the air
        o.hopV -= 9.81 * dt; o.hop += o.hopV * dt; o.roll += o.rollV * dt;
        if (o.hop <= 0) { const v = -o.hopV; o.hop = o.roll = o.rollV = 0; o.hopV = v > 2.4 ? v * 0.24 : 0; if (v > 1.5) this.events.push({ type: 'land', o, v }); }
      }
      const roll = Math.abs(Math.cos(o.psi)), dec = o.hop > 0 ? 0 : lerp(o.dead ? 9 : mu, o.dead ? 6 : 1.7, roll * roll) * dt;
      if (sp > 0.01) { const k = Math.max(0, sp - dec) / sp; o.vs *= k; o.vd *= k; }
      o.vd *= Math.exp(-1.1 * dt); o.w *= Math.exp(-(o.m > 9000 ? 2.6 : 1.5) * dt);
      o.s += o.vs * dt; o.d += o.vd * dt; o.psi += o.w * dt; o.v = Math.abs(o.vs); o.brake = o.dead ? 0 : 1; o.blink = 2; o.spin += o.vs / 0.33 * dt;
      const R = G.ROAD, ext = Math.abs(Math.sin(o.psi)) * o.hl + Math.abs(Math.cos(o.psi)) * o.hw, lo = o.dir > 0 ? R.rail + ext : R.median + ext, hi = o.dir > 0 ? -R.median - ext : -R.rail - ext;
      if (o.d < lo) { o.d = lo; if (o.vd < 0) { o.vd *= -0.35; o.w *= -0.4; } } else if (o.d > hi) { o.d = hi; if (o.vd > 0) { o.vd *= -0.35; o.w *= -0.4; } }
    }
    carCar() {
      const L = this.list;
      for (let i = 0; i < L.length; i++) { const a = L[i]; if (!a.on || !a.hit) continue;
        for (const b of L) { if (!b.on || b === a || b.dir !== a.dir || (b.hit && b.id < a.id) || Math.abs(a.hop - b.hop) > 1.3 || (b.foe && !b.hit)) continue;
          const c = G.obb(a, b); if (c) { if (!b.hit) this.knock(b); G.bounce(a, b, c, 0.25); this.events.push({ type: 'pile', o: b }); } } }
    }
    knock(o) { if (o.hit) return; o.hit = true; o.hitT = 0; o.vs = o.v * o.dir; o.vd = 0; o.w = 0; if (o.dir < 0) { o.psi += Math.PI; } o.lc = 0; }
  }

  /* Throw a vehicle into the air. turns: full rolls before it lands, signed */
  G.launch = function (o, up, turns) { if (up <= o.hopV) return; o.hopV = up; const t = (up + Math.sqrt(up * up + 2 * 9.81 * o.hop)) / 9.81; o.rollV = (turns * Math.PI * 2 - o.roll) / t; };

  /* Overlap test between two rotated boxes on the road plane. Returns push direction (a to b) and depth. */
  G.obb = function (a, b) {
    const dx = b.d - a.d, dy = b.s - a.s; if (dx * dx + dy * dy > Math.pow(a.hl + b.hl + 1.5, 2)) return null;
    const ax = [[Math.sin(a.psi), Math.cos(a.psi)], [Math.cos(a.psi), -Math.sin(a.psi)], [Math.sin(b.psi), Math.cos(b.psi)], [Math.cos(b.psi), -Math.sin(b.psi)]];
    let depth = 1e9, nx = 0, ny = 0;
    for (const [x, y] of ax) {
      const ra = a.hl * Math.abs(x * ax[0][0] + y * ax[0][1]) + a.hw * Math.abs(x * ax[1][0] + y * ax[1][1]);
      const rb = b.hl * Math.abs(x * ax[2][0] + y * ax[2][1]) + b.hw * Math.abs(x * ax[3][0] + y * ax[3][1]);
      const c = dx * x + dy * y, o = ra + rb - Math.abs(c); if (o <= 0) return null;
      if (o < depth) { depth = o; const s = c < 0 ? -1 : 1; nx = x * s; ny = y * s; }
    }
    // Contact point: the corner of one box deepest inside the other
    const sup = (o, x, y) => { const f = Math.sign(x * Math.sin(o.psi) + y * Math.cos(o.psi)) || 1, r = Math.sign(x * Math.cos(o.psi) - y * Math.sin(o.psi)) || 1;
      return [o.d + f * o.hl * Math.sin(o.psi) + r * o.hw * Math.cos(o.psi), o.s + f * o.hl * Math.cos(o.psi) - r * o.hw * Math.sin(o.psi)]; };
    const p = sup(a, nx, ny), q = sup(b, -nx, -ny);
    const cx = clamp((p[0] + q[0]) / 2, Math.min(a.d, b.d) - 0.5, Math.max(a.d, b.d) + 0.5);
    const lo = Math.max(a.s - a.hl, b.s - b.hl), hi = Math.min(a.s + a.hl, b.s + b.hl);
    return { nx, ny, depth, px: cx, py: lo < hi ? clamp((p[1] + q[1]) / 2, lo, hi) : (lo + hi) / 2 };
  };
  /* Exchange momentum at the contact point. Bodies need vs, vd, w, m, hl, hw. Returns closing speed. */
  G.bounce = function (a, b, c, e) {
    const ra = [c.px - a.d, c.py - a.s], rb = [c.px - b.d, c.py - b.s];
    const Ia = a.m * (a.hl * a.hl + a.hw * a.hw) / 3, Ib = b.m * (b.hl * b.hl + b.hw * b.hw) / 3;
    // w turns s toward d (heading to the right), so velocity at r is (vd + w*ry, vs - w*rx)
    const rvx = (b.vd + b.w * rb[1]) - (a.vd + a.w * ra[1]), rvy = (b.vs - b.w * rb[0]) - (a.vs - a.w * ra[0]);
    const vn = rvx * c.nx + rvy * c.ny, tot = a.m + b.m;
    a.d -= c.nx * c.depth * b.m / tot; a.s -= c.ny * c.depth * b.m / tot; b.d += c.nx * c.depth * a.m / tot; b.s += c.ny * c.depth * a.m / tot;
    if (vn >= 0) return 0;
    const ca = ra[1] * c.nx - ra[0] * c.ny, cb = rb[1] * c.nx - rb[0] * c.ny;
    const J = -(1 + e) * vn / (1 / a.m + 1 / b.m + ca * ca / Ia + cb * cb / Ib);
    const tx = -c.ny, ty = c.nx, vt = rvx * tx + rvy * ty, Jt = clamp(-vt * 0.25 / (1 / a.m + 1 / b.m), -J * 0.35, J * 0.35);
    const fx = J * c.nx + Jt * tx, fy = J * c.ny + Jt * ty;
    a.vd -= fx / a.m; a.vs -= fy / a.m; a.w -= (ra[1] * fx - ra[0] * fy) / Ia;
    b.vd += fx / b.m; b.vs += fy / b.m; b.w += (rb[1] * fx - rb[0] * fy) / Ib;
    return -vn;
  };
  /* Player against traffic and barriers. Calls hit(closing speed, contact, other) for each new blow. */
  G.collide = function (car, traffic, hit) {
    const R = G.ROAD;
    const c = Math.cos(car.psi), sn = Math.sin(car.psi);
    const body = { s: car.s, d: car.d, psi: car.psi, hl: car.hl, hw: car.hw, m: car.t.mass, vs: car.vx * c - car.vy * sn, vd: car.vx * sn + car.vy * c, w: car.r };
    let changed = false;
    for (const o of traffic.list) {
      if (!o.on || Math.abs(o.s - car.s) > o.hl + car.hl + 1 || o.dir < 0 || Math.abs(o.hop - (car.air || 0)) > 1.2) continue;
      const k = G.obb(body, o); if (!k) continue;
      if (o.foe && !o.hit) { G.asBody(o, () => { const vn = G.bounce(body, o, k, 0.3); if (vn > 0.4) hit(vn, k, o, false); }); o.touched = changed = true; continue; }
      const first = !o.hit; traffic.knock(o);
      const vn = G.bounce(body, o, k, 0.18); changed = true;
      if (vn > 13 && o.m < 3000 && !o.hop) G.launch(o, Math.min(5.5, 1.6 + (vn - 13) * 0.2), vn > 24 ? Math.sign(o.d - body.d) || 1 : 0);   // a very hard hit lifts light cars, or turns them over
      if (vn > 0.4) hit(vn, k, o, first);
    }
    const ext = Math.abs(sn) * car.hl + Math.abs(c) * car.hw, lo = R.rail + ext, hi = -R.median - ext;
    if (body.d < lo || body.d > hi) {
      const side = body.d < lo ? -1 : 1, vn = body.vd * side; body.d = side < 0 ? lo : hi;
      if (vn > 0) {
        body.vd = -side * vn * 0.22; body.vs *= 1 - Math.min(0.22, vn * 0.018);
        body.w -= side * Math.sign(Math.cos(body.psi)) * vn * 0.05; body.w *= 0.7; body.psi *= 0.86;
      }
      changed = true; hit(Math.max(0, vn), { nx: side, ny: 0, px: body.d + side * car.hw, py: body.s, rail: true }, null, vn > 1);
    }
    if (changed) {
      const c2 = Math.cos(body.psi), s2 = Math.sin(body.psi);
      car.s = body.s; car.d = body.d; car.psi = body.psi; car.vx = body.vs * c2 + body.vd * s2; car.vy = -body.vs * s2 + body.vd * c2;
      car.r = clamp(body.w, -4, 4); if (car.vx < 0) car.vx = Math.max(car.vx, -2);
    }
  };
  G.Traffic = Traffic;
})(typeof window !== 'undefined' ? window : globalThis);
