// Serpentara Smash — l'aspetto degli oggetti: racchette con motivi animati,
// forme speciali, aure, palline e tavoli. Lo usano il campo (render.js) e la
// vetrina della collezione (vetrina.js): quello che vedi lì è quello che giochi.

import * as THREE from './vendor/three.module.min.js';

// ------------------------------------------------------------------ racchette
// k = motivo (vedi PADDLE_FRAG), a/b/c = colori, x = forma speciale:
// 0 niente, 1 secondo anello, 2 zanne, 3 schegge in orbita, 4 corona di raggi, 5 lucine di Natale
export const SKINS = {
  base:   { k: 0, a: '#ff6a3d', b: '#c8161f', c: '#ffb35c', x: 0 },
  s1:     { k: 1, a: '#ff3dcb', b: '#4a0f55', c: '#ffd0f4', x: 0 },
  s2:     { k: 1, a: '#2ef2ff', b: '#0d3f66', c: '#d8fbff', x: 0 },
  ice:    { k: 2, a: '#38d9ff', b: '#ffb35c', c: '#ff5c8a', x: 0 },
  jade:   { k: 3, a: '#3dffa0', b: '#7a2f3f', c: '#ff9d8a', x: 0 },
  lime:   { k: 4, a: '#d9ff7a', b: '#e9efe2', c: '#1c2a1f', x: 0 },
  venom:  { k: 5, a: '#b8ff3c', b: '#0f2a0c', c: '#eaffb0', x: 0 },
  violet: { k: 6, a: '#b46bff', b: '#2a1052', c: '#ffb35c', x: 0 },
  gold:   { k: 7, a: '#ff3dcb', b: '#1a0626', c: '#ffc94d', x: 1 },
  abc:    { k: 25, a: '#4dffa6', b: '#062a24', c: '#e8fff6', x: 1 },
  steel:  { k: 8, a: '#dff6ff', b: '#101c30', c: '#2ef2ff', x: 1 },
  rose:   { k: 9, a: '#ff4fd8', b: '#2b0520', c: '#ffe9a8', x: 1 },
  coral:  { k: 10, a: '#ff4d6d', b: '#f3f1ea', c: '#15131c', x: 1 },
  skyline:{ k: 11, a: '#8a5cff', b: '#0c0828', c: '#ffc46a', x: 1 },
  holo:   { k: 12, a: '#9ff3ff', b: '#2a2050', c: '#ffffff', x: 1 },
  asfalto:{ k: 13, a: '#ff5a1f', b: '#17120f', c: '#ffd34d', x: 1 },
  prism:  { k: 14, a: '#2ef2ff', b: '#170f45', c: '#ff3dcb', x: 3 },
  vipera: { k: 15, a: '#ff4fc8', b: '#1b0f2e', c: '#ffe3f6', x: 2 },
  notte:  { k: 16, a: '#7a8cff', b: '#05041a', c: '#ffd9f6', x: 3 },
  oro:    { k: 17, a: '#ffcf4a', b: '#6b4300', c: '#fff6cf', x: 4 },
  basilisco: { k: 18, a: '#35e6ff', b: '#040b18', c: '#ff9a3d', x: 2 },
  zero:   { k: 19, a: '#b06bff', b: '#000005', c: '#fff0d0', x: 4 },
  bobina: { k: 20, a: '#7ad7ff', b: '#0a0f2a', c: '#f4ecff', x: 2 },
  talli:  { k: 21, a: '#ffc53d', b: '#1a1230', c: '#2ef2ff', x: 4 },
  platino:{ k: 22, a: '#dfe9ff', b: '#2a3142', c: '#ffffff', x: 3 },
  firma:  { k: 23, a: '#ffe9ae', b: '#0b0812', c: '#ff5cc8', x: 4 },
  natale: { k: 24, a: '#ff3347', b: '#0a1734', c: '#e4f8ff', x: 5 },
};
Object.setPrototypeOf(SKINS, null);                 // i nomi arrivano anche da altri giocatori: solo le voci vere
export const skinOf = (id) => SKINS[id] || SKINS.base;
export const COLORS = Object.fromEntries(Object.entries(SKINS).map(([k, s]) => [k, s.a]));

const NOISE = `
  float sq(float x){ return x * x; }      // pow() con una base negativa non è definito: su certi telefoni e sui Mac dà pixel impazziti
  float h1(float n){ return fract(sin(n) * 43758.5453); }
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fbm(vec2 p){ return ns(p) * 0.55 + ns(p * 2.1 + 7.0) * 0.3 + ns(p * 4.3 + 3.0) * 0.15; }
  // celle: x = distanza dal bordo, y = numero della cella
  vec2 cell(vec2 p){ vec2 n = floor(p), f = fract(p); float a = 8.0, b = 8.0, id = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), o = vec2(h2(n + g), h2(n + g + 19.7)); float d = length(g + o - f);
      if (d < a) { b = a; a = d; id = h2(n + g + 3.3); } else if (d < b) b = d; }
    return vec2(b - a, id); }
  float ln(float d, float w){ return 1.0 - smoothstep(w * 0.55, w, abs(d)); }
  vec3 hue(float h){ return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
  // esagoni: x = distanza dal bordo (0 sul bordo, 0.5 al centro), yz = numero della cella
  vec3 hexa(vec2 p){ vec2 s = vec2(1.0, 1.7320508), q1 = mod(p, s) - s * 0.5, q2 = mod(p - s * 0.5, s) - s * 0.5, q = dot(q1, q1) < dot(q2, q2) ? q1 : q2, i = floor((p - q) * 2.0 + 0.5); q = abs(q); return vec3(0.5 - max(q.x, dot(q, vec2(0.5, 0.8660254))), i); }`;
