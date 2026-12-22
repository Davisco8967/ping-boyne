// Serpentara Smash — colori "come si vedono".
// La scena si disegna in luce lineare e alla fine passa dalla curva ACES, che
// schiaccia a nero le tinte scure: un viola notte scelto a occhio diventava
// una chiazza nera. `screen(hex)` fa il conto al contrario: dà il valore da
// mettere nello shader perché sullo schermo esca proprio quel colore.
import { Color, Material } from './vendor/three.module.min.js';

// Three.js disegna due volte i materiali trasparenti a due facce e, per farlo,
// li ricontrolla da capo a ogni fotogramma: tempo perso e memoria da buttare
// (i micro-scatti). Qui le due facce sono sempre uguali: basta una passata.
Object.defineProperty(Material.prototype, 'forceSinglePass', { get: () => true, set() {}, configurable: true });

const IN = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
const OUT = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
const mul = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const inv = (m) => {
  const [[a, b, c], [d, e, f], [g, h, i]] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
  return [[A, c * h - b * i, b * f - c * e], [B, a * i - c * g, c * d - a * f], [C, b * g - a * h, a * e - b * d]].map((r) => r.map((x) => x / D));
};
const IN1 = inv(IN), OUT1 = inv(OUT);
const fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
const fit1 = (y) => {
  const a = 1 - 0.983729 * y, b = 0.0245786 - 0.432951 * y, c = -(0.000090537 + 0.238081 * y);
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
};

// colore voluto sullo schermo -> valore lineare per lo shader
export function screen(hex) {
  const c = new Color(hex), v = mul(IN1, mul(OUT1, [c.r, c.g, c.b]).map((y) => fit1(Math.max(0, Math.min(0.98, y)))));
  return c.setRGB(...v.map((x) => Math.max(0, x * 0.6)));
}
// luce lineare -> colore sullo schermo, 0..255 (per le foto delle figurine)
export function toScreen(r, g, b) {
  const v = mul(OUT, mul(IN, [r / 0.6, g / 0.6, b / 0.6]).map(fit));
  return v.map((x) => { x = Math.max(0, Math.min(1, x)); return 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055); });
}
