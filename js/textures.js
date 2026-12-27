import * as THREE from 'three';
import { draw as logo, drawCurved, drawSymbol, WEIGHT } from './logo.js';

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const FONT = (px, weight = 800) => `${weight} ${px}px Archivo, "Helvetica Neue", Arial, sans-serif`;

function toTexture(c, { repeat = false, srgb = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

function boxBlur(src, w, h, r) {
  const pass = (a, W, H) => { // blurs rows and transposes
    const o = new Float32Array(a.length), n = 2 * r + 1;
    for (let y = 0; y < H; y++) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[y * W + Math.min(W - 1, Math.max(0, x))];
      for (let x = 0; x < W; x++) {
        o[x * H + y] = s / n;
        s += a[y * W + Math.min(W - 1, x + r + 1)] - a[y * W + Math.max(0, x - r)];
      }
    }
    return o;
  };
  for (let i = 0; i < 2; i++) { src = pass(src, w, h); src = pass(src, h, w); }
  return src;
}

// Packs a graphic as R = puff height, G = ink mask, B = woven patch mask.
function packPrint(c, { blur, patch = false }) {
  const { width: w, height: h } = c, g = c.getContext('2d'), im = g.getImageData(0, 0, w, h), d = im.data;
  const mask = new Float32Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] / 255;
  const soft = boxBlur(mask, w, h, blur);
  for (let i = 0; i < mask.length; i++) {
    const swell = Math.sqrt(Math.max(0, soft[i] * 2 - 1)); // rounds the edge like expanded ink
    d[i * 4] = 255 * Math.min(1, swell); d[i * 4 + 1] = 255 * mask[i]; d[i * 4 + 2] = patch ? 255 : 0; d[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return toTexture(c);
}

// Lowercase phrase in the store's typeface.
const word = (g, text, x, y, px) => { g.font = FONT(px, 500); g.letterSpacing = `${-px * .03}px`; g.fillText(text.toLowerCase(), x, y); g.letterSpacing = '0px'; };

// Back designs, on a 36 x 52 cm area (28.4 px per cm). CONFIG.back picks one.
// nuca is a small detail, so it gets its own 10 x 4.7 cm area right under the collar (102.4 px per cm).
export const backRect = design => design === 'nuca' ? [.45, .628, .10, .047] : [.32, .10, .36, .52];
export const BACKS = {
  nuca: g => { drawCurved(g, 512, 195, .95, 1300, { w: 15, space: 32 }); },
  grande: g => { logo(g, 112, 130, 800); },
  ventana: g => { // a wall panel with light coming through a gap
    g.fillRect(272, 130, 330, 660); g.fillRect(626, 130, 126, 660);
    logo(g, 272, 830, 200, WEIGHT.small);
  },
  frase: g => { word(g, 'Gloria', 190, 250, 176); word(g, 'en calma', 190, 420, 176); logo(g, 194, 480, 170, WEIGHT.small); },
};
export function backPrint(design) {
  const c = canvas(1024, design === 'nuca' ? 481 : 1479);
  BACKS[design](c.getContext('2d'));
  return packPrint(c, { blur: 4 });
}
export function chestPrint(design) {
  const c = canvas(512, 358), g = c.getContext('2d');
  if (design === 'simbolo') drawSymbol(g, 112, 35, 288); else logo(g, 16, 28, 480, WEIGHT.small);
  return packPrint(c, { blur: 3 });
}
export function neckLabel() {
  const c = canvas(768, 448), g = c.getContext('2d');
  logo(g, 56, 36, 270, WEIGHT.small);
  g.font = FONT(42, 500);
  g.fillText('100 % algodón', 56, 280); g.fillText('240 g/m²', 56, 336); g.fillText('Drop 001 / 25 unidades', 56, 392);
  return packPrint(c, { blur: 1, patch: true });
}

// Jersey knit: columns of small V-shaped loops. One tile covers 16 mm.
export function knit() {
  const n = 512, c = canvas(n, n), g = c.getContext('2d'), im = g.createImageData(n, n);
  const cols = 14, rows = 18;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n * cols, f = u - Math.floor(u), s = Math.abs(f - .5) * 2;
    const v = y / n * rows + s * .85, w = v - Math.floor(v);
    const loop = Math.sin(Math.PI * w) ** .7 * Math.sin(Math.PI * Math.min(1, s * 1.05 + .02)) ** .6;
    const k = (y * n + x) * 4, q = 255 * loop;
    im.data[k] = im.data[k + 1] = im.data[k + 2] = q; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return toTexture(c, { repeat: true, aniso: 16 });
}

// Construction lines in pattern space. R = height (128 neutral), G = shade.
export function seams(p, S = 2048) {
  const c = canvas(S, S), g = c.getContext('2d');
  g.fillStyle = 'rgb(128,0,0)'; g.fillRect(0, 0, S, S);
  const X = x => (x + .5) * S, Y = y => (1 - (y - p.hemY)) * S;
  const path = pts => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))); };
  const groove = pts => {
    path(pts); g.setLineDash([]);
    g.lineWidth = 12; g.strokeStyle = 'rgb(150,30,0)'; g.stroke();
    g.lineWidth = 4; g.strokeStyle = 'rgb(20,190,0)'; g.stroke();
  };
  const stitch = pts => {
    path(pts); g.lineWidth = 3.5; g.setLineDash([]); g.strokeStyle = 'rgb(70,90,0)'; g.stroke();
    g.setLineDash([6, 3]); g.lineWidth = 2.5; g.strokeStyle = 'rgb(200,20,0)'; g.stroke();
  };
  for (const s of [-1, 1]) {
    const m = ([x, y]) => [x * s, y];
    const arm = Array.from({ length: 21 }, (_, i) => {
      const t = i / 20, q = [p.sh[0] - .03, (p.sh[1] + p.pit[1]) / 2 - .02];
      return m([0, 1].map(k => (1 - t) ** 2 * p.sh[k] + 2 * t * (1 - t) * q[k] + t * t * p.pit[k]));
    });
    groove(arm);
    const dx = p.cuffTop[0] - p.cuffBot[0], dy = p.cuffTop[1] - p.cuffBot[1], l = Math.hypot(dx, dy);
    for (const o of [.022, .028]) {
      const n = [-dy / l * o, dx / l * o];
      stitch([m([p.cuffBot[0] + n[0] - dx * .1, p.cuffBot[1] + n[1] - dy * .1]), m([p.cuffTop[0] + n[0] + dx * .1, p.cuffTop[1] + n[1] + dy * .1])]);
    }
  }
  for (const o of [.022, .028]) stitch([[-.5, p.hemY + o], [.5, p.hemY + o]]);
  return toTexture(c, { aniso: 16 });
}

