/* Guns, mines and explosions. Everything here works in road coordinates (s, d) and knows nothing about drawing,
   so it can be tested without a browser. What happened is reported through `events`. */
(function (root) {
  'use strict';
  const G = root.G, { clamp, lerp, sat } = G;

  // rate: shots a second. speed: m/s on top of your own. push: slows the target, m/s a hit. heat: share of overheating per shot (no ammo needed)
  G.GUNS = [
    { id: 'mg', name: 'Machine gun', price: 0, note: 'Never runs out, but overheats', rate: 11, dmg: 9, range: 150, speed: 260, spread: .004, push: .12, heat: .034, auto: 1 },
    { id: 'scatter', name: 'Scatter gun', price: 1200, note: 'Brutal up close', rate: 1.9, dmg: 14, pellets: 8, range: 72, speed: 190, spread: .022, push: .35, ammo: 30 },
    { id: 'cannon', name: 'Cannon', price: 3500, note: 'Slow, heavy, long reach', rate: 2.6, dmg: 60, range: 210, speed: 240, spread: .001, push: 2.2, ammo: 32 },
    { id: 'rocket', name: 'Rockets', price: 8000, note: 'Homes in and blows up a crowd', rate: .9, dmg: 170, range: 240, speed: 75, spread: 0, push: 3, ammo: 8, blast: 9 }
  ];
  G.gunById = id => G.GUNS.find(g => g.id === id) || G.GUNS[0];
  G.gunCost = (g, level) => Math.round((300 + g.price * .22) * Math.pow(1.65, level) / 10) * 10;
  const ROW = 170, MINE = { r: 6.5, hurt: .34 };

  /* Where along a step (0..1) a bullet enters a vehicle's outline, or null */
  function cross(s, ds, d, dd, o) {
    let a = 0, b = 1; for (const [p, v, c, h] of [[s, ds, o.s, o.hl], [d, dd, o.d, o.hw + .12]]) { if (Math.abs(v) < 1e-6) { if (Math.abs(p - c) > h) return null; continue; } let t0 = (c - h - p) / v, t1 = (c + h - p) / v; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); b = Math.min(b, t1); if (a > b) return null; } return a;
  }

  class Combat {
    constructor(seed, owned) {
      this.r = G.rng(seed || 1); this.owned = owned || { mg: 0 }; this.shots = []; this.mines = []; this.fuses = []; this.events = []; this.ammo = {}; this.heat = 0; this.hot = false; this.wait = 0; this.target = null; this.row = 0; this.hold = false; this.after = [];
      for (const g of G.GUNS) this.ammo[g.id] = g.ammo || 0; this.gun = G.GUNS[0];
    }
    has(id) { return this.owned[id] !== undefined; }
    pick(id) { if (this.has(id)) { this.gun = G.gunById(id); this.wait = Math.max(this.wait, .15); } return this.gun; }
    next() { const L = G.GUNS.filter(g => this.has(g.id)); return this.pick(L[(L.indexOf(this.gun) + 1) % L.length].id); }
    damage(g) { return g.dmg * (1 + .16 * (this.owned[g.id] || 0)); }
    refill() { for (const g of G.GUNS) if (g.ammo) this.ammo[g.id] = Math.min(g.ammo, this.ammo[g.id] + Math.ceil(g.ammo / 2)); this.heat = 0; this.hot = false; }
    get ready() { return this.gun.heat ? !this.hot : this.ammo[this.gun.id] > 0; }
    get charge() { return this.gun.heat ? 1 - this.heat : this.ammo[this.gun.id] / this.gun.ammo; }

    /* What the gun points at: the nearest thing ahead that is roughly in line with your bonnet */
    aim(car, T) {
      let best = null, bs = 1e9; const g = this.gun, slope = Math.tan(clamp(car.psi, -.4, .4));
      const look = (o, near, far, wide) => { const ds = o.s - car.s, dd = Math.abs(o.d - car.d - slope * ds); if (ds < near || ds > far || dd > wide + ds * .045) return; const sc = ds + dd * 7; if (sc < bs) { bs = sc; best = o; } };
      // The gun swings round to a red car anywhere near you, and prefers it to other targets
      for (const o of T.list) if (o.on && o.foe && !o.dead) { const ds = o.s - car.s, q = Math.hypot(ds, o.d - car.d); if (ds > -26 && ds < g.range && q * .5 < bs) { bs = q * .5; best = o; } }
      for (const o of T.list) if (o.on && !o.foe && o.dir > 0 && !o.dead) look(o, car.hl + o.hl - .5, g.range, 1.3);
      for (const m of this.mines) look(m, 16, Math.min(110, g.range), .3);
      return best;
    }
    fire(car) {
      const g = this.gun, o = this.target, n = g.pellets || 1, v = car.vx + g.speed, s0 = car.s + .2, h0 = 1.45 + (car.air || 0), r = this.r;
      if (g.heat) { this.heat += g.heat; if (this.heat >= 1) { this.hot = true; this.events.push({ type: 'hot' }); } } else this.ammo[g.id]--;
      for (let i = 0; i < n; i++) {
        let vs = v, vd = Math.tan(clamp(car.psi, -.4, .4)) * g.speed, vh = -1.1 * g.speed / g.range;
        if (o) { const X = o.s - s0, Y = o.d - car.d, U = (o.v || 0) - car.vx, W = o.fvd || 0; let t = Math.hypot(X, Y) / g.speed; for (let j = 0; j < 3; j++) t = Math.max(.01, Math.hypot(X + U * t, Y + W * t) / g.speed); vs = car.vx + (X + U * t) / t; vd = (Y + W * t) / t; vh = ((o.H ? o.H * .5 + (o.hop || 0) : .15) - h0) / t; }
        this.shots.push({ s: s0, d: car.d, h: h0, vs, vd: vd + (r() - .5) * 2 * g.spread * v, vh: vh + (r() - .5) * g.spread * v, gun: g, dmg: this.damage(g), left: g.range + 20, home: !!g.blast && (!o || o.s - car.s > 12), o: g.blast ? o : null, uid: o && o.uid, own: car.vx });
      }
      this.events.push({ type: 'shot', gun: g });
    }
    /* fire: is the trigger held. dens: 0..1, how busy the road is */
    update(dt, car, T, dens, fire) {
      this.wait -= dt; this.heat = Math.max(0, this.heat - dt * (this.hot ? .42 : fire ? .12 : .5)); if (this.hot && this.heat < .3) this.hot = false;
      this.target = car.alive ? this.aim(car, T) : null;
      if (fire && car.alive && this.wait <= 0) { if (this.ready) { this.fire(car); this.wait = 1 / this.gun.rate; } else { this.wait = .3; this.events.push({ type: 'empty' }); } }
      this.fly(dt, car, T); if (this.hold) this.nextMine = Math.max(this.nextMine || 0, car.s + 700); else this.lay(car, dens);
      for (let i = this.after.length - 1; i >= 0; i--) { const b = this.after[i]; if ((b.t -= dt) > 0) continue; this.after.splice(i, 1); this.events.push({ type: 'boom', s: b.o.s + (this.r() - .5) * 8, d: b.o.d + (this.r() - .5) * 2, size: b.k }); }
      for (let i = this.mines.length - 1; i >= 0; i--) {
        const m = this.mines[i]; if (m.v !== undefined) { m.s += m.v * dt; m.v = Math.max(0, m.v - 2.5 * dt); m.d = G.approach(m.d, m.to, 8 * dt); m.hop = Math.max(0, m.hop - 2.6 * dt); }   // thrown by the boss: still rolling
        if (m.s < car.s - 30) { this.mines.splice(i, 1); continue; }
        const run = Math.max(0, car.vx - (m.v || 0)) * dt;   // you may cover more than the mine's width in one frame
        if (car.alive && (car.air || 0) < .5 && m.s < car.s + car.hl + .3 && m.s > car.s - car.hl - .3 - run && Math.abs(m.d - car.d) < car.hw + .45) { this.mines.splice(i, 1); this.hurt(car, MINE.hurt, m, 4.6); this.boom(m.s, m.d, MINE.r, 130, T, null, null, 1); }
      }
      // A badly hurt vehicle burns, then goes up; blasts set each other off a moment apart
      for (const o of T.list) if (o.on && !o.dead && o.hp < (o.foe === 'boss' ? 1e-6 : o.hp0 * .22)) { o.hp -= o.hp0 * .05 * dt; if (o.hp <= 0) this.kill(o, car, T); }
      for (let i = this.fuses.length - 1; i >= 0; i--) { const f = this.fuses[i]; if ((f.t -= dt) > 0) continue; this.fuses.splice(i, 1); if (f.o.on && f.o.uid === f.uid) this.kill(f.o, car, T); }
    }
    fly(dt, car, T) {
      for (let i = this.shots.length - 1; i >= 0; i--) {
        const b = this.shots[i], g = b.gun;
        if (b.home) {   // rockets speed up and steer
          b.vs = Math.min(b.own + 150, b.vs + 130 * dt); const o = b.o; if (o && (o.uid !== b.uid || o.on === false || o.dead)) b.o = null;
          if (b.o) { const t = Math.max(.05, (o.s - b.s) / Math.max(15, b.vs - (o.v || 0))); b.vd = G.damp(b.vd, (o.d - b.d) / t, 9, dt); b.vh = G.damp(b.vh, ((o.H ? o.H * .45 : .15) - b.h) / t, 9, dt); } else { b.vd *= Math.exp(-3 * dt); b.vh = G.damp(b.vh, (.7 - b.h) * 2, 5, dt); }
        }
        const s0 = b.s, d0 = b.d, ds = b.vs * dt; b.s += ds; b.d += b.vd * dt; b.h = Math.max(.12, b.h + b.vh * dt); b.left -= Math.hypot(ds - b.own * dt, b.vd * dt);
        let hit = null, at = 1e9;
        for (const o of T.list) { if (!o.on || o.dir < 0 && o.d < .5 || (o.hop || 0) > 1.6) continue; const k = cross(s0, ds, d0, b.d - d0, o); if (k !== null && k < at) { at = k; hit = o; } }
        for (let j = 0; j < this.mines.length; j++) { const m = this.mines[j]; if (m.s >= s0 - 1 && m.s <= b.s && Math.abs(m.d - b.d) < .9 && b.h < 1) { const k = Math.max(0, m.s - s0) / Math.max(ds, .01); if (k < at) { at = k; hit = m; } } }
        const wall = b.d < G.ROAD.rail || b.d > -G.ROAD.median;
        if (!hit && !wall && b.left > 0) continue;
        this.shots.splice(i, 1); const s = hit ? s0 + ds * sat(at) : b.s, d = clamp(b.d, G.ROAD.rail, -G.ROAD.median);
        if (hit && hit.row !== undefined) { this.mines.splice(this.mines.indexOf(hit), 1); this.events.push({ type: 'mine', m: hit }); this.boom(hit.s, hit.d, MINE.r, 130, T, car); continue; }
        if (hit) { this.events.push({ type: 'hit', s, d, h: b.h, o: hit, gun: g }); if (!hit.dead) { hit.v = Math.max(8, hit.v - g.push * 1500 / Math.max(1500, hit.m)); hit.hp -= b.dmg; } }
        if (g.blast && (hit || b.left > 0)) this.boom(s, d, g.blast, b.dmg * .8, T, car, hit);
        if (hit && !hit.dead && hit.hp <= 0) this.kill(hit, car, T);
      }
    }
    /* A blast at (s, d): damages and throws what is near. `skip` has been dealt with already. car: hurt you too, a little, if you are very close */
    boom(s, d, r, dmg, T, car, skip, big) {
      this.events.push({ type: 'boom', s, d, size: r / 6.5, big: !!big });
      for (const o of T.list) {
        if (!o.on || o === skip) continue; const x = o.d - d, y = o.s - s, q = Math.hypot(Math.max(0, Math.abs(x) - o.hw), Math.max(0, Math.abs(y) - o.hl)); if (q > r) continue;
        const f = 1 - q / r, m = Math.max(o.m, 700); if (!o.dead) { o.hp -= dmg * f; if (o.hp <= 0) { this.fuses.push({ o, uid: o.uid, t: .08 + this.r() * .16 }); o.hp = .01; } }
        if (o.foe && !o.dead) { if (f > .3) { o.fvd = clamp((o.fvd || 0) + Math.sign(x || 1) * f * 6, -8, 8); o.dazed = .5; o.v *= 1 - f * .2; } }   // red cars are thrown off line but drive on
        else if (f > .35 && m < 9000) { T.knock(o); const l = Math.hypot(x, y) || 1, p = f * 6200 / m; o.vd += x / l * p * 1.4; o.vs += y / l * p; o.w += (this.r() - .5) * p * .8; if (f > .6) G.launch(o, Math.min(4.5, p), 0); }
      }
      if (car && car.alive) { const q = Math.hypot(Math.max(0, Math.abs(car.d - d) - car.hw), Math.max(0, Math.abs(car.s - s) - car.hl)); if (q < r * .6) this.hurt(car, .07 * (1 - q / (r * .6)), { s, d }, 1.2); }
    }
    hurt(car, f, at, up) { car.airV = Math.max(car.airV, up); car.r += clamp((car.d - at.d) * .5, -.5, .5) * f * 2; car.vx *= 1 - f * .35; this.events.push({ type: 'hurt', f, up }); }
    kill(o, car, T) {
      if (o.dead) return; o.dead = true; o.hp = 0; T.knock(o); o.blink = 0; o.m *= .45;   // a burnt shell is lighter, so running into it costs you less
      const R = G.ROAD, gap = o.d - car.d, away = Math.abs(gap) > .8 ? Math.sign(gap) : o.d < R.lanes[1] ? -1 : 1, light = o.m < 1500, k = light ? 1 : .3;
      if (o.foe === 'boss') { o.m = 1100; o.fvd = 0; for (let i = 0; i < 5; i++) this.after.push({ t: .15 + i * .24, o, k: 1 + this.r() * .9 }); }   // goes up in stages
      if (o.dir > 0) o.vd += (o.foe === 'boss' ? 14 : 1) * away * lerp(3.5, 6.5, this.r()) * k; o.w += away * lerp(.4, 1.6, this.r()) * k;
      if (light) G.launch(o, lerp(5, 7.2, this.r()), away); else G.launch(o, 1.6, 0);
      this.events.push({ type: 'kill', o }); this.boom(o.s, o.d, light ? 6 : 9, light ? 45 : 90, T, car, o);
    }
    /* Rows of mines ahead. At least one lane is always free, and busy roads get more of them */
    lay(car, dens) {
      if (this.nextMine === undefined) this.nextMine = car.s + 750;
      while (this.nextMine < car.s + 420) {
        const r = this.r, s = Math.max(this.nextMine, car.s + 350), lane = r.int(0, 2), row = Math.round(s), two = r.chance(sat(dens * 1.1 - .25) * .6), more = two ? (lane + r.int(1, 2)) % 3 : -1;
        for (const l of [lane, more]) if (l >= 0) this.mines.push({ s, d: G.ROAD.lanes[l], lane: l, row });
        this.nextMine = s + Math.max(ROW, lerp(560, 270, sat(dens)) * r.range(.7, 1.35));
      }
    }
    /* Seconds until you reach a mine in your lane, or null */
    danger(car) { let t = null; for (const m of this.mines) { const ds = m.s - car.s; if (ds > 0 && Math.abs(m.d - car.d) < car.hw + .7) { const q = ds / Math.max(car.vx - (m.v || 0), 8); if (t === null || q < t) t = q; } } return t; }
  }
  G.Combat = Combat;
})(typeof window !== 'undefined' ? window : globalThis);