// p: punto della paletta (-1..1); st: tempo. col = colore pieno, em = luce che si aggiunge
const PADDLE_FRAG = `uniform float time, alpha, hot, lv; uniform int kind; uniform vec3 ca, cb, cc; varying vec2 u; varying vec3 vN; varying vec3 vV;
  ${NOISE}
  void main(){ vec2 p = u; float r = length(p); if (r > 1.0) discard; float t = time, a = atan(p.y, p.x); vec3 col = cb, em = vec3(0.0);
    if (kind == 0) { col = mix(cb, cb * 0.72, r); em = ca * smoothstep(0.82, 1.0, r) * 0.5; }
    else if (kind == 1) { float d = p.x * 0.8 + p.y * 0.6 + 0.12 * sin(p.y * 7.0); col = mix(cb, ca * 0.42, step(0.0, d)); float s = step(0.5, fract((p.y * 0.8 - p.x * 0.6) * 4.0 + t * 0.25)); em = ca * ln(d, 0.05) * s * 1.6; }
    else if (kind == 2) { vec2 c = cell(p * 2.6 + 1.7); float h = c.y; vec3 g = h < 0.34 ? ca : (h < 0.67 ? cb : cc); float l = 0.55 + 0.35 * sin(t * 0.8 + h * 20.0); col = g * 0.5 * (0.6 + 0.4 * h); em = g * l * 0.55; float e = 1.0 - smoothstep(0.03, 0.09, c.x); col = mix(col, vec3(0.01), e); em *= 1.0 - e; }
    else if (kind == 3) { vec2 q = p * vec2(3.2, 6.4); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 f = fract(q), i = floor(q); float m = max(ln(f.x - 0.0, 0.07) + ln(f.x - 1.0, 0.07), ln(f.y, 0.13) + ln(f.y - 1.0, 0.13)); col = cb * (0.6 + 0.7 * h2(i)); float w = fract(t * 0.35) * 3.0 - 1.5; em = ca * clamp(m, 0.0, 1.0) * (0.45 + 1.8 * exp(-sq((p.y - w) * 3.0))); col *= 1.0 - clamp(m, 0.0, 1.0); }
    else if (kind == 4) { float n = ns(p * vec2(3.0, 14.0)), d = smoothstep(0.68, 0.74, ns(vec2(p.x * 2.6 + 4.0, p.y * 17.0))) * (1.0 - smoothstep(0.5, 1.0, abs(p.x))); col = mix(cb * 0.72, cb * 0.5, n); col = mix(col, cc, d); em = ca * 0.9 * d * (0.5 + 0.5 * sin(t * 2.0 + p.y * 9.0)) * 0.7; }
    else if (kind == 5) { float y = p.y + 0.25 * ns(vec2(p.x * 3.0, 1.0)); float dr = 0.0; for (int i = 0; i < 6; i++) { float fi = float(i), x = -0.75 + fi * 0.3, l = 0.1 + 0.75 * fract(h1(fi) + t * (0.10 + 0.06 * h1(fi + 4.0))); float w = 0.075 * smoothstep(-l - 0.02, 0.6, y); dr = max(dr, step(-l, y - 0.35) * (1.0 - smoothstep(w * 0.7, w + 0.02, abs(p.x - x)))); dr = max(dr, 1.0 - smoothstep(0.05, 0.08, length(vec2(p.x - x, (y - 0.35 + l) * 0.8)))); } dr = max(dr, smoothstep(0.28, 0.4, y)); col = mix(cb, ca * 0.6, dr); em = ca * dr * 0.55 + cc * dr * 0.5 * smoothstep(0.75, 1.0, ns(p * 7.0 + vec2(0.0, t))); }
    else if (kind == 6) { float z = p.y * 3.2 + abs(fract(p.x * 1.8) - 0.5) * 1.6 - t * 0.35; float f = fract(z); col = mix(cb, cb * 2.2, step(0.5, f)); em = ca * ln(f - 0.5, 0.09) * 1.5 + cc * ln(f - 0.02, 0.05) * 0.9; }
    else if (kind == 7) { float c1 = min(min(length(p - vec2(-0.3, 0.05)) - 0.27, length(p - vec2(0.05, 0.22)) - 0.34), length(p - vec2(0.38, 0.03)) - 0.25); c1 = max(c1, -(p.y + 0.16)); float fl = 0.8 + 0.2 * step(0.06, fract(t * 0.7)) * (0.9 + 0.1 * sin(t * 50.0)); col = cb * (0.8 + 0.3 * p.y); em = ca * (exp(-abs(c1) * 9.0) * 0.55 + ln(c1, 0.045) * 2.2) * fl; em += cc * ln(p.y + 0.4 , 0.03) * step(abs(p.x), 0.5) * 2.0 * step(0.08, fract(t * 0.43 + 0.3)); }
    else if (kind == 8) { vec2 q = p; q.x /= (1.25 - 0.55 * p.y); float ra = ln(abs(q.x) - 0.34, 0.035), tie = step(0.55, fract(p.y * 5.0 + t * 1.6)) * step(abs(q.x), 0.5); col = cb * (0.8 + 0.8 * tie); em = ca * ra * 1.3; float z = fract(t * 0.5) * 3.0 - 1.5; em += cc * exp(-sq((p.y + z) * 4.0)) * (1.0 - smoothstep(0.2, 0.42, abs(q.x))) * 1.9; }
    else if (kind == 9) { em = vec3(0.0); for (int i = 0; i < 4; i++) { float fi = float(i), an = sin(t * (0.6 + 0.2 * fi) + fi * 1.7) * 0.55; vec2 o = vec2(-0.75 + fi * 0.5, -1.05), d = p - o; float b = abs(atan(d.x, d.y) - an); em += (mod(fi, 2.0) < 0.5 ? ca : cc) * (1.0 - smoothstep(0.02, 0.17, b)) * 0.75 * (1.15 - length(d) * 0.35); } col = cb * (0.7 + 0.5 * step(0.5, fract(p.x * 6.0))); }
    else if (kind == 10) { float i = floor(p.x * 19.0), on = step(0.48, h1(i + 3.0)); col = mix(cb * 0.8, cc, on * step(abs(p.y), 0.62)); float sc = sin(t * 2.2) * 0.62; em = ca * (ln(p.y - sc, 0.035) * 2.4 + exp(-abs(p.y - sc) * 9.0) * 0.5); }
    else if (kind == 11) { float x = p.x * 5.0 + t * 0.12, i = floor(x), h = -0.35 + 0.75 * h1(i), f = fract(x); float b = step(p.y, h); vec2 w = vec2(f * 4.0, p.y * 11.0); float lit = step(0.5, h2(floor(w) + i * 7.0)) * step(0.25, fract(w.x)) * step(0.35, fract(w.y)); col = mix(mix(cb, ca * 0.35, 0.5 - p.y * 0.5), cb * 0.5, b); em = cc * b * lit * step(0.1, f) * step(f, 0.9) * (0.6 + 0.4 * h2(floor(w))) + ca * ln(p.y - h, 0.03) * 1.3; em += vec3(1.0) * (1.0 - b) * step(0.985, h2(floor(p * 26.0))) * 0.9; }
    else if (kind == 12) { float g = p.x * 0.9 + p.y * 0.7 + 0.25 * sin(p.y * 5.0 + t) + vV.x * 1.4; vec3 h = hue(g * 0.55 + t * 0.08); col = mix(cb, h * 0.55, 0.75); em = h * 0.35 + cc * ln(fract(g * 2.0 - t * 0.35) - 0.5, 0.05) * 0.7 + cc * 0.12 * step(0.5, fract(p.y * 26.0 - t * 2.0)); }
    else if (kind == 13) { vec2 c = cell(p * 2.9 + vec2(0.0, 2.0)); float k = 1.0 - smoothstep(0.0, 0.16, c.x), pu = 0.65 + 0.35 * sin(t * 1.8 + c.y * 8.0 + r * 4.0); col = cb * (0.7 + 0.9 * ns(p * 16.0)); em = mix(ca, cc, k * k) * k * 1.9 * pu + ca * 0.13 * fbm(p * 3.0 + t * 0.2); }
    else if (kind == 14) { vec2 q = p - vec2(0.0, -0.55); float d = length(q), an = atan(q.x, q.y); float ring = floor(d * 6.5), f = fract(d * 6.5); float w = step(0.34, f) * step(f, 0.8) * step(0.22, fract(an * (3.0 + ring * 1.6))) * step(0.45, h2(vec2(floor(an * (3.0 + ring * 1.6)), ring + floor(t * 0.3)))); col = cb * (0.6 + 0.35 * ring / 6.0); em = mix(ca, cc, ring / 8.0) * (ln(f - 0.08, 0.1) * 1.0 + ln(fract(d * 1.1 - t * 0.35) - 0.5, 0.05) * 1.6) * step(1.0, ring) + vec3(1.0, 0.75, 0.4) * w * 0.9; if (abs(an) > 1.75) { em *= 0.12; } }
    else if (kind == 15) { vec3 x = hexa(p * 3.4 + vec2(0.1, 0.2)); float g = 1.0 - smoothstep(0.03, 0.075, x.x), h = h2(x.yz), bev = smoothstep(0.05, 0.16, x.x), sh = exp(-sq((fract(t * 0.24) * 4.4 - 2.2 - p.y - p.x * 0.45) * 2.0)); col = cb * (0.55 + 1.5 * h) * (0.7 + 0.9 * bev * (0.6 + 0.4 * p.y)) * (1.0 - g); em = ca * g * (0.35 + 1.9 * sh) + cc * g * sh * 0.8 + ca * (1.0 - g) * step(0.86, h2(x.yz + floor(t * 0.8))) * 0.45; }
    else if (kind == 16) { vec2 q = mat2(cos(r * 2.0 - t * 0.12), -sin(r * 2.0 - t * 0.12), sin(r * 2.0 - t * 0.12), cos(r * 2.0 - t * 0.12)) * p; float n = fbm(q * 2.6 + 3.0), m = fbm(q * 4.5 - t * 0.05); col = cb; em = ca * pow(max(n, 0.0), 2.5) * 2.2 + cc * pow(max(m * n, 0.0), 3.0) * 7.0; vec2 g = floor(p * 21.0); float s = h2(g); em += vec3(1.0) * step(0.965, s) * (0.6 + 0.8 * sin(t * 3.0 + s * 900.0)) * (1.0 - smoothstep(0.1, 0.42, length(fract(p * 21.0) - 0.5))); }
    else if (kind == 17) { float n = fbm(vec2(p.x * 2.0 + p.y, p.y * 2.0 - p.x) + vec2(t * 0.12, 0.0)), g = 0.5 + 0.5 * sin(n * 13.0 + p.y * 3.0 + vV.x * 4.0 + t * 0.4); col = mix(cb, ca * 0.75, g); em = cc * pow(max(g, 0.0), 9.0) * 0.95 + ca * 0.12; em += cc * exp(-sq((fract(t * 0.22) * 5.0 - 2.5 - p.x - p.y) * 5.0)) * 0.9; }
    else if (kind == 18) { float pu = 0.5 + 0.5 * sin(t * 2.6), z = smoothstep(0.93, 1.0, sin(t * 0.8)); vec2 g = abs(fract(p * 7.0) - 0.5); col = cb * (1.0 + 1.6 * step(0.42, max(g.x, g.y))); em = vec3(0.0);
      for (int i = 0; i < 3; i++) { float f = float(i), R = 0.42 + 0.19 * f, w = a + t * (1.3 - 0.75 * f) * (i == 1 ? -1.0 : 1.0), n = 3.0 + 2.0 * f, on = step(0.24, fract(w * n / 6.2831853)); em += ca * ln(r - R, 0.05) * on * (1.3 + 1.2 * z) + ca * exp(-abs(r - R) * 26.0) * on * 0.25; }
      float co = 1.0 - smoothstep(0.17, 0.25, r); em += mix(cc, vec3(1.0, 0.95, 0.85), co * (0.55 + 0.45 * pu)) * (co * 1.7 + exp(-max(r - 0.2, 0.0) * 9.0) * (0.35 + 0.35 * pu)); em += cc * z * exp(-abs(sin(a * 3.0 + ns(vec2(r * 9.0, floor(t * 14.0))) * 2.4)) * 16.0) * smoothstep(0.2, 0.3, r) * 1.6; }
    else if (kind == 20) { em = ca * exp(-r * 7.0) * 1.6; for (int i = 0; i < 5; i++) { float f = float(i), s = floor(t * 5.0 + f * 0.37), an = h1(s + f * 7.3) * 6.2831853, w = a - an; w = atan(sin(w), cos(w)); float j = (ns(vec2(r * 7.0 + s * 3.1, f * 9.0)) - 0.5) * 0.9 * r, k = fract(t * 5.0 + f * 0.37); em += mix(cc, ca, r) * exp(-abs(w + j) * r * 26.0) * (1.0 - k) * smoothstep(0.02, 0.15, r) * 1.5; } col = cb * (0.8 + 1.2 * step(0.44, abs(fract(r * 6.0) - 0.5))); }
    else if (kind == 21) { vec2 q = vec2(p.x * 3.5, (p.y + 0.86) * 6.2); vec2 i = floor(q), f = fract(q); float in0 = step(abs(p.x), 0.72) * step(p.y, 0.76), w = step(0.24, f.x) * step(f.x, 0.8) * step(0.26, f.y) * step(f.y, 0.78) * in0; float up = clamp(fract(t * 0.09) * 15.0 - i.y, 0.0, 1.0), on = step(0.3, h2(i + floor(t * 0.09) * 5.0)); col = mix(vec3(0.012, 0.01, 0.03), cb * (0.85 + 0.35 * step(0.5, fract(q.x * 0.5))), in0); col = mix(col, vec3(0.02), w); em = mix(ca, vec3(1.0, 0.9, 0.7), h2(i + 9.0) * 0.6) * w * up * on * 1.15; em += ca * ln(p.y - 0.78, 0.045) * step(abs(p.x), 0.72) * (1.2 + 0.5 * sin(t * 2.0)) + ca * exp(-max(p.y - 0.78, 0.0) * 9.0) * step(0.78, p.y) * step(abs(p.x), 0.66) * 0.45; em += cc * ln(abs(p.x) - 0.74, 0.025) * step(p.y, 0.78) * 0.5; }
    else if (kind == 22) { float n = fbm(p * 1.7 + vec2(t * 0.1, -t * 0.07)), m = fbm(p * 2.3 + n * 2.4 + vV.xy * 1.6 + 4.0), g = 0.5 + 0.5 * sin(m * 17.0 + vV.x * 5.0); col = mix(cb, ca * 0.62, smoothstep(0.1, 0.9, g)); em = cc * pow(max(g, 0.0), 14.0) * 1.1 + hue(m * 1.4 + t * 0.03) * pow(max(1.0 - abs(g - 0.5) * 2.0, 0.0), 3.0) * 0.16; em += cc * exp(-sq((fract(t * 0.16) * 5.0 - 2.5 - p.x + p.y * 0.6) * 6.0)) * 0.8; }
    else if (kind == 23) { col = cb * (0.9 + 0.5 * ns(p * 22.0)); em = vec3(0.0); float head = fract(t * 0.13) * 1.25, best = 9.0, at = 0.0; for (int i = 0; i < 26; i++) { float s = float(i) / 25.0; vec2 c = vec2(-0.66 + s * 1.32 + 0.13 * sin(s * 21.0), 0.30 * sin(s * 15.7 + 0.6) * (1.0 - 0.55 * s) + 0.10 * sin(s * 37.0)); vec2 c2; float s2 = s + 0.04; c2 = vec2(-0.66 + s2 * 1.32 + 0.13 * sin(s2 * 21.0), 0.30 * sin(s2 * 15.7 + 0.6) * (1.0 - 0.55 * s2) + 0.10 * sin(s2 * 37.0)); vec2 e = c2 - c, d = p - c; float h = clamp(dot(d, e) / dot(e, e), 0.0, 1.0), l = length(d - e * h); if (l < best) { best = l; at = s + h * 0.04; } }
      float ink = step(at, head), wet = exp(-max(head - at, 0.0) * 9.0) * ink; em = ca * (1.0 - smoothstep(0.018, 0.045, best)) * ink * (0.95 + 1.4 * wet) + mix(ca, cc, 0.5) * exp(-best * 17.0) * ink * 0.38; em += ca * ln(p.y + 0.52, 0.022) * step(abs(p.x), 0.6) * step(-0.6 + (head - 0.9) * 6.0, 0.6) * smoothstep(0.88, 1.0, head) * 1.1; em += cc * ln(r - 0.86, 0.018) * 0.9 + ca * step(0.992, h2(floor(p * 30.0) + floor(t * 2.0))) * 0.8; }
    else if (kind == 25) { // un bicchiere: ghiaccio, bollicine e una fetta di lime
      float su = 0.36 + 0.03 * sin(p.x * 6.0 + t * 1.6), lq = 1.0 - smoothstep(su - 0.015, su + 0.015, p.y); col = mix(cb * 0.45, mix(cb, ca * 0.42, smoothstep(-0.9, 0.4, p.y)), lq); em = ca * ln(p.y - su, 0.035) * 1.5 + ca * lq * 0.09;
      for (int i = 0; i < 2; i++) { float f = float(i); vec2 g = p * (5.2 + 3.0 * f) - vec2(sin(t * 0.7 + p.y * 3.0) * 0.15, t * (0.9 + 0.45 * f)), q = floor(g), e = fract(g) - 0.5 - (vec2(h2(q), h2(q + 9.1)) - 0.5) * 0.45; em += cc * ln(length(e) - 0.13, 0.05) * step(0.58, h2(q + 4.7)) * lq * (0.85 - 0.3 * f); }
      for (int i = 0; i < 3; i++) { float f = float(i), an = 0.3 * sin(t * 0.5 + f * 1.9) + f * 0.7, s = sin(an), k = cos(an); vec2 d = p - vec2(-0.5 + 0.44 * f, 0.2 - 0.17 * mod(f, 2.0) + 0.035 * sin(t * 1.1 + f * 2.1)), q = vec2(k * d.x - s * d.y, s * d.x + k * d.y); float b = max(abs(q.x), abs(q.y)), in0 = 1.0 - smoothstep(0.17, 0.185, b); col = mix(col, cc * 0.3, in0 * 0.75); em = mix(em, cc * 0.13, in0) + cc * ln(b - 0.17, 0.028) * 1.15 + cc * in0 * ln(q.x + q.y, 0.03) * 0.25; }
      vec2 l = p - vec2(0.5, 0.56); float lr = length(l), la = atan(l.y, l.x) + 0.3, disc = 1.0 - smoothstep(0.29, 0.31, lr); vec3 lime = vec3(0.72, 1.0, 0.24); col = mix(col, lime * 0.4, disc); em = mix(em, lime * 0.16 + lime * 0.3 * step(0.035, abs(sin(la * 4.0)) * lr) * step(lr, 0.235), disc) + lime * ln(lr - 0.285, 0.04) * 1.2; }
    else if (kind == 24) { // notte di Natale: palazzi sotto la neve, un fiocco al neon e le lucine attorno
      col = mix(cb * 1.5, cb * 0.45, smoothstep(-0.7, 0.8, p.y));
      float bx = floor((p.x + 1.0) * 5.0), fx = fract((p.x + 1.0) * 5.0), top = -0.52 + 0.30 * h1(bx + 3.0), in1 = step(0.07, fx) * step(p.y, top);
      vec2 wq = vec2(fx * 3.0, (p.y + 1.0) * 11.0), wf = fract(wq); float wn = step(0.28, wf.x) * step(wf.x, 0.74) * step(0.3, wf.y) * step(wf.y, 0.74) * in1 * step(p.y, top - 0.06);
      col = mix(col, vec3(0.012, 0.014, 0.04), in1); em = vec3(1.0, 0.68, 0.3) * wn * step(0.42, h2(floor(wq) + bx * 7.0)) * 0.85;
      float cap = step(0.07, fx) * smoothstep(0.045, 0.02, abs(p.y - top)); col = mix(col, vec3(0.75, 0.86, 1.0), cap); em += vec3(0.5, 0.68, 0.95) * cap * 0.5;
      for (int i = 0; i < 3; i++) { float f = float(i); vec2 g = p * (4.0 + f * 2.2) + vec2(sin(t * 0.5 + f * 2.0) * 0.35 + f * 5.0, t * (0.55 + f * 0.22)), q = floor(g), e = fract(g) - 0.5 - (vec2(h2(q), h2(q + 9.1)) - 0.5) * 0.5; em += cc * (1.0 - smoothstep(0.05, 0.13, length(e))) * step(0.4, h2(q + 4.7)) * (0.8 - f * 0.18); }
      vec2 s = p - vec2(0.0, 0.2); float sr = length(s), sa = mod(atan(s.y, s.x) + t * 0.18, 1.0471976) - 0.5235988; vec2 q = vec2(cos(sa), abs(sin(sa))) * sr; float d = max(q.y, q.x - 0.52);
      for (int i = 0; i < 3; i++) { float x0 = 0.16 + 0.13 * float(i), le = 0.19 - 0.045 * float(i); vec2 e = q - vec2(x0, 0.0), dr = vec2(0.5, 0.8660254); d = min(d, length(e - dr * clamp(dot(e, dr), 0.0, le))); }
      col *= 1.0 - 0.6 * (1.0 - smoothstep(0.02, 0.12, d)); em += (cc * 1.35 * (1.0 - smoothstep(0.012, 0.034, d)) + vec3(0.25, 0.72, 1.0) * exp(-max(d, 0.0) * 15.0) * 0.55) * (0.9 + 0.12 * sin(t * 1.6));
      float n = (a / 6.2831853 + 0.5) * 18.0, id = floor(n), fr = fract(n) - 0.5; em += vec3(0.02, 0.22, 0.09) * ln(r - 0.85 - 0.022 * cos(fr * 6.2831853), 0.016); float b = length(vec2(fr * 0.297, r - 0.875)), hu = mod(id, 3.0);
      vec3 bc = hu < 0.5 ? ca : hu < 1.5 ? vec3(0.16, 1.0, 0.42) : vec3(1.0, 0.74, 0.2); em += bc * ((1.0 - smoothstep(0.022, 0.04, b)) * 1.5 + exp(-b * 24.0) * 0.6) * (0.62 + 0.38 * sin(t * 2.2 + id * 2.1)); }
    else { float sw = a + 3.2 / (r + 0.22) - t * 1.4, n = fbm(vec2(cos(sw), sin(sw)) * 1.6 + r * 3.0); float disk = smoothstep(0.33, 0.42, r) * (1.0 - smoothstep(0.5, 1.02, r)); col = cb; em = mix(ca, cc, (1.0 - smoothstep(0.36, 0.62, r))) * disk * sq(n) * 2.6 + cc * ln(r - 0.35, 0.03) * 1.5; float s = h2(floor(p * 24.0)); em += vec3(0.8) * step(0.98, s) * step(0.62, r) * (0.5 + 0.5 * sin(t * 4.0 + s * 700.0)); }
    float rim = smoothstep(0.90, 0.985, r); float fr = 0.82 + 0.18 * vN.y;
    vec3 o = col * fr * (0.55 + 0.5 * (1.0 - r * 0.6)) + em * lv * (1.0 + hot * 1.6) + ca * rim * 0.5 * lv + cc * hot * 0.25;
    gl_FragColor = vec4(clamp(o, 0.0, 12.0), alpha); }`;
