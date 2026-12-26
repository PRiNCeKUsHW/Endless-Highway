/* Picture pipeline: HDR scene, contact shading, light shafts, bloom, motion blur, rain on the lens, film tone.
   Also owns quality levels and the automatic resolution control that protects the frame rate. */
(function (root) {
  'use strict';
  const G = root.G, T = root.THREE, U = G.U;

  G.LEVELS = {
    low: { name: 'low', dpr: .8, mp: .8, out: 1.4, msaa: 0, shadow: 1024, view: 10, trees: 300, near3d: 46, nearTree: 80, grass: 0, scat: .4, detail: 4, ssr: false, ao: false, cube: 0, rays: false, blur: false, bloom: 4 },
    medium: { name: 'medium', dpr: 1, mp: 1.45, out: 2.1, msaa: 2, shadow: 1536, view: 13, trees: 480, near3d: 80, nearTree: 110, grass: 600, scat: .8, detail: 5, ssr: true, ao: false, cube: 128, rays: false, blur: true, bloom: 5 },
    high: { name: 'high', dpr: 1, mp: 2.1, out: 3.7, msaa: 4, shadow: 2048, view: 16, trees: 720, near3d: 120, nearTree: 140, grass: 1300, scat: 1, detail: 5, ssr: true, ao: true, cube: 128, rays: true, blur: true, bloom: 5 },
    ultra: { name: 'ultra', dpr: 1.5, mp: 3.8, out: 8.3, msaa: 4, shadow: 3072, view: 18, trees: 1050, near3d: 190, nearTree: 180, grass: 2600, scat: 1.4, detail: 6, ssr: true, ao: true, cube: 256, rays: true, blur: true, bloom: 6 }
  };
  /* What automatic quality gives up, in order, once the picture is already at its lowest resolution. None of it recompiles a shader, so the game does not stall. */
  const SHED = [q => (q.ao || q.rays) && { ao: false, rays: false }, q => q.ssr && U.uWet.value > .3 && { ssr: false }, q => q.msaa && { msaa: 0 }, q => q.blur && { blur: false }, q => !q.lean && { lean: true, out: Math.min(q.out, 1.3) }];
  const VS = 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

  class Render {
    constructor(canvas) {
      const r = this.r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, alpha: false });
      r.toneMapping = T.NoToneMapping; r.outputColorSpace = T.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.info.autoReset = false;
      G.aniso = Math.min(8, r.capabilities.getMaxAnisotropy()); this.scale = 1; this.ema = 16.7; this.hold = 0; this.flash = 0; this.aberr = 0; this.speed = 0; this.lens = 0; this.fade = 1; this.timer = r.getContext().getExtension('EXT_disjoint_timer_query_webgl2'); this.gpu = []; this.asked = []; this.spare = [];
      const g = this.tri = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.quad = new T.Mesh(g); this.quad.frustumCulled = false; this.qs = new T.Scene(); this.qs.add(this.quad); this.qc = new T.Camera();
      this.scene = new T.Scene(); this.skyMesh = new T.Mesh(new T.SphereGeometry(1, 32, 20), G.skyMaterial()); this.skyMesh.frustumCulled = false; this.skyMesh.renderOrder = 9; this.scene.add(this.skyMesh);
      this.key = new T.DirectionalLight(0xffffff, 3); this.key.castShadow = true; this.key.shadow.bias = -.0006; this.key.shadow.normalBias = .05; this.scene.add(this.key, this.key.target);
      this.pm = new T.PMREMGenerator(r); this.envScene = new T.Scene(); const em = new T.Mesh(new T.SphereGeometry(20, 32, 20), G.skyMaterial(true)); em.onBeforeRender = () => this.keep(); this.envScene.add(em);
      this.envFloor = new T.Mesh(new T.CircleGeometry(18, 24).rotateX(-Math.PI / 2), new T.ShaderMaterial({ uniforms: { c: { value: new T.Color() } }, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 c; void main() { gl_FragColor = vec4(c, 1.); }' })); this.envFloor.position.y = -1.4; this.envScene.add(this.envFloor);
      this.mats(); this.pv = new T.Matrix4(); this.pp = new T.Matrix4(); this.first = true;
    }
    /* Three.js throws a shader away with its last material and would build it again next time, a stall of 40 ms or more. Holding one extra reference keeps every shader once built. (Hand-written ones, whose key starts with a number, live as long as the graphics level and must go with it.) */
    keep() { for (const p of this.r.info.programs) if (!p.kept && !/^\d/.test(p.cacheKey)) { p.kept = true; p.usedTimes++; } }
    pass(fs, u, blend) { return new T.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms: u, depthTest: false, depthWrite: false, blending: blend || T.NoBlending }); }
    mats() {
      const f = v => ({ value: v }), v2 = () => ({ value: new T.Vector2() });
      this.mDown = this.pass(`uniform sampler2D tC, tD; uniform vec2 nf, px; float lin(float d) { return d >= 1. ? 60000. : nf.x * nf.y / (nf.y - d * (nf.y - nf.x)); }
        void main() { vec3 c = texture2D(tC, vUv + px * .5).rgb + texture2D(tC, vUv - px * .5).rgb + texture2D(tC, vUv + px * vec2(.5, -.5)).rgb + texture2D(tC, vUv + px * vec2(-.5, .5)).rgb; gl_FragColor = vec4(clamp(c * .25, 0., 40.), lin(texture2D(tD, vUv + px * .25).r)); }`, { tC: f(null), tD: f(null), nf: v2(), px: v2() });
      this.mAO = this.pass(`uniform sampler2D tH; uniform vec2 px, tn; uniform float uT;
        vec3 P(vec2 uv) { float z = textureLod(tH, uv, 0.).a; return vec3((uv * 2. - 1.) * tn, -1.) * z; }
        void main() { vec3 p = P(vUv); float z = -p.z; if (z > 120.) { gl_FragColor = vec4(1.); return; }
          vec3 r = P(vUv + vec2(px.x, 0.)) - p, l = p - P(vUv - vec2(px.x, 0.)), u = P(vUv + vec2(0., px.y)) - p, d = p - P(vUv - vec2(0., px.y)); vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
          float a = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * 6.283, o = 0., R = .9; vec2 s = R / (z * tn) * .5;
          for (int i = 0; i < 11; i++) { float t = (float(i) + .5) / 11.; a += 2.4; vec3 v = P(vUv + vec2(cos(a), sin(a)) * sqrt(t) * s) - p; float q = dot(v, v); o += max(dot(v, n) - .02 - z * .0012, 0.) / (q + .06) * smoothstep(R * R * 4., 0., q); }
          float ao = clamp(1. - o * .24, 0., 1.); gl_FragColor = vec4(vec3(mix(ao, 1., smoothstep(50., 120., z))), 1.); }`, { tH: f(null), px: v2(), tn: v2(), uT: f(0) });
      this.mAOb = this.pass(`uniform sampler2D tA, tH; uniform vec2 px; void main() { float z = texture2D(tH, vUv).a, s = 0., w = 0.; for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { vec2 u = vUv + (vec2(x, y) - .5) * px; float k = 1. / (1. + abs(texture2D(tH, u).a - z) * 8. / (z * .08 + .4)); s += texture2D(tA, u).r * k; w += k; } gl_FragColor = vec4(s / w); }`, { tA: f(null), tH: f(null), px: v2() });
      this.mRays = this.pass(`uniform sampler2D tH; uniform vec2 sun; uniform vec3 col; void main() { vec2 d = (sun - vUv) / 22.; float j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))), s = 0., k = 1.; vec2 u = vUv + d * j; for (int i = 0; i < 22; i++) { vec4 t = textureLod(tH, u, 2.); s += (t.a > 5000. ? min(dot(t.rgb, vec3(.33)), 3.) : 0.) * k; k *= .945; u += d; } float r = length((sun - vUv) * vec2(1.6, 1.)); gl_FragColor = vec4(col * s / 22. * exp(-r * 1.7), 1.); }`, { tH: f(null), sun: v2(), col: f(new T.Vector3()) });
      this.mBr = this.pass(`uniform sampler2D tH; uniform vec2 px; void main() { vec3 c = vec3(0.); float w = 0.; for (int i = 0; i < 4; i++) { vec2 o = vec2(i == 0 || i == 3 ? -1. : 1., i < 2 ? -1. : 1.); vec3 t = texture2D(tH, vUv + o * px).rgb; float l = max(t.r, max(t.g, t.b)), k = 1. / (1. + l); c += t * k * smoothstep(.85, 2.2, l); w += k; } gl_FragColor = vec4(c / w, 1.); }`, { tH: f(null), px: v2() });
      this.mDn = this.pass(`uniform sampler2D t; uniform vec2 px; void main() { vec3 c = texture2D(t, vUv).rgb * .25; for (int i = 0; i < 4; i++) { vec2 o = vec2(i == 0 || i == 3 ? -1. : 1., i < 2 ? -1. : 1.); c += texture2D(t, vUv + o * px).rgb * .1875; } gl_FragColor = vec4(c, 1.); }`, { t: f(null), px: v2() });
      this.mUp = this.pass(`uniform sampler2D t; uniform vec2 px; uniform float k; void main() { vec3 c = texture2D(t, vUv).rgb * 4.; c += (texture2D(t, vUv + vec2(px.x, 0.)).rgb + texture2D(t, vUv - vec2(px.x, 0.)).rgb + texture2D(t, vUv + vec2(0., px.y)).rgb + texture2D(t, vUv - vec2(0., px.y)).rgb) * 2.; c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb; gl_FragColor = vec4(c / 16. * k, 1.); }`, { t: f(null), px: v2(), k: f(1) }, T.AdditiveBlending);
      // Enlarge to the screen: a Catmull-Rom curve from five lookups, a touch of sharpening, held within the neighbouring colours so edges do not ring
      this.mBig = this.pass(`uniform sampler2D t; uniform vec2 sz; void main() {
          vec2 p = vUv * sz, c = floor(p - .5) + .5, f = p - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), g = w1 + w2, a = (c - 1.) / sz, b = (c + w2 / g) / sz, d = (c + 2.) / sz;
          vec3 m = texture2D(t, b).rgb, n = texture2D(t, vec2(b.x, a.y)).rgb, s = texture2D(t, vec2(b.x, d.y)).rgb, w = texture2D(t, vec2(a.x, b.y)).rgb, e = texture2D(t, vec2(d.x, b.y)).rgb;
          float km = g.x * g.y, kn = g.x * w0.y, ks = g.x * w3.y, kw = w0.x * g.y, ke = w3.x * g.y; vec3 r = (m * km + n * kn + s * ks + w * kw + e * ke) / (km + kn + ks + kw + ke); r += (m - (n + s + w + e) * .25) * .22;
          vec3 lo = min(m, min(min(n, s), min(w, e))), hi = max(m, max(max(n, s), max(w, e))); gl_FragColor = vec4(clamp(r, lo, hi), 1.); }`, { t: f(null), sz: v2() });
      this.mOut = this.pass(/* glsl */`
        uniform sampler2D tC, tD, tB, tA, tR; uniform vec2 px, nf, tn; uniform mat4 toPrev; uniform float blur, ab, lens, uT, expo, ao, ray, bloom, fade, sat, heat;
        float lin(float d) { return d >= 1. ? 60000. : nf.x * nf.y / (nf.y - d * (nf.y - nf.x)); }
        float h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        vec2 bead(vec2 uv, float n, float t) { vec2 p = uv * vec2(n * 1.7, n), i = floor(p), f = fract(p) - .5; float r = h1(i); vec2 c = (vec2(r, fract(r * 91.7)) - .5) * .55; float life = fract(t * .13 + r * 13.), s = .20 * fract(r * 7.7) * smoothstep(1., .55, life) * smoothstep(0., .04, life); vec2 d = f - c; float l = length(d); return l < s ? d / max(s, .001) * step(.52, fract(r * 31.)) : vec2(0.); }
        vec2 slide(vec2 uv, float t) { vec2 p = uv * vec2(11., 2.2); float col = floor(p.x), r = h1(vec2(col, 3.)); p.y += t * (.35 + r * .5) + r * 7.; vec2 i = floor(p), f = fract(p) - .5; float q = h1(i); vec2 c = vec2((q - .5) * .6 + .08 * sin(p.y * 9.), -.25); vec2 d = (f - c) * vec2(1., 5.); float l = length(d); vec2 o = l < .22 ? d / .22 : vec2(0.); float tr = smoothstep(.07, 0., abs(f.x - c.x)) * step(c.y, f.y) * smoothstep(.5, -.2, f.y); return (o + vec2((f.x - c.x) * 7. * tr, 0.) * .5) * step(.45, q); }
        vec3 tone(vec3 c) { const mat3 a = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777), b = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602); c = a * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081); return clamp(b * c, 0., 1.); }
        void main() {
          vec2 uv = vUv; vec2 ro = vec2(0.);
          if (lens > .01) { ro = (bead(uv, 9., uT) + bead(uv + .37, 17., uT * 1.3) * .8 + slide(uv, uT)) * lens; uv -= ro * .022; }
          uv += heat * vec2(sin(uv.y * 90. + uT * 40.), cos(uv.x * 70. + uT * 33.)) * .0006;
          float d = texture2D(tD, uv).r, z = lin(d); vec2 q = uv * 2. - 1.; vec3 c;
          #ifdef BLUR
            if (blur > 0.) { vec4 pr = toPrev * vec4(vec3(q * tn, -1.) * min(z, 4000.), 1.); vec2 v = (uv - (pr.xy / pr.w * .5 + .5)) * blur; float vl = length(v); v *= min(1., .055 / max(vl, 1e-5)) * smoothstep(.08, .62, length(q));
            v += (uv - vec2(.5, .53)) * ab * .035 * smoothstep(.12, .75, length(q)); vec4 here = texture2D(tC, uv);
            if (here.a < .98) c = here.rgb; else { float j = h1(gl_FragCoord.xy + fract(uT) * 91.) - .5; c = vec3(0.); vec3 w = c;   // your car stays sharp and lends no colour to the streaks around it
            for (int i = 0; i < 9; i++) { float t = (float(i) + j) / 8. - .5; vec4 s = texture2D(tC, uv + v * t); vec3 k = (s.a > .98 ? 1. : .002) * (1. + vec3(t, 0., -t) * min(ab, 1.) * 1.5); c += min(s.rgb, vec3(30.)) * k; w += k; } c /= w; } } else c = texture2D(tC, uv).rgb;
          #else
            c = texture2D(tC, uv).rgb;
              if (ab > .01) { vec2 o = q * dot(q, q) * ab * .0035; c.r = mix(c.r, texture2D(tC, uv + o).r, .7); c.b = mix(c.b, texture2D(tC, uv - o).b, .7); }
          #endif
          #ifdef AO
            c *= mix(1., texture2D(tA, uv).r, ao);
          #endif
          #ifdef RAYS
            c += texture2D(tR, uv).rgb * ray;
          #endif
          c = mix(c, texture2D(tB, uv).rgb, bloom); c *= 1. + length(ro) * .25;
          c *= expo; float vg = dot(q * vec2(.72, .66), q * vec2(.72, .66)); c *= 1. - .30 * vg * vg - .06 * vg;
          c = tone(c * 1.12); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, sat); c = mix(c, c * c * (3. - 2. * c), .16);
          c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c)); c += (h1(gl_FragCoord.xy + fract(uT * 7.1) * 57.) - .5) * .014; gl_FragColor = vec4(c * fade, 1.);
        }`, { tC: f(null), tD: f(null), tB: f(null), tA: f(null), tR: f(null), px: v2(), nf: v2(), tn: v2(), toPrev: f(new T.Matrix4()), blur: f(.6), ab: f(0), lens: f(0), uT: f(0), expo: f(1), ao: f(1), ray: f(1), bloom: f(.1), fade: f(1), sat: f(1.12), heat: f(0) });
    }
    static guess() {
      const m = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 2 && Math.min(screen.width, screen.height) < 900); let n = '';
      try { const g = document.createElement('canvas').getContext('webgl2'), e = g && g.getExtension('WEBGL_debug_renderer_info'); n = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; const l = g && g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); } catch (e) { /* use the defaults below */ }
      G.gpu = n; if (/SwiftShader|llvmpipe|Basic Render/i.test(n)) return 'low'; if (m) return /Adreno.*(7[3-9]\d|8\d\d)|Apple/i.test(n) ? 'medium' : 'low';
      if (/RTX [345]0[6789]0|RX (6[789]|7[789]|9)\d\d|Apple M\d (Pro|Max|Ultra)/i.test(n)) return 'ultra'; if (/RTX|GTX 1[06][678]0|RX 5[78]00|RX 6[56]00|Apple M\d|Arc/i.test(n)) return 'high'; if (/GTX|MX\d|Radeon Pro|RX/i.test(n)) return 'medium'; return /Intel(?!.*(Iris|Xe|Arc))|HD Graphics|Mali|PowerVR/i.test(n) ? 'low' : 'medium';
    }
    setQuality(name) {
      this.auto = name === 'auto'; const q = G.LEVELS[name] || G.LEVELS[Render.guess()]; G.Q = Object.assign({}, q); this.settle(); const s = this.key.shadow; if (s.map) { s.map.depthTexture.dispose(); s.map.dispose(); } s.mapSize.set(q.shadow, q.shadow); s.radius = 1.25;
      const d = new T.DepthTexture(q.shadow, q.shadow, T.UnsignedIntType); d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; s.map = new T.WebGLRenderTarget(q.shadow, q.shadow, { depthTexture: d, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); U.uSunMap.value = d; this.r.setRenderTarget(s.map); this.r.clear(); this.r.setRenderTarget(null);   // ready before anything reads it
      const D = this.mOut.defines = {}; if (q.blur) D.BLUR = 1; if (q.ao) D.AO = 1; if (q.rays) D.RAYS = 1; this.mOut.needsUpdate = true; U.uFar.value = q.view * G.CHUNK - 60;
      if (this.cube) { this.cube.dispose(); this.cube = null; } if (q.cube) { this.cube = new T.WebGLCubeRenderTarget(q.cube, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }); this.cubeCam = new T.CubeCamera(.6, 900, this.cube); this.face = 0; }
      this.resize(true);
    }
    resize(force) {
      const w = Math.max(2, root.innerWidth), h = Math.max(2, root.innerHeight), q = G.Q, dp = Math.min(root.devicePixelRatio || 1, 2), fit = mp => Math.min(dp, Math.sqrt(mp * 1e6 / (w * h)));   // pixel budgets, so big monitors and dense phone screens cost about the same
      const size = k => [Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))], [CW, CH] = size(fit(q.out)), [W, H] = size(Math.min(dp * q.dpr, fit(q.mp)) * this.scale);
      if (CW !== this.CW || CH !== this.CH) { this.CW = CW; this.CH = CH; this.r.setPixelRatio(1); this.r.setSize(CW, CH, false); } else if (!force && W === this.W && H === this.H) return; this.W = W; this.H = H; this.first = true; this.gpu.length = 0;
      for (const t of this.all || []) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); } const o = { type: T.HalfFloatType, depthBuffer: false, generateMipmaps: false }, R = (a, b, x) => new T.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), Object.assign({}, o, x));
      const dt = new T.DepthTexture(W, H, T.UnsignedIntType); this.main = R(W, H, { depthBuffer: true, samples: q.msaa, depthTexture: dt }); this.hist = R(W / 2, H / 2, q.ssr ? { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter } : {});
      this.all = [this.main, this.hist]; this.low = W < CW * .97 ? R(W, H, { type: T.UnsignedByteType }) : null; if (this.low) this.all.push(this.low); if (q.ao) { this.aoA = R(W / 2, H / 2, { type: T.UnsignedByteType }); this.aoB = R(W / 2, H / 2, { type: T.UnsignedByteType }); this.all.push(this.aoA, this.aoB); } if (q.rays) { this.ray = R(W / 4, H / 4); this.all.push(this.ray); }
      this.bl = []; let a = W / 4, b = H / 4; for (let i = 0; i < q.bloom && a > 4 && b > 4; i++) { const t = R(a, b); this.bl.push(t); this.all.push(t); a /= 2; b /= 2; }
    }
    ask(cam) { this.r.compile(this.scene, cam); for (const m of [this.mOut, this.mDown, this.mBr, this.mDn, this.mUp, this.mBig, G.Q.rays && this.mRays, G.Q.ao && this.mAO, G.Q.ao && this.mAOb]) if (m) { this.quad.material = m; this.r.compile(this.qs, this.qc); } }
    warm() { for (const m of [this.mBig, G.Q.rays && this.mRays, G.Q.ao && this.mAO, G.Q.ao && this.mAOb]) if (m) this.run(m, this.bl[0]); this.keep(); }   // passes that only run now and then
    run(m, t, clear) { this.quad.material = m; this.r.setRenderTarget(t); const a = this.r.autoClear; this.r.autoClear = clear !== false; this.r.render(this.qs, this.qc); this.r.autoClear = a; }
    /* Bake the sky into the light that surrounds every object */
    env(force) {
      const now = performance.now(); if (!force && now - (this.envT || 0) < 4000) return; this.envT = now; const c = this.envFloor.material.uniforms.c.value, h = U.uHor.value, s = G.sky; c.setRGB(.045 * s.si * s.sun[0] + h.x * .11, .055 * s.si * s.sun[1] + h.y * .125, .03 * s.si * s.sun[2] + h.z * .09);
      const keep = U.uLight.value.clone(); U.uLight.value.multiplyScalar(.04); const old = this.envRT; this.envRT = this.pm.fromScene(this.envScene, 0, .1, 60, { size: 128 }); U.uLight.value.copy(keep); this.scene.environment = this.envRT.texture; if (old) old.dispose();
    }
    lightAt(p, dir) {   // centre the shadow map on the action, stepped by whole texels so edges stay still
      const S = G.sky, L = this.key, h = 58, c = L.shadow.camera; if (c.right !== h) { c.left = c.bottom = -h; c.right = c.top = h; c.near = 1; c.far = 520; c.updateProjectionMatrix(); }
      const k = S.key, up = _a.set(0, 1, 0), rt = _b.crossVectors(up, k).normalize(), u2 = _d.crossVectors(k, rt), tx = 2 * h / L.shadow.mapSize.x, q = _e.copy(p).addScaledVector(dir, 40); const x = q.dot(rt), y = q.dot(u2); q.addScaledVector(rt, Math.round(x / tx) * tx - x).addScaledVector(u2, Math.round(y / tx) * tx - y);
      L.target.position.copy(q); L.position.copy(q).addScaledVector(k, 260); L.color.setRGB(S.sun[0], S.sun[1], S.sun[2]); L.intensity = S.si; L.target.updateMatrixWorld(); L.updateMatrixWorld();
    }
    reflect(pos, hide) {   // one side of the car's reflection cube per frame
      if (!this.cube) return; this.turn = (this.turn || 0) + 1; if (this.cubeInit && this.turn % ((G.Q.name === 'medium' ? 2 : 1) << (this.shed || 0))) return; const cc = this.cubeCam; if (cc.coordinateSystem === null) { cc.coordinateSystem = this.r.coordinateSystem; cc.updateCoordinateSystem(); } cc.position.copy(pos); cc.updateMatrixWorld(true); const vis = hide.map(o => o.visible); hide.forEach(o => { o.visible = false; }); const far = U.uSSR.value; U.uSSR.value = 0;
      const n = this.cubeInit ? 1 : 6; for (let i = 0; i < n; i++) { this.r.setRenderTarget(this.cube, this.face); this.r.render(this.scene, cc.children[this.face]); this.face = (this.face + 1) % 6; } this.cubeInit = true; U.uSSR.value = far; hide.forEach((o, i) => { o.visible = vis[i]; }); this.r.setRenderTarget(null);
    }
    shift(d) { this.pv.multiply(_m.makeTranslation(d.x, 0, d.z)); }
    frame(cam, dt, opt) {
      const r = this.r, q = G.Q; this.clock(true); r.info.reset(); cam.aspect = root.innerWidth / Math.max(1, root.innerHeight); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      U.uPrev.value = this.hist.texture; U.uSSR.value = q.ssr && !this.first ? 1 : 0; U.uPrevView.value.copy(this.pv); U.uPrevProj.value.copy(this.pp);
      if (opt.cubeAt) this.reflect(opt.cubeAt, opt.hide); r.shadowMap.needsUpdate = true; r.setRenderTarget(this.main); r.clear(); r.render(opt.scene || this.scene, cam);
      const px = (m, t) => m.uniforms.px.value.set(1 / t.width, 1 / t.height), tn = Math.tan(cam.fov * Math.PI / 360), nf = [cam.near, cam.far];
      let m = this.mDown; m.uniforms.tC.value = this.main.texture; m.uniforms.tD.value = this.main.depthTexture; m.uniforms.nf.value.fromArray(nf); px(m, this.main); this.run(m, this.hist);
      if (q.ao) { m = this.mAO; m.uniforms.tH.value = this.hist.texture; px(m, this.hist); m.uniforms.tn.value.set(tn * cam.aspect, tn); this.run(m, this.aoA); m = this.mAOb; m.uniforms.tA.value = this.aoA.texture; m.uniforms.tH.value = this.hist.texture; px(m, this.hist); this.run(m, this.aoB); }
      let ray = 0; if (q.rays && !opt.scene) { const s = _a.copy(U.uSunDir.value).multiplyScalar(1000).add(cam.position).project(cam); const inf = _b.copy(U.uSunDir.value).dot(cam.getWorldDirection(_d)); if (inf > .1 && U.uSunDir.value.y > -.02) { ray = G.smooth(.1, .45, inf) * G.smooth(2.4, 1, Math.max(Math.abs(s.x), Math.abs(s.y))) * .55 * (opt.tunnel ? 1 - opt.tunnel : 1); m = this.mRays; m.uniforms.tH.value = this.hist.texture; m.uniforms.sun.value.set(s.x * .5 + .5, s.y * .5 + .5); m.uniforms.col.value.copy(U.uLight.value); this.run(m, this.ray); } }
      m = this.mBr; m.uniforms.tH.value = this.hist.texture; px(m, this.hist); this.run(m, this.bl[0]); for (let i = 1; i < this.bl.length; i++) { this.mDn.uniforms.t.value = this.bl[i - 1].texture; px(this.mDn, this.bl[i - 1]); this.run(this.mDn, this.bl[i]); } for (let i = this.bl.length - 1; i > 0; i--) { this.mUp.uniforms.t.value = this.bl[i].texture; px(this.mUp, this.bl[i]); this.mUp.uniforms.k.value = .85; this.run(this.mUp, this.bl[i - 1], false); }
      const o = this.mOut.uniforms; o.tC.value = this.main.texture; o.tD.value = this.main.depthTexture; o.tB.value = this.bl[0].texture; o.tA.value = q.ao ? this.aoB.texture : null; o.tR.value = q.rays ? this.ray.texture : null; px(this.mOut, this.main); o.nf.value.fromArray(nf); o.tn.value.set(tn * cam.aspect, tn); o.uT.value = U.uTime.value % 600; o.ray.value = ray; o.ao.value = q.ao ? 1 : 0; o.fade.value = this.fade;
      o.expo.value = (opt.expo || 1) * G.sky.exp; o.ab.value = this.aberr; o.lens.value = this.lens; o.heat.value = opt.heat || 0; o.bloom.value = opt.bloom || .085; o.blur.value = this.first || !q.blur ? 0 : G.clamp(dt > 0 ? .55 * (1 / 60) / Math.max(dt, 1 / 240) : 0, 0, .8) * (opt.blur === undefined ? 1 : opt.blur);
      o.toPrev.value.copy(this.pp).multiply(this.pv).multiply(cam.matrixWorld);
      this.run(this.mOut, this.low); if (this.low) { m = this.mBig; m.uniforms.t.value = this.low.texture; m.uniforms.sz.value.set(this.W, this.H); this.run(m, null); }
      this.clock(false); this.pv.copy(cam.matrixWorldInverse); this.pp.copy(cam.projectionMatrix); this.first = false;
    }
    /* Time the graphics card itself where the browser allows it. Answers arrive a few frames late. */
    clock(start) {
      const gl = this.r.getContext(), X = this.timer; if (!X) return; if (!start) { if (this.timing) gl.endQuery(X.TIME_ELAPSED_EXT); this.timing = false; return; }
      while (this.asked.length && gl.getQueryParameter(this.asked[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.asked.shift(), v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.spare.push(q); if (v > .2 && v < 200 && !gl.getParameter(X.GPU_DISJOINT_EXT)) { this.gpu.push(v); if (this.gpu.length > 24) this.gpu.shift(); } }
      if (this.asked.length < 4) { const q = this.spare.pop() || gl.createQuery(); gl.beginQuery(X.TIME_ELAPSED_EXT, q); this.asked.push(q); this.timing = true; }
    }
    /* Lower the resolution when frames run long, raise it again when there is room */
    settle() { this.scale = this.cap = 1; this.capT = this.calm = this.fails = 0; this.was = null; this.gone = []; this.shed = 0; this.hold = 1500; this.ema = 16.7; }
    /* Keep the frame rate: draw fewer pixels first, then give up effects; take both back when the computer has time to spare */
    pace(ms) {
      if (ms > 400) return; this.ema += (Math.min(ms, 90) - this.ema) * .05; if (this.capT > 0 && (this.capT -= ms) <= 0) this.cap = 1; this.hold -= ms; if (this.hold > 0) return;
      const min = G.Q.lean ? .42 : .5, late = this.ema > 18.2; let s = this.scale;
      if (this.timer) {   // t is the time per frame on the card; about 4 ms of it does not depend on resolution
        if (this.gpu.length < (this.ema > 26 ? 6 : 16)) return; const t = [...this.gpu].sort((a, b) => a - b)[this.gpu.length >> 1], k = Math.sqrt(8.6 / Math.max(t - 4, 1));
        if (late && t > 9) {
          this.cap = Math.max(min, s * .97); this.capT = 20000; this.calm = Math.min(this.calm, 0); const to = Math.max(min, s * G.clamp(k, t > 24 ? .5 : .7, .95)), left = 4 + (t - 4) * (to / s) * (to / s);   // left: what a frame should cost after the cut
          const n = !this.auto || to > min ? 0 : left > 20 ? 3 : left > 13 || s - to < .012 ? 1 : 0; this.scale = to; this.ema = Math.min(this.ema, 19); this.hold = t > 20 ? 700 : 1300; if (n && this.drop(n)) return; if (s - to < .012) { this.scale = s; this.hold = 1500; return; } this.resize(); return;
        }
        if (!late && t < 10.6 && s < this.cap - .012) s = Math.min(this.cap, s * Math.min(k, 1.10));
        else { this.hold = 500; if (!late && t < 8 && s > .96 && this.gone.length && ++this.calm > 14) { this.calm = -40; this.back(); } return; }
      } else if (late) {
        if (this.was && this.was.e - this.ema < Math.max(.7, this.was.e * .03) && ++this.fails >= 2) { this.fails = 0; s = this.was.top; this.was = null; this.scale = s; this.hold = 12000; this.ema = 16.9; this.resize(); return; }   // two cuts bought nothing, so pixels are not the problem: give them back
        if (s <= min) { this.hold = this.auto && this.drop(this.ema > 28 ? 2 : 1) ? 3000 : 1500; return; }
        this.was = { e: this.ema, top: this.was ? this.was.top : s }; s = Math.max(min, s * (this.ema > 28 ? .75 : .90)); this.good = -14;
      } else { this.was = null; this.fails = 0; if (this.ema < 17.4 && s < 1 && (this.good = (this.good || 0) + 1) > 6) { s = Math.min(1, s * 1.07); this.good = 0; } else { this.hold = 700; return; } }
      this.hold = 1300; this.ema = Math.min(this.ema, 19); if (Math.abs(s - this.scale) < .012) return; this.scale = s; this.resize();
    }
    drop(n) {
      const q = G.Q; let c = 0; for (const f of SHED) { const to = c < n && f(q); if (!to) continue; const old = {}; for (const k in to) old[k] = q[k]; this.gone.push(old); Object.assign(q, to); c++; }
      this.shed = this.gone.length; if (c) this.resize(true); return c > 0;
    }
    back() { Object.assign(G.Q, this.gone.pop()); this.shed = this.gone.length; this.hold = 2000; this.resize(true); }
  }
  const _a = new T.Vector3(), _b = new T.Vector3(), _d = new T.Vector3(), _e = new T.Vector3(), _m = new T.Matrix4();
  G.Render = Render;
})(window);
