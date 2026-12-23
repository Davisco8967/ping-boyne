// Serpentara Smash — il quartiere in 3D, usato dalla mappa e dai campi.
// Dati: progetto Serpentara 3D, da OpenStreetMap (ODbL) e TINITALY/1.1 (INGV,
// CC BY 4.0); vedi map/CREDITI.txt. Coordinate: metri, x = est, y = quota, z = sud.
//
// Il .glb ha centinaia di pezzi: qui si ripuliscono e si uniscono per materiale
// (una ventina di comandi di disegno). Ogni vertice ricorda zona e complesso,
// così lo shader colora Serpentara 1 di magenta e Serpentara 2 di ciano.
// `cut()` ritaglia la parte attorno a un punto: è lo sfondo, in scala reale,
// dei campi da gioco.

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/addons/libs/meshopt_decoder.module.js';
import { screen } from './tone.js';

const BASE = 'map/';
export const ZONES = { S1: 0, S2: 1 };
// Correzioni al modello di partenza. GONE: edifici che nella realtà non esistono (il
// pezzo a V tra le due stecche di Via Lablache). LOW: la galleria commerciale fuori dal
// Semicerchio, che è alta un piano e non nove (LOW_H parte dalle fondamenta, 1,9 m sotto).
const GONE = new Set(['way/1544781507']), LOW = new Set(['way/336024650', 'way/336024666', 'way/336024667']), LOW_H = 6.3;
export const ZCOL = ['#ff3dcb', '#2ef2ff', '#8a5cff'];