const PADDLE_VERT = `varying vec2 u; varying vec3 vN; varying vec3 vV; void main(){ u = position.xy; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(mv.xyz); gl_Position = projectionMatrix * mv; }`;

const S = 1.45;                                 // racchette un po' più grandi del vero
const lin = (c, k = 1) => new THREE.Color(c).multiplyScalar(k);

// Una racchetta completa: legno, gomma col motivo, bordo al neon, forma speciale.
export class Paddle {
  constructor() {
    this.group = new THREE.Group(); this.inner = new THREE.Group(); this.group.add(this.inner);
    // sempre "trasparenti" (con opacità 1 sembrano piene): passare dalla
    // racchetta semitrasparente a quella piena non ricompila gli shader
    this.wood = new THREE.MeshStandardMaterial({ color: 0xc89b62, roughness: 0.6, transparent: true });
    this.face = new THREE.ShaderMaterial({ transparent: true, vertexShader: PADDLE_VERT, fragmentShader: PADDLE_FRAG,
      uniforms: { lv: { value: 1 }, time: { value: 0 }, alpha: { value: 1 }, hot: { value: 0 }, kind: { value: 0 }, ca: { value: lin('#ff6a3d') }, cb: { value: lin('#c8161f') }, cc: { value: lin('#ffb35c') } } });
    this.rim = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.rim2 = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.076 * S, 0.076 * S, 0.011 * S, 48), this.wood);
    blade.rotation.x = Math.PI / 2; blade.scale.set(1, 1, 1.08); blade.castShadow = true;
    const G = new THREE.CircleGeometry(1, 56), f = new THREE.Mesh(G, this.face), b = new THREE.Mesh(G, this.face);
    f.scale.set(0.0745 * S, 0.0745 * 1.08 * S, 1); b.scale.copy(f.scale); f.position.z = 0.0062 * S; b.position.z = -0.0062 * S; b.rotation.y = Math.PI;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0765 * S, 0.0022 * S, 8, 64), this.rim); ring.scale.set(1, 1.08, 1);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014 * S, 0.017 * S, 0.1 * S, 16), this.wood); handle.position.y = -0.125 * S; handle.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0175 * S, 0.0175 * S, 0.012 * S, 16), this.rim); cap.position.y = -0.175 * S;
    this.inner.add(blade, f, b, ring, handle, cap);
    // forme speciali: si riconoscono anche da lontano
    this.extra = [null, 1, 2, 3, 4, 5].map((k) => (k ? new THREE.Group() : null));
    const add = (k, geo, mat) => { const m = new THREE.Mesh(geo, mat); this.extra[k].add(m); return m; };
    add(1, new THREE.TorusGeometry(0.0855 * S, 0.0011 * S, 6, 64), this.rim2).scale.set(1, 1.08, 1);
    const fang = new THREE.ConeGeometry(0.0062 * S, 0.026 * S, 5);
    for (let i = 0; i < 13; i++) { const a = -0.62 + i / 12 * (Math.PI + 1.24), m = add(2, fang, this.rim); m.position.set(Math.cos(a) * 0.086 * S, Math.sin(a) * 0.092 * S, 0); m.rotation.z = a - Math.PI / 2; const q = 0.62 + 0.55 * Math.sin((i / 12) * Math.PI); m.scale.set(q, q, q); }
    const shard = new THREE.OctahedronGeometry(0.0085 * S, 0);
    for (let i = 0; i < 6; i++) { const m = add(3, shard, this.rim); m.userData.a = i / 6 * Math.PI * 2; m.scale.set(0.6, 1.5, 0.6); }
    const ray = new THREE.BoxGeometry(0.0022 * S, 0.02 * S, 0.0022 * S);
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; if (Math.abs(((a - Math.PI * 1.5 + Math.PI) % (Math.PI * 2)) - Math.PI) < 0.42) continue; const m = add(4, ray, this.rim); m.position.set(Math.cos(a) * 0.094 * S, Math.sin(a) * 0.1 * S, 0); m.rotation.z = a - Math.PI / 2; m.scale.y = i % 2 ? 0.55 : 1.15; }
    add(4, new THREE.TorusGeometry(0.0835 * S, 0.0012 * S, 6, 64), this.rim2).scale.set(1, 1.08, 1);
    // lucine colorate tutto attorno, una stella in cima e il manico a strisce
    this.bulbs = ['#ff3347', '#35ff7c', '#ffc53d'].map((c) => ({ c: new THREE.Color(c), m: new THREE.MeshBasicMaterial({ color: c }) }));
    const bulb = new THREE.SphereGeometry(0.0043 * S, 8, 6), stripe = new THREE.TorusGeometry(0.0165 * S, 0.0024 * S, 6, 18), snow = new THREE.MeshBasicMaterial({ color: 0xdfe9f5 });
    for (let i = 0; i < 18; i++) { const a = Math.PI * 1.5 + (i + 1) / 19 * Math.PI * 2; if (Math.abs(i - 8.5) < 1) continue; const m = add(5, bulb, this.bulbs[i % 3].m); m.position.set(Math.cos(a) * 0.0855 * S, Math.sin(a) * 0.0925 * S, 0); m.scale.y = 1.3; m.rotation.z = a - Math.PI / 2; }
    const pts = Array.from({ length: 10 }, (v, i) => { const a = Math.PI / 2 + i * Math.PI / 5, q = (i % 2 ? 0.0065 : 0.0155) * S; return new THREE.Vector2(Math.cos(a) * q, Math.sin(a) * q); });
    add(5, new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.004 * S, bevelEnabled: false }), this.bulbs[2].m).position.set(0, 0.1 * S, -0.002 * S);
    for (let i = 0; i < 4; i++) { const m = add(5, stripe, snow); m.position.y = (-0.095 - i * 0.021) * S; m.rotation.x = Math.PI / 2; m.rotation.y = 0.42; }
    this.extra.forEach((g) => { if (g) { g.visible = false; this.inner.add(g); } });
    this.col = new THREE.Color(); this.flash = 0; this.t = 0; this.skin = null; this.alpha = 1;
    this.form = 3; this.set('base');
  }
  // id di una racchetta, oppure un colore (#rrggbb) per quella di un avversario online
  // form: 1 spenta e ferma, 2 accesa, 3 completa di bordo speciale e movimento
  set(id, form = 3) {
    const s = SKINS[id] || (/^#[0-9a-f]{6}$/i.test(id) ? { ...SKINS.base, a: id } : SKINS.base);
    this.skin = s; const U = this.face.uniforms;
    U.kind.value = s.k; U.ca.value.set(s.a); U.cb.value.set(s.b); U.cc.value.set(s.c); this.col.set(s.a);
    this.wood.color.set(s.x === 5 ? 0x9c1524 : s.x >= 2 ? 0x1c1826 : s.x === 1 ? 0x6a5a78 : 0xc89b62); this.wood.roughness = s.x >= 2 ? 0.3 : 0.6;
    this.form = form; U.lv.value = [0.3, 0.3, 0.68, 1][form];
    // le forme speciali compaiono dalla II; alla III tutte hanno il secondo bordo
    this.extra.forEach((g, i) => { if (g) g.visible = i === 1 ? form >= 3 && s.x !== 4 : i === s.x && form >= 2; });
  }
  // racchetta semitrasparente (la propria, per non coprire la pallina)
  ghost(on) { this.face.uniforms.alpha.value = on ? 0.5 : 1; this.wood.opacity = on ? 0.22 : 1; this.wood.depthWrite = this.face.depthWrite = !on; }
  tick(dt, rim) {
    this.t += dt; this.flash = Math.max(0, this.flash - dt * 4);
    const U = this.face.uniforms, s = this.skin; this.ft = (this.ft || 0) + dt * [0, 0, 0.55, 1][this.form]; U.time.value = this.ft; U.hot.value = this.flash;
    if (rim) this.rim.color.copy(rim); else this.rim.color.copy(this.col).multiplyScalar([0.5, 0.5, 1.1, 1.6][this.form] + this.flash * 4);
    if (this.form >= 3) this.rim2.color.set(s.c).multiplyScalar(0.7 + 0.35 * Math.sin(this.t * 3) + this.flash * 2);
    if (s.x === 3) this.extra[3].children.forEach((m, i) => { const a = m.userData.a + this.t * 0.9, q = 1 + 0.05 * Math.sin(this.t * 2 + i); m.position.set(Math.cos(a) * 0.1 * S * q, Math.sin(a) * 0.107 * S * q, Math.sin(this.t * 1.7 + i * 2) * 0.012 * S); m.rotation.y = this.t * 2 + i; });
    if (s.x === 5) this.bulbs.forEach((b, i) => b.m.color.copy(b.c).multiplyScalar((0.95 + 0.55 * Math.sin(this.t * 2.2 + i * 2.1)) * (this.form >= 3 ? 1.25 : 1) + this.flash * 2));
    if (s.x === 4) this.extra[4].children.forEach((m, i) => { if (m.geometry.type === 'BoxGeometry') m.scale.y = (i % 2 ? 0.55 : 1.1) * (1 + 0.35 * Math.sin(this.t * 4 + i * 0.8)); });
  }
}

