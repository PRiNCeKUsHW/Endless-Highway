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
      this.pm = G.partMat(false); this.body = new T.InstancedMesh(g.build(), this.pm, 12); this.body.count = 0; this.body.frustumCulled = false; scene.add(this.body);
    }
    /* Put a gun on the highest point of the car's roof */
    mount(model, id) {
      this.unmount(); const p = model.geo.attributes.position; let y = 0, z = 0; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < .12 && p.getY(i) > y) { y = p.getY(i); z = p.getZ(i); }
      this.gun = new T.Mesh(gunGeo(id), model.pmat); this.gun.receiveShadow = true; this.gun.position.set(0, y - .03, z); this.gz = z; this.gy = y; model.body.add(this.gun);
    }
    unmount() { if (this.gun) { this.gun.removeFromParent(); this.gun.geometry.dispose(); this.gun = null; } }
    clear() { this.flash = 0; this.blasts.length = 0; for (const m of [this.beam, this.mark, this.lane, this.body]) m.count = 0; }
    shot(g) { this.flash = 1; this.kick = g.id === 'mg' ? .03 : .12; }
    blast(x, y, z, size) { this.blasts.push({ x, y, z, size, t: 0 }); }
    shift(d) { for (const b of this.blasts) { b.x -= d.x; b.z -= d.z; } }
    /* C: combat state. org: world origin. expo: how much the picture will be brightened, so colours stay true at night */
    update(dt, C, path, org, cam, car, expo) {
      let nb = 0, nm = 0, nl = 0, nk = 0; const t = G.U.uTime.value, q = {}, a = {}, e = 1 / expo, at = (s, d, h, v) => { path.point(s, d, h, q); return v.set(q.x - org.x, q.y - org.y, q.z - org.z); };
      const spot = (p, size, r, g, b) => { if (nb >= 180) return; _m.compose(p, cam.quaternion, _s.set(size, size, size)); this.beam.setMatrixAt(nb, _m); this.beam.setColorAt(nb++, _c.setRGB(r * e, g * e, b * e)); };
      if (C) for (const b of C.shots) {
        const rocket = b.gun.blast, len = rocket ? 2.2 : b.gun.id === 'cannon' ? 9 : 6.5, k = Math.min(len, Math.max(.4, b.s - car.s - .3)) / b.vs; at(b.s, b.d, b.h, _a); at(b.s - b.vs * k, b.d - b.vd * k, b.h - b.vh * k, _b);
        const w = (rocket ? .5 : b.gun.id === 'cannon' ? .22 : .10) + _a.distanceTo(cam.position) * .0022; _x.copy(_a).sub(_b); _y.copy(cam.position).sub(_a).cross(_x).normalize(); _z.copy(_x).cross(_y).normalize(); _m.makeBasis(_x, _y.multiplyScalar(w), _z).setPosition(_b.lerp(_a, .5)); if (nb < 180) { this.beam.setMatrixAt(nb, _m); this.beam.setColorAt(nb++, _c.setRGB(12 * e, 6.5 * e, 1.8 * e)); } spot(_a, w * 2.6, 6, 2.8, .7);
      }
      this.flash = Math.max(0, this.flash - dt * 16); this.kick *= Math.exp(-14 * dt);
      if (this.gun) { this.gun.position.z = this.gz + this.kick; if (this.flash > 0) { this.gun.updateWorldMatrix(true, false); _a.set(0, .14, -.95).applyMatrix4(this.gun.matrixWorld); spot(_a, (.5 + Math.random() * .5) * (this.kick > .04 ? 1.8 : 1), 14 * this.flash, 8 * this.flash, 2.5 * this.flash); } }
      for (let i = this.blasts.length - 1; i >= 0; i--) { const b = this.blasts[i]; b.t += dt; const k = 1 - b.t / .3; if (k <= 0) { this.blasts.splice(i, 1); continue; } const near = sat(_a.set(b.x, b.y + 1, b.z).distanceTo(cam.position) / 24 - .1); spot(_a, (6 + b.t * 34) * b.size * (.35 + .65 * near), 9 * k * k * near, 4.5 * k * k * near, 1.3 * k * k * near); }
      if (C) for (const m of C.mines) {
        const ds = m.s - car.s; if (ds < -12 || ds > 330 || nm >= 12) continue; const beat = .5 + .5 * Math.sin(t * (ds < 90 ? 18 : 9)), near = sat((330 - ds) / 40);
        path.at(m.s, a); at(m.s, m.d, 0, _a); _m.makeRotationY(-a.th).setPosition(_a); this.body.setMatrixAt(nm++, _m); spot(_b.copy(_a).setY(_a.y + .3), 1.6 + beat * .8, 5 * beat, .12, .04);
        if (ds > 11) { const dist = at(m.s, m.d, 2.4 + ds * .010, _b).distanceTo(cam.position), sz = (1.15 + dist * .040) * (1 + beat * .10) * near; _m.compose(_b, cam.quaternion, _s.set(sz, sz, sz)); this.mark.setMatrixAt(nk, _m); const l = (1.2 + beat * .9) * e; this.mark.setColorAt(nk++, _c.setRGB(l, l, l)); }
        for (let i = 0; i < 4 && nl < 48; i++) { const s = m.s - 7 - i * 12; path.at(s, a); at(s, m.d, .025, _b); _m.compose(_b, _q.setFromEuler(_e.set(Math.atan(a.g), -a.th, 0, 'YXZ')), _s.set(3.1, 1, 12)); this.lane.setMatrixAt(nl, _m); const l = (.5 + 1.1 * (.5 + .5 * Math.sin(t * 9 + i * 1.3))) * near * (1 - i * .16) * e; this.lane.setColorAt(nl++, _c.setRGB(l, l, l)); }
      }
      for (const [m, n] of [[this.beam, nb], [this.mark, nk], [this.lane, nl], [this.body, nm]]) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
    }
    dispose() { this.unmount(); for (const m of [this.beam, this.mark, this.lane, this.body]) { m.removeFromParent(); m.geometry.dispose(); m.dispose(); if (m === this.mark || m === this.lane) m.material.map.dispose(); m.material.dispose(); } }
  }
  const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _a = new T.Vector3(), _b = new T.Vector3(), _x = new T.Vector3(), _y = new T.Vector3(), _z = new T.Vector3(), _s = new T.Vector3(), _c = new T.Color();
  G.Arms = Arms;
})(window);
