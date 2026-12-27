/* NH∞ Endless Highway: starts everything, runs the loop, keeps score and moves the camera. */
(function () {
  'use strict';
  const G = window.G, T = window.THREE, { clamp, lerp, sat, smooth, damp } = G, U = G.U, $ = G.$;
  const V3 = (x, y, z) => new T.Vector3(x, y, z);

  // cloud, dark: sky cover and gloom. view: metres of clear air. rain: how hard it falls. s: how often it comes up
  const WEATHER = {
    sunny: { cloud: .40, dark: 0, view: 3300, rain: 0, name: 'Clear skies', w: 5 }, cloudy: { cloud: .72, dark: .45, view: 2300, rain: 0, name: 'Clouds moving in', w: 3 },
    rain: { cloud: .84, dark: .75, view: 1250, rain: .5, name: 'Rain ahead', w: 3 }, heavy: { cloud: .92, dark: .92, view: 620, rain: 1, name: 'Heavy rain', w: 1.4 },
    fog: { cloud: 1, dark: .55, view: 260, rain: 0, name: 'Fog on the road', w: 1.4 }, thunder: { cloud: .97, dark: 1, view: 800, rain: .9, name: 'Thunderstorm', w: 1.4, storm: 1 }
  };
  const HOURS = { sunrise: 6.5, day: 11, sunset: 17.7, night: 22 };

  const Game = {
    state: 'load', cam: new T.PerspectiveCamera(60, 1, .3, 9000), keys: {}, touchKeys: {}, usesTouch: false, camPos: V3(), camLook: V3(), camYaw: 0, shake: 0, fov: 60, time: 1, wx: Object.assign({}, WEATHER.sunny), wxName: 'sunny', wet: 0, hour: 9, cine: { t: 0, k: 0 }, acc: 0,

    async boot() {
      G.loadSave(); this.ui = new G.UI(this.actions()); const wait = () => new Promise(r => setTimeout(r, 0)), test = document.createElement('canvas').getContext('webgl2');
      if (!test) { window.GAME_FAIL('This browser cannot draw 3D', 'The game needs WebGL 2. Update your browser, or turn on hardware acceleration in its settings.'); return; } const lose = test.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      if (document.fonts && document.fonts.load) await Promise.race([Promise.all(['900 40px Overpass', '700 40px Overpass', '600 40px Overpass'].map(f => document.fonts.load(f, 'NH 100'))).catch(() => { }), new Promise(r => setTimeout(r, 1500))]);
      this.sound = new G.Sound(); this.R = new G.Render($('view')); this.R.setQuality(G.save.settings.quality);
      const steps = [...G.tex.steps.map(f => ['Mixing asphalt', f]), ['Growing trees', () => G.makeTrees(this.R.r)], ...this.sound.prep().map(f => ['Tuning engines', f]), ['Building cars', () => this.build()]];
      for (let i = 0; i < steps.length; i++) { this.ui.progress(i / steps.length * .6, steps[i][0]); if (i % 3 === 0 || i > steps.length - 3) await wait(); steps[i][1](); }
      this.newRoad(11, 60); let guard = 0; while (this.W.progress() < 1 && guard++ < 900) { this.W.update(this.car.s, 24); this.ui.progress(.6 + this.W.progress() * .3, 'Laying the road'); await wait(); }
      this.ui.progress(.9, 'Warming up'); await wait(); await this.warm(k => this.ui.progress(.9 + k * .1)); this.input(); this.toMenu(true); this.R.fade = 1; this.tick(1 / 60); this.ui.progress(1, 'Ready'); await wait();
      try { sessionStorage.removeItem('nh-retry'); } catch (e) { /* private browsing */ } const L = $('s-load'); L.hidden = false; L.classList.add('gone'); setTimeout(() => { L.hidden = true; }, 520); this.last = performance.now(); requestAnimationFrame(t => this.loop(t)); this.sound.loadMusic();
    },
    build() { G.makeMaterials(); this.W = new G.World(this.R.scene); this.fleet = new G.Fleet(this.R.scene); this.fx = new G.Effects(this.R.scene); this.arms = new G.Arms(this.R.scene); this.lights(); this.useCar(G.save.car); },
    /* Behind the loading screen: get every shader built now, so none has to be built in the middle of a race */
    async warm(note) {
      const R = this.R, M = G.M, q = new T.PlaneGeometry(1, 1), extra = new T.Group(), was = [], many = [M.leaf, M.rock].map(m => { const o = new T.InstancedMesh(q, m, 1); o.setColorAt(0, new T.Color()); o.castShadow = true; return o; });
      extra.add(...[M.road, M.land, M.prop, M.build, M.sign, M.water, M.fall].map(m => new T.Mesh(q, m)), ...many, new T.Sprite(M.mist)); R.scene.add(extra); this.sun(0, true);
      R.ask(this.cam); const all = [...R.r.info.programs], t0 = performance.now(); let n = 0; while (n < all.length && performance.now() - t0 < 40000) { await new Promise(r => setTimeout(r, 16)); n = all.filter(p => p.isReady()).length; if (note) note(n / all.length); }   // asked for all at once, they are built side by side and the page stays alive
      R.scene.traverse(o => { if (o.isLight) return; was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; }); R.frame(this.cam, 1 / 60, { hide: [] }); R.warm();   // one frame with everything on show, for those that only exist while drawing, such as shadows
      for (const [o, v, f] of was) { o.visible = v; o.frustumCulled = f; } R.scene.remove(extra); many.forEach(o => o.dispose()); q.dispose(); R.first = true;
    },
    lights() {
      const s = this.R.scene; if (!this.spot) { this.spot = new T.SpotLight(0xfff1dc, 0, 190, .50, 1, .75); this.lampLight = new T.PointLight(0xffc27a, 0, 26, 1.6); s.add(this.spot, this.spot.target, this.lampLight); }
      this.brakePool = new T.Mesh(new T.PlaneGeometry(4.4, 5).rotateX(-Math.PI / 2), G.mat(new T.MeshBasicMaterial({ map: G.tex.glow, color: 0, blending: T.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { key: 'glow', defines: { HAZE_FADE: 1 } })); this.brakePool.renderOrder = 20;
    },
    useCar(id, paint) {
      const spec = G.carById(id); this.arms.unmount(); if (this.model) this.model.dispose(); this.model = new G.Car(spec, paint || G.save.paint[id]); this.model.setLive(this.R.cube); this.R.scene.add(this.model.root); this.model.root.add(this.brakePool); this.brakePool.position.set(0, .04, spec.L / 2 + 1.9); this.fx.attach(this.model); this.arms.mount(this.model, this.war ? this.war.gun.id : G.save.gun);
      const old = this.car; this.car = new G.Vehicle(spec, G.save.upgrades[id]); if (old) { this.car.reset(old.s, old.d); } this.sound.setCar(spec);
    },
    /* Rebuild everything that depends on the graphics level */
    async rebuild(back) {
      if (this.busy) return; const s = this.car ? this.car.s : 60, seed = this.W.seed, was = this.state; this.busy = true; this.state = 'load';   // deaf to keys until it is done
      $('s-load').classList.remove('gone'); this.ui.show('s-load'); this.ui.progress(.2, 'Changing graphics'); await new Promise(r => setTimeout(r, 40));
      this.fx.dispose(); this.arms.dispose(); this.fleet.dispose(); this.model.dispose(); this.model = null; this.W.dispose(); this.R.cubeInit = false; this.R.setQuality(G.save.settings.quality); this.build(); const keep = this.keep; this.W.start(seed, s); this.car.reset(s, G.ROAD.lanes[1]); if (keep) Object.assign(this.car, keep); this.sun(0, true); let g = 0; while (this.W.progress() < 1 && g++ < 900) { this.W.update(s, 40); this.ui.progress(.3 + this.W.progress() * .65); await new Promise(r => setTimeout(r, 0)); }
      await this.warm(k => this.ui.progress(.95 + k * .05)); this.state = was; this.busy = false; this.snapCam(); this.last = performance.now(); if (back === 'pause') this.ui.show('s-pause'); else { this.ui.show('s-menu'); }
    },

    actions() {
      const g = this; return {
        sound: (n) => { g.sound.unlock(); g.sound.play(n, { vol: n === 'click' ? .5 : .8 }); }, play: () => g.play(), garage: () => g.toGarage(), menu: () => g.toMenu(), pause: () => g.pause(), resume: () => g.resume(), camera: () => g.nextCam(), gun: () => g.nextGun(), arm: id => g.arms.mount(g.model, id),
        paint: c => g.model.setPaint(c), preview: id => { g.useCar(id); g.car.reset(g.show.s, g.show.d); }, setting: k => { g.sound.volume(); if (k === 'time' || k === 'weather') g.pickSky(true); if (k === 'camera') g.snapCam(); },
        quality: from => { const c = g.car; g.keep = from === 'pause' ? { s: c.s, d: c.d, psi: c.psi, vx: c.vx, vy: c.vy, r: c.r, gear: c.gear, rpm: c.rpm, nitro: c.nitro, health: c.health, dist: c.dist } : null; g.rebuild(from); }, erased: () => { g.useCar('kestrel'); g.ui.menu(); }
      };
    },
    fadeTo(v, ms) { return new Promise(r => { const a = this.R.fade, t0 = performance.now(), f = () => { const k = Math.min(1, (performance.now() - t0) / ms); this.R.fade = lerp(a, v, k); if (k < 1) setTimeout(f, 16); else r(); }; f(); }); },
    newRoad(seed, s) { this.W.start(seed, s); this.traffic = new G.Traffic(seed); this.car.reset(s, G.ROAD.lanes[1]); this.car.vx = 27; this.car.gear = 1; this.war = this.foes = null; this.arms.clear(); this.fx.clear(); this.fx.next = undefined; this.sun(0, true); },
    fillRoad() { let n = 0; while (this.W.progress() < 1 && n++ < 900) this.W.update(this.car.s, 60); },

    toMenu(first) {
      const from = this.state; this.war = this.foes = null; this.arms.clear(); this.state = 'menu'; this.time = 1; this.ui.hud(false); this.ui.show('s-menu'); this.pickSky(true); this.sound.pause(false); this.sound.music('menu'); this.model.repair(); this.car.alive = true; this.car.health = 1; this.fx.items = [];
      if (from === 'garage' || from === 'over' || from === 'crash') { this.useCar(G.save.car); this.car.vx = 20; } if (from === 'over' || first || from === 'garage' || from === 'crash') { this.traffic.clear(); this.traffic.fill(this.car.s, .25); } this.cine.t = 0;
    },
    toGarage() {
      this.war = this.foes = null; this.arms.clear(); this.state = 'garage'; this.time = 1; this.ui.hud(false); this.sound.pause(false); this.sound.music('menu'); this.traffic.clear(); this.fx.items = []; let s = this.car.s + 20; const P = this.W.path; for (let i = 0; i < 60 && (P.feat(s, 60) || Math.abs(P.at(s, {}).k) > .0008); i++) s += 12;
      this.show = { s, d: G.ROAD.lanes[1], a: 2.55, e: .17, r: 6.2, va: .10 }; this.useCar(G.save.car); this.car.reset(s, this.show.d); this.ui.garage(G.save.car); this.wxT = null; Object.assign(this.wx, WEATHER.sunny); this.wet = 0; this.hour = 8.4; this.sun(0, true); this.snapCam();
    },
    async play() {
      if (this.starting) return; this.starting = true; this.sound.unlock(); this.sound.pause(false); await this.fadeTo(0, 220); this.state = 'load'; this.ui.show(null);
      this.useCar(G.save.car); this.newRoad((Math.random() * 1e9) | 0, 40); this.r = G.rng((Math.random() * 1e9) | 0); this.pickSky(true); this.fillRoad(); this.traffic.fill(this.car.s, .08); for (const o of this.traffic.list) if (o.on && o.dir > 0 && Math.abs(o.s - this.car.s) < 110) o.on = false;
      this.war = new G.Combat((Math.random() * 1e9) | 0, G.save.guns); this.foes = new G.Rivals((Math.random() * 1e9) | 0); this.war.pick(G.save.gun); this.arms.mount(this.model, this.war.gun.id);
      this.run = { score: 0, coins: 0, kills: 0, foes: 0, bosses: 0, near: 0, top: 0, combo: 1, bestCombo: 1, comboT: 0, level: 1, drift: 0, zone: null, t: 0 }; this.time = 1; this.shake = 0; this.R.aberr = 0; this.boost = 0; this.state = 'play'; this.ui.clearHud(); this.ui.hud(true, this.usesTouch); this.snapCam(); this.sound.music('drive'); this.starting = false; this.last = performance.now(); this.fadeTo(1, 380); this.ui.banner(this.usesTouch ? 'Fire at the car ahead. Dodge red bombs.' : 'F to fire. Dodge the red bombs');
    },
    pause() { if (this.state !== 'play') return; this.state = 'pause'; this.ui.hud(false); this.ui.show('s-pause'); this.sound.pause(true); this.keys = {}; this.touchKeys = {}; },
    resume() { if (this.state !== 'pause') return; this.state = 'play'; this.ui.show(null); this.ui.hud(true, this.usesTouch); this.sound.pause(false); this.last = performance.now(); },
    nextCam() { const s = G.save.settings; s.camera = (s.camera + 1) % 4; G.storeSave(); this.snapCam(); this.ui.toast(['Chase camera', 'Far camera', 'Bonnet camera', 'Cinematic camera'][s.camera]); },

    nextGun(id) { const C = this.war; if (!C || this.state !== 'play') return; const was = C.gun; if (id) C.pick(id); else C.next(); if (C.gun === was) { if (!id) this.ui.toast('More guns in the garage'); return; } G.save.gun = C.gun.id; G.storeSave(); this.arms.mount(this.model, C.gun.id); this.sound.play('shift', { vol: .5 }); },

    /* ---------- input ---------- */
    input() {
      const K = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'nitro', KeyF: 'fire', KeyJ: 'fire', ShiftLeft: 'hand', ShiftRight: 'hand' };
      addEventListener('keydown', e => { this.sound.unlock(); const k = K[e.code]; if (this.state === 'play' && k) { this.keys[k] = true; e.preventDefault(); } if (e.repeat) return;
        if (e.code === 'Escape') { if (this.state === 'play') this.pause(); else if (this.ui.current === 's-set') this.ui.closeSettings(); else if (this.state === 'pause') this.resume(); else if (this.state === 'garage') this.toMenu(); } if (e.code === 'KeyC' && this.state === 'play') this.nextCam(); if (e.code === 'KeyQ' || e.code === 'KeyE') this.nextGun(); const dg = /^Digit([1-4])$/.exec(e.code); if (dg) this.nextGun(G.GUNS[dg[1] - 1].id); if (e.code === 'KeyM') { const s = G.save.settings; s.sound = !s.sound; G.storeSave(); this.sound.volume(); this.ui.toast(s.sound ? 'Sound on' : 'Sound off'); } });
      addEventListener('keyup', e => { const k = K[e.code]; if (k) this.keys[k] = false; }); addEventListener('blur', () => { this.keys = {}; this.touchKeys = {}; });
      addEventListener('pointerdown', e => { this.sound.unlock(); if (e.pointerType === 'touch' && !this.usesTouch) { this.usesTouch = true; document.body.classList.add('touch'); if (this.state === 'play') this.ui.hud(true, true); if (this.state === 'menu') this.ui.menu(); } }, true);
      if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) { this.usesTouch = true; document.body.classList.add('touch'); }
      // Touch pads. A thumb may slide from one pad onto its neighbour; drifting off the pads keeps the last one pressed.
      const pads = [...document.querySelectorAll('#touch [data-k]')], held = new Map(), press = () => { const on = new Set(held.values()); for (const b of pads) { this.touchKeys[b.dataset.k] = on.has(b); b.classList.toggle('down', on.has(b)); } }, free = e => { if (held.delete(e.pointerId)) press(); };
      const under = e => { let hit = null, near = 12; for (const b of pads) { const r = b.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom)); if (d < near) { near = d; hit = b; } } return hit; };
      for (const b of pads) {
        b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) { /* mouse */ } held.set(e.pointerId, b); press(); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, free);
        b.addEventListener('pointermove', e => { if (!held.has(e.pointerId)) return; const q = under(e); if (q && q !== held.get(e.pointerId)) { held.set(e.pointerId, q); press(); } });
      }
      $('view').addEventListener('pointerdown', e => { if (this.state === 'play' && e.pointerType === 'mouse' && e.button === 0) this.keys.fire = true; }); addEventListener('pointerup', e => { if (e.pointerType === 'mouse') this.keys.fire = false; });
      addEventListener('contextmenu', e => e.preventDefault()); let drag = null; $('view').addEventListener('pointerdown', e => { if (this.state === 'garage') drag = { x: e.clientX, y: e.clientY }; }); $('s-garage').addEventListener('pointerdown', e => { if (e.target.id === 's-garage') drag = { x: e.clientX, y: e.clientY }; });
      addEventListener('pointermove', e => { if (!drag || this.state !== 'garage') return; const s = this.show; s.a -= (e.clientX - drag.x) * .007; s.e = clamp(s.e + (e.clientY - drag.y) * .004, .03, .75); s.va = 0; drag = { x: e.clientX, y: e.clientY }; }); addEventListener('pointerup', () => { drag = null; }); addEventListener('wheel', e => { if (this.state === 'garage') this.show.r = clamp(this.show.r + e.deltaY * .004, 4.2, 9); }, { passive: true });
      addEventListener('resize', () => { this.R.resize(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.state === 'play') this.pause(); else this.sound.pause(true); } else if (this.state !== 'pause') { this.sound.pause(false); this.last = performance.now(); } });
      $('view').addEventListener('webglcontextlost', e => { e.preventDefault(); window.GAME_FAIL('The graphics card stopped responding', 'This can happen when memory runs low. Reload to carry on; your progress is saved.'); });
    },
    pad() { return navigator.getGamepads ? Array.from(navigator.getGamepads()).find(q => q && q.connected && q.mapping === 'standard') : null; },
    padButtons() {   // Start and Y act once per press, on any screen
      const p = this.pad(), b = i => !!(p && p.buttons[i].pressed), start = b(9), y = b(3), x = b(2) || b(4); if (x && !this.padX) this.nextGun(); this.padX = x; if (start && !this.padStart) { if (this.state === 'play') this.pause(); else if (this.state === 'pause') this.resume(); else if (this.state === 'menu' || this.state === 'over') this.play(); } if (y && !this.padY && this.state === 'play') this.nextCam(); this.padStart = start; this.padY = y;
    },
    controls() {
      const k = this.keys, t = this.touchKeys, on = n => (k[n] || t[n] ? 1 : 0); let steer = on('right') - on('left'), gas = on('gas'), brake = on('brake'), nitro = !!on('nitro'), hand = !!on('hand'), fire = !!on('fire'); if (t.nitro || t.fire) gas = 1;   // one thumb cannot hold Go and another button together
      const p = this.pad(); if (p) { const x = p.axes[0]; if (Math.abs(x) > .1) steer = clamp(Math.sign(x) * Math.pow((Math.abs(x) - .1) / .9, 1.4), -1, 1); gas = Math.max(gas, p.buttons[7].value); brake = Math.max(brake, p.buttons[6].value); nitro = nitro || p.buttons[0].pressed; hand = hand || p.buttons[1].pressed; fire = fire || p.buttons[5].pressed; }
      return { steer, throttle: brake > .1 ? 0 : gas, brake, nitro, fire, handbrake: hand, assist: G.save.settings.assist };
    },

    /* ---------- sky and weather ---------- */
    pickSky(now) {
      const s = G.save.settings; if (s.time !== 'dynamic') this.hour = HOURS[s.time]; else if (now) this.hour = [7.2, 9, 12, 15.5, 16.9][Math.floor(Math.random() * 5)];
      if (s.weather !== 'dynamic') this.wxName = s.weather; else if (now) this.wxName = 'sunny'; this.wxT = 45 + Math.random() * 40; if (now) { Object.assign(this.wx, WEATHER[this.wxName]); this.wet = this.wx.rain > 0 ? 1 : 0; this.R.envT = 0; if (this.W && this.W.path) this.sun(0, true); }
    },
    sun(dt, force) {
      const s = G.save.settings, w = WEATHER[this.wxName]; if (this.state !== 'garage') { if (s.time === 'dynamic') this.hour = (this.hour + dt / 24) % 24; if (s.weather === 'dynamic' && this.state === 'play') { this.wxT -= dt; if (this.wxT < 0) { let sum = 0, pick = 'sunny'; const L = Object.entries(WEATHER).filter(([k]) => k !== this.wxName); for (const [, v] of L) sum += v.w; let x = Math.random() * sum; for (const [k, v] of L) { x -= v.w; if (x < 0) { pick = k; break; } } this.wxName = pick; this.wxT = 45 + Math.random() * 50; this.ui.banner(WEATHER[pick].name); } }
        const k = Math.min(1, dt * .16); for (const n of ['cloud', 'dark', 'rain']) this.wx[n] = lerp(this.wx[n], w[n], k); this.wx.view = Math.exp(lerp(Math.log(this.wx.view), Math.log(w.view), k)); this.wet = this.wx.rain > .05 ? Math.min(1, this.wet + dt * (.05 + this.wx.rain * .12)) : Math.max(0, this.wet - dt * .028); }
      if (w.storm && this.wx.rain > .4 && this.state !== 'garage') { this.bolt = (this.bolt || 4) - dt; if (this.bolt < 0) { this.bolt = 5 + Math.random() * 11; this.flash = 1; const d = .4 + Math.random() * 2.2; this.sound.play('thunder', { delay: d, vol: 1.15 - d * .3, rate: .85 + Math.random() * .3 }); } }
      this.flash = Math.max(0, (this.flash || 0) - dt * 2.6); const f = this.flash; U.uFlash.value = f > 0 ? f * f * (Math.random() < .3 ? .25 : 1) * 1.5 : 0;
      G.setSky(this.hour, this.wx); U.uWet.value = this.wet; U.uRain.value = this.wx.rain; if (this.R.r) this.R.env(force);
    },

    /* ---------- frame ---------- */
    loop(t) {
      requestAnimationFrame(q => this.loop(q)); if (window.GAME_DEAD) return; const ms = t - this.last; this.last = t; if (this.busy || this.state === 'load' || ms <= 0) return; this.padButtons(); if (this.state === 'pause') return;
      if (document.visibilityState === 'visible') this.R.pace(ms); this.tick(Math.min(ms / 1000, 1 / 18));
    },
    tick(real) {
      const g = this, car = g.car, W = g.W, P = W.path, dt = real * g.time, playing = g.state === 'play', p = _p; U.uTime.value += dt; g.sun(dt); P.at(car.s, p);
      const near = g.near = [], env = { grip: lerp(1, .70, g.wet * (1 - P.tunnelAt(car.s))), k: p.k, slope: p.g, rough: 1, draft: 1, crest: (P.at(car.s + 6, _q).g - p.g) / 6 }; let inp;
      const dens = playing ? sat(.10 + car.dist / 15000) : g.state === 'menu' ? .25 : g.run ? sat(.10 + car.dist / 15000) : .2;
      if (g.state === 'garage') { inp = null; }
      else {
        inp = playing ? g.controls() : g.state === 'menu' ? G.autopilot(car, g.traffic.list, { kmh: 118 }) : { steer: 0, throttle: 0, brake: .25, handbrake: car.vx > 4, assist: false }; g.traffic.update(dt, car, g.war && g.war.hold ? -1 : dens, { k: p.k, slow: 1 - .22 * g.wx.rain - (g.wx.view < 400 ? .15 : 0) });
        for (const o of g.traffic.list) if (o.on && o.dir > 0) { const ds = o.s - car.s; if (ds > 3 && ds < 32 && Math.abs(o.d - car.d) < 1.3 && !o.hit) env.draft = Math.min(env.draft, lerp(.68, 1, ds / 32)); }
        g.hits = 0; const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; g.scr = 0; for (let i = 0; i < n; i++) { P.at(car.s, p); env.k = p.k; env.slope = p.g; car.step(h, inp, env); G.collide(car, g.traffic, (v, c, o, first) => g.hit(v, c, o, first)); }
        if (g.war) g.fight(dt, inp, dens); if (playing && g.state === 'play') { g.scoring(dt, inp); g.mend(dt); } g.voice(dt, p);
      }
      if (playing) g.fx.lay(car.s, P, g.r);
      W.update(car.s, g.state === 'play' ? 2.2 : 3.5); g.place(dt, p, inp); g.camera(real, dt, p); g.draw(real, dt, p);
    },
    voice(dt, p) { const c = this.car, L = this.traffic.list, q = []; for (const o of L) { if (!o.on) continue; const ds = o.s - c.s, dd = o.d - c.d; if (Math.abs(ds) < 45) q.push({ o, w: ds * ds + dd * dd * 4 }); } q.sort((a, b) => a.w - b.w); this.near = q.slice(0, 4).map(({ o }) => { const v = o.dir > 0 ? o.v : -o.v, ds = o.s - c.s, rel = (v - c.vx) * Math.sign(ds || 1); return { dx: o.d - c.d, dz: ds, rel, v: Math.abs(c.vx - v), big: o.m > 9000 }; }); for (const o of L) if (o.on && o.honk === 1) { o.honk = 2; this.sound.play(o.m > 9000 ? 'airhorn' : 'horn', { vol: .55, pan: (o.d - c.d) / 6, rate: .92 + o.color * .16, gap: .8 }); } void dt; void p; },

    /* Guns, mines and blasts: run the rules, then show and score what happened */
    fight(dt, inp, dens) {
      const C = this.war, c = this.car, r = this.run, play = this.state === 'play', here = (s, d, h) => this.point(d, s, h), pan = d => clamp((d - c.d) / 6, -1, 1), F = this.foes; if (F) F.update(dt, c, this.traffic, C, dens); C.update(dt, c, this.traffic, dens, play && (inp.fire || (G.save.settings.autofire && !!C.target)));
      for (const e of C.events) {
        if (e.type === 'shot') { this.arms.shot(e.gun); this.sound.play('g_' + e.gun.id, { vol: e.gun.id === 'mg' ? .34 : .7, rate: .93 + Math.random() * .14 }); this.shake = Math.max(this.shake, { mg: .16, scatter: .36, cannon: .42, rocket: .3 }[e.gun.id]); }
        else if (e.type === 'hit') { const q = here(e.s, e.d, e.h), a = this.W.path.at(e.s, _q).th, v = e.o.v; this.fx.sparks(q.x, q.y, q.z, Math.sin(a) * v, -Math.cos(a) * v, e.gun.id === 'mg' ? 3 : 7, 4); if (e.gun.id === 'cannon') this.fx.debris(q.x, q.y, q.z, Math.sin(a) * v, -Math.cos(a) * v, 4); this.sound.play('ping', { vol: .30 / (1 + (e.s - c.s) / 60), rate: .8 + Math.random() * .5, pan: pan(e.d), gap: .06 }); }
        else if (e.type === 'boom') { const q = here(e.s, e.d, .1), a = this.W.path.at(e.s, _q).th, v = e.big ? c.vx * .5 : 12, far = Math.abs(e.s - c.s); this.fx.boom(q.x, q.y, q.z, Math.sin(a) * v, -Math.cos(a) * v, e.size); this.arms.blast(q.x, q.y, q.z, e.size); this.blastAt = { q, t: 0, k: e.size }; this.shake = Math.max(this.shake, Math.min(1.1, 1.1 * e.size / (1 + far / 28))); this.sound.play('boom', { vol: Math.min(1, 1.15 / (1 + far / 70)), rate: .85 + Math.random() * .25, delay: far / 500, pan: pan(e.d), gap: .05 }); }
        else if (e.type === 'foe') { if (!r.foeSeen) { r.foeSeen = true; this.ui.banner('Road rage! Red cars attack'); } else this.ui.toast('Enemy behind you', 'r'); this.sound.play('airhorn', { vol: .4, rate: 1.25 }); }
        else if (e.type === 'boss') { this.ui.banner('Boss truck ahead!'); this.sound.play('airhorn', { vol: .8, rate: .6 }); this.sound.play('airhorn', { vol: .8, rate: .6, delay: 1.1 }); }
        else if (e.type === 'bomb') this.sound.play('bump', { vol: .6, rate: .7, pan: pan(e.o.d) });
        else if (e.type === 'escaped') { if (play) this.ui.banner('The boss got away'); }
        else if (e.type === 'warn') { this.sound.play('beep', { vol: .5, rate: .7 }); this.sound.play('beep', { vol: .5, rate: .7, delay: .18 }); if (e.o.foe === 'ram') this.sound.play('horn', { vol: .5, rate: .7, pan: e.side * .8 }); }
        else if (e.type === 'dodge' && play) { r.score += 150; c.nitro = Math.min(1, c.nitro + .1); this.ui.toast('Dodged +150', 'y'); }
        else if (e.type === 'foeshot') { e.o.flash = 1; this.sound.play('g_mg', { vol: .55 / (1 + Math.abs(e.o.s - c.s) / 60), rate: .78, pan: pan(e.o.d) }); }
        else if (e.type === 'struck' && play) { const q = here(e.s, e.d, .8), v = this.vel(), f = e.f / c.t.armor; this.fx.sparks(q.x, q.y, q.z, v.x, v.z, 8, 4); this.sound.play('ping', { vol: .6, rate: .7 + Math.random() * .3 }); this.shake = Math.max(this.shake, .5); c.health -= f; r.combo = 1; r.comboT = 0; const u = this.model.mat.userData.u.uHurt; u.value = Math.min(1, u.value + f); r.shotSum = (U.uTime.value - (r.shotAt || -9) < 1.2 ? r.shotSum : 0) + f; if (r.shotSum === f) this.ui.toast('You are hit', 'r'); r.shotAt = U.uTime.value; if (c.health <= 0) this.wreck('Shot down'); }
        else if (e.type === 'scrape' || e.type === 'crunch') { const o = e.o, q = here(o.s, o.d + (e.side || 0) * o.hw, .6), a = this.W.path.at(o.s, _q).th; this.fx.sparks(q.x, q.y, q.z, Math.sin(a) * o.v, -Math.cos(a) * o.v, 16, 4); this.sound.play('bump', { vol: .7 / (1 + Math.abs(o.s - c.s) / 25), pan: pan(o.d), gap: .1 }); }
        else if (e.type === 'kill' && play && e.o.foe === 'boss') { r.kills++; r.foes++; r.bosses++; r.score += 5000 * r.bosses; r.coins += 300 * r.bosses; c.nitro = 1; c.health = Math.min(1, c.health + .4); C.refill(); this.ui.banner('Boss destroyed! +' + 300 * r.bosses + ' coins'); }
        else if (e.type === 'kill' && play && e.o.foe) { r.kills++; r.foes++; r.combo = Math.min(20, r.combo + 2); r.comboT = 7; r.bestCombo = Math.max(r.bestCombo, r.combo); const v = 500 + r.combo * 100; r.score += v; r.coins += 40; c.nitro = Math.min(1, c.nitro + .3); c.health = Math.min(1, c.health + .08); this.ui.toast('Enemy destroyed +' + v, 'y'); }
        else if (e.type === 'kill' && play) { const o = e.o, got = Math.max(2, Math.round(o.hp0 / 12)); r.kills++; if (r.comboT > 0) r.combo = Math.min(20, r.combo + 1); r.comboT = 5; r.bestCombo = Math.max(r.bestCombo, r.combo); const v = Math.round(o.hp0 * 2.2 * r.combo / 10) * 10; r.score += v; r.coins += got; c.nitro = Math.min(1, c.nitro + .08); this.ui.toast({ sedan: 'Car', hatch: 'Car', suv: 'SUV', van: 'Van', bike: 'Bike', truck: 'Truck', bus: 'Bus' }[o.type] + ' destroyed +' + v, 'y'); }
        else if (e.type === 'mine' && play) { r.score += 60; this.ui.toast('Bomb cleared +60', 'y'); }
        else if (e.type === 'hurt' && play) { const f = e.f / c.t.armor; c.health -= f; r.combo = 1; r.comboT = 0; this.R.aberr = Math.max(this.R.aberr, sat(e.f * 3)); c.pitchV += e.up * .12; c.rollV += (Math.random() - .5) * e.up * .3; const u = this.model.mat.userData.u.uHurt; u.value = Math.min(1, u.value + f); this.ui.toast('Body −' + Math.max(1, Math.round(f * 100)) + '%', 'r'); if (e.f > .2) { this.shake = 1.4; this.model.dent(0, .35, -c.hl * .8, .2, 1.1); } if (c.health <= 0) this.wreck('Blown up'); }
        else if (e.type === 'empty') { this.sound.play('click', { vol: .5, rate: .7 }); if (play && C.gun.ammo && !C.ammo[C.gun.id]) { this.ui.toast('Out of ammo', 'r'); this.nextGun('mg'); } } else if (e.type === 'hot') this.ui.toast('Gun too hot', 'r');
      } C.events.length = 0;
      if (c.landed) { this.sound.play('bump', { vol: Math.min(1, .3 + c.landed * .14) }); this.shake = Math.max(this.shake, c.landed * .16); const q = here(c.s, c.d, .1), v = this.vel(); this.fx.sparks(q.x, q.y, q.z, v.x * .8, v.z * .8, 14, 3); c.landed = 0; }
      const t = play ? C.danger(c) : null; if (t !== null && t < 2.6) this.sound.play('beep', { vol: .34, gap: lerp(.10, .42, t / 2.6), rate: t < 1 ? 1.2 : 1 });
      if (play && !r.warned && C.mines.some(m => m.s - c.s < 280)) { r.warned = true; this.ui.banner('Red bomb: dodge or shoot it'); }
      for (const o of this.traffic.list) if (o.on && o.hp < o.hp0 * .55 && Math.abs(o.s - c.s) < 150 && !(o.dead && o.hitT > 14)) { const bad = o.dead || o.hp < o.hp0 * .22; if (Math.random() < dt * (bad ? 24 : 11)) { const q = here(o.s + (o.dead ? 0 : o.hl * .6 * o.dir), o.d + (Math.random() - .5) * o.hw, o.H * .55 + o.hop), a = this.W.path.at(o.s, _q).th, v = (o.hit ? o.vs : o.v * o.dir) * .7, x = Math.sin(a) * v, z = -Math.cos(a) * v; if (bad) this.fx.fire(q.x, q.y, q.z, x, z, .75, .5); this.fx.smoke(q.x, q.y + .4, q.z, x, z, bad ? .45 : .28, true); } }
      for (const b of C.shots) if (b.gun.blast) { const q = here(b.s - 1.5, b.d, b.h); this.fx.add(q.x, q.y, q.z, 0, .3, 0, .25, 1.6, .7, .6, .6, .62, .4, 1, 0, 1); }
    },
    /* Screen box round the target, for the brackets and health bar */
    bracket() {
      const C = this.war, o = C && this.state === 'play' && C.target, L = [], red = this.foes && this.state === 'play' ? this.foes.alive(this.traffic) : []; let side = null;
      for (const f of red) { if (f.mode === 'warn' || f.mode === 'act') side = f.foe === 'ram' ? f.side : 0; if (f.foe === 'boss') continue; const q = this.point(f.d, f.s, f.H + .55 + f.hop).project(this.cam); if (q.z < 1 && Math.abs(q.x) < 1.05 && Math.abs(q.y) < 1) L.push({ x: clamp((q.x + 1) / 2 * innerWidth, 38, innerWidth - 38), y: (1 - q.y) / 2 * innerHeight - 4, hp: sat(f.hp / f.hp0), name: f.foe === 'gun' ? 'Gunner' : 'Rammer' }); } this.ui.foes(L); const big = red.find(f => f.foe === 'boss'); this.ui.boss(big ? { hp: sat(big.hp / big.hp0), mad: big.hp < big.hp0 * .4 } : null); this.ui.threat(side); if (!o || !o.on && o.row === undefined) { this.ui.aim(null); return; } const cam = this.cam, H = o.H || .5, q = this.point(o.d, o.s - (o.hl || 0), H / 2 + (o.hop || 0)), dist = q.distanceTo(cam.position), k = innerHeight / 2 / Math.tan(cam.fov * Math.PI / 360) / dist; q.project(cam); if (q.z > 1) { this.ui.aim(null); return; }
      const w = Math.max(16, (o.hw || .55) * 2.3 * k), h = Math.max(14, H * 1.15 * k); this.ui.aim({ x: (q.x + 1) / 2 * innerWidth - w / 2, y: (1 - q.y) / 2 * innerHeight - h / 2, w, h, hp: o.hp0 && !o.foe ? sat(o.hp / o.hp0) : -1 });
    },

    scoring(dt, inp) {
      const c = this.car, r = this.run, kmh = c.vx * 3.6; r.t += dt; r.top = Math.max(r.top, kmh); r.score += Math.max(0, c.sdot) * dt * (1 + Math.max(0, kmh - 100) / 90); r.comboT -= dt; if (r.comboT <= 0) r.combo = 1;
      for (const e of this.traffic.events) { if (!c.alive) break; if (e.type === 'land') { const q = this.point(e.o.d, e.o.s, .1); this.fx.sparks(q.x, q.y, q.z, 0, 0, 12, 4); this.sound.play('crash', { vol: .5 / (1 + Math.abs(e.o.s - c.s) / 30), rate: 1.1, gap: .1 }); continue; } if (e.type === 'near') { r.near++; if (r.comboT > 0) r.combo = Math.min(20, r.combo + 1); r.comboT = 4.5; r.bestCombo = Math.max(r.bestCombo, r.combo); const v = Math.round((120 + 160 * sat(1 - e.gap / .85) + e.rel * .5) * r.combo / 5) * 5; r.score += v; c.nitro = Math.min(1, c.nitro + .11); this.ui.toast((e.gap < .3 ? 'Too close +' : 'Close pass +') + v, 'y'); this.sound.play('near', { vol: .75, pan: (e.o.d - c.d) / 4, rate: .9 + sat(e.rel / 160) * .5 }); } else if (e.type === 'pass') { r.score += 25 * r.combo; c.nitro = Math.min(1, c.nitro + .02); } } this.traffic.events.length = 0;
      if (c.drift && Math.abs(c.vy) > 1.6) { r.drift += dt; r.score += dt * 160; c.nitro = Math.min(1, c.nitro + dt * .06); } else { if (r.drift > .9) this.ui.toast('Slide +' + Math.round(r.drift * 160), 'y'); r.drift = 0; }
      const lv = 1 + Math.floor(c.dist / 1500); if (lv > r.level) { r.level = lv; if (lv % 3) this.ui.banner('Stage ' + lv); } const z = this.W.path.zoneAt(c.s), f = this.W.path.feat(c.s); if (f && r.feat !== f) { r.feat = f; } void z; void inp;
      if (c.shifted > .24) this.sound.play('shift', { vol: .30, gap: .1 }); if (c.throttle < .2 && this.lastTh > .8 && c.rpm > c.t.redline * .62 && c.car.cls !== 'SUV') { for (let i = 0; i < 3; i++) if (Math.random() < .7) this.sound.play('pop', { vol: .16 + Math.random() * .16, delay: .05 + i * .09 + Math.random() * .05, rate: .8 + Math.random() * .5 }); } this.lastTh = c.throttle;
    },
    mend(dt) {
      const c = this.car, was = c.health; if (!G.save.settings.heal) { c.healing = false; return; } G.heal(c, dt);
      if (c.health > was) { const u = this.model.mat.userData.u.uHurt; u.value *= Math.max(0, (1 - c.health) / (1 - was)); if (c.health === 1) this.model.repair(); }   // scratches fade with it, dents go when it is whole
    },
    got(k) { const r = this.run, c = this.car; if (k === 'coin') { r.coins += 5; r.score += 10; this.sound.play('coin', { vol: .32, rate: 1 + Math.min(.5, (this.coinRun = (this.coinT > U.uTime.value - .7 ? (this.coinRun || 0) + 1 : 0)) * .04) }); this.coinT = U.uTime.value; } else if (k === 'nitro') { c.nitro = Math.min(1, c.nitro + .45); this.ui.toast('Nitro refill'); this.sound.play('buy', { vol: .4 }); } else if (k === 'ammo') { this.war.refill(); this.ui.toast('Ammo refill'); this.sound.play('buy', { vol: .4 }); } else { c.health = Math.min(1, c.health + .3); this.model.mat.userData.u.uHurt.value *= .5; this.ui.toast('Body repaired'); this.sound.play('buy', { vol: .4 }); } },

    /* v is the closing speed of the blow in metres per second */
    hit(v, c, o, first) {
      const car = this.car, q = this.point(c.px, c.py, .5), w = this.vel(); if (c.rail) { this.scr = Math.max(this.scr || 0, sat(car.vx / 30)); if (Math.random() < .5 * sat(car.vx / 20)) this.fx.sparks(q.x, q.y, q.z, w.x * .8, w.z * .8, 2, 3); }
      if (this.state === 'menu' || v < 1.2) return; const now = U.uTime.value; if (!o && now - (this.railT || -1) < .25) return; if (!o) this.railT = now; else { if (!first && now - (o.lastHit || -9) < .22) return; o.lastHit = now; }
      const heavy = o ? sat(o.m / 1500) : 1, e = v * heavy, hurt = (o ? Math.pow(Math.max(0, e - 1.2) / 25, 1.3) : Math.pow(v / 21, 1.5)) / car.t.armor; this.shake = Math.min(1.4, this.shake + .15 + e * .045); this.R.aberr = Math.max(this.R.aberr, sat(e / 14));
      this.fx.sparks(q.x, q.y, q.z, w.x * .7, w.z * .7, Math.min(46, 6 + e * 2 | 0), 6); if (e > 6) this.fx.debris(q.x, q.y, q.z, w.x * .7, w.z * .7, Math.min(20, e | 0)); if (e > 8) this.sound.play('crash', { vol: Math.min(1, .35 + e / 26), rate: .9 + Math.random() * .2, gap: .15 }); else this.sound.play('bump', { vol: Math.min(1, .3 + e / 9), rate: .85 + Math.random() * .3, gap: .08 }); if (e > 11) this.sound.play('glass', { vol: .5, delay: .06, gap: .3 });
      const dx = c.px - car.d, ds = c.py - car.s, cs = Math.cos(car.psi), sn = Math.sin(car.psi), lx = clamp(dx * cs - ds * sn, -car.hw, car.hw), lz = clamp(-(ds * cs + dx * sn), -car.hl, car.hl); this.model.dent(lx, .55, lz, Math.min(.30, .02 + e * .013), .75 + Math.min(.8, e * .03)); const u = this.model.mat.userData.u.uHurt; u.value = Math.min(1, u.value + hurt * 1.2);
      if (o && this.war && !o.dead) o.hp -= Math.max(0, v - 5) * 2.4; car.rollV += c.nx * Math.min(e, 14) * .05; car.pitchV -= Math.abs(c.ny) * Math.min(e, 14) * .04;   // a hard ram can set the other car on fire; the blow rocks yours
      if (this.state !== 'play') return; this.run.combo = 1; this.run.comboT = 0; car.health -= hurt; if (hurt > .02) this.ui.toast('Body −' + Math.max(1, Math.round(hurt * 100)) + '%', 'r'); if (car.health <= 0) this.wreck();
    },
    wreck(title) { const c = this.car; this.endTitle = title || 'Wrecked'; c.health = 0; c.alive = false; this.state = 'crash'; this.time = .28; this.crashT = 0; this.shake = 1.2; this.sound.music(null); this.ui.hud(false); this.cineK = { a: this.camYaw, s: c.s }; const L = this.model.root.position; for (let i = 0; i < 10; i++) this.fx.smoke(L.x, .8 + L.y, L.z, 0, 0, .5, true); },
    finish() {
      const r = this.run, s = G.save, c = this.car, score = Math.round(r.score), earn = r.coins + Math.round(score / 40), record = score > s.best; s.coins += earn; s.runs++; s.best = Math.max(s.best, score); s.bestDist = Math.max(s.bestDist, Math.round(c.dist)); G.storeSave(); this.state = 'over'; this.sound.music('menu');
      this.ui.over({ title: this.endTitle, kills: r.kills, foes: r.foes, bosses: r.bosses, record: record && s.runs > 1, score, dist: c.dist, top: r.top, near: r.near, combo: r.bestCombo, coins: earn }); if (record && score > 500) this.sound.play('buy', { vol: .7 });
    },

    /* ---------- placing things in the world ---------- */
    point(d, s, h) { const q = this.W.path.point(s, d, h, {}); return V3(q.x - this.W.org.x, q.y - this.W.org.y, q.z - this.W.org.z); },
    vel() { const c = this.car, a = _p.th + c.psi, f = c.vx, l = c.vy; return _v.set(Math.sin(a) * f + Math.cos(a) * l, 0, -Math.cos(a) * f + Math.sin(a) * l); },
    place(dt, p, inp) {
      const c = this.car, m = this.model, W = this.W; W.path.at(c.s, p); let q = this.point(c.d, c.s, 0); const sh = W.rebase(q.x, 0, q.z); if (sh) { this.R.shift(sh); this.fx.shift(sh); this.arms.shift(sh); if (this.blastAt) this.blastAt.q.sub(sh); this.camPos.sub(sh); this.camLook.sub(sh); if (this.fixed) this.fixed.sub(sh); q = this.point(c.d, c.s, 0); }
      const th = p.th + c.psi, tun = W.path.tunnelAt(c.s); m.root.position.copy(q); m.root.position.y += c.air; m.shade.position.y = .018 - c.air; m.root.rotation.set(Math.atan(p.g) * Math.cos(c.psi), -th, 0, 'YXZ'); m.body.position.y = c.heave; m.body.rotation.set(c.pitch, 0, -c.roll);
      m.wheels.forEach((w, i) => { w.hub.position.y = w.y + c.susp[i] * .6; w.hub.rotation.y = i < 2 ? -c.delta * 1.1 : 0; w.spin.rotation.x = (w.s > 0 ? -1 : 1) * c.spin; }); m.light(c.brakeOn && this.state !== 'garage' ? 1 : 0, tun, c.alive || U.uTime.value * G.FLASH % 1 > .5 ? 0 : 2);
      const lit = Math.max(U.uLamp.value, tun * .8), f = _d.set(Math.sin(th), Math.sin(Math.atan(p.g)), -Math.cos(th)); m.mat.userData.u.uHead.value = lit; this.spot.intensity = lit * (c.alive ? 150 - 95 * tun : 0); this.spot.position.copy(q).addScaledVector(f, c.hl - .1); this.spot.position.y += .72; this.spot.target.position.copy(q).addScaledVector(f, 46); this.spot.target.position.y += .1; this.spot.target.updateMatrixWorld(); U.uBeam.value.set(Math.sin(th), c.alive ? lit * (4.2 + 3.4 * this.wet * (1 - tun)) : 0, -Math.cos(th));
      this.brakePool.material.color.setRGB(.060, .003, .001).multiplyScalar(lit * (1 + c.brakeOn * 3)); this.brakePool.visible = lit > .03;
      // The nearest street or tunnel lamp passes over the paint
      const e = W.path.env(c.s, _env), step = tun > .3 ? 20 : 40, off = tun > .3 ? 5 : 20, ls = Math.round((c.s - off) / step) * step + off, on = tun > .3 ? tun : e.lit * U.uLamp.value; this.lampLight.intensity = on * 30; this.lampy = damp(this.lampy || 0, e.lit, 1.2, dt); if (on > .01) this.lampLight.position.copy(this.point(tun > .3 ? -8.7 : -4.3, ls, tun > .3 ? 6.4 : 8.5));
      // An explosion borrows that lamp for a moment, so everything near it is lit without the cost of another light
      const B = this.blastAt, L = this.lampLight; if (B && (B.t += dt) < .55) { L.color.setRGB(1, .45, .12); L.distance = 70; L.intensity = 1500 * B.k * Math.min(1, Math.pow(B.q.distanceTo(q) / 22, 2) + .06) * Math.pow(1 - B.t / .55, 2); L.position.set(B.q.x, B.q.y + 2.2, B.q.z); } else if (B) { this.blastAt = null; L.color.set(0xffc27a); L.distance = 26; }
      U.uCarPos.value.copy(q); this.boost = damp(this.boost || 0, c.boosting ? 1 : 0, 9, dt); if (!inp) return;
      const v = this.vel(), rt = _r.set(Math.cos(th), 0, Math.sin(th)), sl = Math.max(c.slipR > .11 ? c.slipR * 3 : 0, c.wheelspin * .9, inp.handbrake && c.vx > 6 ? .8 : 0, inp.brake > .8 && c.vx > 22 ? .30 : 0), dry = 1 - this.wet * .8 * (1 - tun);
      m.wheels.forEach((w, i) => { const x = w.hub.position.x, z = w.hub.position.z, g = this.point(c.d, c.s, 0).addScaledVector(rt, x).addScaledVector(f, -z), k = i > 1 ? sl : c.slipF > .16 ? c.slipF * 2 : inp.brake > .8 && c.vx > 22 ? .22 : 0; this.fx.skid(i, g, rt, sat(k) * .62 * dry, m.sp.tw * .42); if (k > .3 && c.vx > 4 && Math.random() < k * dt * 46) this.fx.smoke(g.x, g.y + .15, g.z, v.x * .35, v.z * .35, .30 * sat(k) * dry); if (this.wet * (1 - tun) > .25 && c.vx > 14 && Math.random() < dt * c.vx * .55) this.fx.spray(g.x, g.y + .1, g.z, v.x * .55, v.z * .55, .10 * this.wet * sat(c.vx / 45)); });
      for (const o of this.traffic.list) if (o.on && this.wet > .3 && Math.abs(o.s - c.s) < 90 && !W.path.tunnelAt(o.s) && Math.random() < dt * 13) { const g = this.point(o.d + (Math.random() - .5) * o.hw * 1.6, o.s - o.dir * o.hl, .15), a = W.path.at(o.s, _q).th; this.fx.spray(g.x, g.y, g.z, Math.sin(a) * o.v * o.dir * .55, -Math.cos(a) * o.v * o.dir * .55, .10 * this.wet); }
      if (c.health < .45 && Math.random() < dt * lerp(26, 5, c.health / .45)) { const g = q.clone().addScaledVector(f, c.car.id === 'vesper' || c.car.id === 'zenith' ? -c.hl * .7 : c.hl * .7); this.fx.smoke(g.x, g.y + .85, g.z, v.x * .5, v.z * .5, .32, true); }
    },

    snapCam() { this.camSnap = true; this.cine.t = 0; },
    camera(real, dt, p) {
      const c = this.car, W = this.W, cam = this.cam, port = innerHeight > innerWidth, kmh = c.vx * 3.6, sp = sat(kmh / 300); let mode = this.state === 'play' || this.state === 'pause' ? G.save.settings.camera : this.state === 'menu' ? 3 : this.state === 'garage' ? 4 : 5; const q = this.model.root.position, th = p.th + c.psi, snap = this.camSnap; this.camSnap = false; this.shake = Math.max(0, this.shake - real * 1.9);
      let fov = 60; cam.up.set(0, 1, 0);
      if (mode === 0 || mode === 1) {
        const far = mode === 1, slide = Math.atan2(c.vy, Math.max(c.vx, 6)), want = p.th + c.psi * .55 + slide * .35; this.camYaw = snap ? want : damp(this.camYaw, want, 7.5, dt); const acc = clamp(c.ax / 9, -1, 1), D = (far ? 8.6 : 5.3) + c.hl * .35 + sp * .5 + (this.boost || 0) * .75 + (this.lagA = damp(this.lagA || 0, acc * .55, 4, dt)), H = (far ? 2.9 : c.car.cls === 'SUV' ? 2.05 : 1.62) + sp * .05;
        const b = _d.set(-Math.sin(this.camYaw), 0, Math.cos(this.camYaw)), t = _a.copy(q).addScaledVector(b, D); const side = this.sideX = damp(this.sideX || 0, clamp(c.steer * -.35, -.4, .4), 3, dt); t.x += Math.cos(this.camYaw) * side; t.z += Math.sin(this.camYaw) * side; const gy = W.path.at(c.s - D, _q).y - W.org.y; t.y = Math.max(q.y, gy) * .5 + (q.y + gy) * .25 + H; if (snap) this.camPos.copy(t); else { this.camPos.x = t.x; this.camPos.z = t.z; this.camPos.y = damp(this.camPos.y, t.y, 14, dt); }
        this.camLook.copy(q).addScaledVector(b, -9 - sp * 10); this.camLook.y = lerp(W.path.at(c.s + 12, _q).y - W.org.y, q.y, .4) + (far ? 1.05 : .95); fov = 56 + sp * 17 + (this.boost || 0) * 9;
      } else if (mode === 2) { const f = _d.set(Math.sin(th), 0, -Math.cos(th)); this.camPos.copy(q).addScaledVector(f, c.hl * .32); this.camPos.y += (c.car.cls === 'SUV' ? 1.42 : 1.10) + c.heave; this.camLook.copy(this.camPos).addScaledVector(f, 20); this.camLook.y += -.7 + Math.sin(c.pitch) * 14 + Math.sin(Math.atan(p.g)) * 20; cam.up.set(Math.sin(-c.roll) * Math.cos(th), 1, Math.sin(-c.roll) * Math.sin(th)); fov = 64 + sp * 14 + (this.boost || 0) * 8; }
      else if (mode === 3) {
        const k = this.cine; k.t -= dt; if (k.t <= 0 || snap) { k.t = 7 + Math.random() * 3; k.k = this.state === 'menu' ? [0, 1, 2, 3, 4][(k.i = ((k.i === undefined ? -1 : k.i) + 1) % 5)] : [0, 3, 2, 1][(k.i = ((k.i || 0) + 1) % 4)]; k.u = 0; this.fixed = null; if (k.k === 1) { const sd = Math.random() < .5 ? -1 : 1, s = c.s + Math.max(60, c.vx * 3.4), tn = W.path.tunnelAt(s) > 0; this.fixed = this.point(tn || sd > 0 ? -1.2 : -15.6, s, 1 + Math.random() * 1.4); k.s = s; k.t = Math.max(4.5, Math.min(8, 60 / Math.max(c.vx, 8) + 4.4)); } } k.u += dt; const f = _d.set(Math.sin(p.th), 0, -Math.cos(p.th)), r = _r.set(Math.cos(p.th), 0, Math.sin(p.th)), t = this.camPos; let lk = .75;
        if (k.k === 1) { t.copy(this.fixed); const d = t.distanceTo(q); fov = clamp(1200 / d, 14, 60); if (c.s > k.s + 90) k.t = 0; } else if (k.k === 0) { t.copy(q).addScaledVector(f, -4.6 - k.u * .12).addScaledVector(r, 2.7 - k.u * .16); t.y += .72 + k.u * .04; fov = 48; } else if (k.k === 2) { t.copy(q).addScaledVector(f, 5.0 - k.u * .2).addScaledVector(r, 2.4 + k.u * .06); t.y += .85; fov = 44; } else if (k.k === 3) { t.copy(q).addScaledVector(f, -13 - k.u * .6).addScaledVector(r, 3 - k.u * .4); t.y += Math.min(4.2 + k.u * .5, W.path.tunnelAt(c.s) > 0 ? 4 : 12); fov = 52; lk = 1.2; } else { t.copy(q).addScaledVector(f, .4).addScaledVector(r, 3.1); t.y += .62; fov = 52; }
        const lim = this.fixed ? 0 : 1; if (lim) { const b = _b.copy(t).sub(q).dot(r) + c.d; if (b > -1) t.addScaledVector(r, -1 - b); if (b < -16) t.addScaledVector(r, -16 - b); } this.camLook.copy(q); this.camLook.y += lk; if (this.state === 'menu' && !port) this.camLook.addScaledVector(_b.copy(this.camLook).sub(t).normalize().cross(cam.up), -.22 * Math.min(6, t.distanceTo(q)) * .55);
      } else if (mode === 4) { const s = this.show; s.a += s.va * real; const a = s.a - p.th, R = port ? s.r * 2 : s.r; this.camPos.set(q.x - Math.sin(a) * Math.cos(s.e) * R, q.y + .55 + Math.sin(s.e) * R, q.z - Math.cos(a) * Math.cos(s.e) * R); this.camLook.copy(q); this.camLook.y += port ? -1.35 : .62; fov = 40; }
      else { this.crashT = (this.crashT || 0) + real; const a = (this.cineK ? this.cineK.a : p.th) + .5 + this.crashT * .22, R = 7.2 + this.crashT * .25, t = _a.set(q.x - Math.sin(a) * R, q.y + 2.1 + this.crashT * .12, q.z + Math.cos(a) * R); const r = _r.set(Math.cos(p.th), 0, Math.sin(p.th)), b = _b.copy(t).sub(q).dot(r) + c.d; if (b > -1) t.addScaledVector(r, -1 - b); if (b < -16) t.addScaledVector(r, -16 - b);
        for (const o of this.traffic.list) if (o.on && Math.abs(o.s - c.s) < 26) { const w = this.point(o.d, o.s, 0), ux = t.x - q.x, uz = t.z - q.z, l2 = ux * ux + uz * uz, k = clamp(((w.x - q.x) * ux + (w.z - q.z) * uz) / l2, .12, 1.2); if (Math.hypot(q.x + ux * k - w.x, q.z + uz * k - w.z) < o.hl * .8 + 1) t.y = Math.max(t.y, q.y + Math.min(6, G.TYPES[o.type].H / Math.max(.45, k) + 1)); }   // look over anything in the way
        if (this.crashT < .03) this.camPos.lerp(t, .1); else this.camPos.lerp(t, 1 - Math.exp(-3 * real)); this.camLook.lerp(_b.copy(q).setY(q.y + .6), 1 - Math.exp(-8 * real)); fov = 52; if (this.state === 'crash' && this.crashT > 1.5) this.time = Math.min(1, this.time + real * .8); if (this.state === 'crash' && this.crashT > 3.1) this.finish(); }
      if (port) fov = clamp(fov * 1.32, 20, 96); this.fov = snap ? fov : damp(this.fov, fov, mode === 3 ? 9 : 5, real); cam.fov = this.fov; cam.position.copy(this.camPos);
      const buzz = mode < 3 && this.state === 'play' ? sp * sp * .010 + (this.boost || 0) * .012 : 0, S = this.shake * this.shake, t = U.uTime.value * 1; if (S > 0 || buzz) { const n = (a, f) => G.noise(t * f, a * 9.7); cam.position.x += n(1, 17) * (S * .32 + buzz); cam.position.y += n(2, 19) * (S * .26 + buzz * 1.4); cam.position.z += n(3, 15) * S * .2; } if (cam.position.y < W.path.at(clamp(c.s, 0, 1e9), _q).y - W.org.y - 30) cam.position.y = q.y + 2; cam.lookAt(this.camLook); if (S > 0) cam.rotateZ(G.noise(t * 14, 77) * S * .05);
    },
    draw(real, dt, p) {
      const c = this.car, R = this.R, cam = this.cam, W = this.W, tun = W.path.tunnelAt(c.s); cam.aspect = innerWidth / Math.max(1, innerHeight); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); W.back.position.set(cam.position.x, -20 - (cam.position.y > 60 ? 0 : 0), cam.position.z); W.detail(cam.position, c.s); this.fleet.update(this.traffic.list, W.path, W.org, cam, (this.expo || 1) * G.sky.exp); this.arms.update(dt, this.war, W.path, W.org, cam, c, (this.expo || 1) * G.sky.exp, this.foes ? this.foes.alive(this.traffic) : null, this.foes); this.bracket();
      const vel = this.state === 'garage' ? _v.set(0, 0, 0) : this.vel(), st = { tunnel: tun, ground: this.model.root.position.y, boost: this.boost || 0 }; this.fx.update(dt, W, this.state === 'play' ? c : { s: c.s, d: 99, hw: 0, hl: 0 }, cam, vel, st, k => this.got(k));
      const f = _d.set(Math.sin(p.th), 0, -Math.cos(p.th)); R.lightAt(this.model.root.position, f); const mode = this.state === 'play' ? G.save.settings.camera : -1, hood = mode === 2;
      const kmh = c.vx * 3.6; R.aberr = damp(R.aberr, this.state === 'play' ? (this.boost || 0) * .75 + sat((kmh - 200) / 200) * .25 : 0, 5, real); R.lens = damp(R.lens, U.uRain.value * (1 - tun) * (hood ? 1 : .42) * (this.state === 'garage' ? 0 : 1), 2, real); this.expo = damp(this.expo || 1, lerp(1 + U.uNight.value * (.60 + this.wx.dark * lerp(.65, .10, this.lampy || 0)), 1.18, tun), 2.2, real);
      R.frame(cam, real, { cubeAt: _b.copy(this.model.root.position).setY(this.model.root.position.y + .85), hide: [this.model.root, this.fx.mesh, this.fx.rain, W.back.visible && G.Q.name === 'medium' ? W.group : this.fx.mesh], expo: this.expo, tunnel: tun, heat: 0, blur: this.state === 'garage' ? 0 : 1 });
      const live = this.state === 'play' || this.state === 'crash' || this.state === 'menu'; this.sound.update({ live, rpm: c.rpm, load: c.shift > 0 ? .1 : sat(c.throttle * 1.05), speed: c.vx * (this.state === 'menu' ? .55 : 1), slip: c.alive ? Math.max(c.slipR, c.slipF * .8, c.wheelspin * .25, c.brakeOn && c.ax < -8 ? .22 : 0) : .4, wet: this.wet * (1 - tun), rain: U.uRain.value, nitro: this.boost || 0, tunnel: tun, scrape: this.scr || 0, near: this.near, inside: hood });
      if (this.state === 'play') { const r = this.run; this.ui.drive({ score: r.score, dist: c.dist, level: r.level, coins: r.coins, kmh, gear: c.gear, shift: c.shift > 0, rpm: c.rpm / c.t.redline, nitro: c.nitro, health: c.health, healing: c.healing, combo: r.comboT > 0 ? r.combo : 1, gun: { name: this.war.gun.name, charge: this.war.charge, ammo: this.war.gun.heat ? null : this.war.ammo[this.war.gun.id], hot: this.war.hot && !!this.war.gun.heat } }); }
    }
  };
  const _p = {}, _q = {}, _env = {}, _a = V3(), _b = V3(), _d = V3(), _r = V3(), _v = V3(); void smooth;
  window.Game = Game; Game.boot().catch(e => { console.error(e); window.GAME_FAIL('The game could not start', 'Reload to try again. If it keeps happening, low graphics may help.', String(e && e.stack || e).slice(0, 500)); });
})();
