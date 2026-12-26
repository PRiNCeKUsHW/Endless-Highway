/* The world: ground, road, tunnels, bridges, towns and forest, built in 160 m chunks ahead of the car
   and thrown away behind it. Building is split over frames so driving never stutters. */
(function (root) {
  'use strict';
  const G = root.G, T = root.THREE, { lerp, smooth, sat, clamp } = G, U = G.U, CH = G.CHUNK;

  /* ---------- geometry collector ---------- */
  class Geo {
    constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.i = []; }
    get empty() { return this.i.length === 0; }
    vert(x, y, z, nx, ny, nz, c, m) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); this.m.push(m[0], m[1], m[2], m[3]); return this.p.length / 3 - 1; }
    quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
    face(P, c, m) {
      const a = P[0], b = P[1], d = P[P.length - 1], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      const q = P.map(p => this.vert(p[0], p[1], p[2], x, y, z, c, m)); if (q.length === 4) this.quad(q[0], q[1], q[2], q[3]); else this.i.push(q[0], q[1], q[2]);
    }
    /* f = frame from chunk.frame(); box centre and size in its local axes (x right, y up, z back) */
    box(f, x, y, z, sx, sy, sz, c, m, skip) {
      const a = sx / 2, b = sy / 2, e = sz / 2, P = (i, j, k) => f.at(x + i * a, y + j * b, z + k * e), S = skip || '';
      if (!S.includes('t')) this.face([P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)], c, m); if (!S.includes('b')) this.face([P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], c, m);
      this.face([P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1)], c, m); this.face([P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)], c, m);
      this.face([P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], c, m); this.face([P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)], c, m);
    }
    tube(a, b, r0, r1, seg, c, m) {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, w = d.map(x => x / l), t = Math.abs(w[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
      let u = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]]; const ul = Math.hypot(...u); u = u.map(x => x / ul); const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
      const s = this.p.length / 3;
      for (let i = 0; i <= seg; i++) { const q = i / seg * 6.28318, co = Math.cos(q), si = Math.sin(q), n = [u[0] * co + v[0] * si, u[1] * co + v[1] * si, u[2] * co + v[2] * si];
        this.vert(a[0] + n[0] * r0, a[1] + n[1] * r0, a[2] + n[2] * r0, n[0], n[1], n[2], c, m); this.vert(b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1, n[0], n[1], n[2], c, m); }
      for (let i = 0; i < seg; i++) { const k = s + i * 2; this.i.push(k, k + 2, k + 3, k, k + 3, k + 1); }
    }
    build() {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.setAttribute('aM', new T.Float32BufferAttribute(this.m, 4)); g.setIndex(this.i); return g;
    }
  }
  G.Geo = Geo;

  /* ---------- materials ---------- */
  const COMMON = /* glsl */`
    const vec3 LAMP = vec3(1., .70, .40);
    vec3 bend(vec3 N, vec2 uv, vec2 n, float k) {   // tilt a normal by a texture, without stored tangents
      vec3 p = -vViewPosition, a = dFdx(p), b = dFdy(p); vec2 ua = dFdx(uv), ub = dFdy(uv);
      vec3 u = cross(b, N), v = cross(N, a), t = u * ua.x + v * ub.x, s = u * ua.y + v * ub.y; float q = max(dot(t, t), dot(s, s));
      if (q <= 0.) return N; q = inversesqrt(q); return normalize(N + (t * n.x + s * n.y) * q * k);
    }`;
  const ssrCode = fine => /* glsl */`
    uniform sampler2D uPrev; uniform mat4 uPrevView, uPrevProj;
    vec4 mirror(vec3 wp, vec3 rd, float rough) {   // follow the reflected ray through last frame's picture
      float t = .15, st = .35, last = 0.;
      for (int i = 0; i < ${fine ? 26 : 15}; i++) {
        last = t; t += st; st *= ${fine ? '1.27' : '1.52'}; vec4 v = uPrevView * vec4(wp + rd * t, 1.); if (v.z > -.2) break;
        vec4 c = uPrevProj * v; vec2 uv = c.xy / c.w * .5 + .5; if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) break;
        float dz = -v.z - textureLod(uPrev, uv, 0.).a;
        if (dz > 0. && dz < st * 1.5 + .3) {
          float lo = last, hi = t;
          for (int k = 0; k < ${fine ? 5 : 6}; k++) { float mt = .5 * (lo + hi); v = uPrevView * vec4(wp + rd * mt, 1.); c = uPrevProj * v; uv = c.xy / c.w * .5 + .5; if (-v.z > textureLod(uPrev, uv, 0.).a) hi = mt; else lo = mt; }
          vec2 e = smoothstep(vec2(0.), vec2(.10), uv) * smoothstep(vec2(0.), vec2(.05), 1. - uv);
          return vec4(min(textureLod(uPrev, uv, clamp(rough * 9. * min(1., hi * .12), 0., 5.)).rgb, vec3(12.)), e.x * e.y);
        }
      }
      return vec4(0.);
    }`;

  function makeMaterials() {
    const M = G.M = {}, S = o => new T.MeshStandardMaterial(o), Q = G.Q, fine = Q.name === 'high' || Q.name === 'ultra', SSR = ssrCode(fine), ssr = Q.ssr ? { SSR: 1 } : {};
    M.road = G.mat(S({ roughness: .9 }), {
      key: 'road' + (Q.ssr ? 1 + fine : 0), defines: ssr, vPars: 'attribute vec2 aRd; attribute vec2 aRa; varying vec2 vRd, vRa;', vPos: 'vRd = aRd; vRa = aRa;',
      fPars: 'varying vec2 vRd, vRa; uniform sampler2D tAsphalt; float gWet = 0., gPud = 0., gLine = 0.; vec4 gAs;' + COMMON + (Q.ssr ? SSR : '') + /* glsl */`
        float bar(float x, float c, float w) { float f = max(fwidth(x), 1e-4); return clamp((w * .5 + f * .5 - abs(x - c)) / f, 0., 1.) * min(1., w / f * 1.6); }
        vec2 drops(vec2 p, float t) { vec2 i = floor(p), f = fract(p) - .5; float r = fract(sin(dot(i, vec2(12.99, 78.23))) * 43758.5); vec2 c = (vec2(r, fract(r * 57.)) - .5) * .5; float k = fract(t + r * 7.), l = length(f - c), q = l - k * .42; return (f - c) / max(l, .01) * sin(q * 60.) * smoothstep(.09, 0., abs(q)) * (1. - k); }`,
      fColor: /* glsl */`
        float d = vRd.x, s = vRd.y, ad = abs(d); gAs = texture2D(tAsphalt, vec2(d, s) / 3.); vec4 a2 = texture2D(tAsphalt, vec2(d, s) / 1.25), n1 = texture2D(tNoise, vec2(d, s) / 60.), n2 = texture2D(tNoise, vec2(d, s) / 240.), n3 = texture2D(tNoise, vec2(d, s) / 7.5);
        float lane = mod(ad - 2.6, 3.6) - 1.8, on = step(2.6, ad) * step(ad, 13.4), trk = exp(-pow((abs(lane) - .82) / .34, 2.)) * on, far = smoothstep(20., 90., length(vFogView));
        float tone = mix(gAs.b * .6 + a2.b * .4, .42, far * .7);
        vec3 col = mix(vec3(.050, .051, .055), vec3(.215, .211, .205), tone) * (.80 + n2.r * .30 + n1.g * .14); col *= 1. - trk * .17; col = mix(col, col * vec3(1.16, 1.12, 1.04), 1. - on);
        float oil = exp(-pow(lane / .42, 2.)) * on; col *= 1. - oil * .13 * n1.r;
        float crack = smoothstep(.018, .0, abs(n1.b - .72 + (n3.r - .5) * .1)) * smoothstep(.62, .78, n2.g) * (1. - far); col *= 1. - crack * .34;
        float seam = bar(mod(s, 60.), 30., .05) * .5; col *= 1. - seam;
        float wear = smoothstep(.16, .5, n3.r * .6 + gAs.b * .55 + n1.r * .2);
        float dash = step(mod(s, 12.), 4.5), ln = max(bar(ad, 13.55, .17), max(bar(ad, 6.2, .14), bar(ad, 9.8, .14)) * dash), yl = bar(ad, 2.45, .17); gLine = max(ln, yl) * wear;
        float rumble = step(13.75, ad) * step(ad, 14.15) * step(.5, fract(s * 2.5)); col *= 1. - rumble * .22;
        col = mix(col, mix(vec3(.70, .70, .67), vec3(.72, .46, .05), step(ln, yl)), gLine * .93);
        gWet = uWet * (1. - vRa.x) * (.72 + .28 * n1.r); gPud = smoothstep(.66 - .30 * uWet, .80 - .26 * uWet, n2.g * .55 + n1.r * .45 + trk * .07) * gWet; col *= mix(1., .46, gWet);
        diffuseColor.rgb = col; gTun = vRa.x; gSun = 1. - gTun; gEnv = 1. - .94 * gTun;
        float ls = mod(s + 5., 10.) - 5.; gIrr += LAMP * gTun * (2.1 + 1.1 * exp(-ls * ls * .09)) * (.7 + .5 * exp(-pow((ad - 9.) / 6., 2.)));
        float q = mod(s, 40.) - 20., w = pow(ad - 4.6, 2.); gIrr += LAMP * vRa.y * uLamp * 6.6 * (pow(1. + (q * q + w) / 84., -2.) + pow(1. + (pow(40. - abs(q), 2.) + w) / 84., -2.));
        gIrr += vec3(.50, .60, .80) * .75 * uNight * (1. - gTun);   // what is left of the light on a black night, so the lanes can still be read
        // The player's dipped beams: two lobes, a soft near edge and a long fade
        if (uBeam.y > .01) { vec2 bp = worldPos().xz - uCarPos.xz, bd = vec2(uBeam.x, uBeam.z); float bf = dot(bp, bd), br = dot(bp, vec2(-bd.y, bd.x)), bw = 1.5 + max(bf, 0.) * .15; vec2 bl = (vec2(br - .75 - bf * .012, br + .75 + bf * .03)) / bw; gIrr += vec3(1., .94, .82) * uBeam.y * smoothstep(1.6, 10., bf) * exp(-max(bf - 8., 0.) / 34.) * (exp(-bl.x * bl.x) + exp(-bl.y * bl.y)); }`,
      fRough: 'roughnessFactor = mix(mix(.70 + gAs.a * .25, .5, gLine), .30, gWet); roughnessFactor = mix(roughnessFactor, .045, gPud);',
      fNormal: /* glsl */`{ vec2 nn = (gAs.rg * 2. - 1.) * mix(1., .16, gWet) * (1. - gPud) * (1. - gLine * .5);
        #ifdef SSR
          if (uRain > .02 && gPud > .05) { float dd = length(vFogView); if (dd < 34.) nn += (drops(vRd * 2.6, uTime * 1.5) + drops(vRd * 3.7 + 9.3, uTime * 1.9 + .4)) * uRain * .30 * gPud * (1. - dd / 34.); }
        #endif
        normal = bend(normal, vRd, nn, .85); }`,
      fEmit: 'float eye = bar(mod(s + 3.75, 12.), 6., .11) * max(bar(ad, 6.2, .10), max(bar(ad, 9.8, .10), bar(ad, 13.55, .1))); float dl = length(vFogView); totalEmissiveRadiance += (vec3(1., .96, .85) * eye * 5. * smoothstep(180., 12., dl) + diffuseColor.rgb * gLine * .30 * exp(-dl / 70.)) * max(uNight, gTun * .4);',
      fMaps: Q.ssr ? 'if (uSSR > .5 && gWet > .04) { vec3 w0 = worldPos(); vec4 hit = mirror(w0, reflect(normalize(w0 - cameraPosition), normalize(toWorld(normal))), material.roughness); radiance = mix(radiance, hit.rgb, hit.a); }' : ''
    });
    M.land = G.mat(S({ roughness: 1 }), {
      key: 'land', vPars: 'attribute vec4 aT; varying vec4 vT; varying vec3 vNw;', vPos: 'vT = aT; vNw = normal;',
      fPars: 'varying vec4 vT; varying vec3 vNw; uniform sampler2D tRock, tGrass; vec2 gBump = vec2(0.); vec2 gBumpUv; float gRock = 0.;' + COMMON,
      fColor: /* glsl */`
        vec3 wp = worldPos(), N = normalize(vNw); vec2 g = wp.xz + uOrg.xz; float hr = vT.z * 100., dist = length(vFogView), nearK = 1. - smoothstep(30., 240., dist);
        vec4 n1 = texture2D(tNoise, g / 1024.), n2 = texture2D(tNoise, g / 128.), n3 = texture2D(tNoise, g / 512. + .3), g1 = texture2D(tGrass, g / 4.), g2 = texture2D(tGrass, g / 25.6);
        float slope = 1. - N.y; vec3 an = abs(N); float bx = smoothstep(.35, .65, an.x / (an.x + an.z + .001)); vec2 ua = vec2(g.x, wp.y + uOrg.y), ub = vec2(g.y, wp.y + uOrg.y);
        vec4 ra = mix(texture2D(tRock, ua / 16.), texture2D(tRock, ub / 16.), bx), rb = mix(texture2D(tRock, ua / 128.), texture2D(tRock, ub / 128.), bx);
        vec3 grass = mix(vec3(.080, .130, .030), vec3(.180, .205, .058), n2.r * .7 + n1.g * .3); grass = mix(grass, vec3(.30, .25, .11), smoothstep(.52, .82, n3.g) * .55);
        grass *= mix(1., .30 + g1.b * 1.25, nearK * .85) * mix(1., .55 + g2.b * .85, .75);
        float wood = vT.w * smoothstep(.25, .5, n3.r * .6 + n2.g * .4 + .12); vec3 forest = mix(vec3(.020, .038, .014), vec3(.045, .062, .022), n2.b) * (.6 + g2.b * .7); grass = mix(grass, forest, wood * .85);
        vec3 rock = mix(vec3(.115, .105, .096), vec3(.31, .29, .265), rb.b * .7 + n2.g * .3) * (.42 + ra.b * .95); rock = mix(rock, rock * vec3(1.14, .98, .80), n1.r * .7);
        gRock = smoothstep(.20, .36, slope + (n2.r - .5) * .16 + smoothstep(170., 420., hr) * .16 + (ra.a - .5) * .08); vec3 col = mix(grass, rock, gRock);
        vec3 mud = mix(vec3(.085, .072, .052), vec3(.27, .235, .18), g2.b * .5 + n2.g * .5) * (.40 + ra.b * .75 + g1.b * .35) * mix(.55, 1., smoothstep(-10.5, -8., hr)); col = mix(col, mud, smoothstep(-6., -8.5, hr + (n2.r - .5) * 3.) * (1. - gRock) * .92);   // river banks
        float snow = smoothstep(290., 420., hr + (n2.r - .5) * 190. + (n1.g - .5) * 110.) * smoothstep(.62, .34, slope); col = mix(col, vec3(.80, .84, .90), snow);
        col *= mix(1., .62, uWet * (1. - snow)); diffuseColor.rgb = col;
        float hz = uSunDir.x > 0. ? vT.x : vT.y, sl = uSunDir.y / max(abs(uSunDir.x), .12); gSun = smoothstep(hz - .05, hz + .07, sl);
        float cs = texture2D(tNoise, g / 2048. + uTime * .0022).r; gSun *= 1. - smoothstep(.5, .72, cs + uCloud * .28 - .1) * .55 * smoothstep(.1, .35, uCloud);
        gEnv = 1. - .32 * smoothstep(.0, 1.2, max(vT.x, vT.y)); gBump = mix((g1.rg * 2. - 1.) * nearK * .8, ra.rg * 2. - 1. + (rb.rg * 2. - 1.) * .8, gRock) * (1. - snow * .8); gBumpUv = mix(g, bx > .5 ? ub : ua, step(.5, gRock));`,
      fRough: 'roughnessFactor = mix(1., .72, uWet); ', fNormal: 'normal = bend(normal, gBumpUv, gBump, .9);'
    });
    M.prop = G.mat(S({ vertexColors: true, side: T.DoubleSide }), {
      key: 'prop', vPars: 'attribute vec4 aM; varying vec4 vM;', vPos: 'vM = aM;', fPars: 'varying vec4 vM;',
      fColor: 'gTun = max(vM.w, 0.); gSun = 1. - gTun; gEnv = 1. - .93 * gTun; gIrr += vec3(1., .74, .46) * (gTun * 2.5 + max(-vM.w, 0.) * uLamp * 1.5); { vec3 w0 = worldPos() + uOrg; float gr = texture2D(tNoise, vec2(w0.x + w0.z, w0.y * 1.7) / 16.).r; diffuseColor.rgb *= (.86 + gr * .28) * mix(1., .7, uWet * (1. - gTun) * (1. - vM.y)); }',
      fRough: 'roughnessFactor = mix(vM.x, vM.x * .55, uWet * (1. - gTun)); metalnessFactor = vM.y;',
      fEmit: 'totalEmissiveRadiance += vColor.rgb * (max(vM.z, 0.) + max(-vM.z, 0.) * uLamp);'
    });
    M.build = G.mat(S({ vertexColors: true }), {
      key: 'build', vPars: 'attribute vec4 aM; varying vec4 vM;', vPos: 'vM = aM;', fPars: 'varying vec4 vM; float gGlass = 0.; vec3 gGlow = vec3(0.); float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      fColor: /* glsl */`
        vec2 q = vM.xy; float sd = vM.z, wd = mix(2.2, 3.6, fract(sd * 7.3)); vec2 cell = vec2(wd, 3.1), id = floor(q / cell), f = fract(q / cell), fw = fwidth(q / cell); float ho = mix(.16, .05, step(.6, fract(sd * 3.1)));
        vec2 lo = smoothstep(vec2(ho, .26) - fw, vec2(ho, .26) + fw, f), hi = smoothstep(vec2(1. - ho, .84) + fw, vec2(1. - ho, .84) - fw, f); float win = lo.x * lo.y * hi.x * hi.y * step(0., q.y);
        float gf = step(q.y, 3.1) * step(.45, fract(sd * 5.7)); win = mix(win, step(.1, f.y) * step(f.y, .78), gf); float fade = smoothstep(.45, 1.1, max(fw.x, fw.y)); win = mix(win, .42, fade) * vM.w;
        vec3 w0 = worldPos() + uOrg; float gr = texture2D(tNoise, vec2(w0.x + w0.z, w0.y) / 32.).r; diffuseColor.rgb *= .72 + gr * .5; diffuseColor.rgb *= 1. - .35 * step(f.y, .05) * vM.w; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .024, .03), win); gGlass = win;
        float r = hh(id + sd * 91.); float lit = step(r, .46 + gf * .4); vec3 lc = mix(vec3(1., .62, .28), vec3(.80, .88, 1.), step(.82, hh(id + 3.3))); gGlow = lc * lit * win * uLamp * (.35 + hh(id + 7.7) * 1.3) * (.6 + .4 * f.y) * mix(1., .55, fade);`,
      fRough: 'roughnessFactor = mix(.86, .07, gGlass);', fEmit: 'totalEmissiveRadiance += gGlow;'
    });
    M.sign = G.mat(S({ map: G.tex.signs, roughness: .55, side: T.DoubleSide }), { key: 'sign', fEmit: 'totalEmissiveRadiance += diffuseColor.rgb * max(uNight, .0) * .55 * smoothstep(260., 40., length(vFogView));' });
    const WAVES = /* glsl */`vec2 waves(vec2 p, float t) { float e = .012; vec2 a = p + vec2(t * .021, t * .013), b = p * 2.3 + vec2(-t * .017, t * .031); float h = texture2D(tNoise, a).r + .5 * texture2D(tNoise, b).g; return vec2(texture2D(tNoise, a + vec2(e, 0.)).r + .5 * texture2D(tNoise, b + vec2(e, 0.)).g - h, texture2D(tNoise, a + vec2(0., e)).r + .5 * texture2D(tNoise, b + vec2(0., e)).g - h) / e; }`;
    M.water = G.mat(S({ roughness: .06, color: 0x0a2a2c }), {
      key: 'water' + (Q.ssr ? 1 + fine : 0), fPars: COMMON + WAVES + (Q.ssr ? SSR : ''), fColor: 'vec2 g = worldPos().xz + uOrg.xz; vec2 wv = waves(g / 64., uTime); float far = length(vFogView); diffuseColor.rgb = mix(vec3(.010, .045, .050), vec3(.03, .09, .08), texture2D(tNoise, g / 256.).r); diffuseColor.rgb += vec3(.20) * smoothstep(.72, .90, texture2D(tNoise, g / 32. + uTime * .012).b) * .22 * smoothstep(160., 40., far);',
      fRough: 'roughnessFactor = .06 + min(far * .0006, .18);', fNormal: '{ float k = .055 / (1. + far * .004); normal = normalize((viewMatrix * vec4(normalize(vec3(-wv.x * k, 1., -wv.y * k)), 0.)).xyz); }',
      // Low reflections meet the far bank and its hills rather than open sky
      fMaps: '{ vec3 w0 = worldPos(), rd = reflect(normalize(w0 - cameraPosition), normalize(toWorld(normal))); radiance = mix(radiance, uHor * vec3(.17, .22, .19), (1. - smoothstep(.02, .28, rd.y)) * .88);' + (Q.ssr ? ' if (uSSR > .5) { vec4 hit = mirror(w0, rd, .1); radiance = mix(radiance, hit.rgb, hit.a); }' : '') + ' }'
    });
    M.fall = G.mat(S({ roughness: .6, transparent: true, depthWrite: false, side: T.DoubleSide }), {
      key: 'fall', vPars: 'varying vec2 vF;', vPos: 'vF = uv;', fPars: 'varying vec2 vF;', fNormal: 'normal = normalize(mat3(viewMatrix) * vec3(0., .8, 0.) + vec3(0., 0., .6));',
      fColor: `float L = floor(vF.x * .5), x = vF.x - L * 2., y = vF.y, t = uTime * (.40 + L * .07);   // y is time in the air, so the streaks stretch as the water speeds up
        float a = texture2D(tNoise, vec2(x * .7 + L * .31, y * .50 - t)).b, b = texture2D(tNoise, vec2(x * 2.4 + L * .17, y * .95 - t * 1.3)).g, c = texture2D(tNoise, vec2(x * 6.5 + L * .4, y * 1.7 - t * 1.7)).r;
        float edge = smoothstep(0., .22, x + (b - .5) * .36) * smoothstep(1., .78, x + (a - .5) * .36), body = smoothstep(.38, .66, a * .45 + b * .35 + c * .30 + .08 * y);
        diffuseColor = vec4(mix(vec3(.24, .38, .45), vec3(.72, .78, .82), body), edge * mix(.22, .92, body) * (1. - L * .20) * smoothstep(1.01, .92, y) * smoothstep(-.01, .07, y + (b - .55) * .16));`
    });
    const SWAY = '#ifdef USE_INSTANCING\n vec3 ip = instanceMatrix[3].xyz; float sw = pow(max(position.y, 0.) * .07, 1.5); transformed.xz += (sin(uTime * 1.3 + ip.x * .1 + ip.z * .13) * .5 + sin(uTime * 3.1 + position.x * 2. + ip.x) * .12) * sw * .22 * vec2(1., .6);\n#endif';
    // Near trees are drawn twice: first only their depth, then colour. Leaves hidden behind leaves are never shaded.
    M.leafPre = G.mat(new T.MeshBasicMaterial({ map: G.tex.leaf, alphaTest: .42, side: T.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: .5, polygonOffsetUnits: 4 }), { key: 'leafpre', vPos: SWAY, defines: { NO_HAZE: 1 } });
    const leaf = () => G.mat(S({ map: G.tex.leaf, alphaTest: .42, side: T.DoubleSide, roughness: .85, vertexColors: true }), {
      key: 'leaf', vPos: SWAY,
      fNormal: 'normal = normalize(vNormal);', fMaps: 'irradiance += directionalLights[0].color * gSun * pow(max(dot(-geometryViewDir, directionalLights[0].direction), 0.), 3.) * .30;', fRough: 'gEnv = .8;'
    });
    M.leaf = leaf(); M.leafNear = leaf(); M.leafNear.depthWrite = false;
    M.leafDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: G.tex.leaf, alphaTest: .42 });
    M.far = G.mat(S({ roughness: 1, side: T.DoubleSide, alphaTest: .5 }), {
      key: 'far', uniforms: { tImp: { value: G.tex.impostor } }, vPars: 'attribute vec3 aTree; varying vec3 vTr; varying float vShade; uniform vec3 uCarPos; attribute vec2 aHz; uniform vec3 uSunDir;',
      vPos: 'vTr = vec3((uv.x + aTree.x) * .25, uv.y, aTree.y); vec3 ip = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz; if (aTree.z > .5 && distance(ip.xz, uCarPos.xz) < ' + Q.nearTree.toFixed(1) + ') transformed *= 0.; float hz = uSunDir.x > 0. ? aHz.x : aHz.y; vShade = smoothstep(hz - .05, hz + .07, uSunDir.y / max(abs(uSunDir.x), .12));',
      fPars: 'varying vec3 vTr; varying float vShade; uniform sampler2D tImp;',
      fColor: 'vec4 im = texture2D(tImp, vTr.xy); vec2 dx = dFdx(vTr.xy * vec2(1024., 512.)), dy = dFdy(vTr.xy * vec2(1024., 512.)); float lod = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)))); im.a *= 1. + lod * .30; diffuseColor = vec4(im.rgb / max(im.a / (1. + lod * .30), .35) * mix(vec3(1.), vec3(1.25, 1.05, .75), vTr.z), clamp((im.a - .5) / max(fwidth(im.a), .001) + .5, 0., 1.)); diffuseColor.rgb *= mix(1., .7, uWet); gSun = vShade; gEnv = .8;',
      fNormal: 'normal = normalize(vNormal);', fMaps: 'irradiance += directionalLights[0].color * gSun * pow(max(dot(-geometryViewDir, directionalLights[0].direction), 0.), 3.) * .24;'
    });
    M.far.alphaToCoverage = Q.msaa > 0; M.leaf.alphaToCoverage = false;
    M.rock = G.mat(S({ roughness: .95 }), { key: 'rock', vPars: 'varying vec3 vO;', vPos: 'vO = position;', fPars: 'varying vec3 vO; uniform sampler2D tRock; vec4 rk;' + COMMON, fColor: 'rk = texture2D(tRock, vO.xy * .5 + vO.z * .3); diffuseColor.rgb *= vec3(.30, .275, .25) * (.4 + rk.b) * mix(1., .6, uWet); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.06, .09, .03), smoothstep(.35, .8, vO.y + rk.a * .3) * .6);', fNormal: 'normal = bend(normal, vO.xy, rk.rg * 2. - 1., .8);' });
    M.mist = G.mat(new T.SpriteMaterial({ map: G.tex.puff, transparent: true, depthWrite: false, opacity: .17 }), { key: 'mist', defines: { HAZE_FADE: 1 }, fColor: 'diffuseColor.rgb = uHor * .80 + uLight * .10;' });
    M.back = G.mat(S({ roughness: 1 }), {
      key: 'back', defines: { NO_FAR: 1 }, vPars: 'varying vec3 vP, vNw;', vPos: 'vP = position; vNw = normal;', fPars: 'varying vec3 vP, vNw; uniform sampler2D tRock;',
      fColor: 'vec3 N = normalize(vNw); vec4 r1 = texture2D(tRock, vec2(vP.x + vP.z, vP.y * 1.3) / 1500.), n = texture2D(tNoise, vP.xz / 3000.); float sn = smoothstep(420., 700., vP.y + (n.r - .5) * 500.) * smoothstep(.75, .35, 1. - N.y + (r1.b - .5) * .7); diffuseColor.rgb = mix(mix(vec3(.035, .055, .025), vec3(.17, .155, .14) * (.5 + r1.b), smoothstep(150., 480., vP.y + (n.g - .5) * 300.)), vec3(.80, .84, .90), sn); gFogMul = .93;'
    });
    return M;
  }

  /* ---------- trees ---------- */
  function cards() { return { p: [], n: [], u: [], c: [], i: [] }; }
  function card(g, o, a, b, uv, nr, col) {   // o corner, a and b edges
    const s = g.p.length / 3; for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { g.p.push(o[0] + a[0] * x + b[0] * y, o[1] + a[1] * x + b[1] * y, o[2] + a[2] * x + b[2] * y); g.u.push(lerp(uv[0], uv[2], x), lerp(uv[1], uv[3], y)); const n = typeof nr === 'function' ? nr(x, y) : nr, l = Math.hypot(...n); g.n.push(n[0] / l, n[1] / l, n[2] / l); const k = typeof col === 'function' ? col(x, y) : col; g.c.push(k[0], k[1], k[2]); }
    g.i.push(s, s + 1, s + 2, s, s + 2, s + 3);
  }
  function trunk(g, h, r0, r1, col) { for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, b = (i + 1) / 6 * 6.283, s = g.p.length / 3; for (const [q, y, r, v] of [[a, -.6, r0, 0], [b, -.6, r0, 0], [b, h, r1, 1], [a, h, r1, 1]]) { g.p.push(Math.cos(q) * r, y, Math.sin(q) * r); g.n.push(Math.cos(q), .1, Math.sin(q)); g.u.push(.52 + (q === b ? .14 : 0), .03 + v * .44); g.c.push(...col); } g.i.push(s, s + 2, s + 1, s, s + 3, s + 2); } }
  function toGeo(g) { const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(g.p, 3)); b.setAttribute('normal', new T.Float32BufferAttribute(g.n, 3)); b.setAttribute('uv', new T.Float32BufferAttribute(g.u, 2)); b.setAttribute('color', new T.Float32BufferAttribute(g.c, 3)); b.setIndex(g.i); return b; }
  function pine(seed, H, R, lay, per, tint) {
    const r = G.rng(seed), g = cards(); trunk(g, H * .96, .26, .04, [.7, .6, .55]);
    const N = lay * per; for (let i = 0; i < N; i++) { const t = Math.pow(i / N, 1.18), y = lerp(H * .10, H * .95, t) + (r() - .5) * .5, rad = R * Math.pow(1 - t, .80) * (.72 + r() * .42) * (r() < .1 ? .6 : 1) + .30;
      const a = i * 2.39996 + (r() - .5) * .5, ca = Math.cos(a), sa = Math.sin(a), l = rad, w = l * (.85 + r() * .25), dr = lerp(-.42, .34, t) - r() * .22, ao = lerp(.55, 1.05, t);
      card(g, [sa * w / 2, y, -ca * w / 2], [-sa * w, (r() - .5) * .5, ca * w], [ca * l, dr * l, sa * l], [0, .5, .5, 1], (x, yy) => [ca * (.4 + yy * .6), .8, sa * (.4 + yy * .6)], (x, yy) => { const q = ao * lerp(.34, 1.14, yy); return [q * tint[0], q * tint[1], q * tint[2]]; }); }
    card(g, [-.35, H * .88, 0], [.7, 0, 0], [0, H * .13, 0], [0, .5, .5, 1], [0, 1, .3], tint); card(g, [0, H * .88, -.35], [0, 0, .7], [0, H * .13, 0], [0, .5, .5, 1], [.3, 1, 0], tint);
    return toGeo(g);
  }
  function broad(seed, H, R, n, tint, low) {
    const r = G.rng(seed), g = cards(); if (!low) trunk(g, H * .6, .30, .12, [.8, .7, .62]);
    const cy = low ? H * .5 : H * .64, ry = low ? H * .5 : H * .37, L = []; for (let i = 0; i < (low ? 3 : 8); i++) { const a = i * 2.4 + r() * .8, q = i ? .34 + r() * .34 : 0; L.push([Math.cos(a) * q * R, cy + (r() * 1.3 - .62) * ry * (i ? 1 : .3), Math.sin(a) * q * R, i ? .40 + r() * .22 : .62]); }
    for (let i = 0; i < n; i++) { const c = L[i % L.length], y = 1 - 2 * r(), a = i * 2.39996 + r() * .5, q = Math.sqrt(1 - y * y), k = c[3] * (.7 + .35 * Math.sqrt(r())), nx = q * Math.cos(a), nz = q * Math.sin(a), P = [c[0] + nx * R * k, c[1] + y * ry * k, c[2] + nz * R * k], s = R * (.44 + r() * .30), b = r() * 6.28, ti = r() * 1.6 - .8;
      const U1 = [Math.cos(b) * s, ti * s * .5, Math.sin(b) * s], V1 = [-Math.sin(b) * s * .6 * (r() - .5), s * .92, Math.cos(b) * s * .6 * (r() - .5)], o = P.map((v, j) => v - U1[j] / 2 - V1[j] / 2);
      const ao = lerp(.38, 1.15, sat((y + 1) * .3 + (P[1] - cy + ry) / ry * .22)); card(g, o, U1, V1, [.5, .5, 1, 1], (x, yy) => [nx + (x - .5) * U1[0] / s * .7, y + .45 + (yy - .5) * .6, nz + (x - .5) * U1[2] / s * .7], (x, yy) => { const e = ao * lerp(.8, 1.1, yy); return [e * tint[0], e * tint[1], e * tint[2]]; }); }
    return toGeo(g);
  }
  function makeTrees(renderer) {
    const K = G.trees = [pine(1, 17, 3.5, 25, 9, [.92, .98, .92]), pine(2, 12.5, 3.2, 19, 9, [1.05, 1.05, .86]), broad(3, 11.5, 4.4, 84, [.72, .74, .62]), broad(4, 9.2, 3.8, 66, [1.02, .82, .52])];
    G.treeH = [17, 12.5, 11.5, 9.2]; G.treeW = [8.5, 8, 11, 10];
    G.bush = broad(9, 1.5, 1.1, 15, [.95, .95, .8], true);
    const tg = cards(); for (let i = 0; i < 3; i++) { const a = i * 1.047, c = Math.cos(a), s = Math.sin(a); card(tg, [-c * .55, -.06, -s * .55], [c * 1.1, 0, s * 1.1], [0, .72, 0], [.01, .005, .49, .49], [-s * .3, 1, c * .3], (x, y) => { const q = lerp(.45, 1.1, y); return [q, q, q * .9]; }); } G.tuft = toGeo(tg);
    // Photograph each tree once; distant forest uses these pictures
    const rt = new T.WebGLRenderTarget(1024, 512, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, samples: 4 }), sc = new T.Scene(), m = G.mat(new T.MeshBasicMaterial({ map: G.tex.leaf, alphaTest: .35, side: T.DoubleSide, vertexColors: true }), { key: 'imp', defines: { NO_HAZE: 1 } });
    const cc = new T.Color(), ca = renderer.getClearAlpha(); renderer.getClearColor(cc); renderer.setRenderTarget(rt); renderer.setClearColor(0x16240f, 0); renderer.clear(); const old = renderer.autoClear; renderer.autoClear = false;
    K.forEach((g, i) => { const o = new T.Mesh(g, m), W = G.treeW[i], H = G.treeH[i] * 1.03, cam = new T.OrthographicCamera(-W / 2, W / 2, H, 0, .1, 60); cam.position.set(0, 0, 30); sc.add(o); rt.viewport.set(i * 256, 0, 256, 512); renderer.setRenderTarget(rt); renderer.render(sc, cam); sc.remove(o); });
    rt.viewport.set(0, 0, 1024, 512); renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); renderer.autoClear = old; m.dispose(); G.tex.impostor = rt.texture;
    const fg = cards(); for (const [c, s] of [[1, 0], [0, 1]]) card(fg, [-.5 * c, 0, -.5 * s], [c, 0, s], [0, 1, 0], [0, 0, 1, 1], (x, y) => [(x - .5) * c * 1.6 + s * .25, .75, (x - .5) * s * 1.6 + c * .25], [1, 1, 1]); G.farCard = toGeo(fg);
    const ro = new T.IcosahedronGeometry(1, 3), rp = ro.attributes.position; for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), k = 1 + G.fbm(x * 1.3 + 4, y * 1.3 + z * 1.7, 4) * .75; rp.setXYZ(i, x * k, Math.max(y * k * .72, -.4), z * k * .9); } G.rockGeo = T.mergeVertices((ro.deleteAttribute('normal'), ro.deleteAttribute('uv'), ro)); G.rockGeo.computeVertexNormals();
  }

  /* ---------- one chunk ---------- */
  const ND = [17.5, 20, 24, 29, 35, 43, 53, 65, 78, 92, 108, 128, 152, 180, 212], RS = 8, FS = 20, FD = []; for (let d = 174; d < 2050; d += d < 900 ? 22 : 40) FD.push(d);
  const NCOL = [...ND.map(d => -d).reverse(), -17.2, -9, 0, 9, 17.2, ...ND];
  const W_ = {};
  class Chunk {
    constructor(w, i) { this.w = w; this.i = i; this.s0 = i * CH; this.group = new T.Group(); this.org = w.path.point(this.s0, 0, 0, {}); this.trees = []; this.geos = []; this.r = G.rng(w.seed * 7919 + i * 131 + 17); this.ready = false; }
    frame(s, d, h, yaw) { const o = this.w.path.point(s, d, h || 0, W_), p = this.w.path.at(s, {}), th = p.th + (yaw || 0), c = Math.cos(th), sn = Math.sin(th), X = o.x - this.org.x, Y = o.y - this.org.y, Z = o.z - this.org.z; return { at: (x, y, z) => [X + x * c - z * sn, Y + y, Z + x * sn + z * c], x: X, y: Y, z: Z, th }; }
    row(s) { const p = this.w.path.at(s, {}), e = this.w.path.env(s, {}); return { s, p, e, c: Math.cos(p.th), sn: Math.sin(p.th) }; }
    grid(cols, n0, n1, step, detail) {
      const R = [], H = [], P = this.w.path, o = this.org;
      for (let i = n0; i <= n1; i++) { const s = this.s0 + i * step, r = this.row(s), hs = new Float32Array(cols.length), f = r.e.feat, inT = f && f.kind === 'tunnel' && s >= f.a - .1 && s <= f.b + .1; r.inT = inT; r.x = new Float32Array(cols.length); r.z = new Float32Array(cols.length);
        cols.forEach((d, j) => { const n = clamp(d, -60, 60), wx = r.p.x + r.c * n + d - n, wz = r.p.z + r.sn * n; r.x[j] = wx - o.x; r.z[j] = wz - o.z; hs[j] = Math.abs(d) < 17.4 && !inT && !(f && f.kind === 'bridge') ? -.6 : P.ground(s, d, wx, wz, r.e, detail); });
        r.y = r.p.y - o.y; R.push(r); H.push(hs); }
      return { R, H, cols, n0, step };
    }
    hAt(s, d) {   // height on the finished mesh, so nothing floats or sinks
      const g = Math.abs(d) < 200 ? this.ng : this.fg; let c = g.cols, j = 0; if (g === this.fg && d < 0) { c = g.cols; } while (j < c.length - 2 && c[j + 1] < d) j++;
      const fi = clamp((s - this.s0) / g.step - g.n0, 0, g.R.length - 1.001), i = fi | 0, u = fi - i, v = sat((d - c[j]) / (c[j + 1] - c[j])), H = g.H, a = lerp(H[i][j], H[i][j + 1], v), b = lerp(H[i + 1][j], H[i + 1][j + 1], v), y = lerp(g.R[i].y, g.R[i + 1].y, u);
      const sl = Math.hypot((H[i][j + 1] - H[i][j]) / (c[j + 1] - c[j]), (H[i + 1][j] - H[i][j]) / g.step);
      return { h: lerp(a, b, u), y: lerp(a, b, u) + y, x: lerp(lerp(g.R[i].x[j], g.R[i].x[j + 1], v), lerp(g.R[i + 1].x[j], g.R[i + 1].x[j + 1], v), u), z: lerp(lerp(g.R[i].z[j], g.R[i].z[j + 1], v), lerp(g.R[i + 1].z[j], g.R[i + 1].z[j + 1], v), u), sl };
    }
    /* Steepest skyline angle toward +x and -x: tells the shader when a mountain hides the sun */
    skyline(H, cols) { const n = cols.length, a = new Float32Array(n), b = new Float32Array(n); for (let j = 0; j < n; j++) { let m = -1; for (let k = j + 1; k < n; k++) m = Math.max(m, (H[k] - H[j] - 4) / (cols[k] - cols[j])); a[j] = m; m = -1; for (let k = 0; k < j; k++) m = Math.max(m, (H[k] - H[j] - 4) / (cols[j] - cols[k])); b[j] = m; } return [a, b]; }
    landMesh(g, skip, sunk) {   // sunk: the columns where one mesh dives under the other, so no gap can open between them
      const nr = g.R.length, nc = g.cols.length, rows = nr - 2, pos = new Float32Array(rows * nc * 3), nor = new Float32Array(rows * nc * 3), at = new Float32Array(rows * nc * 4), idx = [];
      const Y = (i, j) => g.R[i].y + g.H[i][j];
      for (let i = 1; i < nr - 1; i++) { const R = g.R[i], f = this.nearFar(i, g); for (let j = 0; j < nc; j++) {
        const q = ((i - 1) * nc + j), a = Math.max(0, j - 1), b = Math.min(nc - 1, j + 1);
        const tx = R.x[b] - R.x[a], ty = Y(i, b) - Y(i, a), tz = R.z[b] - R.z[a], ux = g.R[i + 1].x[j] - g.R[i - 1].x[j], uy = Y(i + 1, j) - Y(i - 1, j), uz = g.R[i + 1].z[j] - g.R[i - 1].z[j];
        let x = ty * uz - tz * uy, y = tz * ux - tx * uz, z = tx * uy - ty * ux; const l = Math.hypot(x, y, z) || 1;
        pos[q * 3] = R.x[j]; pos[q * 3 + 1] = Y(i, j) - (j === sunk || j === nc - 1 - sunk ? 8 : 0); pos[q * 3 + 2] = R.z[j]; nor[q * 3] = x / l; nor[q * 3 + 1] = y / l; nor[q * 3 + 2] = z / l;
        at[q * 4] = f[0][j]; at[q * 4 + 1] = f[1][j]; at[q * 4 + 2] = g.H[i][j] / 100; at[q * 4 + 3] = R.e.trees * smooth(26, 90, Math.abs(g.cols[j])) * (1 - R.e.town * smooth(220, 90, Math.abs(g.cols[j]))); } }
      for (let i = 0; i < rows - 1; i++) for (let j = 0; j < nc - 1; j++) { if (skip && skip(i + 1, j)) continue; const a = i * nc + j; idx.push(a, a + 1, a + nc + 1, a, a + nc + 1, a + nc); }
      const b = new T.BufferGeometry(); b.setAttribute('position', new T.BufferAttribute(pos, 3)); b.setAttribute('normal', new T.BufferAttribute(nor, 3)); b.setAttribute('aT', new T.BufferAttribute(at, 4)); b.setIndex(idx); return b;
    }
    nearFar(i, g) { // skyline values for a row; near rows borrow them from the far grid
      if (g === this.fg) return this.sky[i]; const s = (g.R[i].s - this.s0) / FS + 1, k = clamp(Math.round(s), 0, this.sky.length - 1), S = this.sky[k], m = this.fg.cols.length / 2; if (!g.n) { g.n = { L: [0, 0], R: [0, 0] }; }
      const a = new Float32Array(g.cols.length).fill(S[0][m]), b = new Float32Array(g.cols.length).fill(S[1][m - 1]); return [a, b];
    }
    add(geo, mat, cast, recv) { const m = new T.Mesh(geo, mat); m.castShadow = !!cast; m.receiveShadow = recv !== false; m.matrixAutoUpdate = false; this.group.add(m); this.geos.push(geo); return m; }

    *build() {
      const cols = [...FD.map(d => -d).reverse(), ...FD], half = FD.length;
      this.fg = this.grid(cols, -1, CH / FS + 1, FS, G.Q.detail); yield;
      this.sky = this.fg.H.map(H => this.skyline(H, cols)); this.add(this.landMesh(this.fg, (i, j) => j === half - 1, half - 1), G.M.land, false, false); yield;
      this.ng = this.grid(NCOL, -1, CH / RS + 1, RS, G.Q.detail);
      this.add(this.landMesh(this.ng, (i, j) => { const c = Math.min(Math.abs(NCOL[j]), Math.abs(NCOL[j + 1])); return c < 17.4 && this.ng.R[i].inT !== this.ng.R[i + 1].inT; }, 0), G.M.land, G.Q.name === 'high' || G.Q.name === 'ultra'); yield;
      this.road(); yield;
      const g = this.g = new Geo(), sg = this.sg = { p: [], n: [], u: [], i: [] }, bg = this.bg = new Geo();
      this.rails(g); yield; this.furniture(g, sg); this.features(g); yield; this.water(); this.town(bg, g); yield;
      if (!g.empty) this.add(g.build(), G.M.prop, true); if (!bg.empty) this.add(bg.build(), G.M.build, true);
      if (sg.i.length) { const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(sg.p, 3)); b.setAttribute('normal', new T.Float32BufferAttribute(sg.n, 3)); b.setAttribute('uv', new T.Float32BufferAttribute(sg.u, 2)); b.setIndex(sg.i); this.add(b, G.M.sign, true); }
      this.g = this.bg = this.sg = null; yield; this.forest(); yield; this.ground(); this.ready = true;
    }

    road() {
      const D = [-17.6, -17.05, -13.4, -9, -5, -1.6, 0, 1.6, 5, 9, 13.4, 17.05, 17.6], n = CH / 4, p = [], nr = [], rd = [], ra = [], ix = [], P = this.w.path;
      for (let i = 0; i <= n; i++) { const s = this.s0 + i * 4, q = this.row(s), tun = P.tunnelAt(s), lit = P.env(s, {}).lit, sm = this.s0 % 960 + i * 4;
        D.forEach((d, j) => { const e = j === 0 || j === D.length - 1; p.push(q.p.x + q.c * d - this.org.x, q.p.y - this.org.y + (e ? -.9 : 0), q.p.z + q.sn * d - this.org.z); nr.push(0, 1, q.p.g); rd.push(d, sm); ra.push(tun, lit); }); }
      const m = D.length; for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j; ix.push(a, a + 1, a + m + 1, a, a + m + 1, a + m); }
      const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(p, 3)); b.setAttribute('normal', new T.Float32BufferAttribute(nr, 3)); b.setAttribute('aRd', new T.Float32BufferAttribute(rd, 2)); b.setAttribute('aRa', new T.Float32BufferAttribute(ra, 2)); b.setIndex(ix); this.add(b, G.M.road);
    }
    /* Pull a cross-section [d, h] along the road */
    sweep(g, s0, s1, step, pts, col, mat) {
      s0 = Math.max(s0, this.s0); s1 = Math.min(s1, this.s0 + CH); if (s1 - s0 < .01) return; const n = Math.max(1, Math.round((s1 - s0) / step)), C = typeof col === 'function' ? col : () => col, M = typeof mat === 'function' ? mat : () => mat; let prev = null;
      for (let i = 0; i <= n; i++) { const s = lerp(s0, s1, i / n), q = this.row(s), cur = []; const Pn = typeof pts === 'function' ? pts(s) : pts;
        for (let k = 0; k < Pn.length - 1; k++) { const A = Pn[k], B = Pn[k + 1], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
          for (const V of [A, B]) cur.push(g.vert(q.p.x + q.c * V[0] - this.org.x, q.p.y + V[1] - this.org.y, q.p.z + q.sn * V[0] - this.org.z, nx * q.c, ny, nx * q.sn, C(k, s), M(k, s))); }
        if (prev) for (let k = 0; k < cur.length; k += 2) g.quad(prev[k], prev[k + 1], cur[k + 1], cur[k]); prev = cur; }
    }
    rails(g) {
      const a = this.s0, b = a + CH, P = this.w.path, CON = [.46, .45, .43], ST = [.52, .54, .56], lit = s => P.env(s, {}).lit, tn = s => P.tunnelAt(s);
      const JP = [[-.42, -.05], [-.36, .08], [-.22, .34], [-.13, .95], [.13, .95], [.22, .34], [.36, .08], [.42, -.05]];
      this.sweep(g, a, b, 8, JP, CON, (k, s) => [.85, 0, 0, tn(s) || -lit(s)]);
      const W = [[.05, .82], [-.03, .76], [-.03, .68], [.05, .62], [-.03, .56], [-.03, .48], [.05, .42]], f = P.feat(a + CH / 2, CH);
      const parts = []; if (f && f.a < b && f.b > a) { if (f.a > a) parts.push([a, f.a]); if (f.b < b) parts.push([f.b, b]); } else parts.push([a, b]);
      for (const [x, y] of parts) for (const s of [-1, 1]) {
        const pr = W.map(q => [s * 16.62 + s * q[0], q[1]]); this.sweep(g, x, y, 8, s < 0 ? pr.slice() : pr.slice().reverse(), ST, (k, q) => [.38, .85, 0, -lit(q)]);
        for (let q = Math.ceil(x / 4) * 4; q < y; q += 4) { const fr = this.frame(q, s * 16.78, 0); g.box(fr, 0, .38, 0, .1, .92, .14, [.40, .42, .43], [.5, .7, 0, 0], 'b'); if (q % 24 === 0) g.box(fr, -s * .14, .9, 0, .05, .13, .11, s < 0 ? [1, .85, .7] : [1, .25, .1], [.3, 0, -1.6, 0]); }
      }
      for (let q = Math.ceil(a / 24) * 24; q < b; q += 24) { const fr = this.frame(q, 0, 0); for (const s of [-1, 1]) g.box(fr, s * .15, .82, 0, .04, .1, .1, [1, .72, .15], [.3, 0, -2, 0]); }
    }
    signQuad(sg, fr, x, y, z, w, h, cell) {
      const [cx, cy, cw, ch] = cell, s = sg.p.length / 3, n = [-Math.sin(fr.th), 0, Math.cos(fr.th)], e = .006;
      for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { sg.p.push(...fr.at(x + (i - .5) * w, y + (j - .5) * h, z)); sg.n.push(...n); sg.u.push((cx + e + i * (cw - 2 * e)) / 4, 1 - (cy + e + (1 - j) * (ch - 2 * e)) / 4); } sg.i.push(s, s + 1, s + 2, s, s + 2, s + 3);
    }
    gantry(g, sg, s, cell) {
      const f = this.frame(s, 0, 0), C = [.42, .44, .46], m = [.42, .8, 0, 0]; g.tube(f.at(-17.3, -.5, 0), f.at(-17.3, 7.6, 0), .19, .16, 10, C, m); g.tube(f.at(0, .9, 0), f.at(0, 7.6, 0), .17, .15, 10, C, m);
      for (const y of [6.3, 7.4]) g.tube(f.at(-17.3, y, 0), f.at(0, y, 0), .09, .09, 6, C, m); for (let i = 0; i < 12; i++) { const x = -17.3 + i * 1.44; g.tube(f.at(x, i % 2 ? 6.3 : 7.4, 0), f.at(x + 1.44, i % 2 ? 7.4 : 6.3, 0), .05, .05, 4, C, m); }
      this.signQuad(sg, f, -8, 7.25, .22, 7.6, 3.8, cell); g.box(f, -8, 7.25, .12, 7.7, 3.9, .1, [.3, .32, .33], [.5, .6, 0, 0]);
    }
    post(g, sg, s, d, h, w, cell) { const f = this.frame(s, d, 0); g.tube(f.at(0, -1.5, 0), f.at(0, h + w * .45, 0), .06, .06, 6, [.45, .46, .47], [.45, .8, 0, 0]); this.signQuad(sg, f, 0, h, .09, w, w, cell); }
    furniture(g, sg) {
      const a = this.s0, b = a + CH, P = this.w.path, r = this.r, e = {};
      for (let q = Math.ceil((a - 20) / 40) * 40 + 20; q < b; q += 40) { if (q < a) continue; P.env(q, e); if (!e.lit || P.tunnelAt(q) > 0) continue; const f = this.frame(q, 0, 0), C = [.36, .38, .40], m = [.4, .85, 0, -.2];
        g.tube(f.at(0, .9, 0), f.at(0, 10.2, 0), .12, .07, 8, C, m); for (const s of [-1, 1]) { g.tube(f.at(0, 10.1, 0), f.at(s * 3.9, 10.85, 0), .055, .045, 6, C, m); g.box(f, s * 4.3, 10.86, 0, 1.1, .1, .32, C, m); g.box(f, s * 4.35, 10.79, 0, .85, .05, .24, [1, .74, .42], [.4, 0, -26, 0]); } }
      const here = s => s >= a && s < b, f = P.feats.find(f => here(f.a - 500)); if (f) this.gantry(g, sg, f.a - 500, G.SIGN[f.kind]);
      for (const z of P.zones) { if (here(z.a + 60) && z.a > 300 && !P.feat(z.a + 60, 40)) { const k = { town: 'town', alpine: 'pass', river: 'river' }[z.kind]; if (k) this.gantry(g, sg, z.a + 60, G.SIGN[k]); } if (z.fall && here(z.a + 30) && !P.feat(z.a + 30, 10)) this.post(g, sg, z.a + 30, -18.3, 2.6, 1.9, G.SIGN.falls); }
      const o = {}; if (this.i % 5 === 2 && !P.feat(a + 40, 30)) this.post(g, sg, a + 40, -18.1, 2.5, 1.2, G.SIGN.s100); if (this.i % 7 === 4 && !P.feat(a + 90, 30)) this.post(g, sg, a + 90, -18.1, 2.4, 1.4, G.SIGN.keep); if (this.i % 6 === 1 && !P.feat(a + 120, 30)) this.post(g, sg, a + 120, -18.1, 2.3, 1.1, G.SIGN.shield);
      for (let q = a; q < b; q += 32) { P.at(q, o); if (Math.abs(o.k) > 1 / 900 && !P.feat(q, 80)) this.post(g, sg, q, o.k > 0 ? -17.9 : 17.9, 1.5, 1.0, o.k > 0 ? G.SIGN.chevR : G.SIGN.chevL); }
    }
    features(g) {
      const a = this.s0, b = a + CH, P = this.w.path;
      for (const f of P.feats) {
        if (f.b < a - 100 || f.a > b + 100) continue;
        if (f.kind === 'tunnel') this.tunnel(g, f); else this.bridge(g, f);
      }
    }
    tunnel(g, f) {
      const P = this.w.path, wall = [.60, .585, .54], top = [.15, .148, .145], T1 = [.55, 0, 0, 1], a = this.s0, b = a + CH;
      const bore = [[17.02, -.05], [17.02, 1.1], [17.02, 5], [15.8, 6.6], [13.5, 7.4], [4.5, 7.4], [2.2, 6.6], [.98, 5], [.98, -.05]];
      const col = k => k === 0 || k === 7 ? [.20, .20, .19] : k === 1 ? wall : top, colL = k => k === 0 ? [.20, .20, .19] : k === 6 ? wall : top;
      this.sweep(g, f.a, f.b, 8, bore, k => k === 7 ? wall : col(k), k => k === 1 || k === 7 ? [.28, 0, 0, 1] : [.9, 0, 0, 1]); this.sweep(g, f.a, f.b, 8, bore.map(q => [q[0] - 18, q[1]]), k => k === 7 ? wall : col(k), k => k === 1 || k === 7 ? [.28, 0, 0, 1] : [.9, 0, 0, 1]);
      for (const s of [-1, 1]) { this.sweep(g, f.a, f.b, 8, s < 0 ? [[-17, .85], [-16.45, .85], [-16.4, 0]] : [[16.4, 0], [16.45, .85], [17, .85]], [.45, .44, .4], [.8, 0, 0, 1]); this.sweep(g, f.a, f.b, 8, s < 0 ? [[-16.98, 2.3], [-16.97, 2.0]] : [[16.97, 2.0], [16.98, 2.3]], [.72, .42, .04], [.4, 0, .05, 1]); }
      for (let q = Math.ceil((Math.max(a, f.a) - 5) / 10) * 10 + 5; q < Math.min(b, f.b); q += 10) { if (q < a) continue; const fr = this.frame(q, 0, 0); for (const x of [-12.6, -5.4, 5.4, 12.6]) g.box(fr, x, 7.3, 0, .42, .12, 2.6, [1, .80, .52], [.5, 0, 9, 1], 't'); }
      for (let q = Math.ceil(Math.max(a, f.a + 30) / 80) * 80; q < Math.min(b, f.b - 20); q += 80) { const fr = this.frame(q, 0, 0); for (const x of [-9.8, -8.2, 8.2, 9.8]) g.tube(fr.at(x, 6.75, -1.6), fr.at(x, 6.75, 1.6), .55, .55, 12, [.35, .36, .38], [.4, .8, 0, 1]); }
      // Portals and the retaining walls that lead to them
      for (const [s, dir] of [[f.a, 1], [f.b, -1]]) if (s >= a && s < b) {
        const sh = new T.Shape(); sh.moveTo(-19.2, -1); sh.lineTo(19.2, -1); sh.lineTo(19.2, 13.4); sh.lineTo(15, 15.2); sh.lineTo(-15, 15.2); sh.lineTo(-19.2, 13.4); sh.closePath();
        for (const o of [0, -18]) { const h = new T.Path(), q = [...bore].reverse(); q.forEach((v, i) => i ? h.lineTo(v[0] + o, v[1]) : h.moveTo(v[0] + o, v[1])); h.closePath(); sh.holes.push(h); }
        const ex = new T.ExtrudeGeometry(sh, { depth: 1.6, bevelEnabled: false }), fr = this.frame(s, 0, 0), p = ex.attributes.position, n = ex.attributes.normal, base = g.p.length / 3, c = Math.cos(fr.th), sn = Math.sin(fr.th);
        for (let i = 0; i < p.count; i++) { const y = p.getY(i), band = y > 13 ? [.36, .35, .33] : [.44, .425, .40], P3 = fr.at(p.getX(i), y, p.getZ(i) - (dir > 0 ? .2 : 1.4)); g.vert(P3[0], P3[1], P3[2], n.getX(i) * c - n.getZ(i) * sn, n.getY(i), n.getX(i) * sn + n.getZ(i) * c, band, [.9, 0, 0, 0]); }
        for (let i = 0; i < p.count; i++) g.i.push(base + i); ex.dispose();
        for (const o of [-9, 9]) { const z = dir > 0 ? 1.55 : -1.55; for (const x of [-8.1, 8.1]) g.box(fr, o + x * .98, 5.2, z, .12, 1.6, .08, [1, .75, .4], [.5, 0, 5, 0]); }
      }
      const wl = (x, y) => { for (const s of [-1, 1]) this.sweep(g, x, y, 5, q => { const h = P.edge(q); return s < 0 ? [[-17.9, h + .3], [-17.5, h + .3], [-17.42, -1]] : [[17.42, -1], [17.5, h + .3], [17.9, h + .3]]; }, [.42, .41, .385], [.92, 0, 0, 0]); }; wl(f.a - 75, f.a); wl(f.b, f.b + 75);
    }
    bridge(g, f) {
      const a = this.s0, b = a + CH, CON = [.50, .49, .47], ST = [.55, .14, .08], m = [.85, 0, 0, -.5], c = Math.round((f.a + f.b) / 2 / 8) * 8;
      this.sweep(g, f.a - 8, f.b + 8, 8, [[-17.05, -.05], [-17.5, -.05], [-17.5, -2.4], [-12, -3.2], [12, -3.2], [17.5, -2.4], [17.5, -.05], [17.05, -.05]].reverse(), CON, [.9, 0, 0, 0]);
      for (const s of [-1, 1]) { const pr = s < 0 ? [[-17.1, -.1], [-17.1, .7], [-16.62, .7], [-16.5, 0]] : [[16.5, 0], [16.62, .7], [17.1, .7], [17.1, -.1]]; this.sweep(g, f.a - 4, f.b + 4, 8, pr, CON, m); for (const h of [1.0, 1.35]) this.sweep(g, f.a - 4, f.b + 4, 8, s < 0 ? [[-16.9, h], [-16.82, h + .07], [-16.74, h]] : [[16.74, h], [16.82, h + .07], [16.9, h]], [.6, .62, .64], [.35, .8, 0, -.4]); }
      for (let q = Math.ceil(Math.max(a, f.a) / 4) * 4; q < Math.min(b, f.b + 1); q += 4) { const fr = this.frame(q, 0, 0); for (const s of [-1, 1]) g.box(fr, s * 16.82, 1.0, 0, .07, .75, .07, [.6, .62, .64], [.35, .8, 0, 0], 'tb'); }
      for (let q = Math.ceil(Math.max(a, f.a) / 56) * 56; q < Math.min(b, f.b); q += 56) { if (Math.abs(q - c) < 30) continue; const fr = this.frame(q, 0, 0), h = this.hAt(q, 0).h; if (h < -6) for (const x of [-10, 10]) g.tube(fr.at(x, h - 3, 0), fr.at(x, -3, 0), 1.5, 1.25, 12, CON, [.9, 0, 0, 0]); if (h < -6) g.box(fr, 0, -3.6, 0, 27, 1.4, 2.6, CON, [.9, 0, 0, 0]); }
      if (c >= a && c < b) {   // twin-leg tower with fanned cables, one per bridge
        const fr = this.frame(c, 0, 0), H = 64, P = this.w.path; for (const s of [-1, 1]) { g.tube(fr.at(s * 22, -f.depth - 4, 0), fr.at(s * 20.4, 0, 0), 2.6, 2.1, 14, CON, [.8, 0, 0, 0]); g.tube(fr.at(s * 20.4, 0, 0), fr.at(s * 13.5, H, 0), 2.1, 1.25, 14, CON, [.8, 0, 0, -.4]); g.box(fr, s * 13.4, H + 1, 0, .5, .5, .5, [1, .08, .04], [.4, 0, -14, 0]); }
        g.box(fr, 0, -4.8, 0, 42, 2.6, 3.4, CON, [.85, 0, 0, 0]); g.box(fr, 0, 30, 0, 34, 2.4, 2.4, CON, [.85, 0, 0, 0]); g.box(fr, 0, H - 5, 0, 27, 2, 2, CON, [.85, 0, 0, 0]);
        const span = (f.b - f.a) / 2 - 16; for (let i = 1; i <= 12; i++) for (const e of [-1, 1]) { const s = c + e * span * i / 12, q = this.w.path.point(s, 0, 0, {}), p = this.w.path.at(s, {}); for (const sd of [-1, 1]) { const t = fr.at(sd * 13.6, H - 3 - (12 - i) * 2.1, 0); g.tube([q.x + Math.cos(p.th) * sd * 17.2 - this.org.x, q.y + .3 - this.org.y, q.z + Math.sin(p.th) * sd * 17.2 - this.org.z], t, .10, .10, 5, [.72, .70, .66], [.45, .3, 0, -.5]); } }
      }
    }
    strip(pts, mat, uv) { const p = [], n = [], u = [], ix = []; pts.forEach((r, i) => r.forEach((v, j) => { p.push(v[0], v[1], v[2]); n.push(0, 1, 0); u.push(v[3] || 0, v[4] || 0); if (i && j) { const m = r.length, a = (i - 1) * m + j - 1; ix.push(a, a + 1, a + m + 1, a, a + m + 1, a + m); } })); const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(p, 3)); b.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); b.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); b.setIndex(ix); if (uv) b.computeVertexNormals(); return this.add(b, mat, false, false); }
    water() {
      const a = this.s0, b = a + CH, P = this.w.path, e = {}, q = {};
      const L = (s, d, h) => { P.point(s, d, h, q); return [q.x - this.org.x, q.y - this.org.y, q.z - this.org.z]; };
      P.env(a + CH / 2, e); const z = e.zone; if (z.p.river && z.b > a && z.a < b) { const rows = []; for (let s = a; s <= b; s += 16) { const o = P.env(s, {}), sd = z.side, y = -7.2 - 6 * (1 - smooth(.35, .8, o.zone === z ? o.river : 0)); rows.push((sd > 0 ? [52, 92, 135] : [-135, -92, -52]).map(d => L(s, d, y))); } this.strip(rows, G.M.water); }
      for (const f of P.feats) if (f.kind === 'bridge') { const c = (f.a + f.b) / 2; if (c < a || c >= b) continue; const W = (f.b - f.a) / 2 * .72, y0 = L(c, 0, -f.depth + 5)[1], rows = [], o = P.point(c, 0, 0, {}); for (let k = -1; k <= 1; k += .25) rows.push([-2000, -900, -300, 0, 300, 900, 2000].map(x => { const cc = 45 * Math.sin(x * .0045 + f.ph) * smooth(10, 160, Math.abs(x)); return [o.x + x - this.org.x, y0, o.z - k * W - cc - this.org.z]; })); this.strip(rows, G.M.water); }
      for (const w of P.zones) if (w.fall && w.fall >= a && w.fall < b) this.falls(w, L);
    }
    falls(w, L) {   // a curtain of water thrown clear of the cliff, with spray, a pool and boulders at its foot
      const sd = w.side, s = w.fall, r = this.r, H = (x, d) => this.hAt(clamp(s + x, this.s0, this.s0 + CH), sd * d), pc = w.pool, N = 22;
      let lip = 0; for (let d = pc + 34; d > pc + 8; d--) if (H(0, d).h - H(0, d - 3).h > 4) { lip = d; break; } if (!lip) return;
      let level = 1e9; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, h = H(Math.cos(a) * 17, pc + Math.sin(a) * (Math.sin(a) > 0 ? 8 : 17)); level = Math.min(level, h.y); } level -= .55;
      const y0 = H(0, lip).y + .5, run = lip - pc - 1;
      for (let k = 0; k < 3; k++) { const rows = []; for (let i = 0; i <= N; i++) { const u = i / N, row = []; for (let q = -3; q <= 3; q++) { const x = q / 3, wd = (7.6 - k * .7) * (1 + .35 * u) * x, d = lip - k * .8 * Math.min(1, u * 4) - run * u - (1 - x * x) * 1.3 * Math.min(1, u * 3), p = L(s + wd, sd * d, 0); row.push([p[0], Math.max(lerp(y0, level - .3, u * u), Math.min(H(wd, d).y + .25, y0)), p[2], (x + 1) / 2 + k * 2, u]); } rows.push(sd > 0 ? row : row.reverse()); } this.strip(rows, G.M.fall, true); }
      const rows = []; for (let i = 0; i <= 4; i++) { const row = []; for (let q = 0; q <= 26; q++) { const a = q / 26 * 6.283, R = i / 4 * 15.5 * (1 + .14 * Math.sin(a * 2 + 1) + .08 * Math.sin(a * 5)), p = L(s + Math.cos(a) * R, sd * (pc + Math.sin(a) * R), 0); row.push([p[0], level, p[2]]); } rows.push(sd > 0 ? row.reverse() : row); } this.strip(rows, G.M.water);
      const c = L(s, sd * (pc + 1), 0); for (let i = 0; i < 9; i++) { const m = new T.Sprite(G.M.mist); m.position.set(c[0] + (r() - .5) * 17, level + 1 + r() * r() * 11, c[2] + (r() - .5) * 17); m.scale.setScalar(8 + r() * 11); this.group.add(m); }
      const M4 = new T.Matrix4(), col = new T.Color(), m = new T.InstancedMesh(G.rockGeo, G.M.rock, 18); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283 + r() * .3, R = 13.5 + r() * 5, h = H(Math.cos(a) * R, pc + Math.sin(a) * R * .9), z = .7 + r() * r() * 2.6, v = .55 + r() * .3; M4.makeRotationY(r() * 6.28).scale(_v.set(z, z * .8, z)); M4.setPosition(h.x, Math.min(h.y, level + 1.4), h.z); m.setMatrixAt(i, M4); m.setColorAt(i, col.setRGB(v, v, v)); }
      m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); this.group.add(m); (this.inst = this.inst || []).push(m);
    }
    town(bg, g) {
      const a = this.s0, P = this.w.path, r = this.r, e = {}; const COL = [[.62, .55, .44], [.70, .67, .60], [.50, .26, .18], [.36, .40, .44], [.66, .46, .30], [.44, .52, .48], [.74, .71, .66], [.30, .31, .33]];
      const rows = [[27, 0], [58, 1], [98, 2]];
      for (const sd of [-1, 1]) for (const [d0, k] of rows) { let s = a + 4 + r() * 12;
        while (s < a + CH - 6) { P.env(s, e); const p = e.town > .75 ? .86 : e.town < .05 && k === 0 ? .025 : 0; if (P.feat(s, 110) || !r.chance(p) || (e.river > 0 && sd === e.side) || (e.bluff > .1 && sd === e.zone.side)) { s += 18; continue; }
          const tall = e.town > .7 && r.chance(k === 0 ? .30 : .42), house = !tall && r.chance(.62), wS = tall ? r.range(15, 24) : house ? r.range(9, 13) : r.range(16, 26), wD = tall ? r.range(13, 18) : house ? r.range(8, 10) : r.range(11, 15), H = tall ? 3.1 * r.int(4, k === 0 ? 7 : 11) + .8 : house ? 3.1 * r.int(1, 2) + .5 : 3.1 * r.int(1, 3) + .7;
          const d = sd * (d0 + wD / 2 + r() * 8), sc = s + wS / 2, h = this.hAt(clamp(sc, a, a + CH), d); if (h.sl > .4) { s += wS; continue; } const fr = this.frame(sc, d, 0); fr.at = (o => (x, y, z) => { const v = o(x, 0, z); return [v[0], h.y + y, v[2]]; })(fr.at); const C = r.pick(COL), seed = r();
          this.block(bg, fr, wD, H, wS, C, seed);
          if (house) { const ov = .6, rh = wD * .36, A = wD / 2 + ov, B = wS / 2 + ov, R = r.pick([[.30, .10, .06], [.16, .16, .17], [.36, .17, .09]]), m = [.85, 0, 0, 0]; g.face([fr.at(-A, H - .25, B), fr.at(0, H + rh, B), fr.at(0, H + rh, -B), fr.at(-A, H - .25, -B)], R, m); g.face([fr.at(0, H + rh, B), fr.at(A, H - .25, B), fr.at(A, H - .25, -B), fr.at(0, H + rh, -B)], R, m); for (const z of [-1, 1]) g.face([fr.at(-wD / 2, H - .05, z * wS / 2), fr.at(wD / 2, H - .05, z * wS / 2), fr.at(0, H + rh * .93, z * wS / 2)], C, m); g.box(fr, wD * .2, H + rh * .8, wS * .25, .7, 1.7, .7, [.4, .2, .15], m); }
          else { const m = [.9, 0, 0, 0], Q = C.map(x => x * .8); for (const [x, z, X, Z] of [[-wD / 2, 0, .3, wS + .3], [wD / 2, 0, .3, wS + .3], [0, -wS / 2, wD + .3, .3], [0, wS / 2, wD + .3, .3]]) g.box(fr, x, H + .3, z, X, 1.0, Z, Q, m); g.box(fr, 0, H - .02, 0, wD, .1, wS, [.24, .24, .24], m); for (let i = 0; i < 3; i++) g.box(fr, (r() - .5) * wD * .6, H + .9, (r() - .5) * wS * .6, 1.4 + r(), 1.6, 1.4 + r(), [.5, .51, .52], [.6, .3, 0, 0]); if (tall) { g.tube(fr.at(0, H, 0), fr.at(0, H + 7, 0), .08, .03, 5, [.5, .5, .5], [.5, .7, 0, 0]); g.box(fr, 0, H + 7, 0, .25, .25, .25, [1, .08, .04], [.4, 0, -12, 0]); } else if (k === 0 && r.chance(.8)) { const cl = r.pick([[.9, .25, .1], [.1, .55, .9], [.95, .75, .2], [.2, .8, .45]]); g.box(fr, -sd * (wD / 2 + .1), 3.75, 0, .15, .8, wS * .6, cl, [.4, 0, -2.4, 0]); } }
          s += wS + r.range(4, 14); } }
    }
    block(g, f, wx, h, wz, c, seed) {
      const side = (A, B, w) => { const a = g.p.length / 3, p0 = f.at(A[0], -4, A[1]), p1 = f.at(B[0], -4, B[1]), p2 = f.at(B[0], h, B[1]), p3 = f.at(A[0], h, A[1]), ux = p1[0] - p0[0], uz = p1[2] - p0[2], l = Math.hypot(ux, uz), n = [-uz / l, 0, ux / l], o = Math.floor(seed * 40) * 3; for (const [p, u, v] of [[p0, 0, -4], [p1, w, -4], [p2, w, h], [p3, 0, h]]) g.vert(p[0], p[1], p[2], n[0], 0, n[2], c, [u + o, v, seed, 1]); g.quad(a, a + 1, a + 2, a + 3); };
      const x = wx / 2, z = wz / 2; side([-x, z], [x, z], wx); side([x, z], [x, -z], wz); side([x, -z], [-x, -z], wx); side([-x, -z], [-x, z], wz);
    }

    forest() {
      const a = this.s0, P = this.w.path, r = this.r, Q = G.Q, e = P.env(a + CH / 2, {}), N = Math.round(Q.trees * (e.trees * .9 + .1)), M4 = new T.Matrix4(), mats = [], at = [], hz = [], e2 = {};
      const mix = r(), mid = Math.floor(this.fg.cols.length / 2);
      for (let t = 0; t < N; t++) {
        const u = r(), ad = u < .28 ? r.range(23, 66) : u < .72 ? r.range(60, 300) : r.range(280, 950), sd = r() < .5 ? -1 : 1, d = ad * sd, s = a + r() * CH; P.env(s, e2);
        if (e2.town > .3 && ad < 130 && r() < .88) continue; if (e2.river > .1 && sd === e2.side && ad > 40 && ad < 142) continue; if (r() > .25 + e2.trees) continue;
        if (G.noise((P.at(s, W_).x + d) * .012, W_.z * .012) < -.18 && r() < .8) continue;
        const h = this.hAt(s, d); if (h.sl > .95 || h.h > 330 + r() * 60 || h.h < -7 || (e2.feat && e2.feat.kind === 'bridge' && ad < 40 && h.h > -14) || (e2.feat && e2.feat.kind === 'tunnel' && ad < 27)) continue;
        if (e2.zone.fall && sd === e2.zone.side) { const q = s - e2.zone.fall; if ((Math.abs(q) < 17 && ad < 135) || (q > -115 && q < 40 && ad < 72 && r() < .93)) continue; }   // keep the view of the falls open
        const hi = h.h > 110 || e2.zone.kind === 'alpine', k = r() < (hi ? .96 : .58 + mix * .34) ? (r() < .6 ? 0 : 1) : (r() < .72 ? 2 : 3), sc = (.72 + r() * .62) * (ad > 200 ? 1.25 : 1), ry = r() * 6.28;
        const near = ad < 72; if (near) this.trees.push({ k, x: h.x, y: h.y - .15, z: h.z, s: sc, ry, t: r() });
        M4.makeRotationY(ry).scale(_v.set(G.treeW[k] * sc, G.treeH[k] * 1.03 * sc, G.treeW[k] * sc)); M4.setPosition(h.x, h.y - .3, h.z); mats.push(...M4.elements); at.push(k, k > 1 ? r() * .8 : r() * .25, near ? 1 : 0);
        const row = this.sky[clamp(Math.round((s - a) / FS) + 1, 0, this.sky.length - 1)], jj = ad < 200 ? (d < 0 ? mid - 1 : mid) : clamp(this.fg.cols.findIndex(c => c > d), 0, row[0].length - 1); hz.push(row[0][jj], row[1][jj]);
      }
      const n = mats.length / 16; if (!n) return; const g = new T.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, G.farCard.attributes[k]); g.setIndex(G.farCard.index);
      g.setAttribute('aTree', new T.InstancedBufferAttribute(new Float32Array(at), 3)); g.setAttribute('aHz', new T.InstancedBufferAttribute(new Float32Array(hz), 2)); const m = new T.InstancedMesh(g, G.M.far, n); m.instanceMatrix.array.set(mats); m.matrixAutoUpdate = false; m.boundingSphere = new T.Sphere(new T.Vector3(0, 100, -CH / 2), 1150); this.group.add(m); this.geos.push(g); this.inst = [m];
    }
    ground() {   // close detail: grass, bushes and boulders beside the road
      const r = this.r, a = this.s0, P = this.w.path, e = {}, M4 = new T.Matrix4(), Q = G.Q, col = new T.Color();
      const put = (geo, mat, n, dist, size, shade, test) => { const m = new T.InstancedMesh(geo, mat, n); let k = 0; for (let i = 0; i < n * 2 && k < n; i++) { const s = a + r() * CH, d = dist() * (r() < .5 ? -1 : 1); P.env(s, e); const f = e.feat; if (f && ((f.kind === 'bridge' && s > f.a - 6 && s < f.b + 6) || (f.kind === 'tunnel' && s > f.a - 4 && s < f.b + 4))) continue; const h = this.hAt(s, d); if (h.h < -6.8 || (test && !test(h, e, d))) continue; const z = size(); M4.makeRotationY(r() * 6.28).scale(_v.set(z, z * (.8 + r() * .5), z)); M4.setPosition(h.x, h.y - .02, h.z); m.setMatrixAt(k, M4); shade(col); m.setColorAt(k, col); k++; } m.count = k; m.matrixAutoUpdate = false; m.receiveShadow = true; if (k) { m.computeBoundingSphere(); this.group.add(m); (this.inst = this.inst || []).push(m); } return m; };
      if (Q.grass) { this.grass = put(G.tuft, G.M.leaf, Q.grass, () => 17.7 + Math.pow(r(), 1.7) * 26, () => .7 + r() * .9, c => { const v = r(); c.setRGB(.42 + v * .30, .48 + v * .22, .32 + v * .16); }); }
      this.bush = put(G.bush, G.M.leaf, Math.round(26 * Q.scat), () => 19 + r() * 40, () => .7 + r() * 1.1, c => { const v = r(); c.setRGB(.7 + v * .5, .75 + v * .35, .6 + v * .2); }); this.bush.castShadow = true;
      this.rocks = put(G.rockGeo, G.M.rock, Math.round(14 * Q.scat), () => 19 + r() * 70, () => .25 + Math.pow(r(), 3) * 2.1, c => { const v = .8 + r() * .4; c.setRGB(v, v, v); }); this.rocks.castShadow = true;
    }
    dispose() { this.geos.forEach(g => g.dispose()); (this.inst || []).forEach(m => m.dispose()); this.group.removeFromParent(); this.group.clear(); this.trees = []; this.ng = this.fg = this.sky = null; }
  }
  const _v = new T.Vector3();

  /* ---------- manager ---------- */
  class World {
    constructor(scene) { this.scene = scene; this.group = new T.Group(); scene.add(this.group); this.chunks = new Map(); this.job = null; this.org = new T.Vector3(); this.near = []; this.treeS = -1e9; this.backdrop(); this.nearTrees(); }
    start(seed, s) {
      for (const c of this.chunks.values()) c.dispose(); this.chunks.clear(); this.job = null; this.seed = seed; G.seedNoise(seed); this.path = new G.Path(seed); this.org.set(0, 0, 0); U.uOrg.value.set(0, 0, 0); this.treeS = -1e9; this.s = s || 0;
    }
    dispose() { for (const c of this.chunks.values()) c.dispose(); this.chunks.clear(); this.job = null; for (const m of this.tm) { const p = m.userData.pre; p.removeFromParent(); p.dispose(); m.removeFromParent(); m.dispose(); } this.back.removeFromParent(); this.back.geometry.dispose(); this.group.removeFromParent(); for (const k in G.M) G.M[k].dispose(); }
    want(s) { const i0 = Math.floor((s - 230) / CH), i1 = Math.floor(s / CH) + G.Q.view; return [Math.max(i0, -1), i1]; }
    /* Build what is missing, nearest first, within a time budget in milliseconds */
    update(s, ms) {
      this.s = s; const [a, b] = this.want(s), t0 = performance.now(); let made = 0;
      for (const [i, c] of this.chunks) if (i < a || i > b + 2) { c.dispose(); this.chunks.delete(i); if (this.job && this.job.c === c) this.job = null; }
      do {
        if (!this.job) { let i = a; while (i <= b && this.chunks.has(i)) i++; if (i > b) break; this.path.extend((i + 2) * CH); const c = new Chunk(this, i); this.chunks.set(i, c); this.job = { c, g: c.build() }; }
        if (this.job.g.next().done) { const c = this.job.c; this.place(c); this.group.add(c.group); this.job = null; made++; this.treeS = -1e9; }
      } while (performance.now() - t0 < ms);
      this.path.trim(s - 500); return made;
    }
    progress() { const [a, b] = this.want(this.s); let n = 0; for (const c of this.chunks.values()) if (c.ready) n++; return n / (b - a + 1); }
    place(c) { c.group.position.set(c.org.x - this.org.x, c.org.y - this.org.y, c.org.z - this.org.z); c.group.updateMatrixWorld(true); }
    /* Keep numbers small: move the whole world back toward zero every couple of kilometres */
    rebase(x, y, z) {
      if (Math.abs(x) < 1100 && Math.abs(z) < 1100) return null; const q = 1024, d = new T.Vector3(Math.round(x / q) * q, 0, Math.round(z / q) * q); if (!d.x && !d.z) return null;
      this.org.add(d); U.uOrg.value.set(this.org.x % 61440, this.org.y, this.org.z % 61440); for (const c of this.chunks.values()) this.place(c); this.treeS = -1e9; return d;
    }
    nearTrees() { this.tm = G.trees.map((g, i) => { const m = new T.InstancedMesh(g, G.M.leafNear, G.Q.near3d); m.customDepthMaterial = G.M.leafDepth; m.castShadow = true; m.receiveShadow = G.Q.name !== 'low'; m.frustumCulled = false; m.count = 0; m.setColorAt(0, new T.Color(1, 1, 1)); m.renderOrder = 3; const p = m.userData.pre = new T.InstancedMesh(g, G.M.leafPre, 1); p.instanceMatrix = m.instanceMatrix; p.frustumCulled = false; p.renderOrder = -2; this.scene.add(p, m); return m; }); }
    detail(cam, s) {
      for (const c of this.chunks.values()) { const n = c.s0 < s + 190 && c.s0 + CH > s - 40; if (c.grass) c.grass.visible = n && !G.Q.lean; const f = c.s0 < s + 420; if (c.bush) { c.bush.visible = f; c.bush.castShadow = !G.Q.lean; } if (c.rocks) c.rocks.visible = f; }
      if (Math.abs(s - this.treeS) < 9) return; this.treeS = s; const R = G.Q.nearTree + 8, n = [0, 0, 0, 0], M4 = _m, col = _c;
      for (const c of this.chunks.values()) { if (!c.ready || c.s0 > s + R || c.s0 + CH < s - R) continue; const g = c.group.position; for (const t of c.trees) { const x = t.x + g.x, z = t.z + g.z, dx = x - cam.x, dz = z - cam.z; if (dx * dx + dz * dz > R * R || n[t.k] >= G.Q.near3d) continue; const m = this.tm[t.k]; M4.makeRotationY(t.ry).scale(_v.set(t.s, t.s, t.s)); M4.setPosition(x, t.y + g.y, z); m.setMatrixAt(n[t.k], M4); col.setRGB(.85 + t.t * .35, .9 + t.t * .2, .8 + t.t * .25); m.setColorAt(n[t.k]++, col); } }
      this.tm.forEach((m, i) => { m.count = m.userData.pre.count = n[i]; m.visible = m.userData.pre.visible = n[i] > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
    }
    /* Snow peaks on the horizon. They stay with the camera, so the view never ends in empty sky. */
    backdrop() {
      const A = 420, B = 12, p = [], ix = []; for (let i = 0; i <= A; i++) { const a = i / A * Math.PI * 2; for (let j = 0; j <= B; j++) { const t = j / B, R = 3600 + t * 2600, x = Math.cos(a) * R, z = Math.sin(a) * R, k = Math.sin(t * Math.PI * .5); const h = -160 + k * (G.ridged(x * .00052 + 3, z * .00052, 6) * 1750 + 130) * (.72 + .5 * G.fbm(x * .0002, z * .0002 + 8, 2)); p.push(x, h, z); } }
      for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * (B + 1) + j; ix.push(a, a + B + 2, a + 1, a, a + B + 1, a + B + 2); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const n = g.attributes.normal; if (n.getY(5) < 0) { for (let i = 0; i < ix.length; i += 3) { const q = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = q; } g.setIndex(ix); g.computeVertexNormals(); }
      this.back = new T.Mesh(g, G.M.back); this.back.frustumCulled = false; this.back.renderOrder = 4; this.scene.add(this.back);
    }
  }
  const _m = new T.Matrix4(), _c = new T.Color();
  G.World = World; G.makeMaterials = makeMaterials; G.makeTrees = makeTrees;
})(window);