// Tinte del suolo, come si vedono sullo schermo: notte, asfalto bagnato. La
// luce non sta nelle tinte: arriva dai palazzi e dai lampioni (vedi `area`).
const FLAT = {
  strade_parcheggi: 0x100e2a, strade_piazze: 0x170f36, strade_ponti: 0x18163a, ferrovia_massicciata: 0x131028,
  verde_parchi: 0x08211f, verde_campi: 0x0c3328, verde_aree_gioco: 0x24133c, acqua: 0x0a2f52,
};
// quanto riflettono la luce dei neon: l'asfalto bagnato più di tutti
const GLOSS = { strade_parcheggi: 0.9, strade_piazze: 1.1, strade_ponti: 1.1, verde_parchi: 0.45, verde_campi: 0.4, ferrovia_massicciata: 0.4, acqua: 1.3 };
const LINES = {
  linee_ponti: [0x2ef2ff, 1],
  linee_campi: [0xb8ff3c, 0.95], bordo_parchi: [0x1f8f6a, 0.55], bordo_giochi: [0xff3dcb, 0.5], ferrovia_binari: [0x2ef2ff, 0.42], acqua: [0x2ef2ff, 0.8],
};
// muri e tetti: Serpentara 1 (magenta), Serpentara 2 (ciano), il resto di Roma
const WALL = [0x1c1033, 0x0d1c36, 0x0f0c26], ROOF = [0x241443, 0x0c2140, 0x131030];
export const FOG = 0x080516;
// Pulizia: quello che non serve al gioco non si carica. Le superfici delle
// strade del modello sono piene di buchi e spigoli sbagliati: al loro posto ci
// sono nastri puliti, disegnati dalle linee centrali vere (vedi roads()).
const SKIP_MAT = new Set(['linee_segnaletica', 'linee_fondale', 'ferrovia_carri', 'strade_carreggiate', 'strade_marciapiedi', 'strade_sentieri', 'strade_scalinate', 'linee_cordoli', 'linee_scalinate']);
// mezza carreggiata in metri e classe: 0 principale, 1 di quartiere, 2 di servizio, 3 a piedi
const ROADS = { primary: [6.2, 0], primary_link: [3.4, 0], tertiary: [4.4, 0], tertiary_link: [3.2, 0], residential: [3.3, 1], unclassified: [3.3, 1], service: [2.1, 2], footway: [0.8, 3], path: [0.8, 3], pedestrian: [2, 3], steps: [1.4, 3] };
const SKIP_BUILD = /orti|capann|casett|cabina|pensilin|manufatto|casotto|baracc|container/;
const WEST = -800;     // oltre c'è lo scalo merci: un groviglio di binari fuori zona
// ordine degli strati a terra (dal basso): ognuno vince su quello sotto, niente sfarfallio
const LAYER = { verde_parchi: 1, verde_campi: 2, verde_aree_gioco: 2, acqua: 2, ferrovia_massicciata: 3, strade_parcheggi: 4, strade_piazze: 5 };
// La mappa si disegna a strati, dal basso verso l'alto, prima di tutto il resto
// della scena. Gli strati a terra non scrivono la profondità: fra loro vince
// sempre l'ultimo, su qualunque scheda video.
const ORDER = { terreno: -40, strade_ponti: -30, linee_ponti: -29, edifici_volumi: -28, fondale_edifici: -28, edifici_finestre: -27, edifici_linee: -26, croce: -26, alberi: -25 };
const SOLID = new Set(['terreno', 'strade_ponti', 'edifici_volumi', 'fondale_edifici', 'edifici_finestre', 'edifici_linee', 'linee_ponti', 'croce']);
const AREA = 500, APX = 4;                                    // luce al suolo: 500 x 500 punti da 4 m
const CELL = { x0: -650, z0: -600, W: 1300, H: 1200 };      // griglia di 2 m
const SERVICE = /^(bordo|s1|s2)-altri/;
export const hash = (i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

// ------------------------------------------------------------------ shader
// aData: zona, palazzo (byte basso), valore 0..1 (altezza, tipo di linea o
// finestra), palazzo (byte alto). `own` è una riga di pixel, uno per palazzo:
// rosso = conquistato, verde = scelto.
// `near` avvicina il punto alla camera lungo la linea di vista: sullo schermo
// non si sposta di un pixel, ma vince di sicuro su quello a cui è appoggiato.
// PAD: rettangolo del campo dove il quartiere non si disegna.
const GEM = 'way/336026700';             // come in palazzi.js
const COMMON = `uniform vec3 fogC; uniform float fogD, time, lod, glow, pxm; uniform vec2 pad; uniform sampler2D area;
  #ifndef PAD
    uniform vec3 wake;      // filmato: la luce si allarga da (x, y) fino a z metri
  #endif
  vec3 fogMix(vec3 c, vec3 w){ float d = length(w - cameraPosition);
    #ifndef PAD
      float wd = length(w.xz - wake.xy) - wake.z; c = mix(c * (1.0 + 2.2 * exp(-abs(wd) * 0.018)), fogC + c * 0.035, smoothstep(-70.0, 0.0, wd));
    #endif
    return mix(c, fogC, 1.0 - exp(-fogD * fogD * d * d)); }
  const vec3 MINE = vec3(0.42, 1.0, 0.04), CS1 = vec3(1.0, 0.045, 0.58), CS2 = vec3(0.02, 0.78, 1.0);
  const vec3 GOLD = vec3(1.0, 0.56, 0.07);      // il palazzo speciale (vPal.y = 3)
  vec3 tint(float z){ return z < 0.5 ? CS1 : (z < 1.5 ? CS2 : vec3(0.22, 0.10, 0.95)); }
  // luce al suolo (r = neon della S1, g = neon della S2, a = lampioni) e
  // quartiere (b = 1 dentro la Serpentara, 0 fuori), in un'unica texture
  vec4 areaAt(vec2 p){ return texture2D(area, p / 2000.0 + 0.5); }
  vec3 spill(vec4 a){ return CS1 * a.r * 0.24 + CS2 * a.g * 0.22 + vec3(1.0, 0.42, 0.12) * a.a * 0.22; }
  float inside(vec4 a){
    #ifdef PAD
      return 1.0;
    #else
      return a.b;
    #endif
  }
  // onda radar che parte dal centro del quartiere
  float sweep(vec2 p){
    #ifdef PAD
      return 0.0;
    #else
      float r = mod(time * 170.0, 3000.0), d = length(p - vec2(20.0, -190.0)); return step(d, r) * exp(-max(r - d, 0.0) * 0.16) * (1.0 - smoothstep(500.0, 1050.0, d));
    #endif
  }
  // riga sottile su una griglia: quando le righe si infittiscono svanisce
  float ln(float v){ float f = fwidth(v); return (1.0 - min(abs(fract(v - 0.5) - 0.5) / max(f, 0.0001), 1.0)) * (1.0 - smoothstep(0.12, 0.45, f)); }
  void cutPad(vec3 w){
    #ifdef PAD
      if (abs(w.x) < pad.x && abs(w.z) < pad.y) discard;
    #endif
  }
  // campo sul tetto: quello che spunta dal tetto sotto la piattaforma (vani degli ascensori) non si disegna
  void cutRoof(vec3 w){
    #ifdef ROOF
      if (abs(w.x) < pad.x + 0.2 && abs(w.z) < pad.y + 0.2 && w.y > ROOF) discard;
    #endif
  }`;
const VERT = `attribute vec4 aData; uniform vec2 near; uniform sampler2D own;
  varying vec3 w; varying vec3 q; varying float vZone; varying float vSel; varying float vRnd; varying float vOwn; varying float vWin; flat varying vec2 vPal;
  #ifdef NORMALS
    attribute vec3 aNor;
    #ifdef FACES
      flat varying vec3 vNor;      // una sola direzione per triangolo: niente puntini tra un pixel e l'altro
    #else
      varying vec3 vNor;
    #endif
  #endif
  void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; q = position; vWin = step(3.5, aData.x); vZone = aData.x - 4.0 * vWin; vRnd = aData.z / 255.0;
    vec4 st = texelFetch(own, ivec2(int(aData.y + aData.w * 256.0 + 0.5), 0), 0); vOwn = st.r; vSel = st.g; vPal = vec2(st.b * 1.5707963, floor(st.a * 255.0 + 0.5));
    #ifdef NORMALS
      vNor = aNor;
    #endif
    vec4 mv = viewMatrix * p; float d = max(length(mv.xyz), 0.001); mv.xyz *= 1.0 - min(near.x * d, near.y) / d;
    gl_Position = projectionMatrix * mv; }`;
const FRAG = {
  // volumi: corpi scuri. In basso li accendono i neon della strada, in alto la
  // notte. Dove il modello non ha finestre vere se ne disegnano di finte (vWin)
  build: `varying vec3 w; varying vec3 q; varying float vZone; varying float vSel; varying float vRnd; varying float vOwn; varying float vWin; flat varying vec2 vPal; flat varying vec3 vNor;
    uniform vec3 mine; uniform vec3 wall[3]; uniform vec3 roof[3];
    float rnd(vec2 p){ vec3 k = fract(vec3(p.xyx) * 0.1031); k += dot(k, k.yzx + 33.33); return fract((k.x + k.y) * k.z); }
    void main(){ cutRoof(w);  int z = int(vZone + 0.5); vec3 a = z == 0 ? wall[0] : (z == 1 ? wall[1] : wall[2]), b = z == 0 ? roof[0] : (z == 1 ? roof[1] : roof[2]);
      float o = step(0.5, vOwn), h = vRnd * 50.0, gm = step(2.5, vPal.y); a = mix(a, mine * 0.34, o); b = mix(b, mine * 0.6, o); a = mix(a, GOLD * 0.085 + vec3(0.012, 0.008, 0.03), gm); b = mix(b, GOLD * 0.17, gm);
      vec4 A = areaAt(q.xz); float in0 = inside(A); vec3 t = mix(mix(tint(vZone), MINE, o), GOLD, gm), col;
      if (vNor.y > 0.6) {
        // tetto: lastre dritte rispetto al palazzo, con qualche pannello solare e qualche lucernario
        float cs = cos(vPal.x), sn = sin(vPal.x), dd = length(w - cameraPosition) * lod, e = 1.0 - smoothstep(200.0, 900.0, dd), e2 = 1.0 - smoothstep(110.0, 380.0, dd);
        vec2 p = vec2(cs * q.x + sn * q.z, cs * q.z - sn * q.x), c4 = floor(p / 4.0), f4 = fract(p / 4.0); float r1 = rnd(floor(p / 8.0) + 11.0), r2 = rnd(c4 + 5.0);
        col = b * (0.62 + 0.26 * r1) + spill(A) * 0.035 + t * e * 0.09 * max(ln(p.x / 8.0), ln(p.y / 8.0));
        float in4 = step(0.1, f4.x) * step(f4.x, 0.9) * step(0.16, f4.y) * step(f4.y, 0.84);
        if (r1 > 0.80 && r2 > 0.25) col = mix(col, vec3(0.006, 0.030, 0.085) + vec3(0.02, 0.16, 0.42) * (0.22 * step(0.86, fract(f4.x * 5.0)) + 0.22 * step(0.80, fract(f4.y * 2.94 - 0.47)) + 0.10 * f4.y), in4 * e2);
        else if (r2 > 0.965) col = mix(col, mix(t, vec3(1.0, 0.62, 0.25), 0.6) * 0.34, step(0.32, f4.x) * step(f4.x, 0.68) * step(0.32, f4.y) * step(f4.y, 0.68) * e2);
      }
      else {
        float l = max(dot(vNor, vec3(0.62, 0.45, 0.64)), 0.0);
        float foot = 0.26;
        #ifdef PAD
          // da terra: pannelli con giunti luminosi, così anche i muri ciechi hanno un disegno
          vec2 pu = vec2(dot(q.xz, normalize(vec2(-vNor.z, vNor.x) + 0.0001)) / 4.0, h / 3.2); float pn = rnd(floor(pu) + 3.0); foot = 0.05;
          a *= 0.65 + 0.7 * pn; a += t * (0.10 * max(ln(pu.x), ln(pu.y)) + 0.14 * step(0.965, pn) * step(0.5, fract(pu.y * 6.0))) * (1.0 - smoothstep(60.0, 220.0, length(w - cameraPosition)));
        #endif
        col = a * (0.62 + 0.9 * l) + t * (foot * exp(-h * 0.17) + 0.045 * smoothstep(8.0, 36.0, h)) + vec3(1.0, 0.42, 0.12) * A.a * 0.14 * exp(-h * 0.3);
        if (vWin > 0.5) {
          vec2 u = vec2(dot(q.xz, normalize(vec2(-vNor.z, vNor.x) + 0.0001)) / 3.1, h / 3.1), f = fract(u), c = floor(u), fw = fwidth(u);
          float r = rnd(c + floor(vNor.xz * 5.0) * 17.0), k = step(0.24, f.x) * step(f.x, 0.72) * step(0.3, f.y) * step(f.y, 0.78) * (1.0 - smoothstep(0.35, 0.8, max(fw.x, fw.y))) * step(1.2, h);
          vec3 lit = r > 0.93 ? tint(vZone) : vec3(1.0, 0.46, 0.13); float on = step(0.74, r);
          if (vPal.y > 0.5 && vPal.y < 1.5) {             // chiesa: vetrate alte e strette, a colori
            vec2 v2 = vec2(u.x * 0.72, h); vec2 fv = vec2(fract(v2.x), (v2.y - 1.6) / 5.4); float rv = rnd(vec2(floor(v2.x), floor(v2.y / 0.9)) + 2.0);
            k = step(0.32, fv.x) * step(fv.x, 0.68) * step(0.0, fv.y) * step(fv.y, 1.0) * (1.0 - smoothstep(0.35, 0.8, fw.x)); on = 1.0;
            lit = (rv < 0.34 ? vec3(1.0, 0.30, 0.10) : (rv < 0.67 ? vec3(0.10, 0.45, 1.0) : vec3(1.0, 0.08, 0.45))) * (0.55 + 0.6 * step(0.12, fract(v2.y / 0.9)));
          } else if (vPal.y > 1.5 && vPal.y < 2.5) {                       // un piano solo: vetrine larghe, quasi tutte accese
            vec2 v2 = vec2(u.x / 1.7, h); float c2 = rnd(vec2(floor(v2.x), 7.0) + floor(vNor.xz * 5.0) * 13.0);
            k = step(0.07, fract(v2.x)) * step(fract(v2.x), 0.93) * step(0.7, h) * step(h, 3.0) * (1.0 - smoothstep(0.35, 0.8, fw.x)); on = step(0.22, c2);
            lit = (c2 > 0.82 ? tint(vZone) : (c2 > 0.6 ? vec3(0.55, 0.75, 1.0) : vec3(1.0, 0.55, 0.22))) * (0.55 + 0.45 * smoothstep(0.7, 2.8, h));
          }
          col = mix(col, on * lit * (0.3 + 0.5 * fract(r * 17.0)) + a * 0.5, k * (0.35 + 0.65 * in0));
        }
      }
      // la luce sale lungo la facciata, un piano alla volta
      col += GOLD * gm * (vNor.y > 0.6 ? 0.10 : 0.05 + 0.42 * exp(-abs(fract(h / 62.0 - time * 0.12) - 0.5) * 34.0));
      col += t * vSel * (0.20 + 0.08 * sin(time * 4.0)) + MINE * o * (1.0 - gm) * 0.09 * smoothstep(0.9, 1.0, sin(q.y * 0.35 - time * 1.6)) + t * sweep(q.xz) * 0.12;
      gl_FragColor = vec4(fogMix(mix(fogC, col, 0.06 + 0.94 * in0), w), 1.0); }`,
  // linee: vRnd = 1 bordi dei tetti e spigoli (tubi al neon), 0 dettagli delle
  // facciate, che da lontano si spengono
  line: `varying vec3 w; varying vec3 q; varying float vZone; varying float vSel; varying float vRnd; varying float vOwn; flat varying vec2 vPal; uniform vec3 wall[3];
    void main(){ cutRoof(w);  int z = int(vZone + 0.5); float gm = step(2.5, vPal.y); vec3 t = mix(mix(tint(vZone), MINE, step(0.5, vOwn)), GOLD, gm), a = z == 0 ? wall[0] : (z == 1 ? wall[1] : wall[2]); float d0 = length(w - cameraPosition), d = d0 * lod, m = max(d0 * pxm, 0.001);
      // una linea più sottile di un pixel si affievolisce invece di sfarfallare
      float k = vRnd > 0.75 ? mix(1.5, 0.72, smoothstep(250.0, 1500.0, d)) * clamp(0.75 / m, 0.35, 1.0)
        // spigoli verticali: contano anche quanto sono vicini tra loro (1..6 m, scritto nel vertice)
        : vRnd > 0.25 ? mix(1.15, 0.34, smoothstep(160.0, 900.0, d)) * clamp(0.26 / m, 0.0, 1.0) * smoothstep(2.5, 9.0, (vRnd * 255.0 - 80.0) * 0.06 / m)
        : mix(0.26, 0.0, smoothstep(90.0, 460.0, d)) * clamp(0.14 / m, 0.0, 1.0) * smoothstep(3.0, 9.0, 3.0 / m);
      k *= 1.0 + 0.7 * gm;
      vec3 col = mix(a, t, min(k, 1.0)) * max(k, 1.0) * (1.0 + glow) + t * (vSel * (vRnd > 0.75 ? 1.4 : 0.3) * min(1.0, k) + sweep(q.xz) * 1.2 * vRnd * min(1.0, k));
      gl_FragColor = vec4(fogMix(mix(fogC, col, inside(areaAt(q.xz))), w), 1.0); }`,
  // finestre: poco più di una su tre accesa (calda, ciano o magenta); da
  // lontano si confondono con la facciata invece di sfarfallare
  win: `varying vec3 w; varying vec3 q; varying float vZone; varying float vSel; varying float vRnd; flat varying vec2 vPal; uniform vec3 off; uniform vec3 wall[3];
    void main(){ cutRoof(w);  // qualcuna si accende o si spegne piano; le altre restano come sono
      float r = vRnd, on = smoothstep(0.605, 0.635, fract(r * 7.31) + 0.03 * sin(time * 0.07 + r * 700.0)), c = fract(r * 3.7), d0 = length(w - cameraPosition), d = d0 * lod, m = d0 * pxm; int z = int(vZone + 0.5);
      vec3 lit = c < 0.70 ? vec3(1.0, 0.46, 0.13) : (c < 0.88 ? vec3(0.04, 0.75, 1.0) : vec3(1.0, 0.06, 0.6)), a = z == 0 ? wall[0] : (z == 1 ? wall[1] : wall[2]);
      float gm = step(2.5, vPal.y); on = max(on, gm * step(0.12, fract(r * 9.7))); lit = mix(lit, mix(GOLD, vec3(1.0, 0.72, 0.30), c) * 1.25, gm);
      vec3 col = mix(off * (0.8 + 0.7 * fract(r * 5.3)), lit * (0.45 + 1.05 * fract(r * 13.1)) * (1.0 + glow * 0.8), on) + tint(vZone) * vSel * 0.2;
      // più piccola di un paio di pixel: si fonde nella facciata, tenendo un po' della luce
      col = mix(col, a + vec3(0.050, 0.026, 0.012) + tint(vZone) * 0.012 + GOLD * gm * 0.22, max(smoothstep(520.0, 860.0, d), smoothstep(0.38, 0.95, m)));
      gl_FragColor = vec4(fogMix(mix(fogC, col, inside(areaAt(q.xz))), w), 1.0); }`,
  // terreno: curve di livello al neon ogni 4 m (la collina è quella vera)
  ground: `varying vec3 w; varying vec3 q; varying vec3 vNor; uniform vec3 base, grid;
    void main(){ cutPad(w); vec4 A = areaAt(q.xz); float d = length(w - cameraPosition), in0 = inside(A), l = dot(vNor / max(length(vNor), 0.001), vec3(-0.58, 0.56, -0.58));
      vec3 col = base * clamp(0.7 + 0.6 * l, 0.7, 1.4) + spill(A) * 0.8;
      #ifndef PAD
        col = mix(col, grid, ln(q.y / 4.0) * 0.5 * (1.0 - smoothstep(200.0, 1500.0, d)));
        col += grid * max(ln(q.x / 50.0), ln(q.z / 50.0)) * (0.12 + 0.5 * (1.0 - in0)) * (1.0 - smoothstep(300.0, 1700.0, d));
        col += vec3(0.10, 0.25, 1.0) * sweep(q.xz) * 0.14;
      #endif
      gl_FragColor = vec4(fogMix(mix(fogC, col, in0), w), 1.0); }`,
  // superfici piatte: strade, prati, piazze, con il riflesso dei neon
  flat: `varying vec3 w; varying vec3 q; uniform vec3 color; uniform float gloss;
    #ifdef GRASS
      float rn(vec2 p){ vec3 k = fract(vec3(p.xyx) * 0.1031); k += dot(k, k.yzx + 33.33); return fract((k.x + k.y) * k.z); }
    #endif
    void main(){ cutPad(w); vec4 A = areaAt(q.xz); vec3 col = color + spill(A) * gloss;
      #ifdef GRASS
        float gd = length(w - cameraPosition); vec2 g1 = q.xz / 1.6, i1 = floor(g1), f1 = fract(g1) - 0.5; float h1 = rn(i1), n1 = rn(floor(q.xz / 14.0));
        col *= 0.88 + 0.26 * n1; col += vec3(0.01, 0.20, 0.13) * step(0.55, h1) * (1.0 - smoothstep(0.05, 0.12, abs(f1.x))) * step(abs(f1.y), 0.14 + 0.26 * h1) * (0.4 + 0.6 * fract(h1 * 9.0)) * (1.0 - smoothstep(90.0, 330.0, gd)) * (1.0 - smoothstep(0.05, 0.16, gd * pxm));
      #endif
      if (gloss > 0.0) col += vec3(0.10, 0.25, 1.0) * sweep(q.xz) * 0.14;
      gl_FragColor = vec4(fogMix(mix(fogC, col, inside(A)), w), 1.0); }`,
};
// strade: nastri attorno alla linea centrale. Un solo oggetto, con i triangoli
// in quest'ordine: marciapiedi, bordi al neon, asfalto. L'asfalto copre i bordi
// delle strade che incrocia, così gli incroci si aprono da soli.
// aRoad: metri lungo la strada, mezza larghezza, strato, classe
const ROAD_VERT = `attribute vec3 aDir; attribute vec4 aRoad; uniform vec2 near; uniform float px;
  varying vec3 w; varying vec3 q; varying vec3 r; varying float v; varying float m1;
  void main(){ vec3 c = (modelMatrix * vec4(position, 1.0)).xyz; float d0 = length(c - cameraPosition), m = d0 * px, cl = aRoad.w; m1 = m;
    float seen = cl < 0.5 ? 1.0 : (1.0 - smoothstep(cl < 1.5 ? 3.0 : 1.1, cl < 1.5 ? 4.5 : 1.8, m));
    float e = cl < 0.5 ? max(0.75, m * 1.5) : max(0.5, m * (cl < 1.5 ? 1.15 : 0.9)), h = aRoad.y;
    if (aRoad.z < 0.5) h += e + 2.4; else if (aRoad.z < 1.5) h += e;
    if (cl > 2.5) h = max(h, m * 0.7);
    vec4 p = modelMatrix * vec4(position + vec3(aDir.x, 0.0, aDir.y) * h * seen, 1.0); w = p.xyz; q = position + vec3(aDir.x, 0.0, aDir.y) * h; r = aRoad.xzw; v = aDir.z * h;
    vec4 mv = viewMatrix * p; float d = max(length(mv.xyz), 0.001); mv.xyz *= 1.0 - min(near.x * d, near.y) / d; gl_Position = projectionMatrix * mv; }`;
const ROAD_FRAG = `uniform vec3 asphalt, walk; varying vec3 w; varying vec3 q; varying vec3 r; varying float v; varying float m1;
  void main(){ cutPad(w); vec4 A = areaAt(q.xz); vec3 col; float cl = r.z;
    if (r.y < 0.5) col = walk + spill(A) * 0.8;
    else if (r.y < 1.5) {
      float s = fract(r.x / 260.0 - time * (cl < 0.5 ? 0.11 : 0.07)), run = pow(s, 26.0);
      col = cl < 0.5 ? vec3(0.34, 0.12, 1.0) * 1.15 + vec3(0.55, 0.75, 1.0) * run * 2.4 : (cl < 1.5 ? vec3(0.20, 0.09, 0.85) * 0.85 + vec3(0.3, 0.5, 1.0) * run * 1.1 : vec3(0.12, 0.07, 0.55) * 0.6);
    } else if (cl > 2.5) col = mix(walk * 1.5, vec3(0.05, 0.42, 0.42), 0.16 + 0.34 * step(0.5, fract(r.x / 5.0)) * (1.0 - smoothstep(0.5, 1.6, m1))) + spill(A) * 0.7;
    else {
      col = asphalt * 1.1 + spill(A) * 1.2;
      if (cl < 0.5) col += vec3(0.5, 0.55, 0.9) * 0.5 * step(0.45, fract(r.x / 9.0)) * (1.0 - smoothstep(0.10, 0.10 + m1, abs(v))) * (1.0 - smoothstep(0.25, 1.0, m1));
    }
    if (r.y > 1.5 || r.y < 0.5) col += vec3(0.10, 0.25, 1.0) * sweep(q.xz) * 0.14;
    gl_FragColor = vec4(fogMix(mix(fogC, col, inside(A)), w), 1.0); }`;
// toglie i punti che non cambiano la forma: 25 cm in pianta, 35 cm in quota
function thin(P) {
  const keep = new Uint8Array(P.length), todo = [[0, P.length - 1]]; keep[0] = keep[P.length - 1] = 1;
  while (todo.length) {
    const [a, b] = todo.pop(), A = P[a], B = P[b], dx = B[0] - A[0], dz = B[1] - A[1], L = dx * dx + dz * dz || 1; let w = 1, at = -1;
    for (let i = a + 1; i < b; i++) {
      const p = P[i], t = Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dz) / L)), e = Math.max(Math.hypot(p[0] - A[0] - dx * t, p[1] - A[1] - dz * t) / 0.25, Math.abs(p[2] - A[2] - (B[2] - A[2]) * t) / 0.35);
      if (e > w) { w = e; at = i; }
    }
    if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return P.filter((p, i) => keep[i]);
}
// alberi: cartelli rivolti verso la camera con una chioma disegnata
const TREE_VERT = `attribute vec3 iPos; attribute vec3 iSize; varying vec2 u; varying vec3 w; varying float r; varying vec2 q;
  void main(){ q = iPos.xz; vec4 c = modelMatrix * vec4(iPos + vec3(0.0, iSize.x * 0.5, 0.0), 1.0); w = c.xyz; u = uv; r = iSize.z;
    vec4 mv = viewMatrix * c; mv.xy += position.xy * vec2(iSize.z > 0.5 ? max(iSize.y * 2.4, iSize.x * 0.8) : max(iSize.y * 2.6, iSize.x * 0.95), iSize.x); gl_Position = projectionMatrix * mv; }`;
