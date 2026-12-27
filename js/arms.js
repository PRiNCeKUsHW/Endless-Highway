/* Draws guns, bullets, mines and their warnings. The rules are in combat.js. */
(function (root) {
  'use strict';
  const G = root.G, T = root.THREE, { sat } = G;
  const DARK = [.035, .037, .042], STEEL = [.32, .33, .35], RED = [.8, .03, .02], ID = { at: (x, y, z) => [x, y, z] };

  /* Roof guns, pointing forward (-z). Returns the geometry; the muzzle is about where z is lowest */
  const BUILD = {
    mg(g) { g.box(ID, 0, .13, .02, .15, .13, .40, DARK, [.45, .7, 0, 0]); g.box(ID, .13, .12, .06, .11, .12, .20, [.10, .12, .07], [.7, .2, 0, 0]); for (const [x, y] of [[-.035, .11], [.035, .11], [0, .165]]) g.tube([x, y, -.15], [x, y, -.72], .019, .019, 8, STEEL, [.3, 1, 0, 0]); g.tube([0, .13, -.50], [0, .13, -.55], .065, .065, 10, DARK, [.4, .8, 0, 0]); },
    scatter(g) { g.box(ID, 0, .13, .06, .24, .13, .34, DARK, [.45, .7, 0, 0]); for (const x of [-.06, .06]) { g.tube([x, .14, -.08], [x, .14, -.50], .05, .058, 12, STEEL, [.3, 1, 0, 0]); g.tube([x, .14, -.49], [x, .14, -.505], .045, 0, 12, [.004, .004, .004], [1, 0, 0, 0]); } },
    cannon(g) { g.box(ID, 0, .15, .10, .28, .20, .46, [.11, .13, .08], [.55, .4, 0, 0]); g.tube([0, .16, -.10], [0, .16, -1.0], .05, .042, 12, DARK, [.35, .9, 0, 0]); g.tube([0, .16, -.92], [0, .16, -1.12], .072, .072, 12, STEEL, [.35, .9, 0, 0]); },
    rocket(g) { g.box(ID, 0, .17, .0, .40, .22, .66, [.11, .13, .08], [.55, .4, 0, 0]); for (const x of [-.10, .10]) for (const y of [.12, .22]) { g.tube([x, y, -.32], [x, y, -.345], .046, .046, 12, DARK, [.4, .7, 0, 0]); g.tube([x, y, -.34], [x, y, -.43], .036, 0, 10, RED, [.4, .2, .25, 0]); } }
  };
  function gunGeo(id) { const g = new G.Geo(); g.box(ID, 0, .035, .04, .20, .10, .28, DARK, [.6, .5, 0, 0]); BUILD[id](g); return g.build(); }

  /* Red warning sign with a bomb on it */
  function markTex() {
    const c = G.tex.canvas(128, 128), g = c.getContext('2d'), dia = r => { g.beginPath(); g.moveTo(64, 64 - r); g.lineTo(64 + r, 64); g.lineTo(64, 64 + r); g.lineTo(64 - r, 64); g.closePath(); }; g.lineJoin = 'round';
    dia(50); g.lineWidth = 18; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#e00a00'; g.strokeStyle = '#e00a00'; dia(48); g.lineWidth = 6; g.stroke(); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(61, 70, 18, 0, 7); g.fill(); g.save(); g.translate(74, 55); g.rotate(.75); g.fillRect(-6, -9, 12, 10); g.restore(); g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(78, 50); g.quadraticCurveTo(82, 40, 88, 46); g.stroke(); return G.tex.fromCanvas(c, true);
  }
  function stripeTex() { const c = G.tex.canvas(64, 128), g = c.getContext('2d'); g.fillStyle = 'rgba(255,0,0,.42)'; g.fillRect(0, 0, 64, 128); g.fillStyle = 'rgba(255,0,0,1)'; g.fillRect(0, 0, 5, 128); g.fillRect(59, 0, 5, 128); for (const y of [0, 64]) { g.beginPath(); g.moveTo(5, y + 46); g.lineTo(32, y + 14); g.lineTo(59, y + 46); g.lineTo(59, y + 64); g.lineTo(32, y + 32); g.lineTo(5, y + 64); g.fill(); } return G.tex.fromCanvas(c, true); }

  class Arms {
    constructor(scene) {
      this.scene = scene; this.flash = 0; this.kick = 0; this.blasts = []; const flat = () => new T.PlaneGeometry(1, 1), inst = (g, m, n, order) => { const o = new T.InstancedMesh(g, m, n); o.setColorAt(0, new T.Color(1, 1, 1)); o.count = 0; o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o; };
      this.beam = inst(flat(), G.mat(new T.MeshBasicMaterial({ map: G.tex.glow, blending: T.AdditiveBlending, transparent: true, depthWrite: false, side: T.DoubleSide }), { key: 'glow', defines: { HAZE_FADE: 1 } }), 180, 26);
      // The sign shows through traffic and fog on purpose: a mine must never come as a surprise
      this.mark = inst(flat(), G.mat(new T.MeshBasicMaterial({ map: markTex(), transparent: true, depthWrite: false, depthTest: false }), { key: 'mark', defines: { NO_HAZE: 1 } }), 12, 28);
      this.lane = inst(flat().rotateX(-Math.PI / 2), G.mat(new T.MeshBasicMaterial({ map: stripeTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { key: 'mark', defines: { NO_HAZE: 1 } }), 48, 3);
      const g = new G.Geo(); g.tube([0, .02, 0], [0, .11, 0], .52, .46, 20, DARK, [.6, .5, 0, 0]); g.tube([0, .11, 0], [0, .112, 0], .46, 0, 20, [.09, .09, .10], [.5, .6, 0, 0]); g.tube([0, .11, 0], [0, .20, 0], .17, .13, 14, RED, [.3, 0, 7, 0]); g.tube([0, .20, 0], [0, .202, 0], .13, 0, 14, RED, [.3, 0, 7, 0]); for (let i = 0; i < 6; i++) { const a = i * 1.047; g.tube([Math.cos(a) * .37, .10, Math.sin(a) * .37], [Math.cos(a) * .37, .17, Math.sin(a) * .37], .03, .02, 6, STEEL, [.3, 1, 0, 0]); }
      this.pm = G.partMat(false); const kit = new G.Geo(); kit.box(ID, 0, .035, .04, .24, .10, .34, DARK, [.6, .5, 0, 0]); BUILD.mg(kit); this.foeGun = new T.InstancedMesh(kit.build(), this.pm, 4);
      const bar = new G.Geo(); bar.box(ID, 0, .06, 0, 1.0, .11, .16, RED, [.3, 0, 5, 0]); bar.box(ID, 0, 0, 0, .9, .04, .12, DARK, [.6, .4, 0, 0]); for (const x of [-.86, .86]) for (const z of [-1.5, -.5, .6, 1.6]) bar.tube([x, -.86, z], [x * 1.32, -.86, z], .07, .004, 8, STEEL, [.3, 1, 0, 0]); this.foeBar = new T.InstancedMesh(bar.build(), this.pm, 4);   // rammers: a red light bar and spikes along the sides
      // Boss truck: armour plates with hazard stripes, spikes, warning lamps and two bomb hatches on the back; drawn round the ordinary truck
      const K = G.TYPES.truck, W = K.W / 2, L = K.L / 2, H = K.H, kb = new G.Geo(), P = [.6, .3, 0, 0], LMP = [.3, 0, 5, 0]; kb.box(ID, 0, H * .60, L + .08, K.W + .06, H * .82, .14, [.16, .004, .004], [.45, .2, 0, 0]); kb.box(ID, 0, H + .08, .3, K.W * .9, .16, K.L * .7, DARK, P);
      for (const y of [H * .34, H * .80]) kb.box(ID, 0, y, L + .10, K.W + .12, .34, .14, DARK, P); for (let i = 0; i < 6; i++) kb.box(ID, -W + (i + .5) * W / 3, H * .34, L + .175, W / 6, .34, .02, [.95, .50, .02], [.5, 0, 0, 0]);
      for (const x of [-W * .5, W * .5]) { kb.box(ID, x, H * .55, L + .09, W * .72, H * .20, .16, STEEL, [.4, .9, 0, 0]); kb.box(ID, x, H * .55, L + .18, W * .5, H * .12, .02, [.01, .01, .01], [.9, 0, 0, 0]); kb.box(ID, x * 1.7, H * .93, L + .10, .34, .22, .12, RED, LMP); }
      for (const x of [-1, 1]) { kb.box(ID, x * (W + .06), H * .36, .6, .10, .55, K.L * .62, DARK, P); for (let i = 0; i < 6; i++) kb.tube([x * W, H * .36, -L * .45 + i * L * .24], [x * (W + .42), H * .36, -L * .45 + i * L * .24], .10, .005, 8, STEEL, [.3, 1, 0, 0]); }
      for (let i = 0; i < 5; i++) kb.box(ID, (i - 2) * W * .38, H + .24, L - .3, .26, .17, .22, RED, LMP); this.bossKit = new T.InstancedMesh(kb.build(), this.pmBoss = G.partMat(false, true), 1);
      for (const m of [this.foeGun, this.foeBar, this.bossKit]) { m.count = 0; m.frustumCulled = false; scene.add(m); }
      this.body = new T.InstancedMesh(g.build(), this.pm, 12); this.body.count = 0; this.body.frustumCulled = false; scene.add(this.body);
    }
    /* Put a gun on the highest point of the car's roof */
    mount(model, id) { this.turn = 0;
      this.unmount(); const p = model.geo.attributes.position; let y = 0, z = 0; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < .12 && p.getY(i) > y) { y = p.getY(i); z = p.getZ(i); }
      this.gun = new T.Mesh(gunGeo(id), model.pmat); this.gun.receiveShadow = true; this.gun.position.set(0, y - .03, z); this.gz = z; this.gy = y; model.body.add(this.gun);
    }
    unmount() { if (this.gun) { this.gun.removeFromParent(); this.gun.geometry.dispose(); this.gun = null; } }
    clear() { this.flash = 0; this.blasts.length = 0; for (const m of [this.beam, this.mark, this.lane, this.body, this.foeGun, this.foeBar, this.bossKit]) m.count = 0; }
    shot(g) { this.flash = 1; this.kick = g.id === 'mg' ? .03 : .12; }
    blast(x, y, z, size) { this.blasts.push({ x, y, z, size, t: 0 }); }
    shift(d) { for (const b of this.blasts) { b.x -= d.x; b.z -= d.z; } }
    /* C: combat state. org: world origin. expo: how much the picture will be brightened, so colours stay true at night */
    update(dt, C, path, org, cam, car, expo, foes, F) {
      let nb = 0, nm = 0, nl = 0, nk = 0; const t = G.U.uTime.value, q = {}, a = {}, e = 1 / expo, at = (s, d, h, v) => { path.point(s, d, h, q); return v.set(q.x - org.x, q.y - org.y, q.z - org.z); };
      const spot = (p, size, r, g, b) => { if (nb >= 180) return; _m.compose(p, cam.quaternion, _s.set(size, size, size)); this.beam.setMatrixAt(nb, _m); this.beam.setColorAt(nb++, _c.setRGB(r * e, g * e, b * e)); };
      if (C) for (const b of C.shots) {
        const rocket = b.gun.blast, len = rocket ? 2.2 : b.gun.id === 'cannon' ? 9 : 6.5, k = Math.min(len, Math.max(.4, b.s - car.s - .3)) / b.vs; at(b.s, b.d, b.h, _a); at(b.s - b.vs * k, b.d - b.vd * k, b.h - b.vh * k, _b);
        const w = (rocket ? .5 : b.gun.id === 'cannon' ? .22 : .10) + _a.distanceTo(cam.position) * .0022; _x.copy(_a).sub(_b); _y.copy(cam.position).sub(_a).cross(_x).normalize(); _z.copy(_x).cross(_y).normalize(); _m.makeBasis(_x, _y.multiplyScalar(w), _z).setPosition(_b.lerp(_a, .5)); if (nb < 180) { this.beam.setMatrixAt(nb, _m); this.beam.setColorAt(nb++, _c.setRGB(12 * e, 6.5 * e, 1.8 * e)); } spot(_a, w * 2.6, 6, 2.8, .7);
      }
      this.flash = Math.max(0, this.flash - dt * 16); this.kick *= Math.exp(-14 * dt);
      if (this.gun) { const tg = C && C.target, want = tg && tg.foe ? Math.atan2(tg.d - car.d, tg.s - car.s) - car.psi : 0, off = Math.atan2(Math.sin(want - this.turn), Math.cos(want - this.turn)); this.turn += off * Math.min(1, dt * 16); this.gun.rotation.y = -this.turn; this.gun.position.set(Math.sin(this.turn) * -this.kick, this.gy, this.gz + Math.cos(this.turn) * this.kick); if (this.flash > 0) { this.gun.updateWorldMatrix(true, false); _a.set(0, .14, -.95).applyMatrix4(this.gun.matrixWorld); spot(_a, (.5 + Math.random() * .5) * (this.kick > .04 ? 1.8 : 1), 14 * this.flash, 8 * this.flash, 2.5 * this.flash); } }
      for (let i = this.blasts.length - 1; i >= 0; i--) { const b = this.blasts[i]; b.t += dt; const k = 1 - b.t / .3; if (k <= 0) { this.blasts.splice(i, 1); continue; } const near = sat(_a.set(b.x, b.y + 1, b.z).distanceTo(cam.position) / 24 - .1); spot(_a, (6 + b.t * 34) * b.size * (.35 + .65 * near), 9 * k * k * near, 4.5 * k * k * near, 1.3 * k * k * near); }
      if (C) for (const m of C.mines) {
        const ds = m.s - car.s; if (ds < -12 || ds > 330 || nm >= 12) continue; const beat = .5 + .5 * Math.sin(t * (ds < 90 ? 18 : 9)), near = sat((330 - ds) / 40);
        path.at(m.s, a); at(m.s, m.d, m.hop || 0, _a); _m.makeRotationY(-a.th).setPosition(_a); this.body.setMatrixAt(nm++, _m); spot(_b.copy(_a).setY(_a.y + .3), 1.6 + beat * .8, 5 * beat, .12, .04);
        if (ds > 11) { const dist = at(m.s, m.d, 2.4 + ds * .010, _b).distanceTo(cam.position), sz = (1.15 + dist * .040) * (1 + beat * .10) * near; _m.compose(_b, cam.quaternion, _s.set(sz, sz, sz)); this.mark.setMatrixAt(nk, _m); const l = (1.2 + beat * .9) * e; this.mark.setColorAt(nk++, _c.setRGB(l, l, l)); }
        for (let i = 0; i < 4 && nl < 48; i++) { const s = m.s - 7 - i * 12; if (m.v !== undefined && s < car.s - 6) break; path.at(s, a); at(s, m.to === undefined ? m.d : m.to, .025, _b); _m.compose(_b, _q.setFromEuler(_e.set(Math.atan(a.g), -a.th, 0, 'YXZ')), _s.set(3.1, 1, 12)); this.lane.setMatrixAt(nl, _m); const l = (.5 + 1.1 * (.5 + .5 * Math.sin(t * 9 + i * 1.3))) * near * (1 - i * .16) * e; this.lane.setColorAt(nl++, _c.setRGB(l, l, l)); }
      }
      // Red cars: gun or light bar on the roof, a warning glow while they get ready, and the line a gunner is about to shoot along
      let fg = 0, fb = 0, bk = 0; for (const o of foes || []) {
        if (fg > 3 || fb > 3) break; path.at(o.s, a); at(o.s, o.d, o.H - .06 + o.hop, _a); const boss = o.foe === 'boss', gun = o.foe === 'gun' || boss, hot = o.mode === 'warn' || o.mode === 'act'; _m.compose(_a, _q.setFromEuler(_e.set(Math.atan(a.g) * (gun ? -1 : 1), -a.th - o.psi + (gun ? Math.PI : 0), 0, 'YXZ')), _s.setScalar(boss ? 2.4 : 1)); if (boss) { at(o.s, o.d, o.hop, _b); this.bossKit.setMatrixAt(bk++, _mk.compose(_b, _q2.setFromEuler(_e.set(Math.atan(a.g), -a.th - o.psi, 0, 'YXZ')), _s.setScalar(o.size))); } if (gun) this.foeGun.setMatrixAt(fg++, _m); else this.foeBar.setMatrixAt(fb++, _m);
        const p = .5 + .5 * Math.sin(t * (hot ? 26 : 7)); spot(_b.copy(_a).setY(_a.y + .1), hot ? 2.2 + p * 1.6 : 1.2, (hot ? 7 : 2.4) * (.3 + p), .10, .04);
        if (gun && o.flash > 0) { o.flash -= dt * 14; at(o.s - o.hl * .5, o.d, o.H + .1, _b); spot(_b, 1.6 + Math.random(), 14, 7, 2); }
        if (gun && hot && o.plan !== 'bomb') { const n = 5, s1 = Math.max(car.s - 4, o.s - 70), L = (o.s - o.hl - s1) / n; if (L > 1) for (let i = 0; i < n && nl < 48; i++) { const u = (i + .5) / n, s = o.s - o.hl - u * L * n, d = G.lerp(o.d, o.aim || car.d, sat(u * n * L / Math.max(1, o.s - o.hl - car.s))); path.at(s, a); at(s, d, .035, _b); _m.compose(_b, _q.setFromEuler(_e.set(Math.atan(a.g), -a.th, 0, 'YXZ')), _s.set(1.9, 1, L)); this.lane.setMatrixAt(nl, _m); const l = (o.mt > .75 || o.mode === 'act' ? 1.7 : .5 + p * .5) * e; this.lane.setColorAt(nl++, _c.setRGB(l, l, l)); } }
      }
      if (F) for (const b of F.shots) { at(b.s, b.d, b.h, _a); at(b.s + 4.5, b.d - b.vd / b.vs * -4.5, b.h, _b); const w = .16 + _a.distanceTo(cam.position) * .003; _x.copy(_a).sub(_b); _y.copy(cam.position).sub(_a).cross(_x).normalize(); _z.copy(_x).cross(_y).normalize(); _m.makeBasis(_x, _y.multiplyScalar(w), _z).setPosition(_b.lerp(_a, .5)); if (nb < 180) { this.beam.setMatrixAt(nb, _m); this.beam.setColorAt(nb++, _c.setRGB(12 * e, 1.2 * e, .5 * e)); } spot(_a, w * 3.2, 9, .9, .3); }
      for (const [m, n] of [[this.foeGun, fg], [this.foeBar, fb], [this.bossKit, bk], [this.beam, nb], [this.mark, nk], [this.lane, nl], [this.body, nm]]) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
    }
    dispose() { this.unmount(); for (const m of [this.beam, this.mark, this.lane, this.foeGun, this.foeBar, this.bossKit, this.body]) { m.removeFromParent(); m.geometry.dispose(); m.dispose(); if (m === this.mark || m === this.lane) m.material.map.dispose(); m.material.dispose(); } }
  }
  const _m = new T.Matrix4(), _mk = new T.Matrix4(), _q2 = new T.Quaternion(), _q = new T.Quaternion(), _e = new T.Euler(), _a = new T.Vector3(), _b = new T.Vector3(), _x = new T.Vector3(), _y = new T.Vector3(), _z = new T.Vector3(), _s = new T.Vector3(), _c = new T.Color();
  G.Arms = Arms;
})(window);
