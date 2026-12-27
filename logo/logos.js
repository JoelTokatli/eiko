// Logo proposals. Each one: box = [width, height], word = full logo, sym = square symbol (100 x 100). Colour comes from currentColor.
const fill = d => `<path fill="currentColor" fill-rule="evenodd" d="${d}"/>`;
const line = (d, w) => `<path fill="none" stroke="currentColor" stroke-width="${w}" d="${d}"/>`;
const disc = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const at = (x, y, s, inner) => `<g transform="translate(${x} ${y}) scale(${s})">${inner}</g>`;

// A disc with a slit that opens to the right: a lowercase e and a sun over the horizon.
const sunE = (() => {
  const y0 = 55, y1 = 65, x = y => (50 + Math.sqrt(2500 - (y - 50) ** 2)).toFixed(2);
  return fill(`M${x(y0)} ${y0}H26V${y1}H${x(y1)}A50 50 0 1 1 ${x(y0)} ${y0}z`);
})();

// A diagonal stroke cut flat at both ends, so it sits on the baseline.
const slant = (x0, y0, x1, y1, w) => { const h = w * Math.hypot(x1 - x0, y1 - y0) / Math.abs(y1 - y0) / 2; return `M${x0 - h} ${y0}H${x0 + h}L${x1 + h} ${y1}H${x1 - h}z`; };

// Thin geometric letters: e, k and o share the same circle. The i is a line taller than everything else.
const thin = (w, tall) => {
  const r = 50 - w / 2, q = r * Math.SQRT1_2, i = 132, k = 164, o = 248;
  const m = 1.08, h = w * Math.hypot(1, m) / 2; // upper arm of the k: slope and half width
  return line(`M${50 - r} 50H${50 + r}A${r} ${r} 0 1 0 ${50 + q} ${50 + q}`, w)
    + line(`M${i} ${tall ? -78 : 0}V${tall ? 140 : 100}`, w)
    + line(`M${k + w / 2} -46V100`, w) + fill(`M${k + 66 - h} 0H${k + 66 + h}L${k + w - 1} ${(67 + h - w) / m}V${(67 - h - w) / m}z`) + fill(slant(k + 26, 36, k + 72, 100, w))
    + line(`M${o + 50 - r} 50a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, w);
};

const blockE = 'M0 0H84V29H30V37H84V63H30V71H84V100H0z';
export const LOGOS = {
  sol: {
    name: 'Sol', idea: 'La e es un sol sobre el horizonte. La o, el sol completo.',
    box: [372, 152], sym: sunE,
    word: at(0, 52, 1, sunE) + fill('M114 52h30v100h-30z' + disc(129, 27, 16)) + fill('M160 0h30v152h-30z') + fill('M194 102L232 52H268L230 102L268 152H232z') + fill(disc(322, 102, 50)),
  },
  bloque: {
    name: 'Bloque', idea: 'Cuatro paneles de concreto. Las letras son las rendijas por donde entra la luz.',
    box: [316, 100], sym: at(8, 0, 1, fill(blockE)),
    word: fill(blockE) + fill('M94 0h28v100h-28z') + at(132, 0, 1, fill('M0 0H30V36L58 0H88V8L59 50L88 92V100H58L30 64V100H0z')) + at(228, 0, 1, fill('M0 0H88V100H0zM39 22V78H49V22z')),
  },
  luz: {
    name: 'Luz', idea: 'La i es una línea de luz que atraviesa la palabra.',
    box: [348, 218], sym: line('M50 0V100', 9) + line('M12 50a38 38 0 1 0 76 0a38 38 0 1 0 -76 0', 9),
    word: at(0, 78, 1, thin(11, true)),
  },
  ventana: {
    name: 'Ventana', idea: 'Un panel, una rendija de luz y el nombre al lado.',
    box: [452, 160], sym: fill('M15 0H56V100H15zM65 0H85V100H65z'),
    word: fill('M0 0H52V160H0zM63 0H88V160H63z') + at(122, 60, .95, thin(17, false) + fill(disc(132, -27, 12))),
  },
};
export const svg = (id, part = 'word') => {
  const l = LOGOS[id], [w, h] = part === 'word' ? l.box : [100, 100];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${part === 'word' ? l.word : l.sym}</svg>`;
};
