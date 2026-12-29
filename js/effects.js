/* Things that move through the air or lie on the road: smoke, sparks, spray, rain, skid marks, pickups. */
(function (root) {
  'use strict';
  const G = root.G, T = root.THREE, U = G.U, MAX = 640;

  class Effects {
    constructor(scene) {
      this.scene = scene; this.parts = []; for (let i = 0; i < MAX; i++) this.parts.push({ t: 1, life: 1 }); this.n = 0;
      // Smoke and sparks share one draw call: alpha decides whether a puff covers or adds light
      const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      const A = (n, s) => { const a = new T.InstancedBufferAttribute(new Float32Array(MAX * s), s); a.setUsage(T.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.aP = A('aP', 4); this.aC = A('aC', 4); this.aV = A('aV', 4); g.instanceCount = 0;
      this.mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, uniforms: Object.assign({ map: { value: G.tex.puff }, uAmb: { value: new T.Color(1, 1, 1) } }, G.U),
        vertexShader: 'attribute vec4 aP, aC, aV; varying vec4 vC; varying vec2 vU; varying float vA; void main() { vC = aC; vU = position.xy + .5; vA = aV.w; vec4 m = modelViewMatrix * vec4(aP.xyz, 1.); vec2 q = position.xy; if (aV.w < .5) { vec3 v = (modelViewMatrix * vec4(aV.xyz, 0.)).xyz; vec2 d = v.xy; float l = max(length(d), .001); d /= l; m.xy += d * q.y * (aP.w + l * .045) + vec2(d.y, -d.x) * q.x * aP.w; } else { float c = cos(aV.x), s = sin(aV.x); m.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c) * aP.w; } gl_Position = projectionMatrix * m; }',
        fragmentShader: 'uniform sampler2D map; uniform vec3 uAmb; varying vec4 vC; varying vec2 vU; varying float vA; void main() { if (vA < .5) { vec2 d = abs(vU - .5) * 2.; float a = (1. - d.x) * (1. - d.y * d.y); gl_FragColor = vec4(vC.rgb * a * vC.a, 0.); } else { float a = texture2D(map, vU).a * vC.a; gl_FragColor = vA > 1.5 ? vec4(vC.rgb * a, a * .55) : vec4(vC.rgb * uAmb * a, a); } }' });
      this.mesh = new T.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 30; scene.add(this.mesh);
      this.makeRain(); this.makeSkids(); this.makePickups(); this.makeFlames();
    }
    add(x, y, z, vx, vy, vz, size, grow, life, r, gr, b, a, solid, grav, drag) { const p = this.parts[this.n = (this.n + 1) % MAX]; Object.assign(p, { x, y, z, vx, vy, vz, size, grow, life, t: 0, r, g: gr, b, a, solid, grav: grav || 0, drag: drag || 0, rot: Math.random() * 6.28, rv: (Math.random() - .5) * 2 }); }
    smoke(x, y, z, vx, vz, k, dark) { const c = dark ? .05 + Math.random() * .05 : .62; this.add(x, y, z, vx + (Math.random() - .5) * 1.6, .7 + Math.random() * 1.3, vz + (Math.random() - .5) * 1.6, .5 + Math.random() * .4, dark ? 2.4 : 3.2, dark ? 1.6 : 1.1, c, c, c * 1.04, k, 1, -.4, 1.6); }
    sparks(x, y, z, vx, vz, n, up) { for (let i = 0; i < n; i++) { const k = .6 + Math.random() * .8; this.add(x, y, z, vx * k + (Math.random() - .5) * 9, Math.random() * (up || 5), vz * k + (Math.random() - .5) * 9, .022 + Math.random() * .025, 0, .25 + Math.random() * .55, 14, 6.5 + Math.random() * 3, 1.6, 1, 0, 14, .5); } }
    debris(x, y, z, vx, vz, n) { for (let i = 0; i < n; i++) this.add(x, y, z, vx * (.4 + Math.random() * .8) + (Math.random() - .5) * 12, 1 + Math.random() * 6, vz * (.4 + Math.random() * .8) + (Math.random() - .5) * 12, .05 + Math.random() * .12, 0, .7 + Math.random() * .8, .05, .05, .055, 1, 1, 14, .4); }
    /* solid = 2 is fire: it glows by itself and half hides what is behind it */
    fire(x, y, z, vx, vz, size, life) { const h = .6 + Math.random() * .7; this.add(x + (Math.random() - .5) * size, y + Math.random() * size * .5, z + (Math.random() - .5) * size, vx + (Math.random() - .5) * size * 3, 1 + Math.random() * size * 1.5, vz + (Math.random() - .5) * size * 3, size * (.6 + Math.random() * .6), size * 1.3, life * (.6 + Math.random() * .7), 3.6 * h, 1.15 * h * h, .16 * h, .85, 2, -1.2, 2.2); }
    boom(x, y, z, vx, vz, k) {
      const n = G.Q.name === 'low' ? .5 : 1; for (let i = 0; i < 20 * k * n; i++) this.fire(x, y + .3, z, vx, vz, 1.5 * k, .55);
      for (let i = 0; i < 12 * k * n; i++) { const c = .035 + Math.random() * .05; this.add(x + (Math.random() - .5) * 2.4 * k, y + .6 + Math.random() * 1.6, z + (Math.random() - .5) * 2.4 * k, vx * .8 + (Math.random() - .5) * 5, 2 + Math.random() * 3.5, vz * .8 + (Math.random() - .5) * 5, 1.2 * k, 2.3 * k, 1.5 + Math.random() * 1.3, c, c, c * 1.05, .62, 1, -.5, 1.4); }
      this.sparks(x, y + .5, z, vx, vz, 34 * k * n | 0, 11); this.debris(x, y + .5, z, vx, vz, 16 * k * n | 0);
    }
    spray(x, y, z, vx, vz, a) { this.add(x, y, z, vx + (Math.random() - .5) * 2, 1 + Math.random() * 1.4, vz + (Math.random() - .5) * 2, .5, 4.4, .55, .66, .70, .74, a, 1, 2, 1.5); }

    makeRain() {
      const N = G.Q.name === 'low' ? 900 : 2200, g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(N * 3); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('aS', new T.InstancedBufferAttribute(s, 3)); g.instanceCount = N; this.rainN = N;
      this.rainU = { uV: { value: new T.Vector3() }, uOff: { value: new T.Vector3() }, uK: { value: 0 }, uCol: { value: new T.Vector3(1, 1, 1) } };
      this.rain = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.rainU, vertexShader: 'attribute vec3 aS; uniform vec3 uV, uOff; varying float vA; void main() { vec3 B = vec3(34., 16., 34.); vec3 p = fract(aS - uOff / B) * B - B * .5; vec4 m = viewMatrix * vec4(p + cameraPosition, 1.); vec3 v = (viewMatrix * vec4(uV, 0.)).xyz; vec4 e = m; e.xyz -= v * .020; vec2 d = normalize(e.xy / min(e.z, -.2) - m.xy / min(m.z, -.2) + 1e-5); vec4 q = position.y > .5 ? e : m; q.xy += vec2(d.y, -d.x) * position.x * (.0028 + -m.z * .0006); vA = position.y * smoothstep(-.4, -2.5, m.z) * smoothstep(-22., -8., m.z); gl_Position = projectionMatrix * q; }', fragmentShader: 'uniform float uK; uniform vec3 uCol; varying float vA; void main() { gl_FragColor = vec4(uCol, vA * uK); }' }));
      this.rain.frustumCulled = false; this.rain.renderOrder = 31; this.rain.visible = false; this.scene.add(this.rain);
    }
    makeSkids() {
      const n = this.sN = 700, g = this.sg = new T.BufferGeometry(); this.sp = new T.BufferAttribute(new Float32Array(n * 12), 3); this.sa = new T.BufferAttribute(new Float32Array(n * 4), 1); this.sp.setUsage(T.DynamicDrawUsage); this.sa.setUsage(T.DynamicDrawUsage); g.setAttribute('position', this.sp); g.setAttribute('aA', this.sa); const ix = []; for (let i = 0; i < n; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3); g.setIndex(ix); this.si = 0; this.last = [null, null, null, null];
      this.skids = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'attribute float aA; varying float vA; void main() { vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(.008, .008, .009, vA); }' })); this.skids.frustumCulled = false; this.skids.renderOrder = 1; this.scene.add(this.skids);
    }
    /* Lay tyre rubber for wheel w. p is a world point, r the sideways direction. */
    skid(w, p, r, a, wd) {
      const o = this.skids.position, L = this.last[w]; if (a <= .02) { this.last[w] = null; return; } const e = [p.x - r.x * wd - o.x, p.y + .012, p.z - r.z * wd - o.z, p.x + r.x * wd - o.x, p.y + .012, p.z + r.z * wd - o.z]; if (!L) { this.last[w] = { e, a: 0 }; return; } if (Math.hypot(e[0] - L.e[0], e[2] - L.e[2]) < .35) return;
      const i = this.si; this.si = (i + 1) % this.sN; this.sp.array.set([...L.e, ...e], i * 12); this.sa.array.set([L.a, L.a, a, a], i * 4); this.sp.needsUpdate = this.sa.needsUpdate = true; this.last[w] = { e, a };
    }
    makePickups() {
      // Coin: rimmed disc with an infinity mark
      const g = new G.Geo(), Y = [1, .62, .06], E = [.95, .55, .05], add = (geo, m, c, mt) => { const p = geo.attributes.position, n = geo.attributes.normal, b = g.p.length / 3, v = new T.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); g.p.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).transformDirection(m); g.n.push(v.x, v.y, v.z); g.c.push(...c); g.m.push(...mt); } const x = geo.index; for (let i = 0; i < x.count; i++) g.i.push(x.getX(i) + b); }, I = new T.Matrix4(), X = new T.Matrix4().makeRotationX(Math.PI / 2);
      add(new T.TorusGeometry(.46, .055, 6, 24), I, Y, [.26, 1, .20, 0]); add(new T.CylinderGeometry(.45, .45, .055, 24), X, E, [.34, 1, .12, 0]); for (const s of [-1, 1]) add(new T.TorusGeometry(.115, .034, 6, 14), new T.Matrix4().makeTranslation(s * .125, 0, 0).multiply(new T.Matrix4().makeScale(1.12, 1, 1.6)), Y, [.24, 1, .28, 0]);
      this.pm = G.partMat(false); this.coins = new T.InstancedMesh(g.build(), this.pm, 64); this.coins.frustumCulled = false; this.coins.count = 0; this.scene.add(this.coins);
      const h = new G.Geo(), sw = h; { const keep = [g.p, g.n, g.c, g.m, g.i]; g.p = sw.p; g.n = sw.n; g.c = sw.c; g.m = sw.m; g.i = sw.i; add(new T.CylinderGeometry(.24, .24, .85, 24), I, [.06, .30, .75], [.25, .6, .5, 0]); add(new T.SphereGeometry(.24, 24, 12), new T.Matrix4().makeTranslation(0, .425, 0), [.06, .30, .75], [.25, .6, .5, 0]); add(new T.CylinderGeometry(.07, .07, .2, 12), new T.Matrix4().makeTranslation(0, .72, 0), [.7, .7, .72], [.2, 1, 0, 0]); add(new T.CylinderGeometry(.247, .247, .16, 24), new T.Matrix4().makeTranslation(0, .05, 0), [.9, .95, 1], [.4, 0, 1.2, 0]);[g.p, g.n, g.c, g.m, g.i] = keep; }
      const w = new G.Geo(); for (const [x, y] of [[.86, .28], [.28, .86]]) w.box({ at: (a, b, c) => [a, b, c] }, 0, 0, 0, x, y, .2, [.12, .85, .34], [.35, .1, .9, 0]);
      const am = new G.Geo(), at = { at: (a, b, c) => [a, b, c] }; am.box(at, 0, 0, 0, .74, .42, .46, [.16, .20, .07], [.6, .2, .25, 0]); am.box(at, 0, .23, 0, .78, .07, .50, [.10, .13, .05], [.6, .2, .2, 0]); for (const x of [-.2, 0, .2]) { am.tube([x, .26, 0], [x, .48, 0], .06, .06, 10, [.95, .60, .10], [.25, 1, .35, 0]); am.tube([x, .48, 0], [x, .62, 0], .06, .012, 10, [.85, .28, .10], [.3, 1, .4, 0]); }
      this.nitro = new T.Mesh(h.build(), this.pm); this.fix = new T.Mesh(w.build(), this.pm); this.ammo = new T.Mesh(am.build(), this.pm); for (const m of [this.nitro, this.fix, this.ammo]) { m.visible = false; m.frustumCulled = false; this.scene.add(m); } this.items = [];
    }
    makeFlames() {
      const mk = c => { const m = new T.Mesh(new T.ConeGeometry(1, 1, 14, 6, true).translate(0, -.5, 0).rotateX(-Math.PI / 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { k: { value: 0 }, t: U.uTime, c: { value: new T.Color(c) }, n: U.tNoise }, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 vP; uniform float k, t; uniform vec3 c; uniform sampler2D n; void main() { float z = clamp(vP.z, 0., 1.), q = texture2D(n, vec2(atan(vP.y, vP.x) * .16, z * .5 - t * 3.7)).g; float a = pow(1. - z, 1.5) * smoothstep(.18, .75, q + (1. - z) * .5); gl_FragColor = vec4(mix(c, vec3(1., .95, 1.), pow(1. - z, 4.)) * a * k * 6., 1.); }' })); m.visible = false; m.renderOrder = 25; return m; };
      this.flames = [0, 1, 2, 3].map(() => mk('#3d7bff'));
    }
    attach(car) { for (const f of this.flames) f.removeFromParent(); this.ex = car.sp.exh; this.ex.forEach(([x, y], i) => { if (this.flames[i]) { this.flames[i].position.set(x, y, car.spec.L / 2 + .04); car.body.add(this.flames[i]); } }); }

    /* Place coins and other pickups ahead of the car */
    lay(s, path, r) {
      if (this.next === undefined) { this.next = s + 180; this.fixAt = s + r.range(900, 1700); } while (this.next < s + 520) { const a = this.next, R = G.ROAD.lanes, k = r.int(0, 2), sh = r(); if (this.items.length < 70) { const fix = a >= this.fixAt; if (fix) this.fixAt = a + r.range(1100, 2080);   // health at even gaps, about every 1.7 km
        if (fix || r.chance(.145)) this.items.push({ k: fix ? 'fix' : r.pick(['nitro', 'ammo']), s: a, d: R[k], h: .95 }); else { const to = sh < .4 ? G.clamp(k + (r.chance(.5) ? 1 : -1), 0, 2) : k, n = r.int(6, 10); for (let i = 0; i < n; i++) this.items.push({ k: 'coin', s: a + i * 8, d: G.lerp(R[k], R[to], G.smooth(.2, .8, i / (n - 1))), h: .85 }); } } this.next += r.range(150, 300); } void path;
    }
    clear() { this.items = []; this.next = undefined; for (const p of this.parts) p.t = p.life; this.sa.array.fill(0); this.sa.needsUpdate = true; this.last = [null, null, null, null]; this.skids.position.set(0, 0, 0); }
    shift(d) { for (const p of this.parts) { p.x -= d.x; p.z -= d.z; } this.skids.position.x -= d.x; this.skids.position.z -= d.z; }
    /* car: {s, d, hw, hl}; got(kind) is called for each pickup */
    update(dt, W, car, cam, vel, st, got) {
      const t = U.uTime.value, q = {}, a = {}; let n = 0; this.nitro.visible = this.fix.visible = this.ammo.visible = false;
      for (let i = this.items.length - 1; i >= 0; i--) {
        const o = this.items[i]; if (car && Math.abs(o.s - car.s) < car.hl + .7 && Math.abs(o.d - car.d) < car.hw + .55) { this.items.splice(i, 1); got(o.k, o); continue; } if (o.s < (car ? car.s : 0) - 25) { this.items.splice(i, 1); continue; }
        W.path.point(o.s, o.d, o.h + Math.sin(t * 2.4 + o.s) * .06, q); W.path.at(o.s, a); const x = q.x - W.org.x, y = q.y - W.org.y, z = q.z - W.org.z; if (o.k === 'coin') { if (n < 64) { _m.makeRotationY(t * 2.6 + o.s * .05).setPosition(x, y, z); this.coins.setMatrixAt(n++, _m); } } else { const m = this[o.k]; if (!m.visible) { m.visible = true; m.position.set(x, y, z); m.rotation.y = t * 1.8; } }
      }
      this.coins.count = n; this.coins.visible = n > 0; if (n) this.coins.instanceMatrix.needsUpdate = true;
      let k = 0; const P = this.aP.array, C = this.aC.array, V = this.aV.array;
      for (const p of this.parts) { if (p.t >= p.life) continue; p.t += dt; const u = p.t / p.life; if (u >= 1) continue; const dr = Math.exp(-p.drag * dt); p.vx *= dr; p.vz *= dr; p.vy = p.vy * dr - p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt; if (p.grav > 5 && p.y < st.ground + .03) { p.y = st.ground + .03; p.vy *= -.38; p.vx *= .7; p.vz *= .7; } p.rot += p.rv * dt;
        const o = k * 4; P[o] = p.x; P[o + 1] = p.y; P[o + 2] = p.z; P[o + 3] = p.size; C[o] = p.r; C[o + 1] = p.g; C[o + 2] = p.b; C[o + 3] = p.a * (p.solid ? Math.min(1, u * 9) * (1 - u) : 1 - u * u); if (p.solid) { V[o] = p.rot; V[o + 3] = p.solid; } else { V[o] = p.vx - vel.x * .8; V[o + 1] = p.vy; V[o + 2] = p.vz - vel.z * .8; V[o + 3] = 0; } k++; }
      this.mesh.geometry.instanceCount = k; this.mesh.visible = k > 0; if (k) this.aP.needsUpdate = this.aC.needsUpdate = this.aV.needsUpdate = true;
      const S = G.sky, l = S.si * .24 * S.day + .02, h = U.uHor.value; this.mat.uniforms.uAmb.value.setRGB(l * S.sun[0] + h.x * .75, l * S.sun[1] + h.y * .75, l * S.sun[2] + h.z * .75);
      const rk = U.uRain.value * (1 - st.tunnel); this.rain.visible = rk > .02; if (this.rain.visible) { const R = this.rainU, f = 11; R.uV.value.set(-vel.x + 1.5, -f, -vel.z); R.uOff.value.x = (R.uOff.value.x + (vel.x - 1.5) * dt) % 340; R.uOff.value.y = (R.uOff.value.y + f * dt) % 160; R.uOff.value.z = (R.uOff.value.z + vel.z * dt) % 340; R.uK.value = .10 + rk * .20; R.uCol.value.set(h.x * 1.3 + .10, h.y * 1.3 + .10, h.z * 1.3 + .12); this.rain.geometry.instanceCount = Math.floor(this.rainN * G.lerp(.35, 1, rk)); }
      this.flames.forEach((f, i) => { const on = st.boost > .02 && i < (this.ex ? this.ex.length : 0); f.visible = on; if (on) { const j = .85 + Math.random() * .3; f.scale.set(.085 * j, .085 * j, (.55 + Math.random() * .35) * st.boost); f.material.uniforms.k.value = st.boost; } });
    }
    dispose() { for (const m of [this.mesh, this.rain, this.skids, this.coins, this.nitro, this.fix, this.ammo, ...this.flames]) { m.removeFromParent(); m.geometry.dispose(); if (m.material.dispose) m.material.dispose(); if (m.dispose) m.dispose(); } }
  }
  const _m = new T.Matrix4();
  G.Effects = Effects;
})(window);
