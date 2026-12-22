// Serpentara Smash — mappa 3D neon del quartiere: menu, carriera e album.
// Il modello lo prepara world.js; qui ci sono camera, comandi, luoghi, segnali
// da raccogliere (le figurine dell'album) ed etichette.

import * as THREE from './vendor/three.module.min.js';
import { LineSegments2 } from './vendor/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from './vendor/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from './vendor/addons/lines/LineMaterial.js';
import { World, ZONES, ZCOL, hash } from './world.js';
import { PLACES } from './places.js';
import { cardById, cardPos } from './album.js';
import * as Pr from './progress.js';

const BOUNDS = { x0: -760, x1: 860, z0: -760, z1: 760 };
const DMIN = 110, DMAX = 1700, PMIN = 0.3, PMAX = 1.35, FOG_D = 0.00055;
const clamp = THREE.MathUtils.clamp;
const ZNAME = { S1: 'SERPENTARA 1', S2: 'SERPENTARA 2' };
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function inPoly(x, z, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
}

export class Hub {
  // R: il Renderer del gioco (stesso WebGL, stesso compositore con il bloom)
  constructor(R, on = {}) {
    this.R = R; this.on = on;
    this.ready = false; this.visible = false; this.active = false;
    this.world = new World();
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05040f);
    this.scene.fog = new THREE.FogExp2(0x0c0726, FOG_D);
    this.camera = new THREE.PerspectiveCamera(40, 1, 10, 8000);
    this.U = this.world.uniforms(FOG_D, 1);
    this.cam = { tx: -40, tz: -120, ty: 55, dist: 1300, yaw: 0.6, pitch: 0.62, vx: 0, vz: 0 };
    this.keys = new Set();
    this.tmp = new THREE.Vector3(); this.size = new THREE.Vector2();
  }

  // Carica e prepara la mappa. progress(0..1) mentre scarica.
  async load(progress) {
    await this.world.load(progress);
    this.zones = this.world.zones; this.complexes = this.world.complexes;
    this.model = this.world.full(this.U);
    this.scene.add(this.model);
    this.scene.add(this.world.points(this.world.lights.lampioni, 0xffc98a, 2.8, 6, 0.85));
    this.scene.add(this.world.points(this.world.lights.fermate, 0x2ef2ff, 6, 4, 1));
    this.buildSky();
    this.buildTraffic(this.world.streets);
    this.buildZones();
    this.buildPlaces();
    this.buildSignals();
    this.buildUI();
    this.place(0);
    // shader pronti prima di mostrarla: niente scatto quando compare
    const r = this.R.r, prev = r.getRenderTarget();
    try { r.setRenderTarget(this.R.composer.readBuffer); if (r.compileAsync) await Promise.race([r.compileAsync(this.scene, this.camera), new Promise((s) => setTimeout(s, 4000))]); } catch (e) { /* si compila al primo uso */ }
    r.setRenderTarget(prev);
    this.ready = true;
  }

  heightAt(x, z) { return this.world.heightAt(x, z); }

  buildSky() {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x020110) }, hor: { value: new THREE.Color(0x1d0b40) }, glow: { value: new THREE.Color(0x6a1f7a) } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 top, hor, glow; varying vec3 d;
        void main(){ float h = d.y; vec3 c = mix(hor, top, smoothstep(-0.05, 0.45, h)); c += glow * exp(-abs(h) * 14.0) * 0.45; gl_FragColor = vec4(c, 1.0); }`,
    }));
    dome.renderOrder = -1; this.scene.add(dome);
    const n = 1200, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = hash(i) * Math.PI * 2, y = 0.1 + hash(i + 999) * 0.85, r = Math.sqrt(1 - y * y);
      p.set([Math.cos(a) * r * 6500, y * 6500, Math.sin(a) * r * 6500], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.4, sizeAttenuation: false, color: 0x8f86c8, fog: false })));
  }

  // luci del traffico che scorrono sulle strade vere
  buildTraffic(strade) {
    const roads = strade.filter((s) => (s.tipo === 'principale' || s.tipo === 'secondaria') && s.punti.length > 1).map((s) => {
      const P = s.punti, L = [0];
      for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
      return { P, L, len: L[L.length - 1], one: s.senso_unico, main: s.tipo === 'principale' };
    }).filter((r) => r.len > 30);
    const total = roads.reduce((a, r) => a + r.len * (r.main ? 2 : 1), 0);
    const N = Math.min(320, Math.round(total / 45));
    this.cars = [];
    for (let i = 0; i < N; i++) {
      let t = hash(i * 3.1) * total, r = roads[0];
      for (const q of roads) { const w = q.len * (q.main ? 2 : 1); if (t < w) { r = q; break; } t -= w; }
      const dir = r.one ? 1 : (hash(i * 7.7) < 0.5 ? 1 : -1);
      this.cars.push({ r, s: hash(i * 5.3) * r.len, v: (r.main ? 13 : 8) + hash(i) * 5, dir });
    }
    // il treno: una fila di luci sulla ferrovia Firenze-Roma
    const rail = strade.filter((s) => s.nome === 'Ferrovia Firenze-Roma' && s.punti.length > 1).sort((a, b) => b.punti.length - a.punti.length)[0];
    if (rail) {
      const P = rail.punti, L = [0];
      for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
      const r = { P, L, len: L[L.length - 1] };
      for (let i = 0; i < 26; i++) this.cars.push({ r, s: i * 6.5, v: 24, dir: 1, train: true });
    }
    const M = this.cars.length, pos = new Float32Array(M * 3), col = new Float32Array(M * 3);
    this.cars.forEach((c, i) => { col.set(c.train ? [0.75, 1, 1] : c.dir > 0 ? [1, 0.95, 0.85] : [1, 0.18, 0.3], i * 3); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.traffic = new THREE.Points(g, new THREE.PointsMaterial({ size: 5, map: this.world.glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.traffic.frustumCulled = false;
    this.scene.add(this.traffic);
  }

  moveTraffic(dt) {
    const a = this.traffic.geometry.attributes.position.array;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i], r = c.r;
      c.s += c.v * dt * c.dir;
      if (c.s > r.len) c.s -= r.len; else if (c.s < 0) c.s += r.len;
      let lo = 0, hi = r.L.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.L[m] <= c.s) lo = m; else hi = m; }
      const k = (c.s - r.L[lo]) / ((r.L[hi] - r.L[lo]) || 1), A = r.P[lo], B = r.P[hi];
      a[i * 3] = A[0] + (B[0] - A[0]) * k; a[i * 3 + 1] = A[1] + (B[1] - A[1]) * k + 1.8; a[i * 3 + 2] = A[2] + (B[2] - A[2]) * k;
    }
    this.traffic.geometry.attributes.position.needsUpdate = true;
  }

  // confini di Serpentara 1 (magenta) e 2 (ciano), tratteggiati
  buildZones() {
    const pos = [], col = [];
    this.zones.forEach((z) => {
      const c = new THREE.Color(ZCOL[ZONES[z.id] ?? 2]).multiplyScalar(1.3), lift = z.id === 'S2' ? 4 : 3;
      const P = z.contorno, pts = [];
      for (let i = 0; i < P.length; i++) {
        const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 12));
        for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, zz = az + (bz - az) * k / n; pts.push([x, this.heightAt(x, zz) + lift, zz]); }
      }
      for (let i = 0; i < pts.length; i += 2) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        pos.push(...a, ...b); col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
    });
    const g = new LineSegmentsGeometry(); g.setPositions(pos); g.setColors(col);
    this.zoneMat = new LineMaterial({ vertexColors: true, linewidth: 2.4, transparent: true, depthWrite: false });
    const l = new LineSegments2(g, this.zoneMat); l.frustumCulled = false; this.scene.add(l);
  }

  beamMat() {
    return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { c: { value: new THREE.Color() } },
      vertexShader: 'varying float v; void main(){ v = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 c; varying float v; void main(){ gl_FragColor = vec4(c * pow(1.0 - v, 2.2) * 0.75, 1.0); }' });
  }

  // ------------------------------------------------------------ luoghi
  buildPlaces() {
    this.places = PLACES.map((p, i) => ({ i, p, x: p.court.x, z: p.court.z, y: this.heightAt(p.court.x, p.court.z) }));
    const ringG = new THREE.RingGeometry(15, 18, 64), ring2G = new THREE.RingGeometry(27, 28.2, 64);
    const beamG = new THREE.CylinderGeometry(4.5, 4.5, 1, 24, 1, true), gemG = new THREE.OctahedronGeometry(8, 0);
    for (const pl of this.places) {
      const g = new THREE.Group(); g.position.set(pl.x, pl.y, pl.z);
      const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); g.add(m); return m; };
      const basic = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      pl.ring = add(ringG, basic()); pl.ring.rotation.x = -Math.PI / 2; pl.ring.position.y = 2;
      pl.ring2 = add(ring2G, basic()); pl.ring2.rotation.x = -Math.PI / 2; pl.ring2.position.y = 2;
      pl.beam = add(beamG, this.beamMat());
      pl.gem = add(gemG, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      this.scene.add(g); pl.g = g;
    }
  }

  // colori e altezze dei segnali secondo i progressi
  refresh() {
    if (!this.places) return;
    for (const pl of this.places) {
      pl.state = Pr.placeState(pl.i);
      const col = new THREE.Color(pl.state === 'won' ? 0xb8ff3c : pl.state === 'open' ? 0x2ef2ff : 0xff3dcb).multiplyScalar(pl.state === 'locked' ? 0.4 : 1.2);
      pl.ring.material.color.copy(col); pl.ring2.material.color.copy(col).multiplyScalar(0.6);
      pl.beam.material.uniforms.c.value.copy(col);
      pl.gem.material.color.copy(col).multiplyScalar(1.3);
      const h = pl.state === 'locked' ? 55 : pl.i === PLACES.length - 1 ? 170 : 110;
      pl.beam.scale.y = h; pl.beam.position.y = h / 2; pl.gem.position.y = h + 12; pl.top = h + 30;
    }
    this.syncSignals();
    if (this.sel && !this.ui.card.hidden) this.showCard(this.sel);
  }

  // ------------------------------------------------------------ segnali (figurine)
  buildSignals() {
    this.signals = new Map();
    const c = document.createElement('canvas'); c.width = 96; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#0b0726'; g.fillRect(4, 4, 88, 120);
    g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.strokeRect(5, 5, 86, 118);
    g.strokeStyle = '#ffd98a'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(26, 96); g.bezierCurveTo(74, 96, 76, 70, 48, 66); g.bezierCurveTo(20, 62, 24, 34, 66, 34); g.stroke();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(68, 34, 8, 0, 7); g.fill();
    this.cardTex = new THREE.CanvasTexture(c); this.cardTex.colorSpace = THREE.SRGBColorSpace;
    this.bursts = [];
  }

  syncSignals() {
    const want = new Set(Pr.state.signals);
    for (const [id, s] of this.signals) if (!want.has(id)) { this.scene.remove(s.g); this.signals.delete(id); }
    for (const id of want) {
      if (this.signals.has(id)) continue;
      const card = cardById(id), pos = card && cardPos(card, this.world);
      if (!pos) continue;
      const g = new THREE.Group(); g.position.set(pos[0], pos[1], pos[2]);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.cardTex, color: 0xffffff, transparent: true, fog: false }));
      sp.scale.set(13.5, 18, 1); g.add(sp);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.world.glow, color: new THREE.Color(0xffc46a).multiplyScalar(0.42), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      gl.scale.set(46, 46, 1); g.add(gl);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1, 10, 1, true), this.beamMat());
      beam.material.uniforms.c.value.set(0xffc46a); g.add(beam);
      this.scene.add(g);
      this.signals.set(id, { id, card, g, sp, gl, beam, x: pos[0], y: pos[1], z: pos[2], lift: pos[3] || 34 });
    }
    if (this.ui) { const n = this.signals.size; $('hubRadar').hidden = !n; $('hubRadarN').textContent = n; }
  }

  collect(s) {
    this.burst(s.x, s.y + s.lift, s.z);
    this.scene.remove(s.g); this.signals.delete(s.id);
    const res = Pr.collectCard(s.id);
    this.syncSignals();
    if (this.on.card) this.on.card(s.card, res);
  }

  burst(x, y, z) {
    const N = 70, p = new Float32Array(N * 3), v = [];
    for (let i = 0; i < N; i++) { p.set([x, y, z], i * 3); const a = Math.random() * 6.28, u = Math.random() * 2 - 1, k = Math.sqrt(1 - u * u), s = 14 + Math.random() * 26; v.push([Math.cos(a) * k * s, u * s + 10, Math.sin(a) * k * s]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 6, map: this.world.glow, color: 0xffd08a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    m.frustumCulled = false; this.scene.add(m);
    this.bursts.push({ m, v, t: 0 });
  }

  // vola al segnale più vicino al centro della vista
  radar() {
    let best = null, bd = 1e9;
    for (const s of this.signals.values()) { const d = Math.hypot(s.x - this.cam.tx, s.z - this.cam.tz) + (s.id === this.lastRadar ? 5000 : 0); if (d < bd) { bd = d; best = s; } }
    if (!best) return;
    this.lastRadar = best.id;
    this.select(null);
    this.fly = { x: best.x, z: best.z, dist: 260 };
  }

  // ------------------------------------------------------------ interfaccia
  buildUI() {
    this.ui = { root: $('hubUI'), labels: $('hubLabels'), card: $('hubCard') };
    const L = this.ui.labels; L.innerHTML = '';
    this.labels = [];
    for (const pl of this.places) {
      const el = document.createElement('div'); el.className = 'hlabel place'; L.appendChild(el);
      this.labels.push({ el, kind: 'place', pl, pr: 0 });
    }
    for (const c of this.complexes.filter((q) => q.real)) {
      const el = document.createElement('div'); el.className = 'hlabel cx';
      el.textContent = c.nome_quartiere || c.nome.replace(/ \(.*\)$/, '').split(' di ').pop().split(' e Via ')[0];
      L.appendChild(el);
      this.labels.push({ el, kind: 'cx', c, x: c.baricentro[0], y: c.baricentro[1] + Math.min(46, c.altezza_max + 6), z: c.baricentro[2], pr: 1, w: 0 });
    }
    this.bindInput();
    $('hubBack').addEventListener('click', () => this.on.back && this.on.back());
    $('hubPlay').addEventListener('click', () => { const pl = this.sel && this.sel.pl; if (pl && pl.state !== 'locked' && this.on.play) this.on.play(pl.i); });
    $('hubMini').addEventListener('click', () => { const pl = this.sel && this.sel.pl; if (pl && pl.state !== 'locked' && this.on.challenge) this.on.challenge(pl.i); });
    $('hubClose').addEventListener('click', () => this.select(null));
    $('hubRadar').addEventListener('click', () => this.radar());
  }

  labelHtml(pl) {
    const st = Pr.placeStars(pl.i);
    return `<b>${esc(pl.p.name.toUpperCase())}</b><span>${pl.state === 'locked' ? 'BLOCCATO' : '★'.repeat(st) + '<i>' + '★'.repeat(6 - st) + '</i>'}</span>`;
  }

  // Etichette: prima i luoghi (dal più vicino), poi i complessi. Un luogo che ne
  // copre un altro sale di una riga; un complesso coperto si nasconde.
  renderLabels() {
    const W = innerWidth, H = innerHeight, v = this.tmp, d = this.cam.dist;
    // zone già occupate: titolo e legenda, pulsante dei segnali
    const used = [{ x: 165, y: W < 700 ? 88 : 125, w: 330, h: 130 }, { x: W - 90, y: 62, w: 180, h: 70 }];
    const cxOn = d < (W < 700 ? 420 : 640);
    for (const L of this.labels) {
      L.show = this.active && !(L.kind === 'cx' && !cxOn);
      if (L.kind === 'place') {
        const key = L.pl.state + Pr.placeStars(L.pl.i);
        if (L.key !== key) { L.key = key; L.el.className = 'hlabel place ' + L.pl.state; L.el.innerHTML = this.labelHtml(L.pl); L.w = 0; }
        v.set(L.pl.x, L.pl.y + L.pl.top, L.pl.z);
      } else v.set(L.x, L.y, L.z);
      if (!L.show) continue;
      v.project(this.camera);
      L.show = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      L.sx = (v.x + 1) / 2 * W; L.sy = (1 - v.y) / 2 * H; L.sz = v.z;
    }
    const order = this.labels.filter((L) => L.show).sort((a, b) => a.pr - b.pr || a.sz - b.sz);
    for (const L of order) {
      if (!L.w) { L.el.style.display = ''; L.shown = true; L.w = L.el.offsetWidth || 120; L.h = L.el.offsetHeight || 20; }
      const hit = (y) => used.find((u) => Math.abs(u.x - L.sx) < (u.w + L.w) / 2 + 4 && y - L.h < u.y && y > u.y - u.h);
      let y = L.sy, u;
      if (L.kind === 'place') { for (let k = 0; k < 4 && (u = hit(y)); k++) y = u.y - u.h - 5; if (y - L.h < 0) { L.show = false; continue; } }
      else if (hit(y)) { L.show = false; continue; }
      used.push({ x: L.sx, y, w: L.w, h: L.h });
      L.el.style.transform = `translate(${L.sx.toFixed(1)}px, ${y.toFixed(1)}px)`;
      L.el.classList.toggle('sel', !!this.sel && (L.kind === 'place' ? this.sel.pl === L.pl : this.sel.c === L.c));
    }
    for (const L of this.labels) if (L.shown !== L.show) { L.shown = L.show; L.el.style.display = L.show ? '' : 'none'; }
  }

  select(s) {
    this.sel = s;
    this.U.sel.value = s && s.c ? s.c.group : 0;
    if (!s) { this.ui.card.hidden = true; return; }
    this.showCard(s);
    // la camera va verso il luogo scelto
    const p = s.pl || { x: s.c.baricentro[0], z: s.c.baricentro[2] };
    this.fly = { x: p.x, z: p.z, dist: Math.min(this.cam.dist, 420) };
  }

  showCard(s) {
    const card = this.ui.card; card.hidden = false;
    if (s.pl) {
      const p = s.pl.p, t = p.champ, st = Pr.champStars(s.pl.i), ch = Pr.challengeStars(s.pl.i), locked = s.pl.state === 'locked', best = Pr.challengeBest(s.pl.i);
      const row = (n) => '★'.repeat(n) + '<i>' + '★'.repeat(3 - n) + '</i>';
      card.className = 'hcard ' + s.pl.state;
      $('hubKicker').textContent = `LUOGO ${s.pl.i + 1} / ${PLACES.length} · ${ZNAME[p.zona] || 'CONFINE OVEST'}`;
      $('hubTitle').textContent = p.name.toUpperCase();
      $('hubText').innerHTML = `<span class="fact">${esc(p.fact)}</span>`
        + `<span class="duo"><span><b>${esc(t.name)}</b> · ${esc(t.title)}<small>${esc(t.desc)}</small><em class="stars">${row(st)}</em></span>`
        + `<span><b>${esc(p.game.name)}</b><small>${esc(p.game.desc)}${best ? ` Record: ${best}.` : ''}</small><em class="stars">${row(ch)}</em></span></span>`
        + (locked ? `<em class="lock">Batti ${esc(PLACES[s.pl.i - 1].champ.name)} (${esc(PLACES[s.pl.i - 1].name)}) per sbloccare questo luogo.</em>` : '');
      $('hubPlay').hidden = $('hubMini').hidden = locked;
      $('hubPlay').textContent = st ? 'Rigioca' : 'Sfida ' + t.name;
    } else {
      const c = s.c;
      card.className = 'hcard cx';
      $('hubKicker').textContent = `PALAZZI · ${ZNAME[c.zona] || ''}`;
      $('hubTitle').textContent = (c.nome_quartiere || c.nome.replace(/ \(.*\)$/, '')).toUpperCase();
      const d = c.descrizione && !c.nome.startsWith(c.descrizione.replace(/\.$/, '')) ? c.descrizione.replace(/ \(reference[^)]*\)/, '') : '';
      $('hubText').innerHTML = `<span class="fact">${c.edifici === 1 ? 'Un edificio' : c.edifici + ' corpi di fabbrica'}, fino a ${c.piani_max} piani (${Math.round(c.altezza_max)} m). ${esc(d)}</span>`;
      $('hubPlay').hidden = $('hubMini').hidden = true;
    }
  }

  ground(px, py) {
    const ray = this.ray || (this.ray = new THREE.Raycaster());
    ray.setFromCamera({ x: px / innerWidth * 2 - 1, y: -(py / innerHeight) * 2 + 1 }, this.camera);
    let y = 55; const hit = new THREE.Vector3(), pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    for (let k = 0; k < 3; k++) { pl.constant = -y; if (!ray.ray.intersectPlane(pl, hit)) return null; y = this.heightAt(hit.x, hit.z) + 8; }
    return hit;
  }

  pick(px, py) {
    const v = this.tmp;
    const near = (x, y, z) => { v.set(x, y, z).project(this.camera); return v.z > 1 ? 1e9 : Math.hypot((v.x + 1) / 2 * innerWidth - px, (1 - v.y) / 2 * innerHeight - py); };
    // segnali prima di tutto: si raccolgono con un tocco
    let sig = null, sd = 44;
    for (const s of this.signals.values()) { const d = Math.min(near(s.x, s.y + s.lift, s.z), near(s.x, s.y + s.lift * 0.5, s.z) + 8); if (d < sd) { sd = d; sig = s; } }
    let best = null, bd = 44;
    for (const pl of this.places) for (const h of [pl.top + 10, pl.top - 18, pl.top * 0.45, 4]) { const d = near(pl.x, pl.y + h, pl.z); if (d < bd) { bd = d; best = pl; } }
    if (sig && sd <= bd + 6) { this.collect(sig); return; }
    if (best) { this.select({ pl: best }); return; }
    const hit = this.ground(px, py);
    const c = hit && this.complexes.find((q) => q.real && inPoly(hit.x, hit.z, q.contorno));
    this.select(c ? { c } : null);
  }

  bindInput() {
    const el = this.R.canvas, C = this.cam, ptrs = new Map();
    let mode = null, start = null, last = 0, moved = 0;
    const pan = (dx, dy) => {
      const s = C.dist * 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / innerHeight;
      const cy = Math.cos(C.yaw), sy = Math.sin(C.yaw), k = 1 / Math.max(0.5, Math.sin(C.pitch));
      const mx = -dx * s * cy - dy * s * k * sy, mz = dx * s * sy - dy * s * k * cy;
      C.tx += mx; C.tz += mz; return [mx, mz];
    };
    this.pan = pan;
    const two = () => { const [a, b] = [...ptrs.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), y: (a.y + b.y) / 2 }; };
    // zoom verso il punto sotto il puntatore
    const zoom = (k, px, py) => {
      const d0 = C.dist, g = px === undefined ? null : this.ground(px, py);
      C.dist = clamp(d0 * k, DMIN, DMAX);
      if (g) { const f = 1 - C.dist / d0; C.tx += (g.x - C.tx) * f; C.tz += (g.z - C.tz) * f; }
    };
    this.zoom = zoom;
    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* puntatore già rilasciato */ }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.fly = null; C.vx = C.vz = 0;
      if (ptrs.size === 1) { mode = e.button === 2 || e.ctrlKey || e.shiftKey ? 'rot' : 'pan'; start = { t: performance.now() }; moved = 0; }
      else if (ptrs.size === 2) { mode = 'two'; start = { ...two(), dist: C.dist, yaw: C.yaw, pitch: C.pitch }; moved = 99; }
      last = performance.now();
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.active || !ptrs.has(e.pointerId)) return;
      const p = ptrs.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      const now = performance.now(), dt = Math.max(4, now - last) / 1000; last = now;
      if (mode === 'pan') { const [mx, mz] = pan(dx, dy), q = C.dist * 3; C.vx = clamp(mx / dt, -q, q); C.vz = clamp(mz / dt, -q, q); }
      else if (mode === 'rot') { C.yaw -= dx * 0.005; C.pitch = clamp(C.pitch + dy * 0.004, PMIN, PMAX); }
      else if (mode === 'two' && ptrs.size === 2) {
        const t = two();
        let da = t.a - start.a; if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
        C.dist = clamp(start.dist * start.d / Math.max(20, t.d), DMIN, DMAX);
        C.yaw = start.yaw - da;
        C.pitch = clamp(start.pitch + (t.y - start.y) * 0.004, PMIN, PMAX);
      }
    });
    const up = (e, cancel) => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (!cancel && this.active && mode === 'pan' && !ptrs.size && moved < 8 && performance.now() - start.t < 450) { C.vx = C.vz = 0; this.pick(e.clientX, e.clientY); }
      if (performance.now() - last > 80) C.vx = C.vz = 0;
      if (!ptrs.size) mode = null; else if (ptrs.size === 1) { mode = 'pan'; moved = 99; }
    };
    el.addEventListener('pointerup', (e) => up(e)); el.addEventListener('pointercancel', (e) => up(e, true));
    this.dropPointers = () => { ptrs.clear(); mode = null; };
    el.addEventListener('wheel', (e) => {
      if (!this.active) return;
      e.preventDefault(); this.fly = null;
      zoom(Math.exp(clamp(e.deltaY * (e.deltaMode === 1 ? 24 : 1), -240, 240) * (e.ctrlKey ? 0.008 : 0.0012)), e.clientX, e.clientY);
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => { if (this.active) e.preventDefault(); });
    const MOVE = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', KeyQ: 'q', KeyE: 'e', Equal: '+', NumpadAdd: '+', BracketRight: '+', Minus: '-', NumpadSubtract: '-', Slash: '-' };
    window.addEventListener('keydown', (e) => {
      if (!this.active || this.locked || e.metaKey || e.ctrlKey) return;
      if (e.code === 'Escape') { if (this.sel) this.select(null); else if (this.on.back) this.on.back(); return; }
      if (e.code === 'KeyR' && !e.repeat) { this.radar(); return; }
      const k = MOVE[e.code]; if (k) { this.keys.add(k); this.fly = null; if (e.code.startsWith('Arrow')) e.preventDefault(); }
    });
    window.addEventListener('keyup', (e) => { const k = MOVE[e.code]; if (k) this.keys.delete(k); });
    window.addEventListener('blur', () => { this.keys.clear(); this.dropPointers(); });
  }

  // mappa navigabile (true) o solo sfondo che gira piano (false)
  setActive(on) {
    this.active = on;
    this.ui.root.hidden = !on;
    this.keys.clear(); this.dropPointers(); this.fly = null; this.cam.vx = this.cam.vz = 0;
    if (!on) this.select(null);
    else { this.refresh(); for (const L of this.labels) L.w = 0; }
    document.body.classList.toggle('hub', on);
  }

  // inquadra un luogo della carriera (dopo una partita, o il prossimo da battere)
  focus(i, card = true) {
    const pl = this.places[i]; if (!pl) return;
    this.cam.dist = Math.min(this.cam.dist, 700);
    if (card) this.select({ pl }); else this.fly = { x: pl.x, z: pl.z, dist: 520 };
  }

  // camera dallo stato (tx, tz, dist, yaw, pitch); non entra mai nel terreno
  place(dt) {
    const C = this.cam, cam = this.camera;
    C.tx = clamp(C.tx, BOUNDS.x0, BOUNDS.x1); C.tz = clamp(C.tz, BOUNDS.z0, BOUNDS.z1);
    const g = this.heightAt(C.tx, C.tz); C.ty += (g - C.ty) * (dt ? Math.min(1, dt * 4) : 1);
    const cp = Math.cos(C.pitch), x = C.tx + Math.sin(C.yaw) * cp * C.dist, z = C.tz + Math.cos(C.yaw) * cp * C.dist;
    const y = Math.max(C.ty + Math.sin(C.pitch) * C.dist, this.heightAt(clamp(x, -1000, 1000), clamp(z, -900, 900)) + 12);
    cam.position.set(x, y, z); cam.lookAt(C.tx, C.ty, C.tz);
    cam.near = clamp(C.dist * 0.04, 3, 60); cam.far = C.dist * 4 + 7500;
    this.R.r.getDrawingBufferSize(this.size);
    cam.aspect = this.size.x / this.size.y; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }

  // Foto 3D di un punto del quartiere, per le figurine dell'album.
  photo([x, y, z, lift], card) {
    const W = 300, H = 190, r = this.R.r, rt = this.photoRT || (this.photoRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
    const cam = this.photoCam || (this.photoCam = new THREE.PerspectiveCamera(42, W / H, 4, 6000));
    let h = 0; for (const ch of card.id) h = (h * 31 + ch.charCodeAt(0)) % 997;
    const big = !!card.cx || card.id === 'l-labia', d = big ? 210 : 125, a = h / 997 * Math.PI * 2, up = big ? 95 : 62;
    const cx = x + Math.sin(a) * d, cz = z + Math.cos(a) * d;
    cam.position.set(cx, Math.max(y + up, this.heightAt(clamp(cx, -1000, 1000), clamp(cz, -900, 900)) + 45), cz); cam.lookAt(x, y + Math.min(12, lift * 0.3), z);
    const hide = [...this.places.map((p) => p.g), ...[...this.signals.values()].map((q) => q.g)], vis = hide.map((o) => o.visible);
    hide.forEach((o) => { o.visible = false; });
    const sel = this.U.sel.value; this.U.sel.value = card.cx ? this.complexes.find((c) => c.id === card.cx).group : 0;
    this.zoneMat.resolution.set(W, H);
    const prev = r.getRenderTarget(); r.setRenderTarget(rt); r.clear(); r.render(this.scene, cam);
    const px = new Uint16Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(prev);
    hide.forEach((o, i) => { o.visible = vis[i]; }); this.U.sel.value = sel;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), im = g.createImageData(W, H), f = THREE.DataUtils.fromHalfFloat;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const s = ((H - 1 - j) * W + i) * 4, q = (j * W + i) * 4;
      for (let k = 0; k < 3; k++) im.data[q + k] = 255 * Math.pow(1 - Math.exp(-f(px[s + k]) * 1.9), 1 / 2.2);
      im.data[q + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return c.toDataURL('image/jpeg', 0.85);
  }

  // ------------------------------------------------------------ fotogramma
  frame(dt) {
    const C = this.cam, K = this.keys;
    this.U.time.value += dt;
    if (!this.active) {
      C.yaw += dt * 0.035; const k = Math.min(1, dt);
      C.dist += (1250 - C.dist) * k; C.pitch += (0.62 - C.pitch) * k; C.tx += (-40 - C.tx) * k * 0.5; C.tz += (-120 - C.tz) * k * 0.5;
    } else {
      if (this.fly) {
        const k = 1 - Math.exp(-dt * 3.2), f = this.fly;
        C.tx += (f.x - C.tx) * k; C.tz += (f.z - C.tz) * k; C.dist += (f.dist - C.dist) * k;
        if (Math.hypot(f.x - C.tx, f.z - C.tz) < 1.5 && Math.abs(f.dist - C.dist) < 3) this.fly = null;
      }
      if (C.vx || C.vz) { C.tx += C.vx * dt; C.tz += C.vz * dt; const f = Math.exp(-dt * 4.5); C.vx *= f; C.vz *= f; if (Math.hypot(C.vx, C.vz) < 2) C.vx = C.vz = 0; }
      if (K.size) {
        const s = 620 * dt;
        this.pan((K.has('l') ? s : 0) - (K.has('r') ? s : 0), (K.has('u') ? s : 0) - (K.has('d') ? s : 0));
        if (K.has('q')) C.yaw += dt * 1.4; if (K.has('e')) C.yaw -= dt * 1.4;
        if (K.has('+')) this.zoom(Math.exp(-dt * 1.6)); if (K.has('-')) this.zoom(Math.exp(dt * 1.6));
      }
    }
    this.place(dt);
    this.zoneMat.resolution.set(this.size.x, this.size.y);
    this.moveTraffic(dt);
    const t = this.U.time.value;
    for (const pl of this.places) {
      pl.gem.rotation.y = t * 1.2 + pl.i; pl.gem.scale.setScalar(clamp(C.dist / 700, 0.35, 1.2));
      const seld = this.sel && this.sel.pl === pl;
      pl.ring.scale.setScalar((seld ? 1.3 : 1) * (1 + 0.05 * Math.sin(t * 3 + pl.i)));
      pl.ring2.scale.setScalar(seld ? 1.2 + 0.15 * Math.sin(t * 4) : 1);
    }
    // i segnali mantengono una dimensione leggibile anche da lontano
    const k = clamp(C.dist / 420, 0.55, 2.6);
    for (const s of this.signals.values()) {
      const y = s.lift + Math.sin(t * 2 + s.x) * 2;
      s.sp.position.y = s.gl.position.y = y; s.sp.scale.set(13.5 * k * Math.max(0.15, Math.abs(Math.cos(t * 1.1 + s.z))), 18 * k, 1);
      s.gl.scale.setScalar(38 * k * (1 + 0.1 * Math.sin(t * 5))); s.beam.scale.set(k, y, k); s.beam.position.y = y / 2;
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i], a = b.m.geometry.attributes.position.array; b.t += dt;
      b.v.forEach((q, j) => { q[1] -= 30 * dt; a[j * 3] += q[0] * dt; a[j * 3 + 1] += q[1] * dt; a[j * 3 + 2] += q[2] * dt; });
      b.m.geometry.attributes.position.needsUpdate = true; b.m.material.opacity = Math.max(0, 1 - b.t / 1.4);
      if (b.t > 1.4) { this.scene.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); this.bursts.splice(i, 1); }
    }
    if (this.active) this.renderLabels();
    // si disegna con il compositore del gioco (stesso bloom), cambiando scena e camera
    const rp = this.R.composer.passes[0], sc = rp.scene, cam = rp.camera;
    rp.scene = this.scene; rp.camera = this.camera;
    this.R.bloom.strength = 0.5;
    this.R.composer.render();
    rp.scene = sc; rp.camera = cam;
  }
}
