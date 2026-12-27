/* All sound is made in the browser. Engines are built from individual exhaust pulses for each
   cylinder, recorded into loops at several speeds, and blended by revs and load, the way sampled
   engines work in big racing games. Tunnels add a real echo. */
(function (root) {
  'use strict';
  const G = root.G, { clamp, lerp, sat, smooth } = G;
  const TAU = Math.PI * 2;

  /* Resonant filter run over a sample array */
  function biquad(x, type, f, q, sr, gain) {
    const w = TAU * f / sr, c = Math.cos(w), a = Math.sin(w) / (2 * q); let b0, b1, b2, a0 = 1 + a, a1 = -2 * c, a2 = 1 - a;
    if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; } else { b0 = a; b1 = 0; b2 = -a; }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; const y = new Float32Array(x.length), g = gain === undefined ? 1 : gain; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v * g; } return y;
  }
  const addTo = (a, b, g) => { for (let i = 0; i < a.length; i++) a[i] += b[i] * (g === undefined ? 1 : g); return a; };
  function level(x, peak) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); const k = peak / (m || 1); for (let i = 0; i < x.length; i++) x[i] *= k; return x; }
  function rms(x, r) { let m = 0; for (const v of x) m += v * v; const k = r / (Math.sqrt(m / x.length) || 1); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k * 1.1) / 1.1; return x; }

  /* Character per engine: firing order gaps (degrees), pipe resonances, roughness */
  const ENG = {
    6: { fire: [0, 120, 240, 360, 480, 600], amp: [1, .86, .94, 1, .82, .92], form: [[118, 3.2, 1], [236, 4, .8], [520, 3, .55], [1150, 2.4, .42], [2600, 2, .16]], rasp: .30, sub: .5 },
    8: { fire: [0, 90, 180, 270, 360, 450, 540, 630], amp: [1, .45, .95, .62, .5, 1, .42, .90], form: [[72, 3.2, 1.25], [148, 3.4, 1], [310, 2.6, .7], [760, 2.2, .36], [1700, 2, .12]], rasp: .34, sub: .9 },
    10: { fire: [0, 72, 144, 216, 288, 360, 432, 504, 576, 648], amp: [1, .72, .95, .78, .9, 1, .70, .96, .76, .88], form: [[150, 3, .8], [330, 4, 1], [780, 3.4, .85], [1650, 2.6, .55], [3300, 2.2, .24]], rasp: .40, sub: .35 },
    16: { fire: Array.from({ length: 16 }, (_, i) => i * 45), amp: Array.from({ length: 16 }, (_, i) => .7 + .3 * Math.sin(i * 2.7)), form: [[66, 3, 1.2], [132, 3.4, 1.1], [280, 2.6, .8], [620, 2.4, .5], [1400, 2, .2]], rasp: .26, sub: .9 }
  };
  function engineLoop(cyl, rpm, load, sr, seed) {
    const E = ENG[cyl] || ENG[6], cyc = 120 / rpm, k = Math.max(4, Math.round(1.0 / cyc)), n = Math.round(cyc * k * sr), x = new Float32Array(n), r = G.rng(seed), dur = Math.min(.028, cyc / E.fire.length * 2.6), len = Math.floor(dur * sr);
    for (let c = 0; c < k; c++) E.fire.forEach((d, j) => {
      const t0 = (c + d / 720 + (r() - .5) * .0035) * cyc * sr, a = E.amp[j] * (1 + (r() - .5) * (load ? .12 : .42)), f = load ? 135 + 60 * r() : 95 + 40 * r();
      for (let i = 0; i < len; i++) { const t = i / sr, e = Math.exp(-t * (load ? 210 : 260)), v = a * (e * Math.sin(TAU * f * t + .3) * 1.5 + (r() * 2 - 1) * E.rasp * (load ? 1 : .55) * Math.exp(-t * 330)); x[(Math.floor(t0 + i) % n + n) % n] += v; }
    });
    // Run twice and keep the second pass, so the loop has no seam
    const xx = new Float32Array(n * 2); xx.set(x); xx.set(x, n); const y = new Float32Array(n * 2); addTo(y, biquad(xx, 'lp', 150, .8, sr), E.sub * 1.4); for (const [f, q, g] of E.form) addTo(y, biquad(xx, 'bp', f, q, sr), g * (load ? 1 : f > 600 ? .45 : 1) * 2.2);
    addTo(y, biquad(xx, 'hp', 900, .7, sr), load ? .20 : .06); const o = y.slice(n); level(o, 1); const dr = load ? 1.7 : 1.15; for (let i = 0; i < n; i++) o[i] = Math.tanh(o[i] * dr); return rms(o, load ? .26 : .20);
  }

  const S = { };   // one-shot sounds: each returns [left] or [left, right] sample arrays
  const N = (sr, sec) => new Float32Array(Math.floor(sr * sec)), noise = (sr, sec, r) => { const x = N(sr, sec); for (let i = 0; i < x.length; i++) x[i] = r() * 2 - 1; return x; };
  const envl = (x, sr, a, d, p) => { for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] *= Math.min(1, t / a) * Math.pow(Math.max(0, 1 - t / d), p || 2); } return x; };
  const modal = (sr, sec, modes, r) => { const x = N(sr, sec); for (const [f, d, g] of modes) { const p = r() * 6; for (let i = 0; i < x.length; i++) x[i] += Math.sin(TAU * f * i / sr + p) * Math.exp(-i / sr * d) * g; } return x; };
  S.crash = (sr, r) => { const o = [0, 1].map(() => { const x = N(sr, 2.2), b = envl(biquad(noise(sr, 2.2, r), 'lp', 240, .9, sr), sr, .002, .45, 2.4); addTo(x, b, 3.4); addTo(x, envl(biquad(noise(sr, 2.2, r), 'bp', 900, .6, sr), sr, .001, .5, 2.6), 1.5); const m = []; for (let i = 0; i < 26; i++) m.push([180 * Math.pow(1.19, i) * (1 + r() * .06), 7 + i * .9 + r() * 8, .24 * r()]); addTo(x, modal(sr, 2.2, m, r)); for (let k = 0; k < 70; k++) { const s = Math.floor(sr * (.05 + Math.pow(r(), 1.6) * 1.4)), f = 2400 + r() * 6500, a = .22 * r() * Math.exp(-s / sr * 1.6); for (let i = 0; i < 1800 && s + i < x.length; i++) x[s + i] += Math.sin(TAU * f * i / sr) * Math.exp(-i / 260) * a; } for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 1.6); return x; }); return o; };
  S.bump = (sr, r) => { const x = N(sr, .5); addTo(x, envl(biquad(noise(sr, .5, r), 'lp', 190, 1, sr), sr, .002, .22, 2), 4); addTo(x, envl(biquad(noise(sr, .5, r), 'bp', 1300, .7, sr), sr, .001, .12, 2.5), 1); addTo(x, modal(sr, .5, [[210, 16, .5], [377, 20, .4], [612, 26, .3], [1130, 34, .18]], r)); return [level(x, .9)]; };
  S.shift = (sr, r) => { const x = N(sr, .16); addTo(x, envl(biquad(noise(sr, .16, r), 'bp', 420, 1.2, sr), sr, .001, .06, 2), 2); addTo(x, modal(sr, .16, [[95, 34, .8], [310, 50, .35], [1700, 90, .12]], r)); return [level(x, .8)]; };
  S.pop = (sr, r) => { const x = N(sr, .32); addTo(x, envl(biquad(noise(sr, .32, r), 'lp', 900, .8, sr), sr, .0006, .10, 2.2), 2.4); addTo(x, modal(sr, .32, [[70, 22, 1.1], [150, 28, .7]], r)); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 2.4); return [level(x, .85)]; };
  S.coin = (sr, r) => { const x = N(sr, .7), n = (f, t0, g) => { const s = Math.floor(t0 * sr); for (let i = 0; s + i < x.length; i++) { const t = i / sr; x[s + i] += g * (Math.sin(TAU * f * t) * Math.exp(-t * 7) + .45 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t * 14) + .22 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t * 26)); } }; n(1318.5, 0, .5); n(1975.5, .055, .6); void r; return [level(x, .7)]; };
  S.near = (sr, r) => { const f = d => { const x = noise(sr, .75, r), y = N(sr, .75); let l = 0, b = 0; for (let i = 0; i < x.length; i++) { const t = i / x.length, e = Math.exp(-Math.pow((t - (.38 + d * .06)) / .17, 2)), c = .02 + .20 * e; l += c * (x[i] - l - b * .7); b += c * l; y[i] = l * e; } return y; }; const a = f(-1), b = f(1), m = Math.max(...[a, b].map(v => v.reduce((q, z) => Math.max(q, Math.abs(z)), 0))); for (const v of [a, b]) for (let i = 0; i < v.length; i++) v[i] *= .9 / m; return [a, b]; };
  const horn = (fs, sec, dr) => (sr, r) => { const x = N(sr, sec); for (const f of fs) { let p = r(); for (let i = 0; i < x.length; i++) { p += f / sr * (1 + .002 * Math.sin(i / sr * 38)); const q = p % 1; x[i] += (q < .32 ? 1 : -.45) + .4 * Math.sin(TAU * p * 2); } } let y = biquad(x, 'bp', 1100, .7, sr); addTo(y, biquad(x, 'bp', 2300, 1.2, sr), .6); addTo(y, biquad(x, 'lp', 500, .7, sr), dr); for (let i = 0; i < y.length; i++) { const t = i / sr; y[i] = Math.tanh(y[i] * .9) * Math.min(1, t / .018) * Math.min(1, (sec - t) / .06); } return [level(y, .7)]; };
  S.horn = horn([415, 522], .55, .25); S.airhorn = horn([185, 233, 311], 1.0, .8);
  S.thunder = (sr, r) => [0, 1].map(() => { const x = noise(sr, 5, r), y = biquad(biquad(x, 'lp', 110, .8, sr), 'lp', 260, .7, sr); let e = 0; for (let i = 0; i < y.length; i++) { const t = i / sr; if (r() < 7 / sr) e = Math.max(e, .4 + r() * .6); e *= 1 - 3.2 / sr; y[i] *= (e + .5) * Math.min(1, t / .05) * Math.pow(1 - t / 5, 1.6); } addTo(y, envl(biquad(noise(sr, 5, r), 'bp', 700, .5, sr), sr, .01, .5, 3), .10); return level(y, .95); });
  S.click = (sr, r) => { const x = modal(sr, .09, [[1900, 70, .5], [2850, 95, .3], [620, 60, .3]], r); return [level(envl(x, sr, .001, .09, 1.5), .4)]; };
  S.buy = (sr, r) => { const x = N(sr, 1.1);[523, 659, 784, 1047].forEach((f, k) => { const s = Math.floor(k * .07 * sr); for (let i = 0; s + i < x.length; i++) { const t = i / sr; x[s + i] += .3 * Math.exp(-t * 4.5) * (Math.sin(TAU * f * t) + .3 * Math.sin(TAU * f * 3.01 * t) * Math.exp(-t * 9)); } }); void r; return [level(x, .6)]; };
  S.glass = (sr, r) => { const x = N(sr, .9); for (let k = 0; k < 46; k++) { const s = Math.floor(sr * Math.pow(r(), 2) * .55), f = 3000 + r() * 7000, a = r() * .4; for (let i = 0; i < 2600 && s + i < x.length; i++) x[s + i] += Math.sin(TAU * f * i / sr) * Math.exp(-i / (160 + r() * 3)) * a; } return [level(x, .6)]; };

  // Gunfire and blasts: a sharp crack, a low thump that sinks in pitch, and an outdoor tail
  const thump = (x, sr, f0, f1, d, g) => { let p = 0; for (let i = 0; i < x.length; i++) { const t = i / sr, e = Math.exp(-t * d); p += (f1 + (f0 - f1) * Math.exp(-t * d * 1.6)) / sr; x[i] += Math.sin(TAU * p) * e * Math.min(1, t / .0008) * g; } return x; };
  const drive = (x, k) => { for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k); return x; };
  const report = (sec, crack, body, tail, f0, f1) => (sr, r) => { const x = N(sr, sec), len = Math.min(sec, .9); addTo(x, envl(biquad(noise(sr, sec, r), 'hp', 1800, .7, sr), sr, .0003, .035, 2.5), crack); addTo(x, envl(biquad(noise(sr, sec, r), 'bp', 620, .6, sr), sr, .0006, .13, 2.6), body * 1.6); addTo(x, envl(biquad(noise(sr, sec, r), 'lp', 420, .7, sr), sr, .004, len, 4), tail); thump(x, sr, f0, f1, 16 / Math.max(.4, len), body); return [level(drive(x, 1.8), .9)]; };
  S.g_mg = report(.34, 1.2, 1.0, .5, 210, 80); S.g_scatter = report(.8, 1.1, 1.7, 1.6, 170, 48); S.g_cannon = report(1.1, 1.3, 2.0, 2.0, 135, 36);
  S.g_rocket = (sr, r) => { const x = N(sr, 1.3), a = biquad(noise(sr, 1.3, r), 'bp', 900, .5, sr), b = biquad(noise(sr, 1.3, r), 'lp', 260, .8, sr); for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] = (a[i] * 1.6 + b[i] * 3) * Math.min(1, t / .02) * Math.exp(-t * 3.2); } thump(x, sr, 160, 50, 18, .9); return [level(drive(x, 1.6), .85)]; };
  S.boom = (sr, r) => [0, 1].map(() => { const n = 3, x = N(sr, n), lo = biquad(biquad(noise(sr, n, r), 'lp', 130, .8, sr), 'lp', 300, .7, sr), mid = biquad(noise(sr, n, r), 'bp', 480, .5, sr), hi = biquad(noise(sr, n, r), 'hp', 2200, .6, sr); let w = 1; for (let i = 0; i < x.length; i++) { const t = i / sr; if (r() < 9 / sr) w = .6 + r() * .9; x[i] = lo[i] * 9 * Math.exp(-t * 1.9) * (.7 + .3 * w) + mid[i] * 2.2 * Math.exp(-t * 6) + hi[i] * .9 * Math.exp(-t * 26); } thump(x, sr, 95, 27, 5, 1.5); for (let k = 0; k < 26; k++) { const s = Math.floor(sr * (.25 + r() * 1.6)), f = 500 + r() * 2600, a = .10 * r(); for (let i = 0; i < 1500 && s + i < x.length; i++) x[s + i] += Math.sin(TAU * f * i / sr) * Math.exp(-i / 240) * a; } return level(drive(x, 1.5), .98); });
  S.ping = (sr, r) => { const x = modal(sr, .22, [[1450, 26, .5], [2630, 34, .4], [4210, 46, .3], [680, 40, .5]], r); addTo(x, envl(biquad(noise(sr, .22, r), 'hp', 2500, .7, sr), sr, .0004, .03, 2), .9); return [level(x, .7)]; };
  S.beep = sr => { const x = N(sr, .09); for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] = (Math.sin(TAU * 1760 * t) + .3 * Math.sin(TAU * 3520 * t)) * Math.min(1, t / .003, (.09 - t) / .02); } return [level(x, .6)]; };

  const bytes = t => { const s = atob(t), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer; };

  /* Menu songs, one file each in assets/menu. Only the one picked is fetched. */
  G.SONGS = ['goth', 'phonk', 'vintage', 'dizzy', 'cyber', 'anti', 'currents', 'moon', 'chase', 'hunter'];
  /* r: 0 to 1. Any song but the last one */
  G.pickSong = (last, r) => { const l = G.SONGS.filter(s => s !== last); return l[Math.floor(r * l.length)]; };

  class Sound {
    constructor() { this.raw = {}; this.ctx = null; this.ok = false; this.buf = {}; this.eng = null; this.want = null; this.track = {}; this.last = {}; }
    /* Make the one-shot sounds during loading, so nothing stalls later */
    /* Fetch the music after the game is up. It is a script, not a download, so it also works from a folder. */
    loadMusic() {
      const add = (src, ok, no) => { const t = document.createElement('script'); t.src = src; t.async = true; t.onload = ok; if (no) t.onerror = no; document.head.append(t); };
      let last = null; try { last = root.localStorage.getItem('nh-song'); } catch (e) { /* private browsing */ } const id = G.pickSong(last, Math.random()); this.song = id;
      const got = m => { this.mp3 = Object.assign(this.mp3 || {}, m); this.decode(); }, own = () => { this.song = null; if (this.spare) got({ menu: this.spare }); this.spare = null; };   // own: the menu tune made for this game, if a song does not arrive
      add(`assets/menu/${id}.js?v=1`, () => { try { root.localStorage.setItem('nh-song', id); } catch (e) { /* as above */ } got({ menu: root.NH_SONG }); root.NH_SONG = null; }, own);
      add('assets/music.js', () => { const M = root.NH_MUSIC; root.NH_MUSIC = null; if (this.song) this.spare = M.menu; got(this.song ? { drive: M.drive } : M); });
      add('assets/sounds.js?v=2', () => { this.rec = root.NH_SOUNDS; this.recorded(); });
    }
    /* Recorded guns and explosions replace the made ones as soon as they are ready */
    recorded() {
      if (!this.ok || !this.rec) return; const M = this.rec; this.rec = root.NH_SOUNDS = null;
      for (const k in M) this.ctx.decodeAudioData(bytes(M[k]), b => {
        // Some browsers leave a little silence in front of an mp3: cut it, so shots are not late
        const n = b.numberOfChannels, x = b.getChannelData(0); let i = 0; while (i < x.length && Math.abs(x[i]) < .02) i++; i = Math.max(0, i - 60); this.buf[k] = this.buffer(Array.from({ length: n }, (_, c) => b.getChannelData(c).subarray(i)), b.sampleRate);
      }, () => { });
    }
    decode() {
      if (!this.ok || !this.mp3) return; const M = this.mp3; this.mp3 = null; for (const k in M) { this.ctx.decodeAudioData(bytes(M[k].mp3), x => { this.track[k] = { b: x, loop: M[k].loop }; if (this.want === k) { this.want = null; this.music(k); } }, () => { }); }
    }
    prep() { return Object.keys(S).map(k => () => { this.raw[k] = S[k](44100, G.rng(k.length * 77 + k.charCodeAt(0))); }); }
    /* Browsers only allow sound after a tap or key press, so this runs from the first one */
    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => { }); return; }
      const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
      try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
      const c = this.ctx, g = v => { const n = c.createGain(); n.gain.value = v; return n; }; this.master = g(0); const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .004; comp.release.value = .18; this.master.connect(comp).connect(c.destination);
      this.fx = g(1); this.mus = g(1); this.fx.connect(this.master); this.mus.connect(this.master); this.echo = c.createConvolver(); this.echo.buffer = this.impulse(2.3, 2.6); this.send = g(0); this.fx.connect(this.send); const eq = c.createBiquadFilter(); eq.type = 'lowpass'; eq.frequency.value = 3200; this.send.connect(this.echo).connect(eq).connect(this.master);
      const r = G.rng(3), sr = c.sampleRate; this.white = this.buffer([noise(sr, 2.5, r)]); const pk = noise(sr, 4, r); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < pk.length; i++) { const w = pk[i]; b0 = .99765 * b0 + w * .0990460; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; pk[i] = (b0 + b1 + b2 + w * .1848) * .16; } const f = Math.floor(sr * .2); for (let i = 0; i < f; i++) { const k = i / f; pk[i] = pk[i] * k + pk[pk.length - f + i] * (1 - k); } this.pink = this.buffer([pk.slice(0, pk.length - f)]);
      const loop = (buf, type, fq, q, dest) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), gn = g(0); s.buffer = buf; s.loop = true; fl.type = type; fl.frequency.value = fq; fl.Q.value = q; s.connect(fl).connect(gn).connect(dest || this.fx); s.start(0, Math.random() * 2); return { s, f: fl, g: gn }; };
      this.wind = loop(this.pink, 'bandpass', 500, .5); this.road = loop(this.pink, 'lowpass', 180, .7); this.rain = loop(this.white, 'highpass', 2600, .4); this.rain2 = loop(this.pink, 'bandpass', 950, .5); this.nos = loop(this.white, 'bandpass', 1700, .8); this.nos2 = loop(this.pink, 'lowpass', 260, 1.2); this.scrape = loop(this.white, 'bandpass', 2700, 2.6); this.splash = loop(this.white, 'bandpass', 4200, .6);
      // Tyre squeal: a wandering tone through narrow bands, with grit
      this.sq = this.buffer([this.squeal(sr, r)]); this.skid = loop(this.sq, 'bandpass', 1000, .5); this.whine = c.createOscillator(); this.whine.type = 'sine'; this.whineG = g(0); this.whine.connect(this.whineG).connect(this.fx); this.whine.start();
      this.cars = [0, 1, 2, 3].map(() => { const a = loop(this.pink, 'lowpass', 700, .6, null), o = c.createOscillator(), og = g(.0), p = c.createStereoPanner ? c.createStereoPanner() : g(1); a.g.disconnect(); o.type = 'sawtooth'; const lf = c.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 380; o.connect(lf).connect(og).connect(p); a.g.connect(p); p.connect(this.fx); o.start(); return { a, o, og, p, id: 0 }; });
      for (const k in this.raw) this.buf[k] = this.buffer(this.raw[k], 44100); this.raw = {}; this.ok = true; this.volume(); if (this.spec) this.setCar(this.spec); this.decode(); this.recorded();
      if (c.state === 'suspended') c.resume().catch(() => { });
    }
    buffer(ch, sr) { const b = this.ctx.createBuffer(ch.length, ch[0].length, sr || this.ctx.sampleRate); ch.forEach((d, i) => b.getChannelData(i).set(d)); return b; }
    impulse(sec, p) { const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate), r = G.rng(9); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < n; i++) d[i] = (r() * 2 - 1) * Math.pow(1 - i / n, p) * .6; for (const [t, g] of [[.011, .8], [.023, .6], [.037, .5], [.061, .35]]) d[Math.floor((t + k * .003) * c.sampleRate)] += g; } return b; }
    squeal(sr, r) { const n = Math.floor(sr * 2.4), x = new Float32Array(n); let p1 = 0, p2 = 0, w = 0, w2 = 0; for (let i = 0; i < n; i++) { const e = Math.min(1, i / 4000, (n - i) / 4000); w += (r() * 2 - 1) * .02 - w * .0006; w2 += (r() * 2 - 1) * .02 - w2 * .0009; p1 += (905 + w * 95) / sr; p2 += (1240 + w2 * 130) / sr; const s = v => { const q = v % 1; return q * 2 - 1; }; x[i] = (s(p1) * .5 + s(p2) * .36 + (r() * 2 - 1) * .5) * (.82 + .18 * Math.sin(i / sr * 160)) * e + (1 - e) * (r() * 2 - 1) * .3; } const y = biquad(x, 'bp', 930, 7, sr); addTo(y, biquad(x, 'bp', 1260, 9, sr), .8); addTo(y, biquad(x, 'bp', 2500, 5, sr), .35); addTo(y, biquad(x, 'hp', 3000, .7, sr), .10); return level(y, .8); }
    volume() { if (!this.ok) return; const s = G.save.settings, t = this.ctx.currentTime; this.master.gain.setTargetAtTime(s.sound ? 1 : 0, t, .05); this.fx.gain.setTargetAtTime(s.sfx, t, .05); this.mus.gain.setTargetAtTime(s.music * .8, t, .1); }
    setCar(spec) {
      this.spec = spec; if (!this.ok) return; if (this.eng && this.eng.id === spec.id) return; this.dropEngine(); const c = this.ctx, sr = c.sampleRate, out = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2000; out.gain.value = 0; lp.connect(out).connect(this.fx);
      const E = this.eng = { id: spec.id, spec, out, lp, on: [], off: [], fr: [.12, .24, .38, .54, .74, 1] };
      E.fr.forEach((f, i) => { const rpm = Math.max(spec.idle, f * spec.redline); for (const load of [1, 0]) { if (!load && (i === 1 || i === 4)) continue; setTimeout(() => { if (this.eng !== E) return; const b = this.buffer([engineLoop(spec.cyl, rpm, load, sr, i * 7 + load + spec.cyl)]), s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g).connect(lp); s.start(0, Math.random() * .3); (load ? E.on : E.off).push({ rpm, s, g }); (load ? E.on : E.off).sort((a, b) => a.rpm - b.rpm); }, i * 24 + load * 12); } });
    }
    dropEngine() { const E = this.eng; if (!E) return; this.eng = null; try { E.out.gain.setTargetAtTime(0, this.ctx.currentTime, .05); } catch (e) { /* already gone */ } setTimeout(() => { for (const l of [...E.on, ...E.off]) { try { l.s.stop(); } catch (e) { /* not started */ } l.s.disconnect(); l.g.disconnect(); } E.lp.disconnect(); E.out.disconnect(); }, 400); }
    blend(L, rpm, vol, t) { for (let i = 0; i < L.length; i++) { const a = i ? L[i - 1].rpm : 0, b = L[i].rpm, d = i < L.length - 1 ? L[i + 1].rpm : 1e9; let g = rpm < b ? (i ? (rpm - a) / (b - a) : 1) : i === L.length - 1 ? 1 : (d - rpm) / (d - b); g = Math.sin(sat(g) * Math.PI / 2) * vol; L[i].g.gain.setTargetAtTime(g, t, .03); L[i].s.playbackRate.setTargetAtTime(clamp(rpm / b, .4, 2.4), t, .02); } }
    /* v: rpm, load, speed (m/s), slip, wet, rain, nitro, tunnel, scrape, near: [{id, dx, dz, rel, big}] */
    update(v) {
      if (!this.ok) return; const c = this.ctx, t = c.currentTime, set = (p, x, k) => p.setTargetAtTime(x, t, k || .06), live = v.live ? 1 : 0, sp = v.speed, k = sat(sp / 85);
      if (this.eng) { const E = this.eng, x = v.rpm / E.spec.redline, ld = v.load; set(E.out.gain, live * lerp(.40, .85, x) * lerp(.62, 1, ld) * (v.inside ? .8 : 1), .04); set(E.lp.frequency, lerp(700, 2600, x) + ld * lerp(1200, 9000, x * x), .05); this.blend(E.on, v.rpm, Math.sqrt(ld), t); this.blend(E.off, v.rpm, Math.sqrt(1 - ld) * .9, t);
        const turbo = E.spec.cyl === 16 || E.spec.id === 'monsoon' ? 1 : .25; set(this.whine.frequency, 2600 + x * 6200 + ld * 700, .12); set(this.whineG.gain, live * turbo * .014 * ld * x * x, .12); }
      set(this.wind.g.gain, live * k * k * .85); set(this.wind.f.frequency, 320 + k * 1300); set(this.road.g.gain, live * sat(sp / 50) * .55); set(this.road.f.frequency, 120 + k * 170);
      set(this.skid.g.gain, live * sat((v.slip - .1) * 3.2) * sat(sp / 9) * (1 - v.wet * .72) * .55, .05); set(this.skid.s.playbackRate, .86 + sat(v.slip) * .22 + k * .12); set(this.splash.g.gain, live * v.wet * k * .20);
      set(this.rain.g.gain, (v.rain || 0) * .055 * (1 - v.tunnel), .3); set(this.rain2.g.gain, (v.rain || 0) * .26 * (1 - v.tunnel), .3); set(this.nos.g.gain, live * v.nitro * .20, .05); set(this.nos.f.frequency, 1500 + v.nitro * 900 + Math.random() * 200); set(this.nos2.g.gain, live * v.nitro * 1.1, .06); set(this.scrape.g.gain, live * v.scrape * .42, .03); set(this.scrape.f.frequency, 2100 + sp * 18 + Math.random() * 300, .02); set(this.send.gain, v.tunnel * .55 * live, .12);
      this.cars.forEach((n, i) => { const o = live && v.near && v.near[i]; if (!o) { set(n.a.g.gain, 0); set(n.og.gain, 0); return; } const d = Math.hypot(o.dx, o.dz), a = 1 / (1 + d * d / 40), dop = clamp(343 / (343 + o.rel), .75, 1.35); set(n.a.g.gain, a * (o.big ? 1.1 : .7) * sat((Math.abs(o.rel) + o.v) / 25), .04); set(n.a.f.frequency, (o.big ? 420 : 820) * dop, .04); set(n.o.frequency, (o.big ? 46 : 84) * dop * lerp(.8, 1.2, sat(o.v / 35)), .04); set(n.og.gain, a * (o.big ? .34 : .15), .04); if (n.p.pan) set(n.p.pan, clamp(o.dx / 5, -.9, .9), .04); });
    }
    play(k, o) {
      o = o || {}; const b = this.buf[k]; if (!this.ok || !b || this.ctx.state !== 'running') return; const now = this.ctx.currentTime; if (o.gap && now - (this.last[k] || -9) < o.gap) return; this.last[k] = now;
      const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = o.rate || 1; g.gain.value = o.vol === undefined ? 1 : o.vol; let end = g; if (o.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); g.connect(p); end = p; } s.connect(g); end.connect(this.fx); s.start(now + (o.delay || 0)); s.onended = () => { s.disconnect(); g.disconnect(); end.disconnect(); };
    }

    /* ---------- music: two recorded loops with a little overlap at each end, so the loop point is safe in any decoder ---------- */
    music(name) {
      if (this.want === name) return; this.want = name; if (!this.ok) return; const c = this.ctx, t = c.currentTime; if (this.cur) { const q = this.cur; q.g.gain.cancelScheduledValues(t); q.g.gain.setTargetAtTime(0, t, .5); setTimeout(() => { try { q.s.stop(); } catch (e) { /* already stopped */ } q.s.disconnect(); q.g.disconnect(); }, 2600); this.cur = null; }
      if (!name || !this.track[name]) return; const s = c.createBufferSource(), g = c.createGain(); const m = this.track[name]; s.buffer = m.b; s.loop = true; s.loopStart = .3; s.loopEnd = .3 + m.loop; g.gain.value = 0; g.gain.setTargetAtTime(1, t, .6); s.connect(g).connect(this.mus); s.start(0, .5); this.cur = { s, g };
    }
    pause(on) { if (!this.ok) return; const p = on ? this.ctx.suspend() : this.ctx.resume(); if (p && p.catch) p.catch(() => { }); }
  }
  G.Sound = Sound; G._engineLoop = engineLoop; G._shots = S; void smooth;
})(typeof window !== 'undefined' ? window : globalThis);
