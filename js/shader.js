/**
 * Cinema-Grade WebGL Anime Shader Engine for Jujutsu Kaisen — Hollow Purple (虛式「茈」).
 *
 * Supports 3D Forward Projectile Launch:
 * - Launches the turbulent Hollow Purple orb forward from the user's hand into 3D perspective depth
 * - Renders a real-time volumetric 3D erasure wake tunnel & heat/space warping along the entire flight path
 * - Gravitational lensing & RGB chromatic aberration around the speeding orb and shockwave rings
 * - Blinding distant horizon detonation shock-dome when the projectile hits maximum depth
 */

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;

varying vec2 v_uv;

uniform sampler2D u_video;
uniform float u_hasVideo;
uniform float u_mirrored;
uniform vec2 u_videoScale;
uniform vec2 u_res;
uniform float u_time;

uniform vec2 u_bluePos;
uniform float u_blueStr;
uniform vec2 u_redPos;
uniform float u_redStr;
uniform vec2 u_centerPos;    // Launch origin at hand (or convergence center)
uniform vec2 u_purplePos;    // Current 3D-projected flying orb position
uniform float u_purpleZ;     // 0.0 (at hand) -> 1.0 (deep horizon)
uniform float u_converge;
uniform float u_purpleT;     // 0..1 overall sequence progress
uniform float u_purplePower;
uniform float u_impactPhase;
uniform vec2 u_shake;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = rot * p * 2.1 + vec2(13.7, 29.3);
    a *= 0.48;
  }
  return v;
}

vec3 sampleScene(vec2 uv) {
  if (u_hasVideo > 0.5) {
    vec2 vuv = (uv - 0.5) / u_videoScale + 0.5;
    if (u_mirrored > 0.5) vuv.x = 1.0 - vuv.x;
    vuv = clamp(vuv, 0.002, 0.998);
    return texture2D(u_video, vuv).rgb;
  }

  // Deep moody Shibuya night skyline backdrop for Simulator Mode
  vec3 col = mix(vec3(0.014, 0.018, 0.036), vec3(0.035, 0.044, 0.082), smoothstep(0.0, 0.64, uv.y));
  col = mix(col, vec3(0.012, 0.014, 0.025), smoothstep(0.64, 1.0, uv.y));

  float cloud = fbm(vec2(uv.x * 3.2 + u_time * 0.03, uv.y * 4.5));
  col += vec3(0.025, 0.036, 0.068) * smoothstep(0.45, 0.85, cloud) * (1.0 - smoothstep(0.58, 0.88, uv.y));

  // Distant Shibuya horizon + perspective street lights to accentuate 3D forward depth
  float colIdx = floor(uv.x * 18.0);
  float bTop = 0.60 + hash21(vec2(colIdx, 2.1)) * 0.16;
  if (uv.y > bTop) {
    col *= 0.32;
    vec2 wCell = floor(vec2(uv.x * 72.0, uv.y * 96.0));
    vec2 wF = fract(vec2(uv.x * 72.0, uv.y * 96.0)) - 0.5;
    float lit = step(0.84, hash21(wCell)) * smoothstep(0.32, 0.1, max(abs(wF.x), abs(wF.y)));
    vec3 wTint = mix(vec3(0.45, 0.72, 1.0), vec3(1.0, 0.76, 0.45), hash21(wCell + 4.9));
    col += wTint * lit * 0.38;
  }

  return col;
}