const TREE_FRAG = `uniform sampler2D map; uniform vec3 leafA, leafB; varying vec2 u; varying vec3 w; varying float r; varying vec2 q;
  void main(){ cutPad(w); vec4 t = texture2D(map, vec2(u.x * 0.5 + (r > 0.5 ? 0.5 : 0.0), u.y)); if (t.a < 0.1) discard;
    float cov = clamp((t.a - 0.5) / max(fwidth(t.a), 0.0001) + 0.5, 0.0, 1.0);
    vec4 A = areaAt(q); vec3 col = mix(leafA, leafB, r) * (0.45 + 1.2 * t.g) + spill(A) * vec3(0.42, 1.5, 0.75) * (0.3 + t.g) * 0.42 + vec3(0.02, 0.62, 0.55) * t.r * 0.13; gl_FragColor = vec4(fogMix(mix(fogC, col, inside(A)), w), cov); }`;

export function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// Due alberi affiancati (chioma larga e chioma alta), fatti di tante piccole
// foglie: canale verde = volume, canale rosso = bordo luminoso.
function treeTex() {
  const N = 256, c = document.createElement('canvas'); c.width = N * 2; c.height = N;
  const g = c.getContext('2d');
  let k = 0; const rnd = () => hash(++k * 1.37);
  const draw = (ox, cx, cy, rx, ry) => {
    const leaves = [];
    for (let i = 0; i < 90; i++) { const a = rnd() * 6.283, q = Math.sqrt(rnd()); leaves.push([ox + cx + Math.cos(a) * rx * q * (0.86 + rnd() * 0.2), cy + Math.sin(a) * ry * q * (0.86 + rnd() * 0.2), 11 + rnd() * 13]); }
    g.fillStyle = 'rgb(0,70,0)'; g.fillRect(ox + cx - 4, cy + ry * 0.6, 8, N - cy - ry * 0.6);
    const disc = (r, col, dx = 0, dy = 0) => { g.fillStyle = col; for (const [x, y, q] of leaves) { g.beginPath(); g.arc(x + dx * q, y + dy * q, Math.max(1, q * r[0] + r[1]), 0, 7); g.fill(); } };
    disc([1, 1.8], 'rgb(255,70,0)'); disc([1, 0], 'rgb(0,52,0)');
    // foglie più chiare in alto a sinistra, più scure sotto
    for (let i = 0; i < 260; i++) {
      const a = rnd() * 6.283, q = Math.sqrt(rnd()) * 0.92, x = Math.cos(a) * q, y = Math.sin(a) * q, l = Math.max(0, 0.55 - 0.5 * y - 0.28 * x) * (0.5 + rnd() * 0.6);
      g.fillStyle = `rgb(${Math.round(l * 46)},${Math.round(45 + l * 170)},0)`; g.beginPath(); g.arc(ox + cx + x * rx, cy + y * ry, 2.5 + rnd() * 5.5, 0, 7); g.fill();
    }
  };
  draw(0, 128, 96, 88, 70); draw(N, 128, 104, 46, 88);
  const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  return t;
}

const getJson = async (f) => {
  const r = await fetch(BASE + f);
  if (!r.ok) throw new Error(`${f}: ${r.status}`);
  return r.json();
};
const breathe = () => new Promise((r) => setTimeout(r, 0));   // lascia disegnare il menu tra un pezzo e l'altro

