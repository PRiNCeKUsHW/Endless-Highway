/* Red cars that hunt you. Rammers come alongside and swerve into you; gunners get ahead and fire back.
   Every third stage a boss truck blocks the way: it rolls bombs at you and shoots, and gets angrier as it breaks.
   Every attack is announced first and can be dodged. They live in the traffic list, so they are drawn, shot and blown up like any other vehicle. */
(function (root) {
  'use strict';
  const G = root.G, { clamp, lerp, sat } = G;
  const KIND = { ram: { type: 'sedan', hp: 170 }, gun: { type: 'suv', hp: 200 } };
  const RAM = { warn: 1.15, lock: .7, time: .9, side: 7.5 }, GUN = { warn: 1.5, lock: .75, shots: 6, gap: .11, speed: 120, hurt: .032 }, STAY = 45, BOSS = { hp: 1500, size: 1.3, every: 3, stay: 110, warn: 1.15, slower: 13 };

  class Rivals {
    constructor(seed) { this.r = G.rng(seed || 1); this.next = undefined; this.shots = []; this.wave = 0; this.queue = []; this.bossAt = BOSS.every; this.bosses = 0; this.rows = 0; }
    alive(T) { return T.list.filter(o => o.on && o.foe && !o.dead); }
    /* Bring one up from behind. Returns the vehicle, or null when there is no room yet */
    add(kind, car, T) {
      const K = KIND[kind], lane = this.r.pick([0, 1, 2].filter(l => Math.abs(G.ROAD.lanes[l] - car.d) > 1.8)), o = T.spawn(1, car.s - 75, lane, K.type); if (!o) return null;
      const lv = 1 + .12 * Math.min(8, car.dist / 1500); return Object.assign(o, { foe: kind, v: car.vx + 8, fvd: 0, mode: 'chase', mt: 0, rest: 2, age: 0, dazed: 0, hp: K.hp * lv, hp0: K.hp * lv, m: K.type === 'suv' ? 1900 : 1500, side: 0, aim: car.d, hold: car.vx, left: 0, color: 0, passed: false });
    }
    /* The boss waits far ahead and lets you catch up */
    boss(car, T) {
      const o = T.spawn(1, car.s + this.r.range(300, 380), this.r.int(0, 2), 'truck'); if (!o) return null; const hp = BOSS.hp * (1 + .4 * this.bosses++);
      return Object.assign(o, { foe: 'boss', size: BOSS.size, hw: o.hw * BOSS.size, hl: o.hl * BOSS.size, H: o.H * BOSS.size, v: car.vx, fvd: 0, mode: 'chase', mt: 0, rest: 1.5, age: 0, dazed: 0, hp, hp0: hp, side: 0, aim: car.d, hold: car.vx, left: 0, plan: 'bomb', turn: 0, color: 0, passed: false });
    }
    /* Throw a row of bombs out of the back. They roll along behind the truck, so you have time to see which lane is free */
    drop(o, car, C, two) {
      const L = G.ROAD.lanes, near = L.reduce((a, d, i) => Math.abs(d - car.d) < Math.abs(L[a] - car.d) ? i : a, 0), row = 'b' + ++this.rows;
      for (const l of two ? [near, (near + this.r.int(1, 2)) % 3] : [near]) C.mines.push({ s: o.s - o.hl - .5, d: o.d, to: L[l], lane: l, row, hp: 1, v: Math.max(0, Math.min(o.v, car.vx) - BOSS.slower), hop: 1.1 }); C.events.push({ type: 'bomb', o });
    }
    update(dt, car, T, C, dens) {
      const foes = this.alive(T), big = foes.find(o => o.foe === 'boss'), due = 1 + Math.floor(car.dist / 1500) >= this.bossAt; C.hold = !!big;
      if (car.alive) {
        if (this.next === undefined) this.next = car.s + 1000;
        if (due) { this.queue.length = 0; for (const o of foes) if (o.foe !== 'boss' && o.mode === 'chase') { o.mode = 'leave'; o.mt = 0; } if (!foes.length) { const o = this.boss(car, T); if (o) { this.bossAt += BOSS.every; this.next = 1e12; C.events.push({ type: 'boss', o }); } } }
        else if (!foes.length && !this.queue.length && car.s > this.next) { this.wave++; const n = this.wave < 3 ? 1 : 1 + (this.r.chance(sat(dens * 1.6)) ? 1 : 0) + (this.r.chance(sat(dens * 1.4 - .4)) ? 1 : 0); for (let i = 0; i < n; i++) this.queue.push({ kind: this.wave === 1 ? 'ram' : this.wave === 2 ? 'gun' : this.r.chance(.55) ? 'ram' : 'gun', t: i * 2.5 }); this.next = 1e12; }
        for (const q of this.queue) q.t -= dt;
        if (this.queue.length && this.queue[0].t <= 0) { const o = this.add(this.queue[0].kind, car, T); if (o) { this.queue.shift(); C.events.push({ type: 'foe', o, first: foes.length === 0 }); } }
        if (this.next === 1e12 && !this.alive(T).length && !this.queue.length) this.next = car.s + lerp(800, 420, sat(dens)) * this.r.range(.8, 1.3);
      } else this.queue.length = 0;
      const busy = foes.some(o => o.mode === 'warn' || o.mode === 'act');
      for (const o of foes) if (!o.hit) this.drive(o, dt, car, T, C, foes, busy);
      this.fly(dt, car, C);
    }
    drive(o, dt, car, T, C, foes, busy) {
      const R = G.ROAD, r = this.r, ds = o.s - car.s, ram = o.foe === 'ram', fit = car.alive && car.vx > 12; o.age += dt; o.mt += dt; o.rest -= dt; o.dazed -= dt;
      if (o.mode !== 'leave' && (!car.alive || o.age > (o.foe === 'boss' ? BOSS.stay : STAY) && o.mode === 'chase')) { o.mode = 'leave'; o.mt = 0; if (o.foe === 'boss' && car.alive) C.events.push({ type: 'escaped', o }); }
      const lo = R.rail + o.hw + .25, hi = -R.median - o.hw - .25, set = m => { o.mode = m; o.mt = 0; };
      // Where it wants to be: ds metres ahead of you, at d across the road
      let wantS, wantD, push = 7.5;
      if (o.mode === 'leave') { wantS = -400; wantD = o.d; if (Math.abs(ds) > 100 || o.mt > 9) { o.on = false; return; } }
      else if (ram) {
        if (!o.side || (o.mode === 'chase' && this.beside(o, car, o.side, T, foes) < 0)) o.side = [1, -1].map(s => [s, this.beside(o, car, s, T, foes)]).sort((a, b) => b[1] - a[1])[0][0];
        const open = this.beside(o, car, o.side, T, foes) >= 0; wantD = car.d + o.side * 3.5; wantS = open && o.rest < .8 ? 2.2 : -13;
        if (o.mode === 'chase' && open && fit && !busy && o.rest <= 0 && ds > -.5 && ds < 3 && Math.abs(o.v - car.vx) < 3.5 && Math.abs(o.d - wantD) < 1.1) { set('warn'); C.events.push({ type: 'warn', o, side: o.side }); }
        else if (o.mode === 'warn' && o.mt > RAM.warn) { set('act'); o.touched = false; } else if (o.mode === 'warn' && o.mt < RAM.warn - RAM.lock) o.hold = car.vx;   // from here on it commits: brake or shoot ahead and it misses
        if (o.mode === 'act' && (o.mt > RAM.time || o.touched)) { if (!o.touched && car.alive) C.events.push({ type: 'dodge', o }); set('chase'); o.rest = r.range(2.2, 4) ; }
      } else if (o.foe === 'boss') {
        const mad = o.hp < o.hp0 * .4; wantS = 36; if (o.lane2 === undefined || r.chance(dt * (mad ? .35 : .15)) && o.mode === 'chase') o.lane2 = R.lanes[r.int(0, 2)]; wantD = o.lane2;
        if (o.mode === 'chase' && fit && o.rest <= 0 && ds > 20 && ds < 50) { o.plan = ++o.turn % 3 === 0 ? 'gun' : 'bomb'; set('warn'); C.events.push({ type: 'warn', o, side: 0 }); }
        else if (o.mode === 'warn') {
          if (o.plan === 'gun') { if (o.mt < GUN.warn - GUN.lock) o.aim = car.d; if (o.mt > GUN.warn) { set('act'); o.left = GUN.shots + 3; } }
          else if (o.mt > BOSS.warn) { this.drop(o, car, C, r.chance(mad ? .75 : .35)); set('act'); o.left = mad ? 1 : 0; }
        }
        else if (o.mode === 'act' && o.plan === 'gun') this.burst(o, ds, car, C, set, mad ? 1.2 : 2);
        else if (o.mode === 'act' && o.mt > 1.5) { if (o.left-- > 0) { this.drop(o, car, C, false); o.mt = 0; } else { set('chase'); o.rest = mad ? .5 : 1.4; } }
      } else {
        wantS = 30; wantD = o.lane2 === undefined || o.rest > 1 && r.chance(dt * .3) ? o.lane2 = R.lanes[r.int(0, 2)] : o.lane2;
        if (o.mode === 'chase' && fit && !busy && o.rest <= 0 && ds > 15 && ds < 62) { set('warn'); C.events.push({ type: 'warn', o, side: 0 }); }
        else if (o.mode === 'warn') { if (o.mt < GUN.warn - GUN.lock) o.aim = car.d; if (o.mt > GUN.warn) { set('act'); o.left = GUN.shots; } }
        else if (o.mode === 'act') this.burst(o, ds, car, C, set, r.range(2.5, 4.5));
      }
      // Speed: close the gap quickly, but plan the braking
      const top = Math.max(car.vx + 36, 30); let v = o.mode === 'leave' ? (car.alive ? Math.max(8, car.vx - 18) : 40) : clamp(car.vx + clamp((wantS - ds) * .95, o.foe === 'boss' ? -30 : -13, 34), 6, top);
      if (o.mode === 'act' && ram) { v = o.hold; wantD = car.d; push = RAM.side; } else if (o.mode === 'warn' && ram) { wantD = car.d + o.side * 3.3; if (o.mt > RAM.warn - RAM.lock) v = o.hold; }
      const w = this.clear(o, wantD, car, T, foes, o.mode === 'act' && ram); if (!(o.mode === 'act' && ram)) wantD = w.d; v = Math.min(v, w.v);
      const over = Math.abs(o.d - car.d) - o.hw - car.hw;
      if (car.alive && o.mode !== 'act' && ds > 0 && ds < 26 && over < .5) v = Math.max(v, Math.min(top, car.vx + (ds < 12 ? 5 : 1)));   // no brake-checking: pull away until out of your lane
      o.a = clamp((v - o.v) * 4, -16, 20); o.v = Math.max(0, o.v + o.a * dt); o.brake = G.damp(o.brake, o.a < -2 ? 1 : 0, 12, dt);
      const go = clamp((wantD - o.d) * 2.6, -push, push) * sat(o.v / 10); o.fvd = o.dazed > 0 ? o.fvd * Math.exp(-2.5 * dt) : G.damp(o.fvd, ram && o.mode === 'act' ? o.side * -push : go, ram && o.mode === 'act' ? 7 : 6, dt);
      o.d += o.fvd * dt; if (o.d < lo || o.d > hi) { const q = Math.abs(o.fvd); o.d = clamp(o.d, lo, hi); if (q > 3) { o.hp -= q * 7; C.events.push({ type: 'scrape', o, side: o.d === lo ? -1 : 1 }); } o.fvd *= -.25; }   // shove one into the barrier and it hurts
      o.psi = clamp(o.fvd / Math.max(o.v, 8), -.3, .3); const s0 = o.v * dt; o.s += s0; o.spin += o.v / .33 * dt; o.lamp = 0; o.dTo = o.d;
      // It is not immune to traffic
      for (const q of T.list) { if (!q.on || q === o || q.dir < 0 || q.foe && !q.dead || Math.abs(q.s - o.s) > 14 || Math.abs((q.hop || 0) - o.hop) > 1.2) continue; const k = G.obb(o, q); if (!k) continue; T.knock(q); G.asBody(o, () => { const vn = G.bounce(o, q, k, .2); if (vn > 1) { o.hp -= vn * 2.5; C.events.push({ type: 'crunch', o, v: vn }); } }); }
      if (o.hop > 0 || o.hopV > 0) { o.hopV -= 9.81 * dt; o.hop = Math.max(0, o.hop + o.hopV * dt); if (!o.hop) o.hopV = o.roll = o.rollV = 0; }
    }
    /* One shot after another along the line that was marked */
    burst(o, ds, car, C, set, rest) {
      if (o.mt < GUN.gap) return; o.mt = 0; o.left--;
      const vs = o.v - GUN.speed, t = Math.max(.1, ds / Math.max(30, car.vx - vs)); this.shots.push({ s: o.s - o.hl, d: o.d, h: 1.5, vs, vd: (o.aim + (this.r() - .5) * .5 - o.d) / t, vh: -.8 / t, t: 0 }); C.events.push({ type: 'foeshot', o }); if (o.left <= 0) { set('chase'); o.rest = rest; }
    }
    /* Room beside you on one side: -1 when there is none, more when it is the side it is already on */
    beside(o, car, side, T, foes) {
      const d = car.d + side * 3.5; if (d < G.ROAD.rail + 1.6 || d > -G.ROAD.median - 1.4) return -1;
      for (const q of T.list) if (q.on && q !== o && q.dir > 0 && Math.abs(q.d - d) < q.hw + 1.4 && q.s - car.s > -q.hl - 5 && q.s - car.s < q.hl + 6 + Math.max(0, car.vx - q.v) * 1.1) return -1;
      return (Math.sign(o.d - car.d) === side ? 1 : 0) + this.r() * .1; void foes;
    }
    /* Steer round what is ahead: the free line nearest to the wanted one, and the speed that keeps clear of what is on it */
    clear(o, want, car, T, foes, ramming) {
      const me = { s: car.s, d: car.d, hl: car.hl, hw: car.hw, v: car.vx, on: car.alive && !ramming, dir: 1 }, all = T.list, R = G.ROAD;
      const look = d => { let v = 1e3, cost = Math.abs(d - want) + Math.abs(d - o.d) * .25; const test = q => { if (!q.on || q === o || q.dir < 0) return; const side = Math.max(0, Math.abs(q.d - d) - q.hw - o.hw - .3), g = q.s - o.s - q.hl - o.hl, qv = q.hit ? Math.abs(q.vs) : q.v; if (side > 0) return; if (g > -(q.hl + o.hl) * 2 - 1 && g < 1.5) { cost += 60; if (Math.abs(q.d - o.d) < q.hw + o.hw + .3) v = Math.min(v, qv - 4); return; } if (g < 0) return; const need = 4 + Math.max(0, o.v - qv) * 1.15; if (g < need) cost += 30 * (1 - g / need) + 4; v = Math.min(v, Math.sqrt(qv * qv + 2 * 13 * Math.max(0, g - 2))); }; for (const q of all) test(q); test(me); return { d, v, cost }; };
      const now = look(o.d), L = [look(want), now, ...R.lanes.map(look), look(-14.4)].filter(x => x.d > R.rail + 1.1 && x.d < -R.median - 1.1); let best = L[0] || now; for (const x of L) if (x.cost < best.cost) best = x;
      // While crossing over, whatever is still in front counts too
      return { d: best.d, v: Math.max(0, Math.abs(best.d - o.d) > 1 ? Math.min(best.v, now.v + 3) : best.v) };
    }
    fly(dt, car, C) {
      for (let i = this.shots.length - 1; i >= 0; i--) {
        const b = this.shots[i], r0 = b.s - (car.s - car.vx * dt); b.t += dt; b.s += b.vs * dt; b.d += b.vd * dt; b.h += b.vh * dt; const r1 = b.s - car.s;
        if (r1 < -30 || b.t > 3 || b.d < G.ROAD.rail || b.d > -G.ROAD.median) { this.shots.splice(i, 1); continue; }
        if (car.alive && (car.air || 0) < 1.2 && r1 < car.hl && r0 > -car.hl && Math.abs(b.d - car.d) < car.hw + .08) { this.shots.splice(i, 1); C.events.push({ type: 'struck', f: GUN.hurt, s: Math.min(b.s, car.s + car.hl), d: b.d }); }
      }
    }
  }
  /* A red car keeps driving after a knock, so its speed is lent to the collision code and taken back */
  G.asBody = function (o, f) { o.vs = o.v; o.vd = o.fvd; o.w = 0; f(); o.v = clamp(o.vs, 4, o.v + 12); o.fvd = clamp(o.vd, -8, 8); o.w = 0; o.dazed = Math.max(o.dazed, .3); };
  G.Rivals = Rivals; Rivals.GUN = GUN;
})(typeof window !== 'undefined' ? window : globalThis);
