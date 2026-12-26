/* Atmosphere, lighting hooks and the material helper.
   All materials share the uniforms in G.U, so sky, fog, wetness and night stay in step everywhere. */
(function (root) {
  'use strict';
  const G = root.G, T = root.THREE, C = T.ShaderChunk;
  const v3 = (x, y, z) => ({ value: new T.Vector3(x, y, z) }), f = x => ({ value: x });

  G.U = {
    uTime: f(0), uSunDir: v3(0, 1, 0), uZen: v3(.1, .25, .6), uHor: v3(.6, .7, .8), uGlow: v3(1, .8, .5), uLight: v3(1, 1, 1),
    uFog: f(6e-4), uFar: f(2700), uFogH: f(420), uNight: f(0), uWet: f(0), uRain: f(0), uOrg: v3(0, 0, 0), uFlash: f(0),
    uCloud: f(.45), uCloudLit: v3(1, 1, 1), uCloudDark: v3(.4, .45, .5), uStars: f(0), uMoonDir: v3(-.3, .5, -.6), uWind: f(0),
    uLamp: f(0), uPrev: f(null), uPrevView: f(new T.Matrix4()), uPrevProj: f(new T.Matrix4()), uSSR: f(0),
    tNoise: f(null), tAsphalt: f(null), tRock: f(null), tGrass: f(null), uCarPos: v3(0, 0, 0), uBeam: v3(0, 0, 0), uSunMap: f(null)
  };

  const ATMO = /* glsl */`
    uniform vec3 uSunDir, uZen, uHor, uGlow, uOrg, uLight, uCarPos, uBeam; uniform float uTime, uFog, uFar, uFogH, uNight, uWet, uRain, uFlash, uLamp, uSSR, uWind, uCloud;
    uniform sampler2D tNoise;
    vec3 atmo(vec3 d) {
      float y = max(d.y, 0.), m = max(dot(d, uSunDir), 0.);
      vec3 c = mix(uHor, uZen, 1. - exp(-y * 4.2));
      float low = exp(-y * 3.2);
      c += uGlow * (pow(m, 6.) * .22 + pow(m, 40.) * .38) * low + uGlow * pow(m, 350.) * .8;
      return c + uFlash * vec3(.35, .4, .55) * low;
    }`;
  G.ATMO = ATMO;

  // Replace the stock fog with distance haze that takes its colour from the sky behind it
  C.fog_pars_vertex = 'varying vec3 vFogView;';
  C.fog_vertex = 'vFogView = mvPosition.xyz;';
  C.fog_pars_fragment = ATMO + /* glsl */`
    varying vec3 vFogView;
    float gTun = 0., gSun = 1., gEnv = 1., gFogMul = 1.; vec3 gIrr = vec3(0.);
    vec3 toWorld(vec3 v) { return (vec4(v, 0.) * viewMatrix).xyz; }
    vec3 worldPos() { return cameraPosition + toWorld(vFogView); }
    vec3 haze(vec3 col) {
      float dist = length(vFogView); vec3 dir = toWorld(vFogView / dist);
      float y0 = max(cameraPosition.y, 0.), y1 = max(y0 + dir.y * dist, 0.);
      float thin = .5 * (exp(-y0 / uFogH) + exp(-y1 / uFogH));
      float od = uFog * dist * mix(.22, 1., thin);
      float a = 1. - exp(-pow(od, 1.3));
      #ifndef NO_FAR
        a = max(a, smoothstep(uFar * .72, uFar * .98, dist));
      #endif
      a *= gFogMul * (1. - .8 * gTun);
      return mix(col, atmo(normalize(vec3(dir.x, max(dir.y, 0.) * .5 + .008, dir.z))), a);
    }`;
  C.fog_fragment = /* glsl */`
    #ifdef HAZE_FADE
      gl_FragColor.a *= exp(-pow(uFog * length(vFogView), 1.3));
    #elif !defined( NO_HAZE )
      gl_FragColor.rgb = haze(gl_FragColor.rgb);
    #endif
    #ifdef SELF
      gl_FragColor.a = 0.;   // marks the player's car, so motion blur can leave it sharp
    #endif`;
  // Sun shadows read the depth buffer itself. The graphics card compares and blends four texels per lookup, so four lookups are enough for a soft edge.
  C.shadowmap_pars_fragment = /* glsl */`
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ]; varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
      struct DirectionalLightShadow { float shadowIntensity; float shadowBias; float shadowNormalBias; float shadowRadius; vec2 shadowMapSize; };
      uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ]; uniform highp sampler2DShadow uSunMap;
      float getShadow(sampler2D map, vec2 size, float k, float bias, float radius, vec4 at) {
        vec2 e = abs(at.xy - .5); float m = max(e.x, e.y); if (m > .5 || at.z + bias > 1.) return 1.;
        vec2 a = vec2(.95, .38) * radius / size, b = vec2(-a.y, a.x); vec3 p = vec3(at.xy, at.z + bias);
        float s = texture(uSunMap, p + vec3(a, 0.)) + texture(uSunMap, p - vec3(a, 0.)) + texture(uSunMap, p + vec3(b, 0.)) + texture(uSunMap, p - vec3(b, 0.));
        return mix(1., s * .25, k * smoothstep(.5, .45, m));
      }
    #endif`;
  // Hooks so a surface can dim the sun or sky light (tunnels, mountain shade) and add lamp light
  C.lights_fragment_begin = C.lights_fragment_begin
    .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= gSun;')
    .replace('vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor ) * gEnv + gIrr;');
  C.lights_fragment_maps += /* glsl */`
    #if defined( RE_IndirectDiffuse ) && defined( USE_ENVMAP ) && defined( STANDARD )
      iblIrradiance *= gEnv;
    #endif
    #if defined( RE_IndirectSpecular )
      radiance *= gEnv; clearcoatRadiance *= gEnv;
    #endif`;

  /* Add shader code to a stock material at named places */
  G.mat = function (m, h) {
    h = h || {};
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, G.U, h.uniforms || {});
      const V = (at, code) => { if (code) sh.vertexShader = sh.vertexShader.replace(at, at + '\n' + code); };
      const F = (at, code) => { if (code) sh.fragmentShader = sh.fragmentShader.replace(at, at + '\n' + code); };
      V('#include <common>', 'uniform float uTime, uWind, uNight; uniform vec3 uOrg;\n' + (h.vPars || ''));
      V('#include <beginnormal_vertex>', h.vNormal); V('#include <begin_vertex>', h.vPos); V('#include <fog_vertex>', h.vEnd);
      F('#include <fog_pars_fragment>', h.fPars); F('#include <color_fragment>', h.fColor); F('#include <metalnessmap_fragment>', h.fRough);
      F('#include <normal_fragment_maps>', h.fNormal); F('#include <emissivemap_fragment>', h.fEmit); F('#include <lights_fragment_maps>', h.fMaps);
      if (h.fFinal) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', h.fFinal + '\n#include <opaque_fragment>');
      m.userData.shader = sh;
    };
    m.customProgramCacheKey = () => h.key || 'plain';
    if (h.defines) m.defines = Object.assign(m.defines || {}, h.defines);
    return m;
  };

  /* Sky: gradient, sun, drifting clouds with a lit and a shaded side, stars and moon */
  G.skyMaterial = function (cheap) {
    return new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: G.U, defines: cheap ? { CHEAP: 1 } : {},
      vertexShader: `varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
      fragmentShader: ATMO + /* glsl */`
        varying vec3 vD; uniform vec3 uCloudLit, uCloudDark, uMoonDir; uniform float uStars;
        float h3(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float dens(vec2 p, float cov) {
          vec4 a = texture2D(tNoise, p * .055), b = texture2D(tNoise, p * .19 + .37);
          float n = a.r * .62 + b.r * .26 + b.g * .16;
          #ifndef CHEAP
            n += (texture2D(tNoise, p * .67 + .11).g - .5) * .10;
          #endif
          return smoothstep(1. - cov, 1. - cov + .34, n);
        }
        void main() {
          vec3 d = normalize(vD), c = atmo(d); float m = max(dot(d, uSunDir), 0.);
          c += uLight * smoothstep(.99955, .99985, m) * 18. * smoothstep(-.02, .02, d.y);
          if (uStars > .01 && d.y > 0.) {
            vec3 q = d * 190., i = floor(q); float r = h3(i);
            float s = smoothstep(.45, .05, length(fract(q) - .5)) * step(.991, r) * (r - .991) * 160.;
            c += vec3(.85, .92, 1.) * s * uStars * (.75 + .25 * sin(uTime * 3. + r * 900.)) * smoothstep(0., .25, d.y);
            float mm = dot(d, uMoonDir), disc = smoothstep(.99935, .9995, mm);
            float cr = texture2D(tNoise, (d.xy - uMoonDir.xy) * 9.).r;
            c = mix(c, vec3(1.7, 1.75, 1.8) * (.62 + .5 * cr), disc * uStars); c += vec3(.25, .32, .45) * pow(max(mm, 0.), 220.) * .45 * uStars;
          }
          if (d.y > .004) {
            vec2 p = d.xz / (d.y + .10) * 2.1 + vec2(uTime * .008, uTime * .014) + uOrg.xz * .0002;
            float a = dens(p, uCloud);
            if (a > .002) {
              vec2 sd = uSunDir.xz / (uSunDir.y + .35) * .16;
              float o = dens(p + sd, uCloud) * .6 + dens(p + sd * 2.6, uCloud) * .55 + a * .35;
              float lit = exp(-o * 1.55);
              vec3 cl = mix(uCloudDark, uCloudLit, lit) + uGlow * pow(m, 9.) * (1. - a) * 1.4 + uFlash * vec3(1.6, 1.8, 2.4) * a;
              c = mix(c, mix(atmo(d), cl, smoothstep(.0, .20, d.y)), a * smoothstep(.004, .085, d.y));
            }
          }
          gl_FragColor = vec4(c, 1.);
        }`
    });
  };

  /* Time of day. h is an hour from 0 to 24; colours are linear light. */
  const K = (h, zen, hor, glow, sun, si, amb, lit, dark, stars, exp) => ({ h, zen, hor, glow, sun, si, amb, lit, dark, stars, exp });
  const DAY = [
    K(0, [.004, .007, .018], [.012, .018, .034], [.0, .0, .0], [.40, .52, .82], .62, .9, [.034, .040, .06], [.012, .014, .023], 1, 1.55),
    K(4.6, [.006, .011, .028], [.022, .028, .05], [.01, .006, .004], [.40, .52, .82], .5, .9, [.04, .045, .065], [.014, .016, .025], .9, 1.45),
    K(5.6, [.045, .085, .19], [.40, .25, .21], [.55, .22, .08], [1, .48, .22], .5, 1, [.62, .34, .27], [.12, .11, .16], .15, 1.25),
    K(6.4, [.085, .18, .40], [.74, .50, .34], [1.15, .55, .2], [1, .60, .31], 2.6, 1, [1.15, .75, .52], [.27, .24, .29], 0, 1.05),
    K(8.5, [.075, .21, .55], [.56, .66, .76], [.5, .40, .24], [1, .86, .68], 3.7, 1, [1.15, 1.08, .98], [.37, .42, .50], 0, 1),
    K(12, [.055, .19, .56], [.47, .63, .82], [.25, .22, .17], [1, .95, .86], 4.2, 1, [1.18, 1.18, 1.17], [.42, .48, .57], 0, .96),
    K(15.5, [.065, .20, .54], [.55, .64, .74], [.45, .34, .20], [1, .88, .70], 3.9, 1, [1.18, 1.1, 1], [.38, .42, .50], 0, 1),
    K(17.4, [.09, .18, .41], [.80, .55, .34], [1.15, .58, .20], [1, .62, .32], 3.0, 1, [1.22, .80, .52], [.29, .25, .30], 0, 1.05),
    K(18.3, [.07, .10, .25], [.80, .33, .16], [1.2, .38, .09], [1, .40, .14], 1.5, 1, [1.05, .42, .26], [.19, .13, .19], .02, 1.15),
    K(19.1, [.022, .035, .095], [.22, .11, .12], [.3, .08, .03], [.7, .4, .5], .16, 1, [.21, .12, .16], [.05, .04, .07], .4, 1.4),
    K(20.2, [.005, .009, .022], [.016, .022, .040], [0, 0, 0], [.40, .52, .82], .60, .9, [.034, .040, .06], [.011, .013, .022], 1, 1.5),
    K(24, [.004, .007, .018], [.012, .018, .034], [0, 0, 0], [.40, .52, .82], .62, .9, [.034, .040, .06], [.012, .014, .023], 1, 1.55)
  ];
  const mix3 = (a, b, t) => [G.lerp(a[0], b[0], t), G.lerp(a[1], b[1], t), G.lerp(a[2], b[2], t)];
  G.sky = { sun: [1, 1, 1], si: 3, amb: 1, exp: 1, hour: 9 };
  /* w: cloud 0..1, dark 0..1 (storm), fog metres of clear view, rain 0..1 */
  G.setSky = function (hour, w) {
    hour = ((hour % 24) + 24) % 24; let i = 0; while (hour > DAY[i + 1].h) i++;
    const a = DAY[i], b = DAY[i + 1], t = G.smooth(0, 1, (hour - a.h) / (b.h - a.h)), U = G.U, S = G.sky, n = k => G.lerp(a[k], b[k], t), c = k => mix3(a[k], b[k], t);
    const day = G.smooth(5.2, 7.2, hour) * (1 - G.smooth(17.8, 19.4, hour)), ov = G.sat(w.dark);
    const zen = c('zen'), hor = c('hor'), glow = c('glow'), lum = v => v[0] * .3 + v[1] * .55 + v[2] * .15;
    const grey = (v, k, tint) => { const l = lum(v) * k; return [G.lerp(v[0], l * tint[0], ov), G.lerp(v[1], l * tint[1], ov), G.lerp(v[2], l * tint[2], ov)]; };
    const mist = G.sat((700 - w.view) / 420), h2 = mix3(grey(hor, .62, [.94, 1, 1.06]), [1, 1.01, 1.03].map(v => v * lum(hor) * .72), mist * .85), z2 = mix3(grey(zen, 1.25, [.92, 1, 1.12]), h2, mist * .85);   // in fog the whole sky takes the colour of the haze
    U.uZen.value.fromArray(z2); U.uHor.value.fromArray(h2); U.uGlow.value.fromArray(glow).multiplyScalar(1 - ov * .93);
    U.uCloudLit.value.fromArray(c('lit')).multiplyScalar(G.lerp(1, .42, ov)); U.uCloudDark.value.fromArray(c('dark')).multiplyScalar(G.lerp(1, .55, ov));
    U.uCloud.value = w.cloud * (1 - mist); U.uStars.value = n('stars') * (1 - G.smooth(.5, .8, w.cloud)); U.uNight.value = 1 - day;
    // The sun rises ahead to the right, crosses behind, and sets ahead to the left
    const x = (hour - 6) / 12, up = Math.sin(x * Math.PI), el = Math.max(.095, up * 1.02 + .02), az = (32 + x * 296) * Math.PI / 180, isSun = hour > 5.3 && hour < 18.75;
    U.uSunDir.value.set(Math.sin(az) * Math.cos(el), isSun ? Math.sin(G.lerp(.02, el, G.sat(up * 9 + .45))) : -.2, -Math.cos(az) * Math.cos(el)).normalize();
    S.key = isSun ? S.key || new T.Vector3() : S.key || new T.Vector3();
    if (isSun) S.key.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize(); else S.key.copy(U.uMoonDir.value).set(.45, .72, .5).normalize();
    const edge = isSun ? Math.min(G.smooth(5.3, 5.8, hour), 1 - G.smooth(18.3, 18.75, hour)) : Math.min(1, Math.max(G.smooth(18.75, 19.4, hour), 1 - G.smooth(4.7, 5.3, hour)));
    S.sun = c('sun'); S.si = n('si') * G.lerp(1, .10, G.smooth(.45, 1, w.cloud) * .6 + ov * .4) * edge; S.amb = n('amb'); S.exp = n('exp') * G.lerp(1.22, 1.36, ov); S.hour = hour; S.day = day;
    U.uLight.value.fromArray(S.sun).multiplyScalar(isSun ? (1 - ov) * (1 - G.smooth(.55, .85, w.cloud) * .8) : 0);
    U.uMoonDir.value.set(-.34, .36, -.87).normalize();
    U.uFog.value = 1.85 / w.view; U.uFogH.value = w.view < 900 ? 160 : 420; U.uLamp.value = G.smooth(.35, .8, Math.max(1 - day, ov * .9, w.view < 600 ? .9 : 0));
  };
})(window);