function noise(seed) {
  const r = new Float32Array(65536);
  for (let i = 0; i < r.length; i++) { seed = (seed * 16807) % 2147483647; r[i] = seed / 2147483647; }
  const at = (x, y, p) => r[((((y % p) + p) % p) * 251 + ((x % p) + p) % p) & 65535];
  return (x, y, p) => {
    const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (at(i, j, p) * (1 - u) + at(i + 1, j, p) * u) * (1 - v) + (at(i, j + 1, p) * (1 - u) + at(i + 1, j + 1, p) * u) * v;
  };
}

// Cast concrete. panels = [columns, rows] draws formwork joints and tie holes.
export function concrete(w, h, panels, seed = 11) {
  const c = canvas(w, h), b = canvas(w, h), g = c.getContext('2d'), q = b.getContext('2d');
  const im = g.createImageData(w, h), bm = q.createImageData(w, h), n = noise(seed);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w * 4 * w / h, v = y / h * 4;
    const cloud = n(u, v, 64) * .5 + n(u * 3, v * 3, 128) * .3 + n(u * 9, v * 9, 200) * .2;
    const grain = n(x / 1.7, y / 1.7, 250), drip = n(u * 9, v * .7, 128);
    const t = 196 + (cloud - .5) * 46 + (grain - .5) * 13 + (drip - .5) * 13, k = (y * w + x) * 4;
    im.data[k] = t; im.data[k + 1] = t * .983; im.data[k + 2] = t * .95; im.data[k + 3] = 255;
    bm.data[k] = bm.data[k + 1] = bm.data[k + 2] = 150 + (cloud - .5) * 40 + (grain - .5) * 22; bm.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0); q.putImageData(bm, 0, 0);
  let rs = seed * 97; const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < w * h / 2600; i++) { // trapped air bubbles
    const x = rnd() * w, y = rnd() * h, r = .5 + rnd() ** 6 * 2.2;
    g.fillStyle = `rgba(60,55,48,${.18 + rnd() * .3})`; q.fillStyle = 'rgba(30,30,30,.75)';
    for (const z of [g, q]) { z.beginPath(); z.ellipse(x, y, r * (1 + rnd() * .5), r, rnd() * 3, 0, 7); z.fill(); }
  }
  if (panels) {
    const pw = w / panels[0], ph = h / panels[1];
    const line = (x0, y0, x1, y1) => {
      for (const [z, s, l] of [[g, 'rgba(60,56,50,.5)', 3], [q, 'rgb(40,40,40)', 4]]) { z.strokeStyle = s; z.lineWidth = l; z.beginPath(); z.moveTo(x0, y0); z.lineTo(x1, y1); z.stroke(); }
    };
    for (let i = 0; i <= panels[0]; i++) line(i * pw, 0, i * pw, h);
    for (let j = 0; j <= panels[1]; j++) line(0, j * ph, w, j * ph);
    for (let i = 0; i < panels[0]; i++) for (let j = 0; j < panels[1]; j++) for (const s of [.2, .8]) for (const t of [.24, .76]) {
      const x = (i + s) * pw, y = (j + t) * ph, r = 9;
      const f = g.createRadialGradient(x, y - 3, 1, x, y, r); f.addColorStop(0, 'rgba(38,35,31,.95)'); f.addColorStop(.75, 'rgba(70,66,60,.85)'); f.addColorStop(1, 'rgba(90,86,78,0)');
      g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      q.fillStyle = 'rgb(10,10,10)'; q.beginPath(); q.arc(x, y, r - 2, 0, 7); q.fill();
    }
  }
  return { map: toTexture(c, { srgb: true, repeat: true }), bump: toTexture(b, { repeat: true }) };
}

export function bagArt() {
  const c = canvas(1024, 1350), g = c.getContext('2d');
  g.fillStyle = '#d6d6da'; g.fillRect(0, 0, 1024, 1350);
  g.fillStyle = '#0c0c0d';
  logo(g, 150, 330, 640, 13);
  g.font = FONT(40, 500);
  g.fillText('Drop 001', 154, 1070); g.fillText('Camiseta boxy, 240 g/m²', 154, 1126); g.fillText('Unidad __ de 25', 154, 1182);
  return toTexture(c, { srgb: true });
}
// Soft falloff around the line of light on the wall.
export function glow() {
  const c = canvas(256, 4), g = c.getContext('2d'), f = g.createLinearGradient(0, 0, 256, 0);
  for (let i = 0; i <= 16; i++) { const d = Math.abs(i / 8 - 1); f.addColorStop(i / 16, `rgba(255,255,255,${(1 - d) ** 3})`); }
  g.fillStyle = f; g.fillRect(0, 0, 256, 4);
  return toTexture(c);
}
export { noise };
