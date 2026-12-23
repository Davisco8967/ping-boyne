// Serpentara Smash — codice QR (modalità byte, correzione M, versioni 1-9),
// disegnato come SVG. Serve per collegare il telefono all'account.

// per versione: [blocchi, dati per blocco, blocchi lunghi, correzione]
const SPEC = [null, [1, 16, 0, 10], [1, 28, 0, 16], [1, 44, 0, 26], [2, 32, 0, 18], [2, 43, 0, 24], [4, 27, 0, 16], [4, 31, 0, 18], [2, 38, 2, 22], [3, 36, 2, 22]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];
const EXP = new Uint8Array(512), LOG = new Uint8Array(256); for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function ecc(data, n) {
  let g = [1]; for (let i = 0; i < n; i++) { const h = Array(g.length + 1).fill(0); g.forEach((c, k) => { h[k] ^= c; h[k + 1] ^= mul(c, EXP[i]); }); g = h; }
  const r = [...data, ...Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const c = r[i]; if (c) for (let k = 0; k < g.length; k++) r[i + k] ^= mul(g[k], c); } return r.slice(data.length);
}
const MASK = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => (r * c) % 2 + (r * c) % 3, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2];

export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)], v = SPEC.findIndex((s) => s && s[0] * s[1] + s[2] * (s[1] + 1) >= bytes.length + 2); if (v < 0) return null;
  const [b1, d1, b2, ec] = SPEC[v], total = b1 * d1 + b2 * (d1 + 1), bits = []; const put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8)); put(0, Math.min(4, total * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let i = 0; data.length < total; i++) data.push(i % 2 ? 17 : 236);
  const blocks = []; for (let i = 0, p = 0; i < b1 + b2; i++) { const n = d1 + (i >= b1 ? 1 : 0); blocks.push(data.slice(p, p + n)); p += n; } const codes = blocks.map((b) => ecc(b, ec)), all = [];
  for (let i = 0; i <= d1; i++) for (const b of blocks) if (i < b.length) all.push(b[i]); for (let i = 0; i < ec; i++) for (const c of codes) all.push(c[i]);
  const N = 17 + 4 * v, M = Array.from({ length: N }, () => Array(N).fill(null)), F = Array.from({ length: N }, () => Array(N).fill(false));
  const set = (r, c, x) => { if (r >= 0 && c >= 0 && r < N && c < N) { M[r][c] = x ? 1 : 0; F[r][c] = true; } };
  for (const [r0, c0] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) { const k = Math.max(Math.abs(r - 3), Math.abs(c - 3)); set(r0 + r, c0 + c, k !== 2 && k !== 4); }
  for (const r of ALIGN[v]) for (const c of ALIGN[v]) if (!F[r][c] || (r === 6) !== (c === 6)) { if ((r < 8 && c < 8) || (r < 8 && c > N - 9) || (r > N - 9 && c < 8)) continue; for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) set(r + y, c + x, Math.max(Math.abs(y), Math.abs(x)) !== 1); }
  for (let i = 8; i < N - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } set(N - 8, 8, 1);
  const fmt = (m) => { let x = m << 10; for (let i = 14; i >= 10; i--) if ((x >> i) & 1) x ^= 0x537 << (i - 10); x = ((m << 10) | x) ^ 0x5412; for (let i = 0; i < 15; i++) { const b = (x >> i) & 1; if (i < 6) set(i, 8, b); else if (i < 8) set(i + 1, 8, b); else set(N - 15 + i, 8, b); if (i < 8) set(8, N - 1 - i, b); else if (i === 8) set(8, 7, b); else set(8, 14 - i, b); } set(N - 8, 8, 1); }; fmt(0);
  if (v >= 7) { let x = v << 12; for (let i = 17; i >= 12; i--) if ((x >> i) & 1) x ^= 0x1f25 << (i - 12); x |= v << 12; for (let i = 0; i < 18; i++) { const b = (x >> i) & 1; set(Math.floor(i / 3), N - 11 + i % 3, b); set(N - 11 + i % 3, Math.floor(i / 3), b); } }
  let k = 0, up = true; for (let c = N - 1; c > 0; c -= 2) { if (c === 6) c--; for (let i = 0; i < N; i++) { const r = up ? N - 1 - i : i; for (const x of [c, c - 1]) if (!F[r][x]) { M[r][x] = k < all.length * 8 ? (all[k >> 3] >> (7 - (k & 7))) & 1 : 0; k++; } } up = !up; }
  const score = (G) => { let s = 0, dark = 0; for (let t = 0; t < 2; t++) for (let r = 0; r < N; r++) { let run = 0, last = -1; for (let c = 0; c < N; c++) { const x = t ? G[c][r] : G[r][c]; if (!t) { dark += x; if (r && c && G[r - 1][c] === x && G[r][c - 1] === x && G[r - 1][c - 1] === x) s += 3; } if (x === last) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else { last = x; run = 1; } } } return s + Math.floor(Math.abs(dark * 20 / (N * N) - 10)) * 10; };
  let best = null, bs = 1e9, bm = 0; MASK.forEach((f, m) => { const G = M.map((row, r) => row.map((x, c) => (F[r][c] ? x : x ^ (f(r, c) ? 0 : 1)))), s = score(G); if (s < bs) { bs = s; best = G; bm = m; } });
  M.forEach((row, r) => row.forEach((x, c) => { if (!F[r][c]) row[c] = best[r][c]; })); fmt(bm); return M;
}
export function qrSvg(text, label = '') {
  const M = qr(text); if (!M) return ''; const N = M.length; let d = '';
  M.forEach((row, r) => { for (let c = 0; c < N; c++) if (row[c]) { let e = c; while (e < N && row[e]) e++; d += `M${c + 4} ${r + 4}h${e - c}v1h${c - e}z`; c = e; } });
  return `<svg viewBox="0 0 ${N + 8} ${N + 8}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#05040f"/></svg>`;
}