// ------------------------------------------------------------------ aure
// Effetti attorno alla racchetta. Punti e linee piccoli, vicini alla paletta:
// si vedono bene ma non coprono mai la pallina.
export const AURAS = ['', 'anello', 'scintille', 'orbita', 'fiamme', 'fulmini', 'serpi', 'corona'];
// Tavolozze fisse: le aure più rare hanno un colore loro, le altre prendono
// quello della racchetta.
const AURA_COL = { fiamme: ['#ff5a14', '#ffd34d'], fulmini: ['#9ad8ff', '#8a5cff'], serpi: ['#3d7bff', '#c86bff'], corona: ['#ffb52e', '#ff3d6e'] };
const AURA_FRAG = `varying vec2 u; uniform vec3 ca, cb; uniform float t, k; uniform int kind;
  float h1(float n){ return fract(sin(n * 91.345) * 43758.5453); }
  float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p){ return ns(p) * 0.55 + ns(p * 2.1 + 7.3) * 0.3 + ns(p * 4.3 + 3.1) * 0.15; }
  void main(){
    float r = length(u), d = r - 1.0; if (d < -0.06 || r > 2.85) discard;
    float a = atan(u.y, u.x), up = u.y / r, out1 = smoothstep(-0.05, 0.02, d) * (1.0 - smoothstep(2.2, 2.85, r)); vec3 c = vec3(0.0);
    if (kind == 1) { float w = 1.27 + 0.03 * sin(a * 3.0 + t * 2.0); c = ca * (exp(-abs(r - w) * 26.0) * 0.85 + exp(-abs(r - w) * 6.0) * 0.12); }
    else if (kind == 2) {
      c = ca * exp(-d * 7.0) * 0.16;
      for (int i = 0; i < 2; i++) { float f = float(i); vec2 g = vec2(a * (3.5 + f), r * 5.0 - t * (0.7 + 0.4 * f)), q = floor(g), e = fract(g) - 0.5; float s = h2(q + f * 17.0); e -= (vec2(h1(s * 7.0), h1(s * 13.0)) - 0.5) * 0.5; e.x *= r * 0.9; float l = length(e); c += mix(ca, vec3(1.0, 0.9, 0.7), 0.6) * step(0.62, s) * (0.012 / (l * l + 0.008)) * (1.0 - smoothstep(0.2, 0.5, l)) * (0.5 + 0.5 * sin(t * 6.0 + s * 60.0)) * exp(-d * 1.7); }
    }
    else if (kind == 3) {
      c = ca * exp(-d * 6.0) * 0.12;
      for (int i = 0; i < 3; i++) { float f = float(i), an = f * 1.047 + 0.35 + t * 0.12; vec2 q = mat2(cos(an), -sin(an), sin(an), cos(an)) * u; q.y *= 1.55; float R = 1.75, e = abs(length(q) - R), v = fract((atan(q.y, q.x) - t * (2.1 + f * 0.35)) / 6.2832), tail = pow(max(v, 0.0), 5.0); vec3 m = i == 1 ? cb : ca; c += m * (exp(-e * 24.0) * tail * 1.5 + exp(-e * 30.0) * 0.07) + vec3(1.0) * exp(-e * 16.0) * smoothstep(0.985, 1.0, v) * 1.8; }
    }
    else if (kind == 4) {
      float hgt = 0.30 + 0.85 * smoothstep(-0.9, 1.0, up), n = fbm(vec2(u.x * 2.4 + sin(t * 1.3) * 0.2, u.y * 1.7 - t * 2.4)), n2 = ns(vec2(u.x * 6.0, u.y * 3.4 - t * 4.2));
      float f = clamp(1.25 - d / hgt + (n - 0.55) * 2.1 + (n2 - 0.5) * 0.35, 0.0, 1.6); f *= smoothstep(0.0, 0.5, f);
      c = ca * f * 0.85 + cb * pow(max(f - 0.5, 0.0), 1.6) * 1.1; vec2 g = vec2(u.x * 5.0 + n * 1.5, u.y * 3.4 - t * 3.2); float s = h2(floor(g)); vec2 e = fract(g) - 0.5; c += cb * step(0.93, s) * (1.0 - smoothstep(0.0, 0.16, length(e))) * (1.0 - smoothstep(0.4, 1.9, d)) * 1.6;
    }
    else if (kind == 5) {
      c = cb * exp(-d * 3.4) * (0.16 + 0.10 * ns(vec2(a * 3.0, t * 6.0)));
      for (int i = 0; i < 4; i++) { float f = float(i), T = floor(t * (9.0 + f * 2.0)) + f * 31.0; float j = ns(vec2(cos(a), sin(a)) * 5.5 + T * 3.7) * 0.55 + ns(vec2(cos(a), sin(a)) * 14.0 + T * 1.9) * 0.22; float w = 1.02 + j * (0.45 + 0.22 * f), on = smoothstep(0.45, 0.6, ns(vec2(cos(a) * 1.6 + T, sin(a) * 1.6 - T))); float e = abs(r - w); c += (mix(ca, vec3(1.0), 0.55) * 0.016 / (e + 0.012) + cb * exp(-e * 9.0) * 0.35) * on * (0.65 + 0.35 * h1(T)); }
    }
    else if (kind == 6) {
      c = ca * exp(-d * 4.0) * 0.18; float L = log(max(r, 0.05)) * 3.4;
      for (int i = 0; i < 2; i++) { float f = float(i), n = 3.0 + f * 2.0, w = fract((a * n + L * n * 0.62 - t * (2.4 + f * 1.4)) / 6.2831853), arm = exp(-abs(w - 0.5) * (9.0 - f * 2.0)), dust = 0.55 + 0.75 * ns(vec2(a * 6.0 - t * 1.2, r * 7.0 + t * 0.8)); c += (i == 0 ? ca : cb) * arm * dust * exp(-d * (1.7 + f)) * 1.25; }
      vec2 g = vec2((a - t * 0.55 + L * 0.35) * 7.0, r * 6.0), e = fract(g) - 0.5; float sp = h2(floor(g)); c += vec3(0.9, 0.95, 1.0) * step(0.88, sp) * (1.0 - smoothstep(0.0, 0.22, length(e))) * (0.6 + 0.4 * sin(t * 5.0 + sp * 90.0)) * exp(-d * 1.3) * 1.6;
    }
    else if (kind == 7) {
      float at = a - 1.5708; at = mod(at + 3.14159, 6.2832) - 3.14159; float q = abs(at);
      float ray = pow(max(ns(vec2(a * 9.0, t * 0.7)) * ns(vec2(a * 17.0 + 5.0, -t * 0.9)), 0.0), 1.3); c = mix(cb, ca, 0.45) * ray * exp(-d * 1.5) * 1.9 + ca * exp(-d * 5.5) * 0.3;
      float s = at / 0.40, id = floor(s + 0.5), fr = abs(s - id), H = (0.86 - 0.17 * abs(id)) * step(abs(id), 3.0); float top = 1.17 + 0.16 * H + H * (1.0 - fr * 2.0) * 0.86; float in1 = step(q, 1.42) * step(1.10, r), fill = in1 * (1.0 - smoothstep(-0.02, 0.02, r - top));
      float ed = min(abs(r - top) * 0.62, min(abs(r - 1.10), abs(r - 1.22))); c = mix(c, ca * (0.20 + 0.55 * smoothstep(1.1, 2.0, r)) + cb * 0.12, fill * 0.9); c += (ca * 1.5 + 0.35) * fill * (1.0 - smoothstep(0.012, 0.035, ed)) + ca * step(q, 1.5) * exp(-abs(r - top) * 14.0) * 0.4;
      vec2 gm = vec2((at - id * 0.40) * (1.33 + H * 0.86), r - (1.24 + H * 1.02)); float gl = length(gm); if (H > 0.0) c += mix(cb, vec3(1.0), (1.0 - smoothstep(0.0, 0.075, gl))) * ((1.0 - smoothstep(0.055, 0.075, gl)) * 1.5 + exp(-gl * 14.0) * 0.45);
      vec2 gs = u * 6.0; float sp = h2(floor(gs) + floor(t * 1.5)); c += ca * step(0.975, sp) * (1.0 - smoothstep(0.0, 0.4, length(fract(gs) - 0.5))) * exp(-d * 0.9) * 1.4;
    }
    gl_FragColor = vec4(clamp(c, 0.0, 12.0) * out1 * k, 1.0); }`;