float anamorphicStreak(vec2 d, float lenX, float sharpY) {
  float h = exp(-abs(d.y) * sharpY) * exp(-abs(d.x) / max(lenX, 0.001));
  float v = exp(-abs(d.x) * (sharpY * 1.4)) * exp(-abs(d.y) / max(lenX * 0.25, 0.001)) * 0.35;
  return h + v;
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y) + u_shake;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 av = vec2(aspect, 1.0);

  vec2 warpUV = uv;
  float caAmt = 0.0;

  // --- 1. GRAVITATIONAL LENSING & FORWARD WAKE REFRACTION ---
  if (u_blueStr > 0.01 && u_purpleT <= 0.001) {
    vec2 d = (uv - u_bluePos) * av;
    float r = length(d);
    float pull = smoothstep(0.32, 0.0, r) * u_blueStr;
    if (pull > 0.001) {
      float sw = pull * pull * 1.05;
      vec2 rd = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * d;
      warpUV += ((rd * (1.0 + pull * pull * 0.42) - d) / av) * 0.45;
      caAmt += pull * 0.007;
    }
  }

  if (u_redStr > 0.01 && u_purpleT <= 0.001) {
    vec2 d = (uv - u_redPos) * av;
    float r = length(d);
    float wp = fract(u_time * 1.9);
    float ring = exp(-abs(r - wp * 0.38) * 44.0) * (1.0 - wp) * u_redStr;
    float push = smoothstep(0.22, 0.0, r) * u_redStr;
    warpUV -= (d / max(r, 0.001) / av) * (ring * 0.025 + push * push * 0.032);
    caAmt += ring * 0.01 + push * 0.005;
  }

  if (u_converge > 0.01 && u_purpleT <= 0.001) {
    vec2 d = (uv - u_centerPos) * av;
    float r = length(d);
    float pull = smoothstep(0.42, 0.0, r) * u_converge;
    warpUV -= (d / max(r, 0.001) / av) * (pull * pull * 0.038);
    caAmt += pull * 0.012;
  }

  // Hollow Purple 3D Forward Projectile Parameters
  vec2 pPos = u_purplePos;
  float pRad = 0.0;
  float pOrbAlpha = 0.0;
  float detT = 0.0;       // 0..1 distant detonation progress (active when u_purpleT >= 0.68)
  float wakeAlpha = 0.0;

  if (u_purpleT > 0.001) {
    float t = u_purpleT;
    float persp = 1.0 / (1.0 + u_purpleZ * 2.85);
    float muzzleGrow = smoothstep(0.0, 0.09, t);
    pRad = (0.145 * (0.35 + 0.65 * muzzleGrow)) * persp * min(1.22, u_purplePower);

    // Orb flies from t=0..0.68, then detonates at horizon!
    pOrbAlpha = t < 0.68 ? 1.0 : max(0.0, 1.0 - (t - 0.68) / 0.14);
    detT = t > 0.68 ? clamp((t - 0.68) / 0.32, 0.0, 1.0) : 0.0;
    wakeAlpha = t < 0.72 ? smoothstep(0.05, 0.16, t) : max(0.0, 1.0 - (t - 0.72) / 0.28);

    // Lensing around the flying sphere
    vec2 d = (uv - pPos) * av;
    float r = length(d);
    vec2 dir = d / max(r, 0.001);
    float lens = smoothstep(pRad * 2.7, pRad * 0.75, r) * smoothstep(pRad * 0.25, pRad * 0.95, r) * pOrbAlpha;
    float sw = lens * 0.7;
    vec2 rd = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * d;
    warpUV += ((rd - d) / av) * 0.5 - (dir / av) * lens * 0.04;

    // Volumetric erasure wake tunnel warping along segment [u_centerPos -> pPos]
    vec2 pa = (uv - u_centerPos) * av;
    vec2 ba = (pPos - u_centerPos) * av;
    float baLenSq = dot(ba, ba);
    if (baLenSq > 0.0002 && wakeAlpha > 0.01) {
      float h = clamp(dot(pa, ba) / baLenSq, 0.0, 1.0);
      vec2 perp = pa - ba * h;
      float pDist = length(perp);
      float coneW = mix(0.11 * min(1.2, u_purplePower), pRad * 1.15, h);
      float inTunnel = smoothstep(coneW * 1.6, 0.0, pDist) * wakeAlpha * (0.35 + 0.65 * h);
      float ripple = (noise(vec2(h * 10.0 - u_time * 11.0, pDist * 18.0)) - 0.5) * 0.026 * inTunnel;
      warpUV += (perp / max(pDist, 0.001) / av) * ripple;
      caAmt += inTunnel * 0.012;
    }

    // Muzzle recoil shockwave at hand origin (t = 0..0.38)
    if (t < 0.42) {
      vec2 doHand = (uv - u_centerPos) * av;
      float rh = length(doHand);
      float mShock = exp(-abs(rh - t * 1.9) * 36.0) * (1.0 - t / 0.42);
      warpUV -= (doHand / max(rh, 0.001) / av) * mShock * 0.042;
      caAmt += mShock * 0.022;
    }

    // Distant horizon detonation shockwave (t >= 0.68)
    if (detT > 0.001) {
      float detShock = exp(-abs(r - detT * 0.95) * 30.0) * (1.0 - detT);
      warpUV -= (dir / av) * detShock * 0.055;
      caAmt += detShock * 0.028;
    }

    caAmt += lens * 0.018;
  }

  // --- 2. SAMPLE SCENE WITH RGB CHROMATIC ABERRATION ---
  vec2 caDir = normalize(uv - pPos + vec2(0.0001)) * caAmt;
  vec3 scene = caAmt > 0.0008
    ? vec3(sampleScene(warpUV + caDir).r, sampleScene(warpUV).g, sampleScene(warpUV - caDir).b)
    : sampleScene(warpUV);

  // --- 3. HIGH-CONTRAST ANIME CINEMA GRADING ---
  float activeFade = u_purpleT > 0.001 ? max(pOrbAlpha, 1.0 - detT) : 0.0;
  float energy = max(max(u_blueStr * 0.48, u_redStr * 0.48), max(u_converge * 0.78, activeFade * 0.82));
  float luma = dot(scene, vec3(0.299, 0.587, 0.114));
  vec3 col = mix(scene, vec3(luma) * vec3(0.58, 0.64, 0.88), energy * 0.46);
  col *= (1.0 - energy * 0.48);

  float vig = smoothstep(0.28, 1.05, length((uv - 0.5) * av));
  col *= mix(1.0, 1.0 - vig * 0.65, 0.35 + energy * 0.65);

  // --- 4. PRE-LAUNCH ORBS (BLUE ON INDEX / RED ON MIDDLE / CONVERGENCE) ---
  if (u_blueStr > 0.01 && u_purpleT <= 0.001) {
    vec2 d = (uv - u_bluePos) * av;
    float r = length(d);
    float ang = atan(d.y, d.x);
    float rad = 0.044 * (0.55 + 0.45 * u_blueStr);
    float swirlN = fbm(vec2(ang * 3.0 + log(r + 0.018) * 4.5 + u_time * 4.2, r * 14.0 + u_time * 5.8));
    float innerMask = smoothstep(rad * 1.15, rad * 0.15, r);
    float sphereBody = smoothstep(rad * (1.05 + (swirlN - 0.5) * 0.28), rad * 0.72, r);
    col *= mix(1.0, 0.35, smoothstep(rad * 1.75, rad * 0.95, r) * (1.0 - sphereBody) * 0.7 * u_blueStr);
    float fresnel = exp(-abs(r - rad * (0.94 + (swirlN - 0.5) * 0.14)) * 84.0) * (0.65 + 0.7 * swirlN);
    float core = exp(-pow(r / (rad * 0.52), 2.2));
    float tightBloom = exp(-r / (rad * 1.5)) * 0.72;
    float streak = anamorphicStreak(d, 0.12 * u_blueStr, 150.0);
    col += (vec3(0.02, 0.28, 0.98) * (tightBloom + sphereBody * (0.6 + swirlN * 1.5))
          + vec3(0.22, 0.82, 1.0) * (fresnel * 1.9 + innerMask * swirlN * 1.1 + streak * 0.7)
          + vec3(0.95, 0.99, 1.0) * (core * 2.2 + streak * 0.35)) * u_blueStr;
  }

  if (u_redStr > 0.01 && u_purpleT <= 0.001) {
    vec2 d = (uv - u_redPos) * av;
    float r = length(d);
    float ang = atan(d.y, d.x);
    float rad = 0.034 * (0.55 + 0.45 * u_redStr);
    float boil = fbm(vec2(ang * 4.0, r * 18.0 - u_time * 8.0));
    float sphereBody = smoothstep(rad * (1.1 + (boil - 0.5) * 0.25), rad * 0.65, r);
    float pinpoint = exp(-pow(r / (rad * 0.48), 2.2));
    float tightBloom = exp(-r / (rad * 1.9)) * 0.78;
    float flare = anamorphicStreak(d, 0.26 * u_redStr, 115.0);
    float wp = fract(u_time * 1.9);
    float pulseRing = exp(-abs(r - wp * 0.38) * 72.0) * (1.0 - wp);
    col += (vec3(0.88, 0.04, 0.12) * (tightBloom + sphereBody * (0.7 + boil * 1.5))
          + vec3(1.0, 0.22, 0.28) * (flare * 1.65 + pulseRing * 1.1)
          + vec3(1.0, 0.94, 0.92) * (pinpoint * 2.6 + flare * 0.65)) * u_redStr;
  }

  if (u_converge > 0.01 && u_purpleT <= 0.001) {
    vec2 d = (uv - u_centerPos) * av;
    float r = length(d);
    float ang = atan(d.y, d.x);
    float rad = 0.032 + u_converge * 0.072;
    float turb = fbm(vec2(ang * 3.0 - u_time * 7.5, log(r + 0.02) * 4.5 - u_time * 5.5));
    float body = smoothstep(rad * (1.15 + (turb - 0.5) * 0.3), rad * 0.6, r);
    float core = exp(-pow(r / (rad * 0.45), 2.2));
    float rim = exp(-abs(r - rad * 0.96) * 65.0) * (0.6 + turb);
    float bloom = exp(-r / (rad * 1.7)) * 0.7;
    float flare = anamorphicStreak(d, 0.16 + u_converge * 0.28, 120.0);
    col += (vec3(0.45, 0.06, 0.92) * (bloom + body * (0.6 + turb * 1.6))
          + vec3(0.85, 0.28, 1.0) * (rim * 1.7 + flare * 1.2)
          + vec3(1.0, 0.97, 1.0) * (core * 2.4 + flare * 0.55)) * u_converge;
  }

  // --- 5. HOLLOW PURPLE 3D FORWARD LAUNCH: WAKE BEAM + FLYING ORB + HORIZON DETONATION ---
  if (u_purpleT > 0.001) {
    float t = u_purpleT;

    // A. Volumetric 3D Perspective Erasure Wake Tunnel from Hand -> Flying Orb
    vec2 pa = (uv - u_centerPos) * av;
    vec2 ba = (pPos - u_centerPos) * av;
    float baLenSq = dot(ba, ba);
    if (baLenSq > 0.0002 && wakeAlpha > 0.01) {
      float h = clamp(dot(pa, ba) / baLenSq, 0.0, 1.0);
      float pDist = length(pa - ba * h);
      float coneW = mix(0.095 * min(1.2, u_purplePower), pRad * 0.92, h);
      float wakeNoise = fbm(vec2(h * 7.5 - u_time * 9.5, (pDist / max(coneW, 0.01)) * 2.8));

      // Fade tail gently behind the orb as it rockets away
      float tailFade = smoothstep(0.0, 0.18, h) * (0.45 + 0.55 * h);
      float beamBody = exp(-pow(pDist / max(coneW * (0.75 + wakeNoise * 0.5), 0.008), 1.8)) * tailFade;
      float beamCore = exp(-pow(pDist / max(coneW * 0.24, 0.004), 2.2)) * tailFade;

      vec3 wakeCol = vec3(0.32, 0.04, 0.78) * (beamBody * 1.45)
                   + vec3(0.78, 0.25, 1.0) * (beamBody * wakeNoise * 1.65)
                   + vec3(1.0, 0.94, 1.0) * (beamCore * 1.35);
      col += wakeCol * wakeAlpha * 0.82;
    }

    // B. The Speeding Hollow Purple Sphere (shrinking with 3D Z-depth!)
    if (pOrbAlpha > 0.01) {
      vec2 d = (uv - pPos) * av;
      float r = length(d);
      float ang = atan(d.y, d.x);

      vec2 pCoord = vec2(ang * 2.5 + u_time * 2.8, r * (9.5 / max(0.35, 1.0 / (1.0 + u_purpleZ * 2.0))) - u_time * 6.0);
      float warp = fbm(pCoord);
      float veins = fbm(pCoord * 1.8 + vec2(warp * 2.2, -warp * 1.8) - vec2(0.0, u_time * 3.8));

      float edgeR = pRad * (1.0 + (veins - 0.5) * 0.22);
      float insideOrb = smoothstep(edgeR * 1.08, edgeR * 0.74, r);

      // Deep abyssal outer rim contrast
      float abyssRing = smoothstep(edgeR * 1.85, edgeR * 0.95, r) * (1.0 - insideOrb);
      col *= mix(1.0, 0.14, abyssRing * 0.85 * pOrbAlpha);

      float radial = clamp(r / max(edgeR, 0.001), 0.0, 1.5);
      float coreWhite = exp(-pow(radial / 0.44, 2.3));
      float innerViolet = exp(-pow(radial / 0.84, 2.0));
      float plasmaVeins = pow(max(0.0, veins), 1.5) * insideOrb;
      float rimGlow = exp(-abs(r - edgeR * 0.96) * (48.0 + u_purpleZ * 45.0)) * (0.75 + 0.85 * veins);
      float outerBloom = exp(-max(0.0, r - edgeR * 0.85) / max(pRad * 0.7, 0.012)) * 0.72;

      float flareLen = mix(0.52, 0.22, u_purpleZ) * u_purplePower;
      float bigFlare = anamorphicStreak(d, flareLen, 90.0 + u_purpleZ * 60.0);

      vec3 orbColor = vec3(0.24, 0.02, 0.65) * (outerBloom + insideOrb * 0.85)
                    + vec3(0.62, 0.12, 0.98) * (innerViolet * 1.2 + plasmaVeins * 2.3)
                    + vec3(0.95, 0.36, 1.0) * (rimGlow * 2.1 + bigFlare * 1.15 + plasmaVeins * 0.7)
                    + vec3(1.0, 0.98, 1.0) * (coreWhite * 2.5 + rimGlow * 0.55 + bigFlare * 0.75);

      col = mix(col, vec3(0.04, 0.01, 0.1), insideOrb * 0.88 * pOrbAlpha);
      col += orbColor * pOrbAlpha;
    }

    // C. Muzzle Ignition Flash at Hand (t = 0..0.24)
    if (t < 0.28) {
      vec2 dh = (uv - u_centerPos) * av;
      float rh = length(dh);
      float mFade = 1.0 - t / 0.28;
      float mGlow = exp(-rh / 0.14) * mFade * 0.95;
      float mRing = exp(-abs(rh - t * 1.9) * 48.0) * mFade * 1.3;
      col += (vec3(0.75, 0.28, 1.0) * (mGlow + mRing) + vec3(1.0) * (mRing * 0.55));
    }

    // D. Distant Horizon Detonation Shock-Dome (t = 0.68..1.00)
    if (detT > 0.001) {
      vec2 dd = (uv - pPos) * av;
      float rd = length(dd);
      float ang = atan(dd.y, dd.x);
      float detFade = pow(max(0.0, 1.0 - detT), 1.35);
      float domeR = 0.04 + sin(detT * 1.5708) * 0.26 * u_purplePower;
      float detNoise = fbm(vec2(ang * 3.5 + u_time * 2.0, rd * 8.0 - detT * 6.0));

      float dome = exp(-pow(rd / max(domeR * (0.8 + detNoise * 0.35), 0.01), 2.0)) * detFade;
      float domeFlash = exp(-pow(rd / max(domeR * 0.42, 0.01), 2.2)) * pow(max(0.0, 1.0 - detT * 1.8), 2.0);
      float shockRing = exp(-abs(rd - detT * 0.95) * 42.0) * detFade * 1.45;
      float horizonFlare = anamorphicStreak(dd, 0.65 * detFade, 78.0);

      vec3 detCol = vec3(0.45, 0.08, 0.95) * (dome * 2.2 + shockRing)
                  + vec3(0.92, 0.42, 1.0) * (dome * detNoise * 1.8 + horizonFlare * 1.35)
                  + vec3(1.0, 0.98, 1.0) * (domeFlash * 2.8 + horizonFlare * 0.75 + shockRing * 0.5);
      col += detCol;
    }
  }

  // --- 6. CLEAN MAPPA 3-FRAME IMPACT FLASH (0..135ms) ---
  if (u_impactPhase > 0.5 && u_impactPhase < 1.5) {
    float g = dot(col, vec3(0.299, 0.587, 0.114));
    vec2 d = (uv - u_centerPos) * av;
    float rays = smoothstep(0.68, 0.9, noise(vec2(atan(d.y, d.x) * 32.0, 1.5)));
    float bw = smoothstep(0.28, 0.48, g + rays * 0.25);
    col = mix(vec3(0.015, 0.01, 0.03), vec3(0.98, 0.97, 1.0), bw);
  } else if (u_impactPhase >= 1.5 && u_impactPhase < 2.5) {
    float g = dot(col, vec3(0.299, 0.587, 0.114));
    float inv = 1.0 - smoothstep(0.2, 0.55, g);
    col = mix(vec3(0.02, 0.0, 0.06), vec3(0.92, 0.76, 1.0), inv);
  } else if (u_impactPhase >= 2.5) {
    col = mix(col, vec3(0.82, 0.55, 1.0), 0.32);
  }

  // --- 7. ACES FILMIC TONE MAPPING & FINE FILM GRAIN ---
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = clamp(col, 0.0, 1.0);
  float grain = (hash21(uv * u_res + fract(u_time) * 173.0) - 0.5) * 0.02;
  col = clamp(col + grain, 0.0, 1.0);

  // In live camera mode, stay transparent when idle so native iOS/Android Retina video is 100% untouched
  float outAlpha = 1.0;
  if (u_hasVideo > 0.5) {
    float fxAmt = max(max(u_blueStr, u_redStr), max(u_converge, max(activeFade, step(0.5, u_impactPhase))));
    outAlpha = smoothstep(0.0, 0.16, fxAmt);
  }

  gl_FragColor = vec4(col, outAlpha);
}
`;

export class AnimeShaderRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });
    this.ready = false;
    this.width = 1;
    this.height = 1;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (!this.gl) {
      console.warn('WebGL unavailable; falling back to 2D-only VFX.');
      return;
    }

    this._initGL();
    this.resize();
  }

  _compile(type, src) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('Shader compile error:', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  _initGL() {
    const gl = this.gl;
    const vs = this._compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = this._compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('Program link error:', gl.getProgramInfoLog(prog));
      return;
    }
    this.program = prog;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    this.videoTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.videoTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([8, 10, 16, 255]));

    this.u = {
      video: gl.getUniformLocation(prog, 'u_video'),
      hasVideo: gl.getUniformLocation(prog, 'u_hasVideo'),
      mirrored: gl.getUniformLocation(prog, 'u_mirrored'),
      videoScale: gl.getUniformLocation(prog, 'u_videoScale'),
      res: gl.getUniformLocation(prog, 'u_res'),
      time: gl.getUniformLocation(prog, 'u_time'),
      bluePos: gl.getUniformLocation(prog, 'u_bluePos'),
      blueStr: gl.getUniformLocation(prog, 'u_blueStr'),
      redPos: gl.getUniformLocation(prog, 'u_redPos'),
      redStr: gl.getUniformLocation(prog, 'u_redStr'),
      centerPos: gl.getUniformLocation(prog, 'u_centerPos'),
      purplePos: gl.getUniformLocation(prog, 'u_purplePos'),
      purpleZ: gl.getUniformLocation(prog, 'u_purpleZ'),
      converge: gl.getUniformLocation(prog, 'u_converge'),
      purpleT: gl.getUniformLocation(prog, 'u_purpleT'),
      purplePower: gl.getUniformLocation(prog, 'u_purplePower'),
      impactPhase: gl.getUniformLocation(prog, 'u_impactPhase'),
      shake: gl.getUniformLocation(prog, 'u_shake')
    };

    gl.uniform1i(this.u.video, 0);
    this.ready = true;
  }

  resize() {
    if (!this.gl) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === this.width && h === this.height && dpr === this.dpr && this.canvas.width === Math.floor(w * dpr)) {
      return;
    }
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  render(params) {
    if (!this.ready) return;
    const gl = this.gl;

    // Keep backing resolution locked to live CSS viewport (handles iOS Safari 100dvh toolbar shifts!)
    this.resize();

    const video = params.video;
    const hasLiveCamera = Boolean(
      video && params.cameraActive && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0
    );

    // Fast path: when camera is live and no technique VFX is active, clear WebGL transparent
    // so the native hardware Retina <video> shows through untouched at 100% clarity & aspect ratio!
    const fxActive = params.blueStr > 0.005 || params.redStr > 0.005 || params.converge > 0.005 || params.purpleT > 0.001 || params.impactPhase > 0.5;
    if (hasLiveCamera && !fxActive) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }

    gl.useProgram(this.program);

    let hasVideo = 0;
    let scaleX = 1;
    let scaleY = 1;

    if (hasLiveCamera) {
      hasVideo = 1;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.videoTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

      const vRatio = video.videoWidth / video.videoHeight;
      const cRatio = this.width / Math.max(1, this.height);
      if (vRatio > cRatio) {
        scaleX = vRatio / cRatio;
      } else {
        scaleY = cRatio / vRatio;
      }
    }

    gl.uniform1f(this.u.hasVideo, hasVideo);
    gl.uniform1f(this.u.mirrored, params.mirrored ? 1 : 0);
    gl.uniform2f(this.u.videoScale, scaleX, scaleY);
    gl.uniform2f(this.u.res, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.u.time, params.time);

    gl.uniform2f(this.u.bluePos, params.bluePos.x, params.bluePos.y);
    gl.uniform1f(this.u.blueStr, params.blueStr);
    gl.uniform2f(this.u.redPos, params.redPos.x, params.redPos.y);
    gl.uniform1f(this.u.redStr, params.redStr);
    gl.uniform2f(this.u.centerPos, params.centerPos.x, params.centerPos.y);
    gl.uniform2f(this.u.purplePos, params.purplePos.x, params.purplePos.y);
    gl.uniform1f(this.u.purpleZ, params.purpleZ);
    gl.uniform1f(this.u.converge, params.converge);
    gl.uniform1f(this.u.purpleT, params.purpleT);
    gl.uniform1f(this.u.purplePower, params.purplePower);
    gl.uniform1f(this.u.impactPhase, params.impactPhase);
    gl.uniform2f(this.u.shake, params.shakeX, params.shakeY);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
