/* Player car: engine, gearbox, tyres, weight transfer and suspension.
   Two-axle tyre model with friction limits, solved in road coordinates (s, d, heading). */
(function (root) {
  'use strict';
  const G = root.G, { clamp, lerp, sat } = G, GR = 9.81;

  // power in kW, top in km/h, grip in g, bias = how far weight sits to the rear
  G.CARS = [
    { id: 'kestrel', name: 'Kestrel RS', cls: 'Sports', price: 0, mass: 1340, power: 265, top: 262, grip: 1.10, brake: 1.05, bias: 0.50, drive: 'rwd', redline: 7600, idle: 900, gears: 6, cyl: 6, armor: 1.0, nitro: 1.0, stab: 1.0, color: '#d3202a', L: 4.42, W: 1.86, wb: 2.52, blurb: 'Light and honest. A good first car.' },
    { id: 'brute', name: 'Brute 427', cls: 'Muscle', price: 2500, mass: 1760, power: 385, top: 284, grip: 1.02, brake: 0.98, bias: 0.47, drive: 'rwd', redline: 6600, idle: 750, gears: 6, cyl: 8, armor: 1.25, nitro: 1.0, stab: 0.72, color: '#e88a12', L: 4.82, W: 1.95, wb: 2.75, blurb: 'Big V8, loose tail. Slides if you ask.' },
    { id: 'summit', name: 'Summit GX', cls: 'SUV', price: 4200, mass: 2180, power: 430, top: 262, grip: 1.05, brake: 1.0, bias: 0.52, drive: 'awd', redline: 6800, idle: 750, gears: 8, cyl: 8, armor: 1.7, nitro: 0.95, stab: 1.1, color: '#1f4a37', L: 4.86, W: 2.0, wb: 2.93, blurb: 'Heavy, tall and tough. Survives hits.' },
    { id: 'monsoon', name: 'Monsoon GT', cls: 'Sports', price: 8000, mass: 1560, power: 470, top: 316, grip: 1.18, brake: 1.12, bias: 0.52, drive: 'rwd', redline: 7400, idle: 800, gears: 7, cyl: 8, armor: 1.05, nitro: 1.1, stab: 0.95, color: '#0d3f8f', L: 4.64, W: 1.94, wb: 2.67, blurb: 'Long bonnet, long legs. Made for distance.' },
    { id: 'vesper', name: 'Vesper V10', cls: 'Supercar', price: 16000, mass: 1420, power: 515, top: 334, grip: 1.30, brake: 1.25, bias: 0.57, drive: 'awd', redline: 8700, idle: 950, gears: 7, cyl: 10, armor: 0.95, nitro: 1.2, stab: 1.0, color: '#f2c200', L: 4.52, W: 1.98, wb: 2.62, blurb: 'Mid-engined V10. Sharp, loud and grippy.' },
    { id: 'zenith', name: 'Zenith W16', cls: 'Hypercar', price: 36000, mass: 1720, power: 1120, top: 412, grip: 1.42, brake: 1.4, bias: 0.56, drive: 'awd', redline: 7100, idle: 850, gears: 7, cyl: 16, armor: 1.1, nitro: 1.35, stab: 1.05, color: '#15181d', L: 4.66, W: 2.04, wb: 2.70, blurb: 'Four turbos. The road runs out first.' }
  ];
  G.carById = id => G.CARS.find(c => c.id === id) || G.CARS[0];
  G.UPGRADES = [
    { id: 'engine', name: 'Engine', note: 'More power and top speed' },
    { id: 'tires', name: 'Tyres', note: 'More grip, shorter slides' },
    { id: 'brakes', name: 'Brakes', note: 'Stop sooner' },
    { id: 'nitro', name: 'Nitro', note: 'Bigger tank, harder push' },
    { id: 'armor', name: 'Body', note: 'Takes more damage' }
  ];
  G.upgradeCost = (car, level) => Math.round((250 + car.price * 0.07) * Math.pow(1.7, level) / 10) * 10;

  G.tune = function (car, up) {
    up = up || {}; const u = k => clamp(up[k] || 0, 0, 5), t = Object.assign({}, car);
    t.power = car.power * (1 + 0.07 * u('engine')); t.top = car.top * (1 + 0.022 * u('engine'));
    t.grip = car.grip * (1 + 0.035 * u('tires')); t.brake = car.brake * (1 + 0.06 * u('brakes'));
    t.nitro = car.nitro * (1 + 0.12 * u('nitro')); t.armor = car.armor * (1 + 0.14 * u('armor'));
    return t;
  };

  class Vehicle {
    constructor(car, up) {
      const t = this.t = G.tune(car, up);
      this.car = car; this.hw = t.W / 2; this.hl = t.L / 2;
      this.a = t.wb * t.bias; this.b = t.wb * (1 - t.bias);   // centre of mass to front / rear axle
      this.Iz = t.mass * (t.L * t.L + t.W * t.W) / 12 * 1.15;
      this.hcg = car.cls === 'SUV' ? 0.66 : 0.46; this.Rw = car.cls === 'SUV' ? 0.38 : 0.345;
      // Drag is set so that full power exactly holds top speed; gears so the top one reaches it
      const vt = t.top / 3.6, rr = 0.012 * t.mass * GR;
      this.cd = (t.power * 1000 * 0.9 * this.torque(1 / 1.06) / vt - rr) / (vt * vt);
      this.down = t.mass * GR * (car.cls === 'Hypercar' ? 0.7 : car.cls === 'Supercar' ? 0.55 : 0.2) / (90 * 90);
      const g1 = (68 + t.top * 0.06) / 3.6, n = t.gears; this.vmax = [];
      for (let i = 0; i < n; i++) this.vmax.push(g1 * Math.pow(vt * 1.06 / g1, Math.pow(i / (n - 1), 0.86)));
      this.reset(0, G.ROAD.lanes[1]);
    }
    reset(s, d) {
      Object.assign(this, { s, d, psi: 0, vx: 0, vy: 0, r: 0, steer: 0, delta: 0, gear: 0, rpm: this.t.idle, shift: 0, shifted: 0,
        nitro: 0.6, boosting: false, ax: 0, ay: 0, spin: 0, slipR: 0, slipF: 0, wheelspin: 0, brakeOn: 0, throttle: 0,
        heave: 0, heaveV: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0, health: 1, dist: 0, drift: 0, alive: true, air: 0, airV: 0, landed: 0 });
      this.susp = [0, 0, 0, 0];
      return this;
    }
    torque(x) { const p = this.car.cls === 'Hypercar' || this.car.id === 'monsoon' ? 0.55 : 0.72; return x < p ? 0.62 + 0.38 * Math.sin(x / p * Math.PI / 2) : 1 - 0.32 * Math.pow((x - p) / (1 - p), 2); }
    get speed() { return Math.hypot(this.vx, this.vy); }

    step(dt, inp, env) {
      const t = this.t, m = t.mass, L = t.wb, v = Math.max(this.vx, 0), fly = this.air > 0.03;
      // Dips press the car into the road, crests let it go light. env.crest: how fast the slope changes, per metre
      const lift = clamp(v * v * (env.crest || 0), -4, 4), g = env.grip * t.grip * (fly ? 0.04 : 1);
      // Steering: quick in, quicker out, and gentler the faster you go
      const want = clamp(inp.steer, -1, 1), back = want === 0 || Math.sign(want) !== Math.sign(this.steer);
      this.steer = G.approach(this.steer, want, dt * (back ? 11 : lerp(8, 5.2, sat(v / 60))));
      const ayMax = g * GR * (1 + this.down * v * v / (m * GR)) * 0.92;
      const dMax = Math.min(0.56, Math.atan(L * ayMax / Math.max(v * v, 9)) + 0.052);
      let delta = this.steer * dMax;
      const beta = Math.atan2(this.vy, Math.max(v, 4));
      if (inp.assist !== false) {
        const free = 1 - Math.min(1, Math.abs(this.steer) * 1.4);
        delta += 0.92 * env.k * L * (1 + v * v * 0.00016);
        delta -= free * clamp(this.psi, -0.25, 0.25) * lerp(1.3, 0.62, sat(v / 70)) + free * this.r * 0.05;
      } else delta -= 0.05 * this.psi;
      delta += beta * 0.55;                                   // the caster in the front wheels steers into a slide
      this.delta = clamp(delta, -0.6, 0.6);

      // Gearbox: automatic, power is cut briefly on each change
      const red = t.redline, ratio = v / this.vmax[this.gear];
      this.shift = Math.max(0, this.shift - dt); this.shifted = Math.max(0, this.shifted - dt);
      if (this.shift === 0) {
        if (ratio > 0.965 && this.gear < t.gears - 1) { this.gear++; this.shift = 0.13; this.shifted = 0.25; this.shiftDir = 1; }
        else if (this.gear > 0 && v < this.vmax[this.gear - 1] * (inp.throttle > 0.5 ? 0.80 : 0.62)) { this.gear--; this.shift = 0.09; this.shifted = 0.2; this.shiftDir = -1; }
      }
      const slipRpm = 1 + this.wheelspin * 0.35;
      const target = clamp(red * v / this.vmax[this.gear] * slipRpm, t.idle, red * 1.02);
      const launch = v < 9 && inp.throttle > 0.1 ? lerp(red * 0.45, t.idle, v / 9) : 0;
      this.rpm = G.damp(this.rpm, Math.max(target, launch), this.shift > 0 ? 16 : 24, dt);

      // Drive, brakes, drag
      this.throttle = G.approach(this.throttle, inp.throttle, dt * 7);
      const wantN = inp.nitro && this.nitro > 0.01 && v > 6;
      this.boosting = wantN;
      const tank = 5.2 * t.nitro;                             // seconds of boost in a full tank
      if (wantN) this.nitro = Math.max(0, this.nitro - dt / tank); else this.nitro = Math.min(1, this.nitro + dt * 0.012);
      let F = 0;
      if (this.shift === 0) F = this.throttle * Math.min(t.power * 1000 * 0.9 * this.torque(this.rpm / red) / Math.max(v, 6), m * GR * 1.4);
      if (v * 3.6 > t.top * (wantN ? 1.16 : 1.03)) F = 0;
      F *= 1 - 0.2 * sat((0.35 - this.health) / 0.35);          // a badly damaged engine loses power
      if (wantN) F += m * (4.6 * t.nitro) * sat(1.25 - v * 3.6 / (t.top * 1.2));
      const Fz = m * (GR + lift) + this.down * v * v, xfer = m * this.ax * this.hcg / L;
      const Nf = Math.max(Fz * this.b / L - xfer, Fz * 0.08), Nr = Math.max(Fz * this.a / L + xfer, Fz * 0.08);
      const capF = g * Nf, capR = g * Nr * 1.06;
      const awd = t.drive === 'awd' ? 0.42 : 0;
      let FxF = F * awd, FxR = F * (1 - awd);
      const over = Math.max(0, FxR / capR - 1); this.wheelspin = G.damp(this.wheelspin, sat(over * 2.2), 9, dt);
      FxR = Math.min(FxR, capR * 0.98); FxF = Math.min(FxF, capF * 0.9);
      const br = inp.brake * t.brake * m * GR * 0.98; this.brakeOn = inp.brake > 0.05 || inp.handbrake ? 1 : 0;
      if (this.vx > 0.3) { FxF -= Math.min(br * 0.62, capF * 0.94); FxR -= Math.min(br * 0.38, capR * 0.8); }
      if (inp.throttle < 0.05 && v > 3) FxR -= m * 0.55 * (this.rpm / red);   // engine braking
      const hb = inp.handbrake && v > 5; if (hb) FxR -= capR * 0.42;

      // Tyres: side force rises with slip angle, peaks, then falls away
      const vv = Math.max(v, 3.5);
      const af = Math.atan((this.vy + this.a * this.r) / vv) - this.delta, ar = Math.atan((this.vy - this.b * this.r) / vv);
      const tyre = (al, cap, Fx, B, E) => { const lim = Math.sqrt(Math.max(cap * cap - Fx * Fx, cap * cap * 0.12)); return -lim * Math.sin(E * Math.atan(B * al)); };
      const Fyf = tyre(af, capF, FxF, 12.5, 1.36), Fyr = tyre(ar, capR * (hb ? 0.5 : 1), FxR * (t.drive === 'rwd' ? 1 : 0.8), 14.5, 1.32);
      this.slipF = Math.abs(af); this.slipR = Math.abs(ar);
      const drag = this.cd * v * v * (env.draft || 1) + 0.012 * m * GR * sat(v);
      const cd = Math.cos(this.delta), sd = Math.sin(this.delta), oldR = this.r;
      const axN = (FxF * cd - Fyf * sd + FxR - drag) / m - GR * env.slope;
      const ayN = (Fyf * cd + FxF * sd + Fyr) / m;
      // Stability control: nudges yaw toward what the driver asked for
      const rWant = v / L * Math.tan(this.delta) / (1 + v * v * 0.0011 / g), stab = t.stab * (hb ? 0.15 : 1) * (inp.assist === false ? 0.45 : 1);
      const rd = (this.a * (Fyf * cd + FxF * sd) - this.b * Fyr) / this.Iz - stab * (this.r - rWant) * 1.6 * sat(v / 15) - this.r * 0.35;
      this.vx += (axN + this.vy * this.r) * dt; this.vy += (ayN - this.vx * this.r) * dt; this.r += rd * dt;
      if (v < 4) { const q = Math.exp(-9 * dt); this.vy *= q; this.r = lerp(v / L * Math.tan(this.delta), oldR, q); }
      if (this.vx < 0) this.vx = 0;
      this.ax = G.damp(this.ax, axN, 14, dt); this.ay = G.damp(this.ay, ayN, 14, dt);

      if (this.air > 0 || this.airV > 0) {   // thrown into the air by a blast
        this.airV -= GR * dt; this.air += this.airV * dt;
        if (this.air <= 0) { this.landed = -this.airV; this.heaveV += this.airV * 0.16; this.pitchV += this.airV * 0.05; this.air = this.airV = 0; }
      }

      // Move along the bend
      const c = Math.cos(this.psi), sn = Math.sin(this.psi), sdot = (this.vx * c - this.vy * sn) / (1 - env.k * this.d);
      this.s += sdot * dt; this.d += (this.vx * sn + this.vy * c) * dt; this.psi += (this.r - env.k * sdot) * dt;
      this.dist += Math.max(0, sdot * dt); this.sdot = sdot;
      this.spin += (this.vx / this.Rw + this.wheelspin * 40) * dt;
      this.drift = v > 14 && this.slipR > 0.13 ? this.slipR : 0;
      this.suspension(dt, env);
    }

    /* Springs and dampers for body height, pitch and roll; bumps come from the road surface */
    suspension(dt, env) {
      const soft = this.car.cls === 'SUV' ? 0.8 : this.car.cls === 'Muscle' ? 0.85 : 1.15, v = this.vx;
      const w2 = 118 * soft, cz = 15 * soft, n = env.rough || 1;
      const bump = i => 0.0055 * n * G.noise(this.s * 0.55 + i * 0.7, 11.3 + i * 3) * sat(v / 12) + 0.008 * n * G.noise(this.s * 0.08, 4.1 + (i & 1) * 2);
      const b = [bump(0), bump(1), bump(2) * 0.9, bump(3) * 0.9], k = this.hcg / this.t.wb;
      const za = (b[0] + b[1] + b[2] + b[3]) / 4 - this.down * v * v / this.t.mass / 160 - clamp(v * v * (env.crest || 0), -4, 4) * 0.007;
      this.heaveV += (w2 * (za - this.heave) - cz * this.heaveV) * dt; this.heave += this.heaveV * dt;
      const pT = this.ax * k * 0.022 + (b[0] + b[1] - b[2] - b[3]) * 0.2, rT = -this.ay * 0.0068 / soft + (b[0] + b[2] - b[1] - b[3]) * 0.25;
      this.pitchV += (w2 * 0.8 * (pT - this.pitch) - cz * 0.75 * this.pitchV) * dt; this.pitch += this.pitchV * dt;
      this.rollV += (w2 * 0.8 * (rT - this.roll) - cz * 0.75 * this.rollV) * dt; this.roll += this.rollV * dt;
      for (let i = 0; i < 4; i++) this.susp[i] = b[i];
    }
  }
  /* The body mends itself: 3 % a second once nothing has hit you for four seconds */
  G.heal = function (car, dt) {
    if (car.health < (car.healthWas ?? 1)) car.calm = 0; else car.calm = (car.calm || 0) + dt;
    car.healing = car.alive && car.health > 0 && car.health < 1 && car.calm > 4; if (car.healing) { car.health = Math.min(1, car.health + .03 * dt); if (car.health === 1) car.healing = false; } car.healthWas = car.health;
  };
  G.Vehicle = Vehicle;

  /* A simple driver, used behind the menu and by the tests */
  G.autopilot = function (car, traffic, opt) {
    opt = opt || {};
    const R = G.ROAD, cruise = (opt.kmh || 150) / 3.6; let best = car.apLane === undefined ? 1 : car.apLane, score = -1e9;
    const free = R.lanes.map((ld, i) => {
      let gap = 220, v = cruise;
      for (const o of traffic) {
        if (o.dir < 0 || !o.on || (Math.abs(o.d - ld) > 2.6 && Math.abs(o.dTo - ld) > 2.2)) continue;
        const ds = o.s - car.s;
        if (ds > -9 && ds < 9 && i !== car.apLane) return { gap: -50, v: 0 };
        if (ds > 0 && ds - o.hl - car.hl < gap) { gap = ds - o.hl - car.hl; v = o.v; }
      }
      return { gap, v };
    });
    free.forEach((f, i) => { const sc = f.gap + f.v * 2 - Math.abs(R.lanes[i] - car.d) * 5; if (sc > score + (i === car.apLane ? -14 : 14)) { score = sc; best = i; } });
    if (free[best].gap < 0) best = car.apLane === undefined ? 1 : car.apLane;
    car.apLane = best;
    const err = R.lanes[best] - car.d, wantPsi = clamp(err * 0.06, -0.12, 0.12), f = free[best];
    const steer = clamp((wantPsi - car.psi) * 20 - car.r * 0.5, -1, 1);
    const safe = Math.max(0, f.gap - 10), vMax = Math.min(cruise, Math.sqrt(f.v * f.v + 2 * 4.5 * safe));
    const dv = vMax - car.vx;
    return { steer, throttle: dv > 0 ? sat(dv * 0.5) : 0, brake: dv < -1.5 ? sat(-dv * 0.16) : 0, nitro: false, handbrake: false, assist: true };
  };
})(typeof window !== 'undefined' ? window : globalThis);