export class Aura {
  constructor(glow) {
    this.g = new THREE.Group(); this.kind = ''; this.t = 0; this.col = new THREE.Color(1, 1, 1); this.col2 = new THREE.Color(1, 1, 1);
    // alone disegnato su un piano della racchetta: legno e gomma lo coprono dove serve
    const R0 = 0.0765 * S, H = 2.9;
    this.mat = new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ca: { value: new THREE.Color() }, cb: { value: new THREE.Color() }, t: { value: 0 }, k: { value: 1 }, kind: { value: 0 } },
      vertexShader: `varying vec2 u; void main(){ u = position.xy * ${H.toFixed(2)}; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy * vec2(${(R0 * H).toFixed(5)}, ${(R0 * H * 1.08).toFixed(5)}), 0.0, 1.0); }`, fragmentShader: AURA_FRAG });
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.q.frustumCulled = false; this.g.add(this.q);
    // scintille che escono dal piano, per dare profondità
    const N = this.N = 36, geo = new THREE.BufferGeometry(); this.p = new Float32Array(N * 3); this.c = new Float32Array(N * 3);
    this.seed = Array.from({ length: N }, (v, i) => ({ a: (i * 0.618034) % 1, b: (i * 0.754877) % 1, c: (i * 0.569840) % 1 }));
    geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage));
    this.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.03, map: glow, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.pts.frustumCulled = false; this.g.add(this.pts);
    this.set('', '#ffffff', '#ffffff');
  }
  set(kind, a = '#ffffff', b = '#ffffff') {
    this.kind = AURAS.includes(kind) ? kind : ''; const P = AURA_COL[this.kind] || [a, b]; this.col.set(P[0]); this.col2.set(P[1]);
    const U = this.mat.uniforms; U.kind.value = AURAS.indexOf(this.kind); U.ca.value.copy(this.col); U.cb.value.copy(this.col2);
    this.pts.visible = ['scintille', 'fiamme', 'fulmini', 'corona'].includes(this.kind); this.g.visible = !!this.kind; this.c.fill(0); this.pts.geometry.attributes.color.needsUpdate = true;
  }
  // k = intensità (cresce con il ritmo dello scambio)
  tick(dt, k = 1) {
    if (!this.kind) return;
    this.t += dt; const t = this.t, U = this.mat.uniforms; U.t.value = t % 600; U.k.value = k; if (!this.pts.visible) return;
    const K = this.kind, P = this.p, C = this.c, R = 0.082 * S, rise = K === 'fiamme' || K === 'corona' ? 0.2 : 0.03;
    for (let i = 0; i < this.N; i++) {
      const s = this.seed[i], u = (t * (0.45 + s.b * 0.6) + s.c) % 1, a = s.a * 40 + t * 0.4, r = R * (1.05 + u * 0.7), v = Math.sin(u * Math.PI) * k * 0.9, c = i % 2 ? this.col : this.col2, j = i * 3;
      P[j] = Math.cos(a) * r; P[j + 1] = Math.sin(a) * r * 1.08 + u * rise; P[j + 2] = (s.b - 0.5) * 0.22; C[j] = c.r * v; C[j + 1] = c.g * v; C[j + 2] = c.b * v;
    }
    this.pts.geometry.attributes.position.needsUpdate = this.pts.geometry.attributes.color.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ palline
// Disegno della pallina (128 x 64) e colore dell'alone. glow = quanto brilla
export const BALLS = {
  base: { c: '#ffffff', glow: 0.18 }, orange: { c: '#ffa24d', glow: 0.18 }, lime: { c: '#d4ff6a', glow: 0.18 }, pink: { c: '#ff9be4', glow: 0.18 },
  luna: { c: '#e8ecff', glow: 0.35 }, anguria: { c: '#7dff8a', glow: 0.2 }, disco: { c: '#cfe9ff', glow: 0.5 }, magma: { c: '#ff7a3d', glow: 0.8 },
  occhio: { c: '#ffd23d', glow: 0.6 }, stella: { c: '#fff3c4', glow: 1.1 },
};
export function drawBall(g, w, h, id) {
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const fill = (c) => { g.fillStyle = c; g.fillRect(0, 0, w, h); };
  const dot = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, r, 0, 0, 7); g.fill(); };
  if (id === 'luna') { fill('#c9cee2'); for (let i = 0; i < 26; i++) { const x = rnd() * w, y = 6 + rnd() * (h - 12), r = 2 + rnd() * 6; dot(x, y, r, 'rgba(120,126,160,.75)'); dot(x + 1, y + 1, r * 0.72, '#dfe3f3'); } return; }
  if (id === 'anguria') { fill('#2fae4e'); g.strokeStyle = '#0c4a22'; g.lineWidth = 6; for (let i = 0; i < 8; i++) { g.beginPath(); for (let y = 0; y <= h; y += 4) g.lineTo(i * 16 + 8 + Math.sin(y * 0.5 + i) * 3, y); g.stroke(); } return; }
  if (id === 'disco') { for (let j = 0; j < 8; j++) for (let i = 0; i < 16; i++) { const v = 90 + rnd() * 165; g.fillStyle = `rgb(${v * (rnd() < 0.2 ? 0.6 : 0.9)},${v * 0.92},${v})`; g.fillRect(i * w / 16, j * h / 8, w / 16 - 1, h / 8 - 1); } return; }
  if (id === 'magma') { fill('#2a0d06'); g.lineCap = 'round'; for (const [c, l] of [['#ff4a12', 5], ['#ffd34d', 2]]) { s = 11; g.strokeStyle = c; g.lineWidth = l; for (let i = 0; i < 9; i++) { let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 38; y += (rnd() - 0.5) * 26; g.lineTo(x, y); } g.stroke(); } } return; }
  if (id === 'occhio') { fill('#ffd23d'); for (let i = 0; i < 60; i++) { g.strokeStyle = i % 2 ? '#ff8a1f' : '#ffe98a'; g.lineWidth = 1.4; const x = w / 4 + (i % 2) * w / 2, a = i / 60 * 6.28; g.beginPath(); g.moveTo(x + Math.cos(a) * 5, h / 2 + Math.sin(a) * 9); g.lineTo(x + Math.cos(a) * 26, h / 2 + Math.sin(a) * 26); g.stroke(); } g.fillStyle = '#0a0606'; for (const x of [w / 4, w * 0.75]) { g.beginPath(); g.ellipse(x, h / 2, 4.5, 19, 0, 0, 7); g.fill(); } return; }
  if (id === 'stella') { fill('#fff0b0'); for (let i = 0; i < 40; i++) dot(rnd() * w, rnd() * h, 1 + rnd() * 4, i % 2 ? '#ffc94d' : '#ffffff'); return; }
  fill('#ffffff'); g.fillStyle = '#ff8a1f'; g.fillRect(0, h * 0.44, w, h * 0.12); g.fillStyle = '#c9ced6'; g.fillRect(w * 0.2, h * 0.2, w * 0.08, h * 0.1);
}
export function ballTex(id) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; drawBall(c.getContext('2d'), 128, 64, id);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