// distanza in pianta di un punto da un triangolo [ax, az, bx, bz, cx, cz] (0 = dentro)
function triDist(t, x, z) {
  let m = 1e9, pos = 0;
  for (let i = 0; i < 6; i += 2) {
    const ax = t[i], az = t[i + 1], dx = t[(i + 2) % 6] - ax, dz = t[(i + 3) % 6] - az, px = x - ax, pz = z - az;
    if (dx * pz - dz * px >= 0) pos++;
    const k = Math.max(0, Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(px - dx * k, pz - dz * k); if (d < m) m = d;
  }
  return pos === 0 || pos === 3 ? 0 : m;
}

export class World {
  constructor() {
    this.ready = false;
    this.glow = glowTex();
    this.trees = treeTex();
    this.layers = [];
    this.gone = []; this.palazzi = [];               // [1..N]: un elemento per edificio
    this.own = new THREE.DataTexture(new Uint8Array(512 * 4), 512, 1); this.own.needsUpdate = true;
    this.area = new THREE.DataTexture(new Uint8Array(AREA * AREA * 4), AREA, AREA); this.area.minFilter = this.area.magFilter = THREE.LinearFilter;
  }

  // Stato dei palazzi, letto dagli shader: canale 0 = conquistati, 1 = scelti.
  // list = numeri dei palazzi (posizione in this.palazzi, da 1)
  mark(ch, list) {
    const d = this.own.image.data;
    for (let i = ch; i < d.length; i += 4) d[i] = 0;
    for (const n of list) d[n * 4 + ch] = 255;
    this.own.needsUpdate = true;
  }
  byId(id) { return this.byOsm ? this.byOsm.get(id) : null; }

  // uniformi condivise da tutti i materiali di una scena (mappa o campo)
  uniforms(fogD, lod) {
    return { own: { value: this.own }, mine: { value: screen(0x5d8f1f) }, fogC: { value: screen(FOG) }, area: { value: this.area }, fogD: { value: fogD }, time: { value: 0 }, lod: { value: lod }, glow: { value: 0 },
      pxm: { value: 0.001 }, wake: { value: new THREE.Vector3(0, 0, 1e6) }, pad: { value: new THREE.Vector2(0, 0) }, px: { value: 0.001 }, wall: { value: WALL.map(screen) }, roof: { value: ROOF.map(screen) } };
  }

  async load(progress = () => {}) {
    const [gltf, zone, poi, strade, luci] = await Promise.all([
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(BASE + 'mappa_hub.glb', (e) => { if (e.total) progress(Math.min(1, e.loaded / e.total)); }),
      getJson('zone.json'), getJson('poi.json'), getJson('strade.json'), getJson('punti_luce.json'),
    ]);
    this.zones = zone.zone;
    this.complexes = zone.complessi.map((c, i) => ({ ...c, group: i + 1, real: !SERVICE.test(c.id) }));
    this.poi = new Map(poi.poi.map((p) => [p.id, p]));
    this.streets = strade.strade;
    this.lights = luci;
    this.layers.length = 0; this.palazzi.length = 0; this.cells = null;
    await this.build(gltf.scene, new Map(this.complexes.map((c) => [c.id, c])));
    this.byOsm = new Map(this.palazzi.map((p) => [p.id, p]));
    this.tidyLights(); this.buildArea(); this.buildRoads();
    this.ready = true;
  }

  // ------------------------------------------------------------ modello
  async build(root, cIdx) {
    root.updateMatrixWorld(true);
    const parts = new Map();          // chiave: materiale + tipo di primitiva
    const groupName = (o) => { const m = /^(?:linee|finestre)_(.+)$/.exec(o.name) || /^(?:linee|finestre)_(.+)$/.exec(o.parent ? o.parent.name : ''); return m && cIdx.get(m[1]); };
    const zoneOf = (o) => {
      for (let p = o; p; p = p.parent) { const e = p.userData || {}; if (e.zona) return { zona: e.zona, c: cIdx.get(e.complesso) }; }
      const c = groupName(o);
      return c ? { zona: c.zona, c } : {};
    };
    this.stats = { skipped: 0 };
    root.traverse((o) => {
      if (!o.isMesh && !o.isLineSegments && !o.isLine) return;
      const name = (o.material && o.material.name) || 'altro';
      const skip = () => { this.stats.skipped++; };
      if (SKIP_MAT.has(name) || /carri/.test(o.name)) return skip();
      if (name === 'edifici_volumi') {
        const e = o.userData && Object.keys(o.userData).length ? o.userData : (o.parent && o.parent.userData) || {};
        if (GONE.has(String(e.osm_id))) { this.gone.push([o, e.complesso]); return skip(); }
        const small = e.tipo === 'tettoia' || e.tipo === 'accessorio' || SKIP_BUILD.test(String(e.osm_id || '') + ' ' + o.name) || (e.altezza && e.altezza < 3.5);
        if (small && !e.poi_id) return skip();
      }
      // fascia di bordo e gruppi di servizio: solo volumi, senza linee né finestre
      if (name === 'edifici_linee' || name === 'edifici_finestre') { const c = groupName(o); if (!c || SERVICE.test(c.id)) return skip(); }
      let b = 0;
      if (name === 'edifici_volumi') {
        const e = o.userData && Object.keys(o.userData).length ? o.userData : (o.parent && o.parent.userData) || {};
        if (e.osm_id && e.tipo !== 'accessorio' && e.tipo !== 'tettoia' && this.palazzi.length < 510) {
          b = this.palazzi.length + 1;
          this.palazzi.push({ n: b, id: String(e.osm_id), zona: e.zona, cx: e.complesso, piani: LOW.has(String(e.osm_id)) ? 1 : e.piani || 1, h: LOW.has(String(e.osm_id)) ? 4.4 : e.altezza || 4, tipo: e.tipo, poi: e.poi_id || null, nome: e.nome || '' });
        }
      }
      const key = name + (o.isMesh ? '|m' : '|l');
      if (!parts.has(key)) parts.set(key, []);
      parts.get(key).push({ o, z: zoneOf(o), b });
    });
    this.repair(parts);
    // prima il terreno (serve la quota), poi i volumi (servono i tetti), poi il resto
    const rank = (k) => (k.startsWith('terreno') ? 0 : k.startsWith('edifici_volumi') ? 1 : 2);
    for (const key of [...parts.keys()].sort((a, b) => rank(a) - rank(b))) {
      this.merge(key, parts.get(key));
      await breathe();
    }
    root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.finish();
  }

  // Rifiniture: orientamento di ogni palazzo (per i tetti), finestre a chi non ne
  // ha, vetrine a chi è alto un piano, croce sul campanile, bordo dei parchi.
  finish() {
    const get = (n, k = 'm') => { const l = this.layers.find((q) => q.name === n && q.kind === k); return l && { l, P: l.geo.attributes.position.array, D: l.geo.attributes.aData.array, I: l.geo.index.array }; };
    const V = get('edifici_volumi'), W = get('edifici_finestre'), N = this.palazzi.length + 1, id = (D, i) => D[i * 4 + 1] + D[i * 4 + 3] * 256;
    // orientamento: media delle direzioni dei muri, pesata sulla lunghezza, a meno di 90 gradi
    const sx = new Float32Array(N), sy = new Float32Array(N), nor = V.l.geo.attributes.aNor.array;
    for (let i = 0; i < V.I.length; i += 3) {
      const a = V.I[i], b = id(V.D, a); if (!b || Math.abs(nor[a * 4 + 1]) > 20) continue;
      let bl = 0, bx = 0, bz = 0; for (const [p, q] of [[a, V.I[i + 1]], [V.I[i + 1], V.I[i + 2]], [V.I[i + 2], a]]) { const x = V.P[q * 3] - V.P[p * 3], z = V.P[q * 3 + 2] - V.P[p * 3 + 2], l = Math.hypot(x, z); if (Math.abs(V.P[q * 3 + 1] - V.P[p * 3 + 1]) < 0.2 && l > bl) { bl = l; bx = x; bz = z; } }
      if (bl < 0.5) continue; const t = Math.atan2(bz, bx) * 4; sx[b] += Math.cos(t) * bl; sy[b] += Math.sin(t) * bl;
    }
    const win = new Uint32Array(N); if (W) for (let i = 0; i < W.I.length; i += 3) win[id(W.D, W.I[i])]++;
    const d = this.own.image.data, kind = new Uint8Array(N);
    this.palazzi.forEach((p, k) => {
      const n = k + 1; let a = Math.atan2(sy[n], sx[n]) / 4; if (a < 0) a += Math.PI / 2; p.dir = a;
      kind[n] = p.id === 'relation/5939082' ? 1 : LOW.has(p.id) || (!win[n] && p.top - p.y < 9) ? 2 : 0;
      d[n * 4 + 2] = Math.round(a / (Math.PI / 2) * 255); d[n * 4 + 3] = p.id === GEM ? 3 : kind[n];
    });
    this.own.needsUpdate = true;
    for (let i = 0; i < V.P.length / 3; i++) { const b = id(V.D, i); if (b && V.D[i * 4] < 4 && (!win[b] || kind[b])) V.D[i * 4] += 4; }
    if (W) { const keep = []; for (let i = 0; i < W.I.length; i += 3) if (!kind[id(W.D, W.I[i])]) keep.push(W.I[i], W.I[i + 1], W.I[i + 2]); W.l.geo.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1)); }
    // croce al neon in cima al campanile di Sant'Ugo
    const ch = this.palazzi.find((p) => p.id === 'relation/5939082');
    if (ch) {
      let x = 0, z = 0, c = 0; for (let i = 0; i < V.P.length / 3; i++) if (id(V.D, i) === ch.n && V.P[i * 3 + 1] > ch.top - 1) { x += V.P[i * 3]; z += V.P[i * 3 + 2]; c++; }
      x /= c; z /= c; const pos = [], idx = [], ca = Math.cos(ch.dir), sa = Math.sin(ch.dir);
      const box = (u, y, a, b, t) => { const o = pos.length / 3; for (const dy of [-b, b]) for (const [i, j] of [[-a, -t], [a, -t], [a, t], [-a, t]]) pos.push(x + (u + i) * ca - j * sa, ch.top + y + dy, z + (u + i) * sa + j * ca); for (const [e, f] of [[0, 1], [1, 2], [2, 3], [3, 0]]) idx.push(o + e, o + f, o + f + 4, o + e, o + f + 4, o + e + 4); idx.push(o + 4, o + 5, o + 6, o + 4, o + 6, o + 7); };
      box(0, 3.4, 0.28, 3.4, 0.28); box(0, 4.7, 1.9, 0.28, 0.27);
      const g = new THREE.BufferGeometry(), D = new Uint8Array(pos.length / 3 * 4); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aData', new THREE.BufferAttribute(D, 4)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
      this.layers.push({ name: 'croce', kind: 'm', geo: g });
      // il tetto della navata, dove poggia il faro sulla mappa
      const ys = []; for (let i = 0; i < V.P.length / 3; i++) if (id(V.D, i) === ch.n && nor[i * 4 + 1] > 100 && V.P[i * 3 + 1] < ch.top - 8) ys.push(V.P[i * 3 + 1]); ch.roof = ys.length ? Math.max(...ys) : ch.top;
    }
    // bordo dei parchi e delle aree gioco: i lati che appartengono a un solo triangolo
    for (const [n, out] of [['verde_parchi', 'bordo_parchi'], ['verde_aree_gioco', 'bordo_giochi']]) {
      const G = get(n); if (!G) continue; const E = new Map(), key = (i) => Math.round(G.P[i * 3] * 10) * 40000 + Math.round(G.P[i * 3 + 2] * 10);
      for (let i = 0; i < G.I.length; i += 3) for (let k = 0; k < 3; k++) { const a = G.I[i + k], b = G.I[i + (k + 1) % 3], p = key(a), q = key(b); if (p === q) continue; const h = p < q ? p + '|' + q : q + '|' + p; E.set(h, E.has(h) ? null : [a, b]); }
      const pos = []; for (const e of E.values()) if (e) for (const v of e) pos.push(G.P[v * 3], G.P[v * 3 + 1] + 0.3, G.P[v * 3 + 2]);
      const g = new THREE.BufferGeometry(), c = pos.length / 3; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aData', new THREE.BufferAttribute(new Uint8Array(c * 4), 4)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(Array.from({ length: c }, (v, i) => i)), 1));
      this.layers.push({ name: out, kind: 'l', geo: g }); this.stats[out] = c / 2;
    }
  }

  merge(key, list) {
    const [name, kind] = key.split('|');
    const v = new THREE.Vector3();
    let nv = 0, ni = 0;
    for (const { o } of list) { const g = o.geometry, c = g.attributes.position.count; nv += c; ni += g.index ? g.index.count : c; }
    let pos = new Float32Array(nv * 3), dat = new Uint8Array(nv * 4), nor = null, idx = new Uint32Array(ni);
    let ov = 0, oi = 0, win = 0;
    const lift = kind === 'l' && name !== 'edifici_linee' ? (name === 'linee_campi' ? 0.6 : 0.35) : 0;
    const byPlace = name === 'edifici_linee' || name === 'edifici_finestre';
    for (const { o, z, b, cap } of list) {
      const g = o.geometry, P = g.attributes.position, n = P.count, zi = (z.zona in ZONES ? ZONES[z.zona] : 2) + (name === 'fondale_edifici' || (name === 'edifici_volumi' && !(z.c && z.c.real)) ? 4 : 0);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        const k = ov + i;
        pos[k * 3] = v.x; pos[k * 3 + 1] = (v.y > cap ? cap : v.y) + lift; pos[k * 3 + 2] = v.z;
        dat[k * 4] = zi;
        const id = b || (byPlace ? this.palazzoAt(v.x, v.z, 2, v.y) : 0); dat[k * 4 + 1] = id & 255; dat[k * 4 + 3] = id >> 8;
        if (name === 'edifici_finestre') dat[k * 4 + 2] = Math.floor(hash(win + (i >> 2)) * 256);
      }
      if (name === 'edifici_finestre') win += n >> 2;
      if (b) this.footprint(b, pos, ov, n, g.index);
      if (g.index) { const I = g.index; for (let i = 0; i < I.count; i++) idx[oi + i] = I.getX(i) + ov; oi += I.count; }
      else { for (let i = 0; i < n; i++) idx[oi + i] = ov + i; oi += n; }
      ov += n;
    }
    if (name === 'terreno') { this.buildHeights(pos, nv); nor = this.smoothNormals(pos, idx); }
    if (name === 'edifici_volumi') this.tops = new Map();
    if (name === 'edifici_volumi' || name === 'fondale_edifici') {
      for (let i = 0; i < nv; i++) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], k = this.topKey(x, z);
        if (name === 'edifici_volumi' && !(this.tops.get(k) >= y)) this.tops.set(k, y);
        dat[i * 4 + 2] = Math.max(0, Math.min(255, Math.round((y - this.heightAt(x, z)) / 50 * 255)));
      }
      ({ pos, dat, nor, idx } = this.facets(pos, dat, idx));
    }
    if (name.startsWith('ferrovia')) {       // via lo scalo merci
      const s = kind === 'l' ? 2 : 3, keep = [];
      for (let i = 0; i < idx.length; i += s) { let ok = true; for (let j = 0; j < s; j++) if (pos[idx[i + j] * 3] < WEST) ok = false; if (ok) for (let j = 0; j < s; j++) keep.push(idx[i + j]); }
      idx = new Uint32Array(keep);
    }
    // linee e finestre senza un palazzo sotto: restavano sospese nel vuoto
    if (byPlace) { const s = name === 'edifici_linee' ? 2 : 3, keep = []; for (let i = 0; i < idx.length; i += s) { let id = 0; for (let j = 0; j < s; j++) id |= dat[idx[i + j] * 4 + 1] | dat[idx[i + j] * 4 + 3]; if (id) for (let j = 0; j < s; j++) keep.push(idx[i + j]); } idx = new Uint32Array(keep); }
    if (name === 'edifici_linee') ({ pos, dat, idx } = this.gradeLines(pos, dat, idx));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aData', new THREE.BufferAttribute(dat, 4));      // 4 byte per vertice: l'allineamento che vogliono i telefoni
    if (nor) geo.setAttribute('aNor', new THREE.BufferAttribute(nor, 4, true));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.layers.push({ name, kind, geo });
    this.stats[name + (kind === 'l' ? ':l' : '')] = idx.length / (kind === 'l' ? 2 : 3);
  }

  // Alberi e lampioni del modello che cadono dentro un palazzo o sulla carreggiata
  // si tolgono: da vicino si vedevano spuntare dai muri e in mezzo alla strada.
  tidyLights() {
    const G = 20, seg = new Map(), key = (x, z) => Math.floor(x / G) * 4096 + Math.floor(z / G);
    for (const s of this.streets) {
      const R = ROADS[s.classe_osm]; if (!R || R[1] > 2 || s.ponte) continue;
      for (let i = 1; i < s.punti.length; i++) {
        const a = s.punti[i - 1], b = s.punti[i], e = [a[0], a[2], b[0], b[2], R[0]], m = R[0] + 2;
        for (let x = Math.floor((Math.min(a[0], b[0]) - m) / G); x <= (Math.max(a[0], b[0]) + m) / G; x++) for (let z = Math.floor((Math.min(a[2], b[2]) - m) / G); z <= (Math.max(a[2], b[2]) + m) / G; z++) { const k = x * 4096 + z; if (!seg.has(k)) seg.set(k, []); seg.get(k).push(e); }
      }
    }
    const onRoad = (x, z, grow) => (seg.get(key(x, z)) || []).some(([ax, az, bx, bz, h]) => { const dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * u - x, az + dz * u - z) < h + grow; });
    const L = this.lights, n = [L.alberi.length, L.lampioni.length];
    L.alberi = L.alberi.filter((t) => !this.palazzoAt(t[0], t[2], 1) && !onRoad(t[0], t[2], 0.6));
    L.lampioni = L.lampioni.filter((t) => !this.palazzoAt(t[0], t[2]) && !onRoad(t[0], t[2], -0.8));
    this.stats.tolti = [n[0] - L.alberi.length, n[1] - L.lampioni.length];
  }

  // Luce al suolo e confine del quartiere, in una texture da 500 x 500: attorno
  // ai palazzi il neon della loro zona, sotto i lampioni una pozza calda, e nel
  // canale b la Serpentara (1 dentro, poi sfuma a 0 in un centinaio di metri).
  buildArea() {
    const N = AREA, H = N * APX / 2, F = [0, 1, 2, 3].map(() => new Float32Array(N * N)), put = (f, x, z, v) => { const i = Math.floor((x + H) / APX), j = Math.floor((z + H) / APX); if (i >= 0 && j >= 0 && i < N && j < N) f[j * N + i] += v; };
    for (let r = 0; r < CELL.H; r++) for (let c = 0; c < CELL.W; c++) {
      const b = this.cells[r * CELL.W + c]; if (!b) continue;
      const p = this.palazzi[b - 1];
      if (p.zona in ZONES) put(F[ZONES[p.zona]], (c + CELL.x0) * 2 + 1, (r + CELL.z0) * 2 + 1, 0.25);
    }
    for (const q of this.lights.lampioni) put(F[3], q[0], q[2], 1);
    for (const { contorno: P } of this.zones) {
      for (let j = 0; j < N; j++) {
        const y = (j + 0.5) * APX - H, X = [];
        for (let i = 0, k = P.length - 1; i < P.length; k = i++) if ((P[i][1] > y) !== (P[k][1] > y)) X.push(P[i][0] + (y - P[i][1]) / (P[k][1] - P[i][1]) * (P[k][0] - P[i][0]));
        X.sort((a, b) => a - b);
        for (let e = 0; e + 1 < X.length; e += 2) for (let i = Math.max(0, Math.ceil((X[e] + H) / APX - 0.5)); i < N && (i + 0.5) * APX - H < X[e + 1]; i++) F[2][j * N + i] = 1;
      }
    }
    for (const [x, z, r] of this.extra || []) for (let j = -r; j <= r; j += APX) for (let i = -r; i <= r; i += APX) if (i * i + j * j < r * r) { const a = Math.floor((x + i + H) / APX), b = Math.floor((z + j + H) / APX); if (a >= 0 && b >= 0 && a < N && b < N) F[2][b * N + a] = 1; }
    const t = new Float32Array(N * N);
    const blur = (f, r, times) => { for (let k = 0; k < times * 2; k++) {       // sfocatura a riquadro, prima in riga poi in colonna
      const s = k % 2 ? N : 1, o = k % 2 ? 1 : N;
      for (let j = 0; j < N; j++) { let sum = 0; for (let i = 0; i < r; i++) sum += f[j * o + i * s]; for (let i = 0; i < N; i++) { if (i + r < N) sum += f[j * o + (i + r) * s]; if (i - r - 1 >= 0) sum -= f[j * o + (i - r - 1) * s]; t[j * o + i * s] = sum / (2 * r + 1); } }
      f.set(t); } };
    blur(F[0], 3, 2); blur(F[1], 3, 2); blur(F[2], 9, 3); blur(F[3], 1, 2);
    const d = this.area.image.data, sm = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); }, B = (v) => Math.round(Math.min(1, v) * 255);
    for (let i = 0; i < N * N; i++) { d[i * 4] = B(F[0][i] * 1.5); d[i * 4 + 1] = B(F[1][i] * 1.5); d[i * 4 + 2] = B(sm(0.03, 0.42, F[2][i])); d[i * 4 + 3] = B(F[3][i] * 4.5); }
    this.area.needsUpdate = true;
  }
  buildRoads() {
    const pos = [], dir = [], road = [], idx = [[], [], []], put = (x, y, z, nx, nz, side, a, h, k, c) => { pos.push(x, y, z); dir.push(nx, nz, side); road.push(a, h, k, c); return pos.length / 3 - 1; };
    for (const st of this.streets) {
      const R = ROADS[st.classe_osm]; if (!R || st.ponte || st.punti.length < 2) continue;
      // si toglie il tremolio dei rilievi e si infittisce dove il terreno sale
      let P = st.punti.map((p) => [p[0], p[2]]); for (let t = 0; t < 2; t++) P = P.map((p, i) => (i === 0 || i === P.length - 1 ? p : [(P[i - 1][0] + 2 * p[0] + P[i + 1][0]) / 4, (P[i - 1][1] + 2 * p[1] + P[i + 1][1]) / 4]));
      P = P.filter((p, i) => !i || Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) > 0.05); if (P.length < 2) continue;
      P = thin(P.map((p) => [p[0], p[1], this.heightAt(p[0], p[1])]));
      const [h, c] = R, n = P.length, S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
      const seed = hash(st.osm_id.length + P[0][0]) * 260, unit = (a, b) => { const x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
      for (let k = c === 3 ? 2 : c === 2 ? 1 : 0; k < 3; k++) {
        let prev = -1;
        for (let i = 0; i < n; i++) {
          const a = i ? unit(P[i - 1], P[i]) : unit(P[0], P[1]), b = i < n - 1 ? unit(P[i], P[i + 1]) : a;
          let tx = a[0] + b[0], tz = a[1] + b[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const m = 1 / Math.max(0.55, tx * a[0] + tz * a[1]), y = this.heightAt(P[i][0], P[i][1]) + 0.3;
          const u = put(P[i][0], y, P[i][1], -tz * m, tx * m, 1, S[i] + seed, h, k, c); put(P[i][0], y, P[i][1], tz * m, -tx * m, -1, S[i] + seed, h, k, c);
          if (prev >= 0) idx[k].push(prev, u, prev + 1, prev + 1, u, u + 1); prev = u;
        }
        if (c === 3) continue;
        for (const e of [0, n - 1]) {                       // estremità tonde: mezzo disco verso l'esterno
          const [x, z] = P[e], y = this.heightAt(x, z) + 0.3, u = e ? unit(P[n - 2], P[n - 1]) : unit(P[1], P[0]), a0 = Math.atan2(u[1], u[0]) - Math.PI / 2; let o = 0;
          for (let i = 0; i < 6; i++) { const t = a0 + i / 5 * Math.PI, j = put(x, y, z, Math.cos(t), Math.sin(t), 9, S[e] + seed, h, k, c); if (!i) o = j; else if (i > 1) idx[k].push(o, j, j - 1); }
        }
      }
    }
    const g = this.roadGeo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3)); g.setAttribute('aRoad', new THREE.Float32BufferAttribute(road, 4));
    this.roadIdx = idx.map((a) => new Uint32Array(a));
  }
  // nastri delle strade; ok(x, z) dice quali tenere
  roads(U, ok) {
    const P = this.roadGeo.attributes.position.array, out = [], geo = new THREE.BufferGeometry(), map = !(U.pad.value.x > 0);
    for (const I of this.roadIdx) for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3; if (ok(P[a], P[a + 2])) out.push(I[i], I[i + 1], I[i + 2]); }
    for (const k in this.roadGeo.attributes) geo.setAttribute(k, this.roadGeo.attributes[k]);
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(out), 1));
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...U, near: { value: map ? new THREE.Vector2(0.06, 8) : new THREE.Vector2(0.25, 40) }, asphalt: { value: screen(0x17153a) }, walk: { value: screen(0x110f2b) } },
      defines: map ? {} : { PAD: 1 }, side: THREE.DoubleSide, depthWrite: false, vertexShader: ROAD_VERT, fragmentShader: COMMON + ROAD_FRAG }));
    m.frustumCulled = false; m.name = 'strade'; m.renderOrder = -32; return m;
  }
  // quanto un punto è dentro la Serpentara (0..1), con sfumatura al confine
  inside(x, z) {
    const N = AREA, H = N * APX / 2, u = (x + H) / APX - 0.5, v = (z + H) / APX - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, d = this.area.image.data;
    if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return 0;
    const g = (p, q) => d[((j + q) * N + i + p) * 4 + 2];
    return ((g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b) / 255;
  }

  // Applica GONE e LOW: toglie linee e finestre che non servono più e porta il
  // bordo del tetto della galleria alla sua altezza vera.
  repair(parts) {
    const v = new THREE.Vector3(), M = 2.4, fix = new Map(), near = new Map();
    const plan = (o) => {                                    // triangoli della pianta, con il loro ingombro
      const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count, t = [], b = [1e9, 1e9, -1e9, -1e9]; let y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < n; i += 3) {
        const q = []; for (let k = 0; k < 3; k++) { v.fromBufferAttribute(P, I ? I.getX(i + k) : i + k).applyMatrix4(o.matrixWorld); q.push(v.x, v.z); if (v.y < y0) y0 = v.y; if (v.y > y1) y1 = v.y; }
        if (Math.abs((q[2] - q[0]) * (q[5] - q[1]) - (q[4] - q[0]) * (q[3] - q[1])) < 0.1) continue;
        t.push(q); for (let k = 0; k < 6; k += 2) { b[0] = Math.min(b[0], q[k]); b[1] = Math.min(b[1], q[k + 1]); b[2] = Math.max(b[2], q[k]); b[3] = Math.max(b[3], q[k + 1]); }
      }
      return { t, b, y0, y1 };
    };
    const add = (m, cx, q) => { if (!m.has(cx)) m.set(cx, []); m.get(cx).push(q); };
    for (const [o, cx] of this.gone) add(fix, cx, plan(o));
    const vols = parts.get('edifici_volumi|m') || [];
    for (const it of vols) if (it.b && LOW.has(this.palazzi[it.b - 1].id)) { const q = plan(it.o); q.cap = it.cap = q.y0 + LOW_H; add(fix, this.palazzi[it.b - 1].cx, q); }
    for (const it of vols) if (it.b && it.cap === undefined && fix.has(this.palazzi[it.b - 1].cx)) add(near, this.palazzi[it.b - 1].cx, plan(it.o));
    const far = (q, x, z, r) => x < q.b[0] - r || z < q.b[1] - r || x > q.b[2] + r || z > q.b[3] + r;
    const inside = (L, x, z, r) => L.find((q) => !far(q, x, z, r) && q.t.some((t) => triDist(t, x, z) <= r));
    for (const key of ['edifici_linee|l', 'edifici_finestre|m']) for (const it of parts.get(key) || []) {
      const cx = it.z.c && it.z.c.id, F = fix.get(cx); if (!F) continue;
      const N = near.get(cx) || [], { o } = it, P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count, at = (i) => v.fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(o.matrixWorld);
      if (key.endsWith('l')) {
        const out = [];
        for (let i = 0; i < n; i += 2) {
          at(i); const ax = v.x, az = v.z; let ay = v.y; at(i + 1); const bx = v.x, bz = v.z; let by = v.y;
          const x = (ax + bx) / 2, z = (az + bz) / 2, q = inside(F, x, z, M);
          if (q && !inside(N, x, z, 0.3)) {
            if (q.cap === undefined) continue;
            if (Math.min(ay, by) > q.cap && !(Math.max(ay, by) < q.y1 - 2.55 && Math.min(ay, by) > q.y1 - 3.1)) continue;   // resta il bordo del tetto, che scende
            ay = Math.min(ay, q.cap); by = Math.min(by, q.cap);
          }
          out.push(ax, ay, az, bx, by, bz);
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out), 3));
        it.o = { geometry: g, matrixWorld: new THREE.Matrix4() };
      } else {
        const keep = [];
        for (let i = 0; i < n; i += 6) {                     // una finestra = due triangoli
          let x = 0, y = 0, z = 0; for (let k = 0; k < 6; k++) { at(i + k); x += v.x / 6; y += v.y / 6; z += v.z / 6; }
          const q = inside(F, x, z, 1); if (q && !(y < q.cap - 0.4) && !inside(N, x, z, 0.3)) continue;
          for (let k = 0; k < 6; k++) keep.push(I ? I.getX(i + k) : i + k);
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setIndex(keep);
        it.o = { geometry: g, matrixWorld: o.matrixWorld };
      }
    }
  }
  // Pianta dei palazzi su una griglia di 2 m: dice quale edificio c'è in un
  // punto (per il tocco, per le linee e per trovare posto a un campo).
  footprint(b, pos, ov, n, index) {
    if (!this.cells) this.cells = new Uint16Array(CELL.W * CELL.H);
    const P = this.palazzi[b - 1], at = (i) => ov + (index ? index.getX(i) : i), N = index ? index.count : n;
    let y1 = -1e9, y0 = 1e9, sx = 0, sz = 0, cnt = 0;
    for (let i = 0; i < n; i++) { const y = pos[(ov + i) * 3 + 1]; if (y > y1) y1 = y; if (y < y0) y0 = y; }
    const put = (x, z) => { const c = Math.floor(x / 2) - CELL.x0, r = Math.floor(z / 2) - CELL.z0; if (c < 0 || r < 0 || c >= CELL.W || r >= CELL.H) return; const k = r * CELL.W + c; if (this.cells[k] !== b) { this.cells[k] = b; sx += x; sz += z; cnt++; } };
    for (let i = 0; i < N; i += 3) {
      const [a, q, c] = [at(i) * 3, at(i + 1) * 3, at(i + 2) * 3], ax = pos[a], az = pos[a + 2], bx = pos[q], bz = pos[q + 2], cx = pos[c], cz = pos[c + 2];
      const A = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(A) < 0.5) continue;                       // pareti: in pianta non hanno area
      const x0 = Math.floor(Math.min(ax, bx, cx) / 2) * 2 + 1, x1 = Math.max(ax, bx, cx), z0 = Math.floor(Math.min(az, bz, cz) / 2) * 2 + 1, z1 = Math.max(az, bz, cz);
      for (let x = x0; x <= x1; x += 2) for (let z = z0; z <= z1; z += 2) {
        const u = ((bx - x) * (cz - z) - (cx - x) * (bz - z)) / A, v = ((cx - x) * (az - z) - (ax - x) * (cz - z)) / A;
        if (u >= -0.01 && v >= -0.01 && u + v <= 1.01) put(x, z);
      }
    }
    P.top = y1; P.y = y0; P.area = cnt * 4; P.x = cnt ? sx / cnt : pos[ov * 3]; P.z = cnt ? sz / cnt : pos[ov * 3 + 2];
  }
  // palazzo in un punto (0 = nessuno); r = quante celle guardare attorno;
  // y = salta quelli più bassi di così
  // Il tetto di un edificio visto da sopra, su una griglia girata come i suoi muri:
  // main = quota della parte più grande, at(u, v) = quota in un punto (vani degli
  // ascensori compresi) o -1e9 fuori, map(x, z) = lo stesso in metri della mappa. Serve a posare il campo (palazzi.js).
  roofOf(n) {
    const C = this.roofs || (this.roofs = new Map()); if (C.has(n)) return C.get(n); if (C.size > 11) C.delete(C.keys().next().value);
    const V = this.layers.find((l) => l.name === 'edifici_volumi' && l.kind === 'm').geo, P = V.attributes.position.array, D = V.attributes.aData.array, N = V.attributes.aNor.array, I = V.index.array;
    const b = this.palazzi[n - 1], cs = Math.cos(b.dir), sn = Math.sin(b.dir), R = 0.8, W = 260, H = new Float32Array(W * W).fill(-1e9), area = new Map(), q = new Float64Array(9);
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i]; if (N[a * 4 + 1] < 100 || D[a * 4 + 1] + D[a * 4 + 3] * 256 !== n) continue;
      for (let k = 0; k < 3; k++) { const j = I[i + k] * 3, x = P[j] - b.x, z = P[j + 2] - b.z; q[k * 3] = (x * cs + z * sn) / R + W / 2; q[k * 3 + 1] = (z * cs - x * sn) / R + W / 2; q[k * 3 + 2] = P[j + 1]; }
      const [ax, ay, ah, bx, by, bh, cx, cy, ch] = q, d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-6) continue; const y = Math.round(ah); area.set(y, (area.get(y) || 0) + Math.abs(d));
      for (let g = Math.max(0, Math.ceil(Math.min(ay, by, cy))), g1 = Math.min(W - 1, Math.floor(Math.max(ay, by, cy))); g <= g1; g++) for (let f = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), f1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx))); f <= f1; f++) {
        const u = ((by - cy) * (f - cx) + (cx - bx) * (g - cy)) / d, v = ((cy - ay) * (f - cx) + (ax - cx) * (g - cy)) / d; if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue; const h = u * ah + v * bh + (1 - u - v) * ch; if (h > H[g * W + f]) H[g * W + f] = h;
      }
    }
    let main = b.top, m = 0; for (const [y, a] of area) if (a > m && y > b.top - 9) { m = a; main = y; }
    const at = (u, v) => { const f = Math.round(u / R + W / 2), g = Math.round(v / R + W / 2), h = f < 0 || g < 0 || f >= W || g >= W ? -1e9 : H[g * W + f]; return h < main - 5 ? -1e9 : h; };
    const r = { main, at, map: (x, z) => at((x - b.x) * cs + (z - b.z) * sn, (z - b.z) * cs - (x - b.x) * sn) }; C.set(n, r); return r;
  }
  palazzoAt(x, z, r = 0, y = -1e9) {
    if (!this.cells) return 0;
    const c = Math.floor(x / 2) - CELL.x0, q = Math.floor(z / 2) - CELL.z0;
    for (let k = 0; k <= r; k++) for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== k) continue;
      const a = c + i, b = q + j;
      if (a >= 0 && b >= 0 && a < CELL.W && b < CELL.H) { const v = this.cells[b * CELL.W + a]; if (v && this.palazzi[v - 1].top > y - 1.2) return v; }
    }
    return 0;
  }
  // palazzo colpito da un raggio (il tocco sulla mappa): si cammina lungo il
  // raggio finché non si entra in un volume o sotto il terreno
  palazzoRay(o, d) {
    for (let t = 4; t < 3200; t += t < 900 ? 1.4 : 3) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y > 130) continue;
      const b = this.palazzoAt(x, z); if (b && y <= this.palazzi[b - 1].top + 0.5) return b;
      if (Math.abs(x) < 1250 && Math.abs(z) < 1150 && y < this.heightAt(x, z) - 1) return 0;
    }
    return 0;
  }

  // Facce piatte: ogni triangolo ha i suoi vertici e la sua direzione. Prima la
  // direzione si calcolava nello shader dalle differenze fra pixel vicini, che
  // sui triangoli sottili dà valori non validi (puntini e quadrati neri).
  facets(pos, dat, idx) {
    const p = new Float32Array(idx.length * 3), d = new Uint8Array(idx.length * 4), n = new Int8Array(idx.length * 4);
    let o = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
      if (l < 0.002) continue;               // triangolo senza area
      for (const q of [a, b, c]) {
        p[o * 3] = pos[q]; p[o * 3 + 1] = pos[q + 1]; p[o * 3 + 2] = pos[q + 2];
        for (let k = 0; k < 4; k++) d[o * 4 + k] = dat[q / 3 * 4 + k];
        n[o * 4] = Math.round(x / l * 127); n[o * 4 + 1] = Math.round(y / l * 127); n[o * 4 + 2] = Math.round(z / l * 127);
        o++;
      }
    }
    const id = new Uint32Array(o); for (let i = 0; i < o; i++) id[i] = i;
    return { pos: p.slice(0, o * 3), dat: d.slice(0, o * 4), nor: n.slice(0, o * 4), idx: id };
  }

  smoothNormals(pos, idx) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    const a = g.attributes.normal.array, n = new Int8Array(a.length / 3 * 4);
    for (let i = 0; i < a.length / 3; i++) { const s = a[i * 3 + 1] < 0 ? -127 : 127; for (let k = 0; k < 3; k++) n[i * 4 + k] = Math.round((a[i * 3 + k] || 0) * s); }
    return n;
  }

  topKey(x, z) { return (Math.floor(x / 6) + 1000) * 4096 + Math.floor(z / 6) + 1000; }

  // Linee delle facciate: bordi dei tetti (255) e spigoli lunghi (128) si
  // vedono da lontano, marcapiani e balconi (0) no. Vertici separati, così
  // ogni segmento ha il suo valore.
  gradeLines(pos, dat, idx) {
    const n = idx.length, p = new Float32Array(n * 3), q = new Uint8Array(n * 4), id = new Uint32Array(n);
    let head = 0, tail = n;
    // spigoli verticali: i doppioni a pochi centimetri si tolgono, agli altri si
    // scrive la distanza dal vicino, così da lontano quelli fitti svaniscono
    const near = new Map(), cell = (x, z) => Math.floor(x) * 8192 + Math.floor(z), drop = new Set(), gap = new Map(), tallI = [];
    for (let i = 0; i < n; i += 2) {
      const a = idx[i], b = idx[i + 1], y0 = Math.min(pos[a * 3 + 1], pos[b * 3 + 1]), y1 = Math.max(pos[a * 3 + 1], pos[b * 3 + 1]); if (y1 - y0 <= 8) continue;
      const x = (pos[a * 3] + pos[b * 3]) / 2, z = (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2, k = cell(x, z); let dup = false;
      for (let u = -1; u <= 1 && !dup; u++) for (let w = -1; w <= 1 && !dup; w++) for (const q of near.get(k + u * 8192 + w) || []) if (Math.hypot(q.x - x, q.z - z) < 0.45 && Math.abs(q.y1 - y1) < 2.5) { if (q.y0 <= y0 + 1) { dup = true; break; } }
      if (dup) { drop.add(i); continue; }
      const e = { x, z, y0, y1, i }; tallI.push(e); if (!near.has(k)) near.set(k, []); near.get(k).push(e);
    }
    for (const e of tallI) { let m = 6; const k = cell(e.x, e.z); for (let u = -6; u <= 6; u++) for (let w = -6; w <= 6; w++) { const L = near.get(k + u * 8192 + w); if (L) for (const q of L) if (q !== e) { const h = Math.hypot(q.x - e.x, q.z - e.z); if (h > 0.05 && h < m) m = h; } } gap.set(e.i, m); }
    this.stats.spigoli = [tallI.length, drop.size];
    for (let i = 0; i < n; i += 2) {
      if (drop.has(i)) continue;
      const a = idx[i], b = idx[i + 1];
      const ay = pos[a * 3 + 1], by = pos[b * 3 + 1], dy = Math.abs(ay - by);
      const mx = (pos[a * 3] + pos[b * 3]) / 2, mz = (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2;
      const tall = dy > 8; let major = tall;
      if (!major && dy < 0.6) {
        let top = -1e9;
        for (let u = -6; u <= 6; u += 6) for (let w = -6; w <= 6; w += 6) { const t = this.tops && this.tops.get(this.topKey(mx + u, mz + w)); if (t > top) top = t; }
        major = Math.max(ay, by) > top - 4.6;
      }
      if (major) head += 2; else tail -= 2;
      const at = major ? head - 2 : tail;
      for (const [k, s] of [[at, a], [at + 1, b]]) {
        p[k * 3] = pos[s * 3]; p[k * 3 + 1] = pos[s * 3 + 1]; p[k * 3 + 2] = pos[s * 3 + 2];
        q[k * 4] = dat[s * 4]; q[k * 4 + 1] = dat[a * 4 + 1]; q[k * 4 + 2] = tall ? 80 + Math.round(gap.get(i) / 0.06) : major ? 255 : 0; q[k * 4 + 3] = dat[a * 4 + 3]; id[k] = k;
      }
    }
    this.majorLines = head;
    // in mezzo restano i posti dei doppioni: si ricompatta
    if (head < tail) { p.copyWithin(head * 3, tail * 3); q.copyWithin(head * 4, tail * 4); const m = head + n - tail; for (let i = head; i < m; i++) id[i] = i; return { pos: p.slice(0, m * 3), dat: q.slice(0, m * 4), idx: id.slice(0, m) }; }
    return { pos: p, dat: q, idx: id };
  }

  // quota del terreno: griglia di 10 m, interpolata
  buildHeights(pos, n) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) { const x = Math.round(pos[i * 3] / 10), z = Math.round(pos[i * 3 + 2] / 10); if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const W = x1 - x0 + 1, H = z1 - z0 + 1, d = new Float32Array(W * H).fill(NaN);
    for (let i = 0; i < n; i++) d[(Math.round(pos[i * 3 + 2] / 10) - z0) * W + Math.round(pos[i * 3] / 10) - x0] = pos[i * 3 + 1];
    this.hg = { x0, z0, W, H, d };
  }
  heightAt(x, z) {
    const g = this.hg, fx = x / 10 - g.x0, fz = z / 10 - g.z0, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const h = (a, b) => (a < 0 || b < 0 || a >= g.W || b >= g.H ? NaN : g.d[b * g.W + a]);
    const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), e = h(i + 1, j + 1);
    const m = (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + e * tx) * tz;
    if (m === m) return m;
    for (const v of [a, b, c, e]) if (v === v) return v;
    return 50;
  }

  // ------------------------------------------------------------ materiali
  material(name, kind, U, roofY = null) {
    const map = !(U.pad.value.x > 0);       // la mappa dall'alto, oppure un campo visto da terra
    // quanto avvicinare alla camera (frazione della distanza, massimo in metri)
    const near = SOLID.has(name) ? (name === 'edifici_linee' || name === 'linee_ponti' ? [0.004, 6] : name === 'edifici_finestre' ? [0.002, 3] : [0, 0])
      : kind === 'l' ? (map ? [0.07, 9.5] : [0.27, 44]) : (map ? [0.06, 8] : [0.25, 40]);
    const defines = map ? {} : { PAD: 1 }; if (roofY !== null) defines.ROOF = roofY.toFixed(3);
    const sh = (frag, more = {}, def = {}, extra = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, near: { value: new THREE.Vector2(...near) }, ...more }, defines: { ...defines, ...def },
      vertexShader: VERT, fragmentShader: COMMON + frag, ...extra });
    if (name === 'edifici_linee') return sh(FRAG.line);
    if (kind === 'l') { const [c, k] = LINES[name] || [0x8a5cff, 0.5]; return sh(FRAG.flat, { color: { value: new THREE.Color(c).multiplyScalar(k) }, gloss: { value: 0 } }, {}, { depthWrite: SOLID.has(name) }); }
    if (name === 'croce') return sh(FRAG.flat, { color: { value: new THREE.Color(1.7, 1.15, 0.7) }, gloss: { value: 0 } }, {}, { side: THREE.DoubleSide });
    if (name === 'edifici_volumi' || name === 'fondale_edifici') return sh(FRAG.build, {}, { NORMALS: 1, FACES: 1 });
    if (name === 'edifici_finestre') return sh(FRAG.win, { off: { value: screen(0x0b1026) } });
    if (name === 'terreno') return sh(FRAG.ground, { base: { value: screen(0x0d0b22) }, grid: { value: screen(0x39298a) } }, { NORMALS: 1 });
    return sh(FRAG.flat, { color: { value: screen(FLAT[name] !== undefined ? FLAT[name] : 0x15122e) }, gloss: { value: GLOSS[name] || 0.8 } }, name === 'verde_parchi' ? { GRASS: 1 } : {}, { side: THREE.DoubleSide, depthWrite: SOLID.has(name) });
  }

  mesh(layer, geo, mat) {
    const o = layer.kind === 'l' ? new THREE.LineSegments(geo, mat) : new THREE.Mesh(geo, mat), n = layer.name;
    o.renderOrder = ORDER[n] !== undefined && !(layer.kind === 'l' && n === 'strade_ponti') ? ORDER[n] : layer.kind === 'l' ? -31 : -39 + (LAYER[n] || 0);
    o.frustumCulled = false; o.name = n;
    return o;
  }

  // Tutto il quartiere, per la mappa. Quello che la nebbia del confine nasconde
  // non si tiene; palazzi, linee e finestre si dividono in blocchi di 260 m:
  // la scheda video disegna solo quelli inquadrati, con il dettaglio che serve.
  full(U) {
    const g = new THREE.Group(); g.userData.chunks = [];
    const HEAVY = { edifici_volumi: 260, edifici_linee: 260, edifici_finestre: 260, verde_parchi: 430, terreno: 430 };
    for (let l of this.layers) {
      if (l.name === 'terreno') l = this.coarse(l, 20);
      const S = l.kind === 'm' && HEAVY[l.name] || 260;
      const s = l.kind === 'l' ? 2 : 3, I = l.geo.index.array, P = l.geo.attributes.position.array, mat = this.material(l.name, l.kind, U);
      const heavy = l.name in HEAVY && (l.kind === 'm' || l.name === 'edifici_linee'), buckets = new Map(), limit = l.name === 'fondale_edifici' ? 0.02 : 0.004;
      for (let i = 0; i < I.length; i += s) {
        const a = I[i] * 3, x = P[a], z = P[a + 2];
        if (this.inside(x, z) < limit && this.inside(P[I[i + 1] * 3], P[I[i + 1] * 3 + 2]) < limit) continue;
        const minor = l.name === 'edifici_linee' && i >= this.majorLines, k = heavy ? (Math.floor(x / S) + 50) * 1000 + Math.floor(z / S) + 50 + (minor ? 1e6 : 0) : 0;
        let b = buckets.get(k); if (!b) buckets.set(k, b = []);
        for (let j = 0; j < s; j++) b.push(I[i + j]);
      }
      for (const [k, list] of buckets) {
        const geo = new THREE.BufferGeometry(); for (const n in l.geo.attributes) geo.setAttribute(n, l.geo.attributes[n]);
        geo.setIndex(new THREE.BufferAttribute(new Uint32Array(list), 1));
        const m = this.mesh(l, geo, mat); g.add(m);
        if (!heavy) continue;
        const bb = new THREE.Box3(), v = new THREE.Vector3(); for (const i of list) bb.expandByPoint(v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
        geo.boundingBox = bb; geo.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); m.frustumCulled = true;
        g.userData.chunks.push({ m, s: geo.boundingSphere, kind: k >= 1e6 ? 'dett' : l.name === 'edifici_finestre' ? 'fin' : '' });
      }
    }
    g.add(this.roads(U, (x, z) => this.inside(x, z) > 0.004));
    const T = 200, trees = new Map();
    for (const t of this.lights.alberi) { if (this.inside(t[0], t[2]) < 0.02) continue; const k = Math.floor(t[0] / T) * 1000 + Math.floor(t[2] / T); if (!trees.has(k)) trees.set(k, []); trees.get(k).push(t); }
    let mat = null;
    for (const list of trees.values()) {
      list.sort((p, q) => hash(p[0] + p[2] * 0.37) - hash(q[0] + q[2] * 0.37));      // togliendone una parte restano sparsi
      const m = this.treeMesh(list, U, mat); mat = m.material; g.add(m);
      const bb = new THREE.Box3(), v = new THREE.Vector3(); for (const t of list) bb.expandByPoint(v.set(t[0], t[1] + 5, t[2]));
      m.geometry.boundingSphere = bb.expandByScalar(12).getBoundingSphere(new THREE.Sphere()); m.frustumCulled = true;
      g.userData.chunks.push({ m, s: m.geometry.boundingSphere, kind: 'alb', n: list.length });
    }
    return g;
  }

  // Terreno a maglia larga: dall'alto basta un punto ogni 20 m (dodici volte
  // meno triangoli), le strade gli stanno comunque sopra.
  coarse(l, S) {
    const x0 = -840, x1 = 900, z0 = -860, z1 = 480, W = (x1 - x0) / S + 1, H = (z1 - z0) / S + 1, p = new Float32Array(W * H * 3), idx = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = x0 + i * S, z = z0 + j * S, k = (j * W + i) * 3; p[k] = x; p[k + 1] = this.heightAt(x, z); p[k + 2] = z; if (i < W - 1 && j < H - 1) { const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); } }
    const geo = new THREE.BufferGeometry(), I = new Uint32Array(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('aData', new THREE.BufferAttribute(new Uint8Array(W * H * 4).fill(2), 4)); geo.setAttribute('aNor', new THREE.BufferAttribute(this.smoothNormals(p, I), 4, true)); geo.setIndex(new THREE.BufferAttribute(I, 1));
    return { name: l.name, kind: l.kind, geo };
  }

  // Dettaglio per blocco, secondo la distanza dalla camera: finestre e linee
  // fitte solo dove occupano più di un pixel, alberi più radi in lontananza.
  detail(g, cam, low) {
    const D = low ? { fin: 480, dett: 260, alb: 300 } : { fin: 860, dett: 460, alb: 620 };
    for (const c of g.userData.chunks) {
      if (!c.kind) continue;
      const d = cam.distanceTo(c.s.center) - c.s.radius;
      if (c.kind === 'alb') c.m.geometry.instanceCount = d < D.alb ? c.n : Math.ceil(c.n * (d < D.alb * 2 ? 0.6 : 0.35));
      else c.m.visible = d < D[c.kind];
    }
  }

  treeMesh(list, U, mat = null) {
    const n = list.length, q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    const p = new Float32Array(n * 3), s = new Float32Array(n * 3);
    list.forEach((t, i) => { p.set([t[0], t[1] - 0.2, t[2]], i * 3); s.set([Math.min(t[3] || 7, 18), Math.min(t[4] || 2.2, 6), hash(i) < 0.62 ? 0 : 1], i * 3); });
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(p, 3)); g.setAttribute('iSize', new THREE.InstancedBufferAttribute(s, 3));
    g.instanceCount = n;
    const m = new THREE.Mesh(g, mat || new THREE.ShaderMaterial({ uniforms: { ...U, map: { value: this.trees }, leafA: { value: screen(0x082a2c) }, leafB: { value: screen(0x0b2c30) } },
      defines: U.pad.value.x > 0 ? { PAD: 1 } : {}, vertexShader: TREE_VERT, fragmentShader: COMMON + TREE_FRAG, alphaToCoverage: true }));
    m.frustumCulled = false; m.name = 'alberi'; m.renderOrder = ORDER.alberi; m.userData.own = true;
    return m;
  }

  points(list, color, size, lift, opacity) {
    const p = new Float32Array(list.length * 3);
    list.forEach((q, i) => { p[i * 3] = q[0]; p[i * 3 + 1] = q[1] + lift; p[i * 3 + 2] = q[2]; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size, map: this.glow, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.frustumCulled = false; m.userData.own = true;
    return m;
  }

  // ------------------------------------------------------------ ritaglio per i campi
  // Gruppo con il quartiere attorno a (x, z), spostato e ruotato in modo che il
  // campo sia nell'origine e chi gioca guardi verso `yaw`. Le geometrie
  // condividono i vertici con la mappa: si crea solo l'elenco dei triangoli.
  cut(site, U, floorY) {
    const { x, z } = site, g = new THREE.Group();
    const R = { edifici_volumi: 420, fondale_edifici: 700, edifici_linee: 300, edifici_finestre: 300, terreno: 620 }, cs = Math.cos(site.yaw), sn = Math.sin(site.yaw);
    // Durante il gioco la telecamera guarda sempre dalla stessa parte: ogni
    // elenco è ordinato per angolo dalla direzione di gioco, e aim() ne disegna
    // solo l'inizio. Facciate e finestre che danno le spalle al campo si buttano.
    const ang = (px, pz) => { const dx = px - x, dz = pz - z; return Math.atan2(cs * dx + sn * dz, sn * dx - cs * dz + 8); }, B = 36;
    g.userData.fan = [];
    for (const l of this.layers) {
      const r2 = (R[l.name] || 260) ** 2, s = l.kind === 'l' ? 2 : 3, I = l.geo.index.array, P = l.geo.attributes.position.array;
      const faced = l.name === 'edifici_volumi' || l.name === 'edifici_finestre' || l.name === 'fondale_edifici', fan = Array.from({ length: B }, () => []); let n = 0;
      for (let i = 0; i < I.length; i += s) {
        const a = I[i] * 3, dx = P[a] - x, dz = P[a + 2] - z, d2 = dx * dx + dz * dz;
        if (d2 > r2 || (l.name === 'edifici_linee' && i >= this.majorLines && d2 > 36000)) continue;
        const b = I[i + 1] * 3, c = s === 3 ? I[i + 2] * 3 : b;
        if (faced && d2 > 6400) {
          const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
          const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx, ny = uz * vx - ux * vz, nl = Math.hypot(nx, ny, nz) || 1;
          if ((nx * dx + nz * dz) / nl > 0.3 * Math.sqrt(d2)) continue;
        }
        const A = ang(P[a], P[a + 2]), Q = ang(P[b], P[b + 2]), C = s === 3 ? ang(P[c], P[c + 2]) : Q;
        const lo = Math.min(A, Q, C), hi = Math.max(A, Q, C), m = lo < 0 && hi > 0 && hi - lo < Math.PI ? 0 : Math.min(Math.abs(A), Math.abs(Q), Math.abs(C));
        const f = fan[Math.min(B - 1, Math.floor(m / Math.PI * B))]; for (let j = 0; j < s; j++) f.push(I[i + j]); n += s;
      }
      if (!n) continue;
      const out = new Uint32Array(n), cum = []; let o = 0; for (const f of fan) { out.set(f, o); o += f.length; cum.push(o); }
      const geo = new THREE.BufferGeometry();
      for (const k in l.geo.attributes) geo.setAttribute(k, l.geo.attributes[k]);
      geo.setIndex(new THREE.BufferAttribute(out, 1)); g.userData.fan.push({ geo, cum });
      g.add(this.mesh(l, geo, this.material(l.name, l.kind, U, site.roof ? floorY - 0.45 : null)));
    }
    g.add(this.roads(U, (a, b) => (a - x) ** 2 + (b - z) ** 2 < 67600));
    const near = (q, a, b) => { const d = Math.hypot(q[0] - x, q[2] - z); return d > a && d < b; };
    // alberi: niente nel campo e dietro (di lì passa la telecamera); davanti alla
    // vista se ne tiene uno su quattro, così si vedono i palazzi
    const cy = Math.cos(site.yaw), sy = Math.sin(site.yaw);
    g.add(this.treeMesh(this.lights.alberi.filter((q, i) => {
      if (!near(q, 16, 270)) return false;
      const dx = q[0] - x, dz = q[2] - z, u = dx * cy + dz * sy, v = -dx * sy + dz * cy;
      if (v > 4 && v < 48 && Math.abs(u) < 26) return false;
      return !(v < 0 && v > -75 && Math.abs(u) < 14 - v * 0.62 && hash(i * 2.7) > 0.25);
    }), U));
    const lamps = this.lights.lampioni.filter((q) => near(q, 13, 240));
    if (lamps.length) {
      g.add(this.points(lamps, 0xffc98a, 1.7, 6.3, 0.85));
      const p = []; lamps.forEach((q) => p.push(q[0], q[1], q[2], q[0], q[1] + 6.2, q[2]));
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      const pl = new THREE.LineSegments(pg, new THREE.LineBasicMaterial({ color: 0x5a5290 })); pl.frustumCulled = false; pl.userData.own = true; pl.renderOrder = -24; g.add(pl);
    }
    const tr = new Traffic(this, { site, size: 1.5, lift: 0.9 });
    if (tr.cars.length) { g.add(tr.points); g.userData.traffic = tr; }
    // origine sul campo, rotazione attorno alla verticale
    const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
    g.rotation.y = site.yaw;
    g.position.set(-(x * c + z * s), floorY - site.y, -(-x * s + z * c));
    return g;
  }

  // half = metà dell'angolo inquadrato (radianti), oppure 0 per disegnare tutto
  aim(g, half) {
    const F = g.userData.fan, k = half ? Math.min(35, Math.ceil(half / Math.PI * 36)) : 35;
    if (g.userData.k === k) return; g.userData.k = k;
    for (const f of F) f.geo.setDrawRange(0, f.cum[k]);
  }

  // libera un ritaglio senza toccare i vertici condivisi con la mappa
  dispose(g) {
    g.traverse((o) => {
      if (!o.geometry) return;
      if (!o.userData.own) for (const k of Object.keys(o.geometry.attributes)) o.geometry.deleteAttribute(k);
      o.geometry.dispose(); o.material.dispose();
    });
  }
}

// ------------------------------------------------------------------ traffico
// Luci che scorrono sulle strade vere, e il treno sulla Firenze-Roma. Con
// `site` solo le strade attorno a un campo (mai quelle che ci passano sotto).
export class Traffic {
  constructor(world, { site = null, size = 5, lift = 1.8, inside = false } = {}) {
    const near = (P) => { if (inside) { const q = P[P.length >> 1]; return world.inside(q[0], q[2]) > 0.3; } if (!site) return true; let m = 1e9; for (const q of P) m = Math.min(m, Math.hypot(q[0] - site.x, q[2] - site.z)); return m > 17 && m < 240; };
    const path = (P) => { const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2])); return { P, L, len: L[L.length - 1] }; };
    const roads = world.streets.filter((s) => (s.tipo === 'principale' || s.tipo === 'secondaria') && s.punti.length > 1 && near(s.punti))
      .map((s) => ({ ...path(s.punti), one: s.senso_unico, main: s.tipo === 'principale' })).filter((r) => r.len > 30);
    const total = roads.reduce((a, r) => a + r.len * (r.main ? 2 : 1), 0), N = Math.min(320, Math.round(total / 45));
    this.cars = []; this.lift = lift;
    for (let i = 0; i < N; i++) {
      let t = hash(i * 3.1) * total, r = roads[0];
      for (const q of roads) { const w = q.len * (q.main ? 2 : 1); if (t < w) { r = q; break; } t -= w; }
      this.cars.push({ r, s: hash(i * 5.3) * r.len, v: (r.main ? 13 : 8) + hash(i) * 5, dir: r.one ? 1 : (hash(i * 7.7) < 0.5 ? 1 : -1) });
    }
    const rail = world.streets.filter((s) => s.nome === 'Ferrovia Firenze-Roma' && s.punti.length > 1).sort((a, b) => b.punti.length - a.punti.length)[0];
    if (rail && near(rail.punti)) { const r = path(rail.punti), step = site ? 1.3 : 6.5; for (let k = 0; k < (site ? 2 : 1); k++) for (let i = 0; i < (site ? 96 : 26); i++) if (!site || i % 12 !== 11) this.cars.push({ r, s: (i * step + k * r.len / 2) % r.len, v: 24, dir: 1, train: true }); }
    const M = this.cars.length, col = new Float32Array(M * 3);
    this.cars.forEach((c, i) => { col.set(c.train ? (site ? [0.9, 0.5, 0.16] : [0.75, 1, 1]) : c.dir > 0 ? [1, 0.95, 0.85] : [1, 0.18, 0.3], i * 3); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size, map: world.glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false; this.points.userData.own = true;
    this.move(0);
  }

  move(dt) {
    const a = this.points.geometry.attributes.position.array;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i], r = c.r;
      c.s += c.v * dt * c.dir;
      if (c.s > r.len) c.s -= r.len; else if (c.s < 0) c.s += r.len;
      let lo = 0, hi = r.L.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.L[m] <= c.s) lo = m; else hi = m; }
      const k = (c.s - r.L[lo]) / ((r.L[hi] - r.L[lo]) || 1), A = r.P[lo], B = r.P[hi];
      a[i * 3] = A[0] + (B[0] - A[0]) * k; a[i * 3 + 1] = A[1] + (B[1] - A[1]) * k + this.lift + (c.train ? 1.4 : 0); a[i * 3 + 2] = A[2] + (B[2] - A[2]) * k;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}
